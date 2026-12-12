param(
    [uri]$PosUrl,
    [ValidateNotNullOrEmpty()]
    [string]$PrinterName,
    [switch]$ChoosePrinter
)

$ErrorActionPreference = 'Stop'

$settingsFolder = Join-Path $env:LOCALAPPDATA 'TT-POS'
$savedUrlPath = Join-Path $settingsFolder 'print-terminal-url.txt'
$savedPrinterPath = Join-Path $settingsFolder 'printer-name.txt'
$promptForUrl = !$PosUrl -and !(Test-Path -LiteralPath $savedUrlPath)
if ($promptForUrl) {
    $PosUrl = Read-Host 'Enter the staff POS website address'
} elseif (!$PosUrl) {
    $PosUrl = Get-Content -LiteralPath $savedUrlPath -Raw
}

if (!$PosUrl -or !$PosUrl.IsAbsoluteUri -or $PosUrl.Scheme -notin @('http', 'https')) {
    throw 'PosUrl must be an absolute HTTP or HTTPS address.'
}

$terminalUrl = [System.UriBuilder]::new($PosUrl)
Add-Type -AssemblyName System.Drawing
$defaultPrinter = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName
$installedPrinters = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
if (!$installedPrinters.Count) {
    throw 'Windows has no installed printers. Connect the printer and install its driver first.'
}
if ($PSBoundParameters.ContainsKey('PrinterName') -and !$ChoosePrinter -and $PrinterName -notin $installedPrinters) {
    throw "Printer '$PrinterName' is not installed in Windows."
}
if (!$PrinterName -and !$ChoosePrinter -and (Test-Path -LiteralPath $savedPrinterPath)) {
    $PrinterName = Get-Content -LiteralPath $savedPrinterPath -Raw
}
if (!$PrinterName -and !$ChoosePrinter -and $defaultPrinter -eq 'POS-80C') {
    $PrinterName = $defaultPrinter
}
if ($ChoosePrinter -or $PrinterName -notin $installedPrinters) {
    for ($index = 0; $index -lt $installedPrinters.Count; $index++) {
        Write-Host ('{0}. {1}' -f ($index + 1), $installedPrinters[$index])
    }
    $selection = 0
    do {
        $valid = [int]::TryParse((Read-Host 'Select the printer number'), [ref]$selection)
    } until ($valid -and $selection -ge 1 -and $selection -le $installedPrinters.Count)
    $PrinterName = $installedPrinters[$selection - 1]
}
if ($defaultPrinter -ne $PrinterName) {
    $confirm = Read-Host "Set '$PrinterName' as the Windows default printer for this user? [y/N]"
    if ($confirm -notin @('y', 'yes')) {
        throw 'The TT-POS kiosk needs the selected printer to be the Windows default.'
    }
    $network = New-Object -ComObject WScript.Network
    $network.SetDefaultPrinter($PrinterName)
    if ((New-Object System.Drawing.Printing.PrinterSettings).PrinterName -ne $PrinterName) {
        throw "Windows could not set '$PrinterName' as the default printer."
    }
}
# Use the spelling Windows reports for the selected printer.
$PrinterName = $installedPrinters | Where-Object { $_ -eq $PrinterName } | Select-Object -First 1
$printerParameter = 'pos-print-printer=' + [uri]::EscapeDataString($PrinterName)
$terminalUrl.Query = @($terminalUrl.Query.TrimStart('?'), 'pos-print-terminal=1', $printerParameter).Where({ $_ }) -join '&'

$chromePath = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (!$chromePath) {
    throw 'Google Chrome was not found.'
}

# Keep silent printing and its saved settings in a dedicated POS browser profile.
$profilePath = Join-Path $settingsFolder 'ChromePrint'
$null = New-Item -ItemType Directory -Path $settingsFolder -Force
Set-Content -LiteralPath $savedUrlPath -Value $PosUrl.AbsoluteUri -NoNewline -Encoding UTF8
Set-Content -LiteralPath $savedPrinterPath -Value $PrinterName -NoNewline -Encoding UTF8
Start-Process -FilePath $chromePath -ArgumentList @(
    ('--user-data-dir="{0}"' -f $profilePath)
    '--kiosk-printing'
    '--use-system-default-printer'
    '--no-first-run'
    ('--app="{0}"' -f $terminalUrl.Uri.AbsoluteUri)
)
