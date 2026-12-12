param([string]$Compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe")
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $Compiler -PathType Leaf)) { throw 'Install Inno Setup 6 on the build PC or pass the ISCC.exe path.' }
$compilerPath = (Resolve-Path -LiteralPath $Compiler).Path

Push-Location -LiteralPath $PSScriptRoot
try {
    dotnet publish TtPos.PrintAgent.csproj -c Release -r win-x64 --self-contained true -o release
    if ($LASTEXITCODE -ne 0) { throw 'Print Agent publish failed.' }

    $installerBuild = Start-Process -FilePath $compilerPath -ArgumentList '/Qp', 'installer.iss' `
        -WindowStyle Hidden -Wait -PassThru
    if ($installerBuild.ExitCode -ne 0) { throw "Windows installer build failed (exit code $($installerBuild.ExitCode))." }

    $downloads = Join-Path (Split-Path -Parent $PSScriptRoot) 'public/downloads'
    $null = New-Item -ItemType Directory -Force -Path $downloads
    Copy-Item -LiteralPath 'release-installer/TtPosPrintAgentSetup.exe' -Destination $downloads -Force
} finally {
    Pop-Location
}
