#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Installs Rust (rustup) and Visual Studio 2022 C++ Build Tools on a Windows
    GitLab Runner host and exposes CARGO_HOME / RUSTUP_HOME / PATH system-wide
    so the gitlab-runner service (LocalSystem) can build Tauri .msi installers.
#>

$ErrorActionPreference = "Stop"

Write-Host "==> Checking Rust (rustup / cargo)..." -ForegroundColor Cyan
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
if (-not (Test-Path (Join-Path $cargoBin "cargo.exe"))) {
    Write-Host "Installing Rustlang.Rustup via winget..."
    winget install --id Rustlang.Rustup -e --accept-package-agreements --accept-source-agreements
}

if (Test-Path $cargoBin) {
    $env:Path = "$cargoBin;$env:Path"
}

Write-Host "==> Ensuring stable MSVC Rust toolchain is installed..." -ForegroundColor Cyan
& (Join-Path $cargoBin "rustup.exe") default stable-x86_64-pc-windows-msvc
& (Join-Path $cargoBin "cargo.exe") --version
& (Join-Path $cargoBin "rustc.exe") --version

Write-Host "==> Checking Visual Studio 2022 C++ Build Tools..." -ForegroundColor Cyan
$vsWhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasVcTools = $false
if (Test-Path $vsWhere) {
    $vcInstall = & $vsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($vcInstall) {
        $hasVcTools = $true
        Write-Host "Found C++ Build Tools at: $vcInstall"
    }
}

if (-not $hasVcTools) {
    Write-Host "Installing Visual Studio 2022 C++ Build Tools via winget (this may take a few minutes)..."
    winget install --id Microsoft.VisualStudio.2022.BuildTools -e `
        --accept-package-agreements --accept-source-agreements `
        --override "--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
}

Write-Host "==> Exposing CARGO_HOME, RUSTUP_HOME, and PATH at Machine scope..." -ForegroundColor Cyan
$cargoHome  = Join-Path $env:USERPROFILE ".cargo"
$rustupHome = Join-Path $env:USERPROFILE ".rustup"

[Environment]::SetEnvironmentVariable("CARGO_HOME",  $cargoHome,  "Machine")
[Environment]::SetEnvironmentVariable("RUSTUP_HOME", $rustupHome, "Machine")

$machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
if ($machinePath -notlike "*$cargoBin*") {
    [Environment]::SetEnvironmentVariable("Path", "$machinePath;$cargoBin", "Machine")
}

Write-Host "==> Restarting gitlab-runner service (if installed)..." -ForegroundColor Cyan
$runnerService = Get-Service -Name "gitlab-runner" -ErrorAction SilentlyContinue
if ($runnerService) {
    Restart-Service -Name "gitlab-runner"
    Write-Host "gitlab-runner restarted." -ForegroundColor Green
} else {
    Write-Host "gitlab-runner service not found (skipped restart)." -ForegroundColor Yellow
}

Write-Host "`nDone! Retry the package-msi job in GitLab." -ForegroundColor Green
