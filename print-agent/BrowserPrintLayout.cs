using System.Diagnostics;
using System.Drawing.Imaging;
using System.Globalization;
using System.Net;
using System.Text;

internal static class BrowserPrintLayout
{
    private const int DotsPerInch = 203;
    private const int MaximumHeight = 12000;

    public static async Task<Bitmap> Render(PrintJob job, Image? qr, CancellationToken cancellation)
    {
        string browser = FindBrowser() ?? throw new IOException("Microsoft Edge hoặc Google Chrome chưa được cài.");
        string directory = Directory.CreateTempSubdirectory("ttpos-render-").FullName;
        try
        {
            string html = Path.Combine(directory, "receipt.html");
            string image = Path.Combine(directory, "receipt.png");
            int width = job.WidthMm == 58 ? 336 : job.Kind == "KITCHEN" ? 512 : 496;
            double viewportWidth = width * 96.0 / DotsPerInch;
            await File.WriteAllTextAsync(html, BuildHtml(job, qr, viewportWidth), cancellation);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            timeout.CancelAfter(TimeSpan.FromSeconds(25));
            using var process = Process.Start(new ProcessStartInfo(browser)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                ArgumentList =
                {
                    "--headless", "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
                    "--hide-scrollbars", "--user-data-dir=" + Path.Combine(directory, "profile"),
                    "--force-device-scale-factor=" + (DotsPerInch / 96.0).ToString(CultureInfo.InvariantCulture),
                    $"--window-size=800,{(int)Math.Ceiling(MaximumHeight * 96.0 / DotsPerInch)}",
                    "--screenshot=" + image, new Uri(html).AbsoluteUri
                }
            }) ?? throw new IOException("Không khởi động được trình duyệt để dựng mẫu in.");
            try
            {
                await process.WaitForExitAsync(timeout.Token);
            }
            finally
            {
                if (!process.HasExited)
                {
                    process.Kill(entireProcessTree: true);
                    await process.WaitForExitAsync();
                }
            }
            if (process.ExitCode != 0 || !File.Exists(image))
                throw new IOException("Trình duyệt không tạo được ảnh phiếu in.");
            using var captured = new Bitmap(image);
            int bottom = FindEnd(captured);
            var output = captured.Clone(new Rectangle(0, 0, width, bottom), PixelFormat.Format24bppRgb);
            output.SetResolution(DotsPerInch, DotsPerInch);
            return output;
        }
        finally
        {
            try { Directory.Delete(directory, recursive: true); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    private static string? FindBrowser()
    {
        foreach (var root in new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) })
        {
            foreach (var relative in new[] { @"Microsoft\Edge\Application\msedge.exe",
                @"Google\Chrome\Application\chrome.exe" })
            {
                string exe = Path.Combine(root, relative);
                if (File.Exists(exe)) return exe;
            }
        }
        return null;
    }

    private static int FindEnd(Bitmap bitmap)
    {
        for (int y = bitmap.Height - 1; y > 0; y--)
            if (bitmap.GetPixel(1, y).ToArgb() == Color.Magenta.ToArgb())
                return y - 1;
        throw new IOException("Phiếu vượt chiều dài hỗ trợ hoặc mẫu in không hiển thị.");
    }

    private static string BuildHtml(PrintJob job, Image? qr, double viewportWidth)
    {
        bool kitchen = job.Kind == "KITCHEN";
        string cssName = kitchen ? "kitchen-print.css" : "invoice-print.css";
        using var stream = typeof(BrowserPrintLayout).Assembly.GetManifestResourceStream(cssName)
            ?? throw new IOException("Thiếu CSS mẫu in.");
        using var reader = new StreamReader(stream);
        var html = new StringBuilder("<!doctype html><html lang=\"vi\"><meta charset=\"utf-8\">")
            .Append("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:\">")
            .Append("<style>*,*::before,*::after{box-sizing:border-box}body,h1,p,dl,dd{margin:0}</style>")
            .Append("<style>").Append(reader.ReadToEnd()).Append("</style>")
            .Append("<style>html,body{margin:0;width:").Append(viewportWidth.ToString(CultureInfo.InvariantCulture))
            .Append("px}#invoice-print{display:block}#print-end{height:3px;background:#f0f}</style><body>");
        if (kitchen) AppendKitchen(html, job.Layout!.Rows);
        else AppendInvoice(html, job, qr);
        return html.Append("<div id=\"print-end\"></div></body></html>").ToString();
    }

