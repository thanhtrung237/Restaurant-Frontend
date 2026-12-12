using System.Drawing.Drawing2D;

internal record PrintLayout(PrintRow[] Rows, string? QrImageUrl, int QrAfterRow);
internal record PrintRow(string Style, string[] Cells);

internal sealed class ReceiptLayout : IDisposable
{
    private readonly Font body = new("Arial", 10.5f);
    private readonly Font bold = new("Arial", 10.5f, FontStyle.Bold);
    private readonly Font title = new("Arial", 14f, FontStyle.Bold);
    private readonly Font tableTitle = new("Segoe UI", 15f, FontStyle.Bold);
    private readonly Font small = new("Arial", 8.5f);
    private readonly List<Row> rows = new();
    private readonly Image? qrImage;

    private record Row(string Text, Font Font, StringAlignment Alignment,
        bool RuleBefore = false, bool RuleAfter = false, string? Amount = null,
        string[]? Cells = null, string? Style = null);

    public ReceiptLayout(PrintLayout layout, Image? qrImage)
    {
        this.qrImage = qrImage;
        for (int i = 0; i <= layout.Rows.Length; i++)
        {
            if (qrImage != null && i == layout.QrAfterRow)
                rows.Add(new("", body, StringAlignment.Center, Style: "qr"));
            if (i == layout.Rows.Length) break;
            var row = layout.Rows[i];
            var font = row.Style switch
            {
                "title" => title,
                "table" => tableTitle,
                "note" or "footer" => small,
                "price-header" or "kitchen-header" or "kitchen-item" or "total" or "name" => bold,
                _ => body
            };
            var alignment = row.Style is "center" or "title" or "table" or "footer"
                ? StringAlignment.Center : StringAlignment.Near;
            rows.Add(new(row.Cells.FirstOrDefault() ?? "", font, alignment,
                row.Style is "total" or "footer" or "kitchen-header",
                row.Style is "price-header" or "kitchen-header" or "prices" or "total",
                Cells: row.Cells, Style: row.Style));
        }
    }

    public ReceiptLayout(string content)
    {
        var lines = content.Replace("\r", "").Split('\n');
        int headerEnd = Array.IndexOf(lines, "----------------");
        int totalsStart = Array.LastIndexOf(lines, "----------------");
        if (headerEnd < 2 || totalsStart <= headerEnd)
        {
            rows.AddRange(lines.Select(line => new Row(line, body, StringAlignment.Near)));
            return;
        }

        for (int i = 0; i < headerEnd; i++)
            rows.Add(new(lines[i], i == 1 ? title : body, StringAlignment.Center));
        for (int i = headerEnd + 1; i < totalsStart; i++)
        {
            int separator = lines[i].LastIndexOf("   ", StringComparison.Ordinal);
            rows.Add(new(separator < 0 ? lines[i] : lines[i][..separator], body,
                StringAlignment.Near, i == headerEnd + 1, true,
                separator < 0 ? null : lines[i][(separator + 3)..]));
        }
        for (int i = totalsStart + 1; i < lines.Length; i++)
        {
            if (string.IsNullOrWhiteSpace(lines[i])) continue;
            bool total = i == totalsStart + 1;
            rows.Add(new(lines[i], total ? bold : body,
                total ? StringAlignment.Far : StringAlignment.Center, total, total));
        }
    }

    public static bool AppliesTo(string kind) => kind is "BANK" or "CASH" or "RECEIPT" or "PREBILL";

    private float Height(Graphics graphics, Row row, float width)
    {
        if (row.Style == "qr") return QrSide(graphics, width) + body.GetHeight(graphics) * 0.5f;
        float lineHeight = row.Font.GetHeight(graphics);
        float height = lineHeight;
        foreach (var cell in Cells(graphics, row, width))
            height = Math.Max(height,
                graphics.MeasureString(cell.Text, row.Font, new SizeF(cell.Width, 100000)).Height);
        return height + lineHeight * (row.Style == "prices" ? 0.12f : 0.22f);
    }

