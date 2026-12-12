using System.Drawing.Drawing2D;

internal sealed class ReceiptLayout : IDisposable
{
    private readonly Font body = new("Arial", 10.5f);
    private readonly Font bold = new("Arial", 10.5f, FontStyle.Bold);
    private readonly Font title = new("Arial", 14f, FontStyle.Bold);
    private readonly List<Row> rows = new();

    private record Row(string Text, Font Font, StringAlignment Alignment,
        bool RuleBefore = false, bool RuleAfter = false, string? Amount = null);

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

    private static float Height(Graphics graphics, Row row, float width)
    {
        float lineHeight = row.Font.GetHeight(graphics);
        float height = graphics.MeasureString(row.Text, row.Font,
            new SizeF(TextWidth(graphics, row, width), 100000)).Height;
        return Math.Max(height, lineHeight) + lineHeight * 0.18f;
    }

    private static float TextWidth(Graphics graphics, Row row, float width) =>
        row.Amount == null ? width : Math.Max(width * 0.5f,
            width - graphics.MeasureString(row.Amount, row.Font).Width - row.Font.GetHeight(graphics) * 0.35f);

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

            if (row.RuleBefore) graphics.DrawLine(Pens.Black, bounds.Left, y, bounds.Right, y);
            float padding = row.Font.GetHeight(graphics) * 0.09f;
            format.Alignment = row.Alignment;
            graphics.DrawString(row.Text, row.Font, Brushes.Black,
                new RectangleF(bounds.Left, y + padding, TextWidth(graphics, row, bounds.Width), height - padding), format);
            if (row.Amount != null)
            {
                format.Alignment = StringAlignment.Far;
                graphics.DrawString(row.Amount, row.Font, Brushes.Black,
                    new RectangleF(bounds.Left, y + padding, bounds.Width, height - padding), format);
            }
            y += height;
            if (row.RuleAfter)
                graphics.DrawLine(row.Alignment == StringAlignment.Far ? Pens.Black : dashed,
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
