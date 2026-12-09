param(
    [uri]$PosUrl,
    [ValidateNotNullOrEmpty()]
    [string]$PrinterName = 'POS-80C'
)

$ErrorActionPreference = 'Stop'

$settingsFolder = Join-Path $env:LOCALAPPDATA 'TT-POS'
$savedUrlPath = Join-Path $settingsFolder 'print-terminal-url.txt'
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
$terminalUrl.Query = @($terminalUrl.Query.TrimStart('?'), 'pos-print-terminal=1').Where({ $_ }) -join '&'

Add-Type -AssemblyName System.Drawing
$defaultPrinter = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName
if ($defaultPrinter -ne $PrinterName) {
    throw "Windows default printer is '$defaultPrinter'. Set '$PrinterName' as the default printer and run this script again."
}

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
if ($promptForUrl) {
    $null = New-Item -ItemType Directory -Path $settingsFolder -Force
    Set-Content -LiteralPath $savedUrlPath -Value $PosUrl.GetLeftPart('Path') -NoNewline
}
Start-Process -FilePath $chromePath -ArgumentList @(
    ('--user-data-dir="{0}"' -f $profilePath)
    '--kiosk-printing'
    '--use-system-default-printer'
    '--no-first-run'
    ('--app="{0}"' -f $terminalUrl.Uri.AbsoluteUri)
)
