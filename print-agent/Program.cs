using System.Net;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Win32;

const string version = "1.0.2";
if (args.Contains("--self-test"))
{
    var testPath = Path.Combine(Path.GetTempPath(), "ttpos-print-" + Guid.NewGuid().ToString("N"));
    const string sample = "Phiếu thử\nCơm sườn × 2\nTổng cộng 60.000 đ";
    const string receipt = "Chi nhánh Quận 1\nHÓA ĐƠN THANH TOÁN\nQ1-001\nBàn 5\n----------------\n"
        + "Cơm sườn nướng mật ong phần đặc biệt kèm trứng ốp la × 2   60.000 đ\n"
        + "----------------\nTỔNG CỘNG 60.000 đ\nĐã xác nhận chuyển khoản";
    var paymentLayout = new PrintLayout(
    [
        new("center", ["Chi nhánh Quận 1"]),
        new("title", ["Hóa đơn thanh toán"]),
        new("price-header", ["Đơn giá", "SL", "Thành tiền"]),
        new("name", ["Cơm sườn nướng mật ong phần đặc biệt kèm trứng ốp la"]),
        new("note", ["Thêm phô mai (+15.000đ)"]),
        new("prices", ["60.000đ / kg", "1,25 kg", "75.000đ"]),
        new("amount", ["Phí dịch vụ", "3.750đ"]),
        new("total", ["Tổng cộng", "78.750đ"])
    ], null, 8);
    var prebillLayout = paymentLayout with
    {
        Rows = paymentLayout.Rows
            .Select(row => row.Style == "title" ? new PrintRow("title", ["Phiếu tạm tính"]) : row)
            .Append(new PrintRow("center", ["Nội dung chuyển khoản PV123X"])).ToArray()
    };
    var kitchenLayout = new PrintLayout(
    [
        new("center", ["CHI NHÁNH QUẬN 1"]),
        new("title", ["*** PHIẾU BẾP ***"]),
        new("table", ["Bàn 5"]),
        new("kitchen-header", ["TÊN MÓN", "SL"]),
        new("kitchen-item", ["Cơm sườn nướng mật ong phần đặc biệt kèm trứng ốp la", "×10"]),
        new("note", ["* Ghi chú: Ít cay"]),
        new("footer", ["Tổng số phần: 10 phần"])
    ], null, 7);
    using var qrFixture = new Bitmap(300, 300);
    var samples = new[] { ("CASH", paymentLayout, (Image?)null), ("PREBILL", prebillLayout, qrFixture),
        ("KITCHEN", kitchenLayout, null) };
    foreach (var (kind, layout, image) in samples)
    {
        foreach (int width in new[] { 58, 80 })
        {
            if (EscPosRaster.Build("", width, false, kind, layout, image).Length < 100)
                throw new InvalidOperationException($"Print layout test failed for {kind} on {width} mm paper.");
            var cssJob = new PrintJob(Guid.NewGuid().ToString(), kind, "WINDOWS", "Virtual",
                9100, width, 1, false, "", layout);
            using var rendered = await BrowserPrintLayout.Render(cssJob, image, CancellationToken.None);
            if (rendered.Height < 80 || EscPosRaster.EncodeReceipt(rendered, width, false).Length < 100)
                throw new InvalidOperationException($"CSS receipt test failed for {kind} on {width} mm paper.");
        }
    }
    var job = new PrintJob(Guid.NewGuid().ToString(), "TEST", "WINDOWS", "Virtual", 9100, 80, 1, false, sample);
    var simulation = new PrinterTransport(true, testPath);
    var result = await simulation.Execute(job, CancellationToken.None);
    var output = Path.Combine(testPath, "simulation", job.Id + ".txt");
    if (result.Status != "SIMULATED" || File.ReadAllText(output) != sample
        || PrinterTransport.TryPrivateAddress("8.8.8.8", out _)
        || !PrinterTransport.TryPrivateAddress("192.168.0.23", out _)
        || EscPosRaster.Build(sample, 80, false).Length < 100
        || EscPosRaster.Build(receipt, 58, false, "BANK").Length < 100
        || EscPosRaster.Build(receipt, 80, false, "BANK").Length < 100
        || Dpapi.Unprotect(Dpapi.Protect(sample)) != sample)
        throw new InvalidOperationException("Print Agent self-test failed.");
    File.Delete(output);
    Directory.Delete(Path.Combine(testPath, "simulation"));
    Directory.Delete(testPath);
    Console.WriteLine("Simulation, LAN validation, raster rendering and credential protection passed.");
    return;
}
var directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TT-POS",
    args.Contains("--simulate") ? "PrintAgentSimulation" : "PrintAgent");
Directory.CreateDirectory(directory);
var path = Path.Combine(directory, "agent.json");

