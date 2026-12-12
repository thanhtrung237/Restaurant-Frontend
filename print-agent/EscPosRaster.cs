using System.Drawing.Imaging;

internal static class EscPosRaster
{
    public static byte[] Build(string content, int widthMm, bool cut)
    {
        int width = widthMm == 58 ? 384 : 576;
        using var font = new Font("Arial", 22, GraphicsUnit.Pixel);
        using var measure = new Bitmap(1, 1);
        using var graphics = Graphics.FromImage(measure);
        var size = graphics.MeasureString(content, font, width - 24);
        int height = Math.Max(32, checked((int)Math.Ceiling(size.Height) + 28));
        if (height > 12000) throw new IOException("Receipt exceeds the raster limit.");
        using var bitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb);
        using (var canvas = Graphics.FromImage(bitmap))
        {
            canvas.Clear(Color.White);
            canvas.DrawString(content, font, Brushes.Black, new RectangleF(12, 12, width - 24, height - 12));
        }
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
