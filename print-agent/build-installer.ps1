param([string]$Compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe")
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (!(Test-Path -LiteralPath $Compiler -PathType Leaf)) { throw 'Install Inno Setup 6 on the build PC or pass the ISCC.exe path.' }
dotnet publish TtPos.PrintAgent.csproj -c Release -r win-x64 --self-contained true -o release
if ($LASTEXITCODE -ne 0) { throw 'Print Agent publish failed.' }
& $Compiler /Qp installer.iss
if ($LASTEXITCODE -ne 0) { throw 'Windows installer build failed.' }
$downloads = Join-Path (Split-Path -Parent $PSScriptRoot) 'public/downloads'
$null = New-Item -ItemType Directory -Force -Path $downloads
Copy-Item -LiteralPath 'release-installer/TtPosPrintAgentSetup.exe' -Destination $downloads -Force
