$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../public-frontend-environment.ps1')
$saved = @{}
foreach ($item in Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' -or $_.Name -eq 'HELIX_DEPLOY_BUILD' }) { $saved[$item.Name] = $item.Value }
try {
    foreach ($flag in @('true', 'false')) {
        $env:VITE_SHOULD_NOT_BE_SHIPPED = 'synthetic-private-value'
        $env:VITE_ENABLE_VI_UI = 'inherited-value'
        Set-HelixPublicFrontendEnvironment -GoogleClientId 'synthetic.apps.googleusercontent.com' -EnableVietnameseUi $flag
        if ($env:VITE_ENABLE_VI_UI -cne $flag) { throw 'The explicit UI flag did not survive the environment allowlist.' }
        if ($env:VITE_SHOULD_NOT_BE_SHIPPED) { throw 'An inherited build variable was admitted.' }
        if ($env:HELIX_DEPLOY_BUILD -ne '1') { throw 'Local dotenv files were not disabled.' }
        if ($env:VITE_GOOGLE_CLIENT_ID -ne 'synthetic.apps.googleusercontent.com') { throw 'The public OAuth ID was lost.' }
    }
    Set-HelixPublicFrontendEnvironment
    if ($env:VITE_ENABLE_VI_UI -ne 'false') { throw 'Vietnamese must remain an explicit production opt-in.' }
    $rejected = $false
    try { Set-HelixPublicFrontendEnvironment -EnableVietnameseUi 'invalid' } catch { $rejected = $true }
    if (-not $rejected) { throw 'Invalid flag values were accepted.' }
    Write-Host 'Public frontend environment: on/off/default/invalid checks passed.'
}
finally {
    foreach ($item in Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' -or $_.Name -eq 'HELIX_DEPLOY_BUILD' }) { [Environment]::SetEnvironmentVariable($item.Name, $null, 'Process') }
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process') }
}