    private static IEnumerable<(string Text, float X, float Width, StringAlignment Align)> Cells(
        Graphics graphics, Row row, float width)
    {
        if (row.Cells is { Length: 3 } columns)
        {
            yield return (columns[0], 0, width * 0.39f, StringAlignment.Near);
            yield return (columns[1], width * 0.40f, width * 0.19f, StringAlignment.Center);
            yield return (columns[2], width * 0.60f, width * 0.40f, StringAlignment.Far);
        }
        else if (row.Cells is { Length: 2 } pair)
        {
            float gap = row.Font.GetHeight(graphics) * 0.35f;
            float right = Math.Clamp(graphics.MeasureString(pair[1], row.Font).Width,
                width * 0.18f, width * 0.45f);
            var align = row.Style is "amount" or "total" ? StringAlignment.Far : StringAlignment.Near;
            yield return (pair[0], 0, Math.Max(1, width - right - gap), align);
            yield return (pair[1], width - right, right, StringAlignment.Far);
        }
        else if (row.Amount != null)
        {
            float right = Math.Min(width * 0.48f, graphics.MeasureString(row.Amount, row.Font).Width);
            yield return (row.Text, 0, width - right, row.Alignment);
            yield return (row.Amount, width - right, right, StringAlignment.Far);
        }
        else
        {
            yield return (row.Text, 0, width, row.Alignment);
        }
    }

    private float QrSide(Graphics graphics, float width) =>
        Math.Min(width, body.GetHeight(graphics) * 10);

    public float Measure(Graphics graphics, float width) =>
        rows.Sum(row => Height(graphics, row, width));

    public bool DrawPage(Graphics graphics, RectangleF bounds, ref int rowIndex)
    {
        using var dashed = new Pen(Color.Black) { DashStyle = DashStyle.Dash };
        using var format = new StringFormat();
        float y = bounds.Top;
        int firstRow = rowIndex;
        while (rowIndex < rows.Count)
        {
            var row = rows[rowIndex];
            float height = Height(graphics, row, bounds.Width);
            if (y + height > bounds.Bottom)
            {
                if (rowIndex == firstRow) throw new IOException("Receipt row exceeds the printable area.");
                break;
            }

            if (row.Style == "qr")
            {
                var side = QrSide(graphics, bounds.Width);
                var scale = side / Math.Max(qrImage!.Width, qrImage.Height);
                var width = qrImage.Width * scale;
                var heightOnPaper = qrImage.Height * scale;
                var previousInterpolation = graphics.InterpolationMode;
                graphics.InterpolationMode = InterpolationMode.NearestNeighbor;
                graphics.DrawImage(qrImage, bounds.Left + (bounds.Width - width) / 2,
                    y + (height - heightOnPaper) / 2, width, heightOnPaper);
                graphics.InterpolationMode = previousInterpolation;
                y += height;
                rowIndex++;
                continue;
            }
            if (row.RuleBefore) graphics.DrawLine(
                row.Style is "footer" or "kitchen-header" ? dashed : Pens.Black, bounds.Left, y, bounds.Right, y);
            float padding = row.Font.GetHeight(graphics) * 0.09f;
            foreach (var cell in Cells(graphics, row, bounds.Width))
            {
                format.Alignment = cell.Align;
                graphics.DrawString(cell.Text, row.Font, Brushes.Black,
                    new RectangleF(bounds.Left + cell.X, y + padding, cell.Width, height - padding), format);
            }
            y += height;
            if (row.RuleAfter)
                graphics.DrawLine(row.Style == "prices" || row.Amount != null ? dashed : Pens.Black,
                    bounds.Left, y, bounds.Right, y);
            rowIndex++;
        }
        return rowIndex < rows.Count;
    }

    public void Dispose()
    {
        body.Dispose();
        bold.Dispose();
        title.Dispose();
    }
}