if (args.Contains("--setup"))
{
    Console.Write("HTTPS URL for the T&T POS staff website: ");
    if (!Uri.TryCreate(Console.ReadLine()?.Trim(), UriKind.Absolute, out var site)
        || (site.Scheme != Uri.UriSchemeHttps && !(site.Scheme == Uri.UriSchemeHttp && site.IsLoopback))
        || site.UserInfo.Length != 0)
        throw new InvalidOperationException("Enter an HTTPS address, or loopback HTTP for local testing.");
    Console.Write("Device token (input hidden): ");
    var token = ReadToken();
    if (token.Length != 64 || !token.All(Uri.IsHexDigit))
        throw new InvalidOperationException("Invalid device token.");
    var configuration = new AgentSettings(
        new Uri(site.GetLeftPart(UriPartial.Authority) + "/api/v1/print-agent/"),
        Dpapi.Protect(token.ToLowerInvariant()), args.Contains("--simulate"));
    File.WriteAllText(path + ".tmp", JsonSerializer.Serialize(configuration));
    File.Move(path + ".tmp", path, overwrite: true);
    using var run = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
    bool autostart = args.Contains("--autostart");
    if (!autostart && !args.Contains("--simulate") && !Console.IsInputRedirected)
    {
        Console.Write("Start automatically after Windows sign-in? [y/N]: ");
        autostart = string.Equals(Console.ReadLine()?.Trim(), "y", StringComparison.OrdinalIgnoreCase);
    }
    if (autostart && !args.Contains("--simulate"))
        run.SetValue("TtPosPrintAgent", $"\"{Environment.ProcessPath}\" --background");
    else if (!args.Contains("--simulate"))
        run.DeleteValue("TtPosPrintAgent", throwOnMissingValue: false);
    Console.WriteLine("Device configuration saved.");
    if (args.Contains("--configure-only")) return;
}

if (!File.Exists(path))
{
    Console.WriteLine("Run with --setup to pair this PC first.");
    return;
}
string mutexName = args.Contains("--simulate") ? @"Local\TtPos.PrintAgentSimulation" : @"Local\TtPos.PrintAgent";
using var singleInstance = new Mutex(true, mutexName, out var acquired);
if (!acquired) return;
if (args.Contains("--background")) FreeConsole();
var settings = JsonSerializer.Deserialize<AgentSettings>(File.ReadAllText(path))!;
using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false })
    { BaseAddress = settings.Api, Timeout = TimeSpan.FromSeconds(25) };
http.DefaultRequestHeaders.Add("X-Print-Agent-Token", Dpapi.Unprotect(settings.ProtectedToken));
var transport = new PrinterTransport(settings.Simulated, directory);
using var stop = new CancellationTokenSource();
Console.CancelKeyPress += (_, eventArgs) => { eventArgs.Cancel = true; stop.Cancel(); };
var nextHeartbeat = DateTimeOffset.MinValue;
(string Id, PrintResult Result)? pendingResult = null;
while (!stop.IsCancellationRequested)
{
    try
    {
        if (pendingResult is { } pending)
        {
            using var receipt = await http.PostAsJsonAsync("result/" + pending.Id, pending.Result, stop.Token);
            if (receipt.StatusCode != HttpStatusCode.Conflict) receipt.EnsureSuccessStatusCode();
            pendingResult = null;
        }
        if (DateTimeOffset.UtcNow >= nextHeartbeat)
        {
            using var heartbeat = await http.PostAsJsonAsync("heartbeat",
                new { version, inventory = await transport.Inventory(stop.Token) }, stop.Token);
            heartbeat.EnsureSuccessStatusCode();
            nextHeartbeat = DateTimeOffset.UtcNow.AddSeconds(15);
        }
        using var response = await http.PostAsync("claim", null, stop.Token);
        response.EnsureSuccessStatusCode();
        if (response.StatusCode != HttpStatusCode.NoContent)
        {
            var job = await response.Content.ReadFromJsonAsync<PrintJob>(cancellationToken: stop.Token);
            if (job != null && Guid.TryParse(job.Id, out _))
                pendingResult = (job.Id, await transport.Execute(job, stop.Token));
            continue;
        }
    }
    catch (Exception failure) when (!stop.IsCancellationRequested)
    {
        Console.Error.WriteLine($"Print Agent: {failure.GetType().Name}");
    }
    try { await Task.Delay(TimeSpan.FromSeconds(3), stop.Token); }
    catch (OperationCanceledException) { break; }
}

static string ReadToken()
{
    var token = new System.Text.StringBuilder();
    if (Console.IsInputRedirected) return Console.ReadLine()?.Trim() ?? "";
    while (true)
    {
        var key = Console.ReadKey(intercept: true);
        if (key.Key == ConsoleKey.Enter) { Console.WriteLine(); return token.ToString().Trim(); }
        if (key.Key == ConsoleKey.Backspace && token.Length > 0) token.Length--;
        else if (!char.IsControl(key.KeyChar) && token.Length < 256) token.Append(key.KeyChar);
    }
}

[DllImport("kernel32.dll")]
static extern bool FreeConsole();

record AgentSettings(Uri Api, string ProtectedToken, bool Simulated);
record PrintJob(string Id, string Kind, string Transport, string Target, int Port, int WidthMm,
    int Copies, bool CutPaper, string Content, PrintLayout? Layout = null);
record PrintResult(string Status, string? Detail = null);
