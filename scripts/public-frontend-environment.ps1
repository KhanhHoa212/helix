# Explicit public build inputs only. Never load developer .env files here.
function Set-HelixPublicFrontendEnvironment {
    [CmdletBinding()]
    param(
        [string]$GoogleClientId,
        [ValidateSet('true', 'false')]
        [string]$EnableVietnameseUi = 'false'
    )
    foreach ($item in Get-ChildItem Env: | Where-Object { $_.Name -like 'VITE_*' }) {
        [Environment]::SetEnvironmentVariable($item.Name, $null, 'Process')
    }
    $env:HELIX_DEPLOY_BUILD = '1'
    $env:VITE_GOOGLE_CLIENT_ID = $GoogleClientId
    $env:VITE_ENABLE_VI_UI = $EnableVietnameseUi.ToLowerInvariant()
}
