using System.Drawing.Imaging;

internal static class EscPosRaster
{
    public static byte[] Build(string content, int widthMm, bool cut, string? kind = null,
        PrintLayout? printLayout = null, Image? qr = null)
    {
        int width = widthMm == 58 ? 384 : 576;
        using var font = new Font("Arial", 22, GraphicsUnit.Pixel);
        using var layout = printLayout != null ? new ReceiptLayout(printLayout, qr)
            : kind != null && ReceiptLayout.AppliesTo(kind) ? new ReceiptLayout(content) : null;
        int margin = layout != null ? (widthMm == 58 ? 24 : 40) : 12;
        int contentWidth = width - 2 * margin;
        using var measure = new Bitmap(1, 1);
        measure.SetResolution(203, 203);
        using var graphics = Graphics.FromImage(measure);
        var contentHeight = layout?.Measure(graphics, contentWidth)
            ?? graphics.MeasureString(content, font, contentWidth).Height;
        int height = Math.Max(32, checked((int)Math.Ceiling(contentHeight) + 28));
        if (height > 12000) throw new IOException("Receipt exceeds the raster limit.");
        using var bitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb);
        bitmap.SetResolution(203, 203);
        using (var canvas = Graphics.FromImage(bitmap))
        {
            canvas.Clear(Color.White);
            var bounds = new RectangleF(margin, 12, contentWidth, height - 24);
            if (layout == null)
                canvas.DrawString(content, font, Brushes.Black, bounds);
            else
            {
                int rowIndex = 0;
                if (layout.DrawPage(canvas, bounds, ref rowIndex))
                    throw new IOException("Receipt exceeds the raster area.");
            }
        }
        return Encode(bitmap, cut);
    }

    public static byte[] EncodeReceipt(Bitmap receipt, int widthMm, bool cut)
    {
        int width = widthMm == 58 ? 384 : 576;
        using var paper = new Bitmap(width, receipt.Height + 32, PixelFormat.Format24bppRgb);
        using (var graphics = Graphics.FromImage(paper))
        {
            graphics.Clear(Color.White);
            graphics.DrawImageUnscaled(receipt, (width - receipt.Width) / 2, 16);
        }
        return Encode(paper, cut);
    }

    private static byte[] Encode(Bitmap bitmap, bool cut)
    {
        int width = bitmap.Width;
        int height = bitmap.Height;
        if (width % 8 != 0) throw new IOException("Invalid ESC/POS raster width.");
        using var output = new MemoryStream();
        output.Write(new byte[] { 27, 64 });
        int stride = width / 8;
        for (int offset = 0; offset < height; offset += 256)
        {
            int rows = Math.Min(256, height - offset);
            output.Write(new byte[] { 29, 118, 48, 0, (byte)stride, 0, (byte)rows, (byte)(rows >> 8) });
            for (int y = offset; y < offset + rows; y++)
                for (int x = 0; x < width; x += 8)
                {
                    byte data = 0;
                    for (int bit = 0; bit < 8; bit++)
                        if (bitmap.GetPixel(x + bit, y).R < 135) data |= (byte)(128 >> bit);
                    output.WriteByte(data);
                }
        }
        output.Write(new byte[] { 10, 10, 10 });
        if (cut) output.Write(new byte[] { 29, 86, 0 });
        return output.ToArray();
    }
}