    private static void AppendInvoice(StringBuilder html, PrintJob job, Image? qr)
    {
        var layout = job.Layout!;
        html.Append("<article id=\"invoice-print\"");
        if (job.Kind == "PREBILL") html.Append(" class=\"invoice-print-prebill\"");
        html.Append("><header>");
        int i = 0;
        for (; i < layout.Rows.Length && layout.Rows[i].Style != "price-header"; i++)
        {
            var row = layout.Rows[i];
            Element(html, row.Style == "title" ? "h1" : "p", row.Cells[0]);
        }
        html.Append("</header><table><thead><tr>");
        if (i < layout.Rows.Length)
            foreach (var cell in layout.Rows[i++].Cells) Element(html, "th", cell);
        html.Append("</tr></thead>");
        while (i < layout.Rows.Length && layout.Rows[i].Style == "name")
        {
            html.Append("<tbody><tr class=\"invoice-print-item-name\"><td colspan=\"3\">");
            Element(html, "strong", layout.Rows[i++].Cells[0]);
            while (i < layout.Rows.Length && layout.Rows[i].Style == "note")
                Element(html, "div", layout.Rows[i++].Cells[0]);
            html.Append("</td></tr><tr class=\"invoice-print-item-prices\">");
            if (i < layout.Rows.Length && layout.Rows[i].Style == "prices")
                foreach (var cell in layout.Rows[i++].Cells) Element(html, "td", cell);
            html.Append("</tr></tbody>");
        }
        html.Append("</table><dl class=\"invoice-print-totals\">");
        for (; i < layout.Rows.Length && layout.Rows[i].Style is "amount" or "total"; i++)
        {
            var row = layout.Rows[i];
            html.Append(row.Style == "total" ? "<div class=\"invoice-print-grand-total\">" : "<div>");
            Element(html, "dt", row.Cells[0]);
            Element(html, "dd", row.Cells[1]);
            html.Append("</div>");
        }
        html.Append("</dl>");
        if (qr != null)
        {
            using var buffer = new MemoryStream();
            qr.Save(buffer, ImageFormat.Png);
            html.Append("<section class=\"invoice-print-transfer\"><img alt=\"VietQR\" src=\"data:image/png;base64,")
                .Append(Convert.ToBase64String(buffer.ToArray())).Append("\">");
        }
        for (; i < layout.Rows.Length; i++) Element(html, "p", layout.Rows[i].Cells[0]);
        if (qr != null) html.Append("</section>");
        html.Append("</article>");
    }

    private static void AppendKitchen(StringBuilder html, PrintRow[] rows)
    {
        html.Append("<div class=\"header\">");
        int i = 0;
        for (; i < rows.Length && rows[i].Style != "kitchen-header"; i++)
        {
            var row = rows[i];
            var tag = row.Style switch { "title" => "title", "table" => "table-name", _ => "meta" };
            html.Append("<div class=\"").Append(tag).Append("\">")
                .Append(WebUtility.HtmlEncode(row.Cells[0])).Append("</div>");
        }
        html.Append("</div><table><thead><tr style=\"border-bottom:1px solid #000;font-size:12px\">"
            + "<th style=\"text-align:left;padding-bottom:4px\">TÊN MÓN</th><th class=\"quantity\">SL</th></tr></thead><tbody>");
        for (i++; i < rows.Length && rows[i].Style == "kitchen-item";)
        {
            var item = rows[i++];
            html.Append("<tr style=\"border-bottom:1px dashed #ccc\"><td style=\"padding:6px 0;font-size:14px;font-weight:bold;vertical-align:top\">")
                .Append(WebUtility.HtmlEncode(item.Cells[0]));
            while (i < rows.Length && rows[i].Style == "note")
                html.Append("<div style=\"font-size:11px;padding-left:8px\">")
                    .Append(WebUtility.HtmlEncode(rows[i++].Cells[0])).Append("</div>");
            html.Append("</td><td class=\"quantity\" style=\"padding-block:6px;font-size:15px;font-weight:bold;vertical-align:top\">")
                .Append(WebUtility.HtmlEncode(item.Cells[1])).Append("</td></tr>");
        }
        html.Append("</tbody></table><div class=\"footer\">");
        if (i < rows.Length) Element(html, "strong", rows[i].Cells[0]);
        html.Append("</div>");
    }

    private static void Element(StringBuilder html, string tag, string text) =>
        html.Append('<').Append(tag).Append('>').Append(WebUtility.HtmlEncode(text)).Append("</").Append(tag).Append('>');
}
