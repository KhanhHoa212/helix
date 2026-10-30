# Builds one ready-to-run App Service ZIP. Never logs in, deploys, migrates or starts the API.
[CmdletBinding()]
param(
    [string]$GoogleClientId = $env:VITE_GOOGLE_CLIENT_ID,
    [ValidateSet('true', 'false')]
    [string]$EnableVietnameseUi = 'false',
    [ValidateSet('linux-x64', 'win-x64')]
    [string]$RuntimeIdentifier = 'linux-x64',
    [string]$OutputDirectory,
    [switch]$SkipChecks
)

$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent $PSScriptRoot
$buildPath = Join-Path ([System.IO.Path]::GetTempPath()) ('helix-deploy-' + [guid]::NewGuid().ToString('N'))
if ($OutputDirectory) {
    $buildPath = [System.IO.Path]::GetFullPath($OutputDirectory)
    $repoFullPath = [System.IO.Path]::GetFullPath($repoPath).TrimEnd([char[]]@('/', '\'))
    if ($buildPath.Equals($repoFullPath, [StringComparison]::OrdinalIgnoreCase) -or
        $buildPath.StartsWith($repoFullPath + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'OutputDirectory must be outside the repository.'
    }
}
if (Test-Path -LiteralPath $buildPath) { throw 'Output directory already exists. Use a new directory; existing files are never overwritten.' }
$publishPath = Join-Path $buildPath 'publish'
$frontendBuildPath = Join-Path $buildPath 'frontend'
$zipPath = Join-Path $buildPath 'helix.zip'
$originalLocation = Get-Location
$publicEnvironment = @{}
$environmentCaptured = $false
$originalDeployFlag = $env:HELIX_DEPLOY_BUILD
. (Join-Path $PSScriptRoot 'public-frontend-environment.ps1')

function Invoke-CheckedCommand {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed. Packaging stopped; nothing was deployed." }
}

try {
    foreach ($tool in @('node', 'npm', 'dotnet', 'git')) {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Required tool is missing: $tool" }
    }
    if ($GoogleClientId -and $GoogleClientId -notmatch '^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$') {
        throw 'GoogleClientId must be a Google OAuth client ID, not a client secret.'
    }

    # Capture public build variables for restoration; the helper sets an explicit allowlist.
    foreach ($item in Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' }) {
        $publicEnvironment[$item.Name] = $item.Value
    }
    $environmentCaptured = $true
    Set-HelixPublicFrontendEnvironment -GoogleClientId $GoogleClientId -EnableVietnameseUi $EnableVietnameseUi
    if (-not $GoogleClientId) { Write-Warning 'Google sign-in will be disabled in this build. Email/password sign-in remains available.' }

    # A running Windows Vite process locks native modules. Never npm ci the user's
    # checkout: snapshot only build inputs into a fresh temporary workspace.
    New-Item -ItemType Directory -Path $frontendBuildPath -Force | Out-Null
    $frontendSourcePath = Join-Path $repoPath 'frontend'
    foreach ($item in Get-ChildItem -LiteralPath $frontendSourcePath -Force) {
        if ($item.Name -like '.env*' -or $item.Name -in @('node_modules', 'dist', 'artifacts', 'coverage', 'test-results', '.tmp', '.git')) { continue }
        Copy-Item -LiteralPath $item.FullName -Destination $frontendBuildPath -Recurse
    }
    Set-Location $frontendBuildPath
    Invoke-CheckedCommand -Command 'npm' -Arguments @('ci')
    if (-not $SkipChecks) {
        Invoke-CheckedCommand -Command 'npm' -Arguments @('run', 'typecheck')
        Invoke-CheckedCommand -Command 'npm' -Arguments @('run', 'lint')
        Invoke-CheckedCommand -Command 'npm' -Arguments @('run', 'test:i18n')
        Invoke-CheckedCommand -Command 'npm' -Arguments @('run', 'test:security')
        Invoke-CheckedCommand -Command 'npm' -Arguments @('audit', '--omit=dev')
    }
    Invoke-CheckedCommand -Command 'npm' -Arguments @('run', 'build')

    Set-Location $repoPath
    if ($SkipChecks) { Write-Warning 'Checks were explicitly skipped. This package is NOT a test certification.' }
    else {
        Invoke-CheckedCommand -Command 'dotnet' -Arguments @('test', 'backend/tests/Helix.UnitTests/Helix.UnitTests.csproj', '-c', 'Release', '--verbosity', 'quiet')
    }
    Invoke-CheckedCommand -Command 'dotnet' -Arguments @('publish', 'backend/src/Helix.API/Helix.API.csproj', '-c', 'Release', '-r', $RuntimeIdentifier, '--self-contained', 'false', '-p:UseAppHost=false', '-o', $publishPath)
    $webRoot = Join-Path $publishPath 'wwwroot'
    New-Item -ItemType Directory -Path $webRoot -Force | Out-Null
    Copy-Item -Path (Join-Path $frontendBuildPath 'dist/*') -Destination $webRoot -Recurse -Force

    foreach ($required in @('Helix.API.dll', 'Helix.API.runtimeconfig.json', 'wwwroot/index.html')) {
        if (-not (Test-Path -LiteralPath (Join-Path $publishPath $required) -PathType Leaf)) {
            throw "Publish output is incomplete: $required"
        }
    }
    foreach ($file in Get-ChildItem -LiteralPath $publishPath -Recurse -Force -File) {
        if ($file.Name -match '^(\.env($|\.)|appsettings\.(Development|Local)\.json$)' -or
            $file.Extension -in @('.pfx', '.pem', '.key', '.publishsettings', '.cs', '.ps1')) {
            throw 'Publish output contains a forbidden local/source/credential file. No ZIP was created.'
        }
    }

    # Public build provenance, outside wwwroot. Never include environment values or credentials.
    $revision = (& git -C $repoPath rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0) { throw 'Cannot determine the source revision.' }
    $dirty = [bool](& git -C $repoPath status --porcelain)
    if ($dirty) { Write-Warning 'The package includes uncommitted changes. Commit/rebuild before a production release.' }
    @{
        revision = $revision
        includesUncommittedChanges = $dirty
        builtAtUtc = [DateTimeOffset]::UtcNow.ToString('O')
        runtimeIdentifier = $RuntimeIdentifier
        checksSkipped = [bool]$SkipChecks
        googleSignInEnabled = [bool]$GoogleClientId
        vietnameseUiEnabled = $EnableVietnameseUi -eq 'true'
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $publishPath 'deployment-manifest.json') -Encoding UTF8

    Compress-Archive -Path (Join-Path $publishPath '*') -DestinationPath $zipPath
    Write-Host "Package: $zipPath"
    Write-Host "SHA256: $((Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash)"
    Write-Host 'No Azure resources or database records were changed.'
}
finally {
    if ($environmentCaptured) {
        foreach ($item in Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' }) {
            [Environment]::SetEnvironmentVariable($item.Name, $null, 'Process')
        }
        foreach ($key in $publicEnvironment.Keys) { [Environment]::SetEnvironmentVariable($key, $publicEnvironment[$key], 'Process') }
        [Environment]::SetEnvironmentVariable('HELIX_DEPLOY_BUILD', $originalDeployFlag, 'Process')
    }
    Set-Location $originalLocation
}
