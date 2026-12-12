using System.Diagnostics;
using System.Drawing.Printing;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

internal sealed class PrinterTransport(bool simulated, string directory)
{
    private static readonly HttpClient QrClient = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(5)
    };

    public async Task<object> Inventory(CancellationToken cancellation)
    {
        if (simulated)
            return new { simulated, queues = new[] { new { name = "T&T POS Virtual Printer", driver = "Simulation", port = "FILE" } },
                usb = Array.Empty<object>(), inventoryError = (string?)null };
        try
        {
            using var powershell = Process.Start(new ProcessStartInfo(
                Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"))
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true,
                StandardOutputEncoding = Encoding.UTF8,
                ArgumentList =
                {
                    "-NoProfile", "-NonInteractive", "-Command",
                    """
                    $ErrorActionPreference='Stop'
                    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
                    $queues = @(Get-Printer | Select-Object -First 25 | ForEach-Object {
                      @{ name=$_.Name; driver=$_.DriverName; port=$_.PortName; status=[string]$_.PrinterStatus }
                    })
                    $usb = @(Get-PnpDevice -PresentOnly | Where-Object {
                      $_.InstanceId -like 'USBPRINT\*' -or $_.Class -eq 'Printer' -and $_.InstanceId -like 'USB\*'
                    } | Select-Object -First 20 | ForEach-Object {
                      @{ name=$_.FriendlyName; instanceId=$_.InstanceId; status=$_.Status; manufacturer=$_.Manufacturer }
                    })
                    $lan = @(Get-PrinterPort | Where-Object PrinterHostAddress | Select-Object -First 25 | ForEach-Object {
                      @{ name=$_.Name; address=$_.PrinterHostAddress; port=$_.PortNumber }
                    })
                    @{ queues=$queues; usb=$usb; lan=$lan } | ConvertTo-Json -Compress -Depth 4
                    """
                }
            }) ?? throw new InvalidOperationException();
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            timeout.CancelAfter(TimeSpan.FromSeconds(8));
            try
            {
                var output = await powershell.StandardOutput.ReadToEndAsync(timeout.Token);
                await powershell.WaitForExitAsync(timeout.Token);
                if (powershell.ExitCode != 0) throw new InvalidOperationException();
                using var result = JsonDocument.Parse(output);
                return new { simulated, queues = result.RootElement.GetProperty("queues").Clone(),
                    usb = result.RootElement.GetProperty("usb").Clone(),
                    lan = result.RootElement.GetProperty("lan").Clone(), inventoryError = (string?)null };
            }
            finally { if (!powershell.HasExited) powershell.Kill(entireProcessTree: true); }
        }
        catch (Exception) when (!cancellation.IsCancellationRequested)
        {
            return new { simulated, queues = Array.Empty<object>(), usb = Array.Empty<object>(),
                inventoryError = "Windows printer inventory unavailable." };
        }
    }

    public async Task<PrintResult> Execute(PrintJob job, CancellationToken cancellation)
    {
        if (job.Copies is < 1 or > 5 || job.WidthMm is < 20 or > 120 || job.Content.Length > 100_000)
            return new("FAILED", "Invalid print settings.");
        if (simulated)
        {
            if (job.Kind == "CHECK") return new("SIMULATED", "Virtual printer is available.");
            var output = Path.Combine(directory, "simulation");
            Directory.CreateDirectory(output);
            await File.WriteAllTextAsync(Path.Combine(output, job.Id + ".txt"), job.Content, cancellation);
            return new("SIMULATED", "Saved to the virtual printer. No paper was printed.");
        }
        using var qr = await LoadQr(job, cancellation);
        if (job.Layout?.QrImageUrl is not null && qr == null)
            return new("FAILED", "Không tải được mã VietQR. Thử in lại khi máy quầy có kết nối.");
        Bitmap? rendered = null;
        if (job.Layout != null && (ReceiptLayout.AppliesTo(job.Kind) || job.Kind == "KITCHEN"))
        {
            try { rendered = await BrowserPrintLayout.Render(job, qr, cancellation); }
            catch (Exception error) when (!cancellation.IsCancellationRequested &&
                error is IOException or OperationCanceledException or System.ComponentModel.Win32Exception or ArgumentException)
            { return new("FAILED", "Không dựng được mẫu CSS in trên máy quầy. Kiểm tra Edge hoặc Chrome."); }
        }
        using var bitmap = rendered;
        return job.Transport switch
        {
            "WINDOWS" or "USB" => PrintWindows(job, qr, bitmap),
            "LAN" => await PrintLan(job, qr, bitmap, cancellation),
            _ => new("FAILED", "Unsupported printer transport.")
        };
    }

    private static async Task<Image?> LoadQr(PrintJob job, CancellationToken cancellation)
    {
        if (job.Kind != "PREBILL"
            || !Uri.TryCreate(job.Layout?.QrImageUrl, UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps || uri.Host != "img.vietqr.io"
            || !uri.IsDefaultPort || uri.UserInfo.Length != 0
            || !uri.AbsolutePath.StartsWith("/image/", StringComparison.Ordinal))
            return null;

        try
        {
            using var response = await QrClient.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancellation);
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentType?.MediaType != "image/png") return null;
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
            timeout.CancelAfter(TimeSpan.FromSeconds(5));
            using var source = await response.Content.ReadAsStreamAsync(timeout.Token);
            using var buffer = new MemoryStream();
            var chunk = new byte[8192];
            while (await source.ReadAsync(chunk.AsMemory(), timeout.Token) is int count && count > 0)
            {
                if (buffer.Length + count > 512 * 1024) return null;
                buffer.Write(chunk, 0, count);
            }
            buffer.Position = 0;
            using var image = Image.FromStream(buffer);
            if (image.Width > 1600 || image.Height > 1600) return null;
            return new Bitmap(image);
        }
        catch (Exception failure) when (!cancellation.IsCancellationRequested
            && failure is HttpRequestException or IOException or OperationCanceledException or ArgumentException)
        {
            return null;
        }
    }

    private static PrintResult PrintWindows(PrintJob job, Image? qr, Bitmap? bitmap)
    {
        if (!PrinterSettings.InstalledPrinters.Cast<string>().Contains(job.Target, StringComparer.OrdinalIgnoreCase))
            return new("FAILED", "The configured printer is not registered in Windows.");
        using var document = new PrintDocument
        {
            DocumentName = "T&T POS " + job.Kind,
            PrintController = new StandardPrintController()
        };
        document.PrinterSettings.PrinterName = job.Target;
        if (!document.PrinterSettings.IsValid) return new("FAILED", "Windows printer or driver is unavailable.");
        if (job.Kind == "CHECK") return new("REACHABLE", "Windows accepted this printer queue.");
        using var layout = job.Layout != null ? new ReceiptLayout(job.Layout, qr)
            : ReceiptLayout.AppliesTo(job.Kind) ? new ReceiptLayout(job.Content) : null;
        using var font = new Font("Arial", 9);
        string remaining = job.Content;
        int copy = 1;
        int rowIndex = 0;
        int imageOffset = 0;
        document.PrintPage += (sender, page) =>
        {
            var graphics = page.Graphics!;
            float width = Math.Min(page.PageBounds.Width, job.WidthMm * 100f / 25.4f);
            if (bitmap != null)
            {
                var area = RectangleF.Intersect(page.PageSettings.PrintableArea,
                    new RectangleF(0, 0, width, page.PageBounds.Height));
                float left = Math.Max(area.Left, 5f * 100 / 25.4f);
                float right = Math.Min(area.Right, width - 8f * 100 / 25.4f);
                float top = Math.Max(area.Top, 2f * 100 / 25.4f);
                float bottom = Math.Min(area.Bottom, page.PageBounds.Height - 4f * 100 / 25.4f);
                float scale = Math.Min(100f / bitmap.HorizontalResolution, (right - left) / bitmap.Width);
                if (job.Kind == "PREBILL") scale = Math.Min(scale, (bottom - top) / bitmap.Height);
                if (scale <= 0 || bottom <= top) throw new IOException("Receipt paper area is too small.");
                int height = Math.Min(bitmap.Height - imageOffset, (int)Math.Floor((bottom - top) / scale + 0.001f));
                if (height <= 0) throw new IOException("Receipt paper area is too short.");
                graphics.DrawImage(bitmap, new RectangleF(left - page.PageSettings.HardMarginX,
                    top - page.PageSettings.HardMarginY, bitmap.Width * scale, height * scale),
                    new RectangleF(0, imageOffset, bitmap.Width, height), GraphicsUnit.Pixel);
                imageOffset += height;
                if (imageOffset >= bitmap.Height && copy++ < job.Copies) imageOffset = 0;
                page.HasMorePages = imageOffset < bitmap.Height;
                return;
            }
            if (layout != null)
            {
                var printable = RectangleF.Intersect(page.PageSettings.PrintableArea,
                    new RectangleF(0, 0, width, page.PageBounds.Height));
                printable.Inflate(-8, -4);
                printable.Width = Math.Min(printable.Width, (job.WidthMm == 58 ? 46 : 62) * 100f / 25.4f);
                if (printable.Width <= 0 || printable.Height <= 0)
                    throw new IOException("Receipt paper area is too small.");
                printable.Offset(-page.PageSettings.HardMarginX, -page.PageSettings.HardMarginY);
                if (job.Kind == "PREBILL" && rowIndex == 0)
                {
                    float height = layout.Measure(graphics, printable.Width);
                    float scale = Math.Min(1, printable.Height / (height + 1));
                    graphics.TranslateTransform(printable.X, printable.Y);
                    graphics.ScaleTransform(scale, scale);
                    printable = new RectangleF(0, 0, printable.Width, printable.Height / scale);
                }
                page.HasMorePages = layout.DrawPage(graphics, printable, ref rowIndex);
                if (!page.HasMorePages && copy++ < job.Copies)
                {
                    rowIndex = 0;
                    page.HasMorePages = true;
                }
                return;
            }
            var bounds = new RectangleF(8, 4, Math.Max(1, width - 16), Math.Max(1, page.PageBounds.Height - 8));
            graphics.MeasureString(remaining, font, bounds.Size, StringFormat.GenericDefault, out var printed, out _);
            if (printed <= 0) throw new InvalidOperationException("Paper area is too small.");
            graphics.DrawString(remaining[..printed], font, Brushes.Black, bounds);
            remaining = remaining[printed..];
            if (remaining.Length == 0 && copy++ < job.Copies) remaining = job.Content;
            page.HasMorePages = remaining.Length != 0;
        };
        try { document.Print(); return new("SUBMITTED", "Accepted by the Windows print spooler."); }
        catch (Exception) { return new("UNKNOWN", "Windows could not confirm submission. Check the queue before reprinting."); }
    }

    private static async Task<PrintResult> PrintLan(PrintJob job, Image? qr, Bitmap? bitmap, CancellationToken cancellation)
    {
        if (!TryPrivateAddress(job.Target, out var address) || job.Port is < 1 or > 65535)
            return new("FAILED", "Invalid private IPv4 printer endpoint.");
        using var client = new TcpClient(AddressFamily.InterNetwork);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        timeout.CancelAfter(TimeSpan.FromSeconds(8));
        bool writing = false;
        try
        {
            await client.ConnectAsync(address, job.Port, timeout.Token);
            if (job.Kind == "CHECK") return new("REACHABLE", "TCP port reachable. Verify ESC/POS with a test print.");
            var bytes = bitmap == null
                ? EscPosRaster.Build(job.Content, job.WidthMm, job.CutPaper, job.Kind, job.Layout, qr)
                : EscPosRaster.EncodeReceipt(bitmap, job.WidthMm, job.CutPaper);
            using var stream = client.GetStream();
            writing = true;
            for (var copy = 0; copy < job.Copies; copy++)
                await stream.WriteAsync(bytes, timeout.Token);
            return new("SUBMITTED", "Bytes sent over TCP. Check the printed paper.");
        }
        catch (Exception exception) when (exception is SocketException or IOException or OperationCanceledException)
        {
            return writing ? new("UNKNOWN", "Connection interrupted after sending started.")
                : new("FAILED", "Cannot reach the printer from the Windows PC.");
        }
    }

    internal static bool TryPrivateAddress(string text, out IPAddress address)
    {
        address = IPAddress.None;
        if (!IPAddress.TryParse(text, out var parsed) || parsed.ToString() != text || parsed.GetAddressBytes().Length != 4)
            return false;
        var bytes = parsed.GetAddressBytes();
        address = parsed;
        return bytes[0] == 10 || bytes[0] == 192 && bytes[1] == 168
            || bytes[0] == 172 && bytes[1] is >= 16 and <= 31;
    }
}
