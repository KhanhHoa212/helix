<#
.SYNOPSIS
    Provisions an Azure App Service for Containers (Linux) for services/pronunciation-service,
    connects it to an existing Azure Container Registry (ACR), and optionally builds the initial
    image remotely via `az acr build` and links the main `Helix` App Service.

.EXAMPLE
    ./scripts/provision-pronunciation-azure.ps1 `
        -ResourceGroup "rg-helix" `
        -AcrName "myhelixacr" `
        -WebAppName "helix-pronunciation-api" `
        -BuildInitialImage `
        -LinkMainHelixApp
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ResourceGroup,

    [Parameter(Mandatory = $true)]
    [string]$AcrName,

    [Parameter(Mandatory = $true)]
    [string]$WebAppName,

    [string]$AppServicePlanName,

    [string]$PlanSku = 'B2',

    [string]$Location,

    [string]$ImageRepository = 'helix-pronunciation-service',

    [string]$ImageTag = 'latest',

    [string]$MainHelixAppName = 'Helix',

    [string]$MainHelixResourceGroup,

    [string]$GitHubOidcObjectOrAppId,

    [string]$GeminiApiKey,

    # Shared secret: INTERNAL_API_KEY on the service, PronunciationService__ApiKey on the main app
    # (only with -LinkMainHelixApp; otherwise set it there by hand first, see docs/deployment).
    [string]$InternalApiKey,

    [switch]$BuildInitialImage,

    [switch]$LinkMainHelixApp
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$serviceDir = Join-Path $repoRoot 'services/pronunciation-service'

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    throw 'Azure CLI (az) is not installed. Install it from https://aka.ms/installazurecliwindows and run `az login`.'
}

if ($AcrName -match '\.') {
    throw 'Pass only the ACR name (e.g. myhelixacr), without .azurecr.io.'
}

if ($PlanSku -in @('F1', 'D1', 'B1')) {
    Write-Warning "SKU '$PlanSku' has <= 1.75 GB RAM. Wav2Vec2 + PyTorch normally needs >= 2.5 GB RAM; B2 (3.5 GB) or P1v3 is recommended."
}

function Invoke-Az {
    param([string[]]$Arguments)
    $result = & az @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed: az $($Arguments -join ' ')"
    }
    return $result
}

Write-Host '1. Verifying Azure login and existing Container Registry...'
$account = (Invoke-Az -Arguments @('account', 'show', '-o', 'json')) | ConvertFrom-Json
Write-Host "   Subscription: $($account.name) ($($account.id))"

$acrJson = (Invoke-Az -Arguments @('acr', 'show', '--name', $AcrName, '--resource-group', $ResourceGroup, '-o', 'json')) | ConvertFrom-Json
$acrId = $acrJson.id
$acrLoginServer = $acrJson.loginServer
if ([string]::IsNullOrWhiteSpace($Location)) {
    $Location = $acrJson.location
}
Write-Host "   ACR: $acrLoginServer (Location: $Location)"

if ($BuildInitialImage) {
    Write-Host '2. Building and pushing initial container image on ACR (no local Docker required)...'
    Invoke-Az -Arguments @(
        'acr', 'build',
        '--registry', $AcrName,
        '--image', "${ImageRepository}:${ImageTag}",
        $serviceDir
    ) | Out-Null
} else {
    Write-Host '2. Skipping remote ACR build (pass -BuildInitialImage or run GitHub Actions to push the first image).'
}

if ([string]::IsNullOrWhiteSpace($AppServicePlanName)) {
    $AppServicePlanName = "asp-$WebAppName"
}

Write-Host "3. Ensuring Linux App Service Plan '$AppServicePlanName' (SKU: $PlanSku)..."
$existingPlan = & az appservice plan show --name $AppServicePlanName --resource-group $ResourceGroup -o json 2>$null
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($existingPlan)) {
    Invoke-Az -Arguments @(
        'appservice', 'plan', 'create',
        '--name', $AppServicePlanName,
        '--resource-group', $ResourceGroup,
        '--location', $Location,
        '--is-linux',
        '--sku', $PlanSku,
        '-o', 'none'
    ) | Out-Null
} else {
    $planObj = $existingPlan | ConvertFrom-Json
    if (-not $planObj.reserved) {
        throw "Existing App Service Plan '$AppServicePlanName' is Windows. A Linux plan (--is-linux) is required for Linux containers."
    }
    Write-Host "   Reusing existing Linux plan '$AppServicePlanName' (SKU: $($planObj.sku.name))."
}

$fullImageName = "${acrLoginServer}/${ImageRepository}:${ImageTag}"
Write-Host "4. Ensuring Web App for Containers '$WebAppName'..."
$existingApp = & az webapp show --name $WebAppName --resource-group $ResourceGroup -o json 2>$null
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($existingApp)) {
    Invoke-Az -Arguments @(
        'webapp', 'create',
        '--name', $WebAppName,
        '--resource-group', $ResourceGroup,
        '--plan', $AppServicePlanName,
        '--container-image-name', $fullImageName,
        '-o', 'none'
    ) | Out-Null
} else {
    Write-Host "   Web App '$WebAppName' already exists; updating container configuration..."
}

Write-Host '5. Enabling Managed Identity and granting AcrPull on ACR...'
$principalId = (Invoke-Az -Arguments @(
    'webapp', 'identity', 'assign',
    '--name', $WebAppName,
    '--resource-group', $ResourceGroup,
    '--query', 'principalId',
    '-o', 'tsv'
)).Trim()

$existingPullRole = & az role assignment list --assignee $principalId --scope $acrId --role 'AcrPull' --query '[0].id' -o tsv 2>$null
if ([string]::IsNullOrWhiteSpace($existingPullRole)) {
    Invoke-Az -Arguments @(
        'role', 'assignment', 'create',
        '--assignee-object-id', $principalId,
        '--assignee-principal-type', 'ServicePrincipal',
        '--role', 'AcrPull',
        '--scope', $acrId,
        '-o', 'none'
    ) | Out-Null
}

Invoke-Az -Arguments @(
    'webapp', 'config', 'set',
    '--name', $WebAppName,
    '--resource-group', $ResourceGroup,
    '--always-on', 'true',
    '--generic-configurations', '{"acrUseManagedIdentityCreds": true, "healthCheckPath": "/health"}',
    '-o', 'none'
) | Out-Null

Invoke-Az -Arguments @(
    'webapp', 'config', 'container', 'set',
    '--name', $WebAppName,
    '--resource-group', $ResourceGroup,
    '--container-image-name', $fullImageName,
    '--container-registry-url', "https://$acrLoginServer",
    '-o', 'none'
) | Out-Null

Write-Host '6. Configuring App Settings...'
$appSettings = @(
    'WEBSITES_PORT=5051',
    'PORT=5051',
    'WEBSITES_CONTAINER_START_TIME_LIMIT=600',
    'GOP_SIGMOID_THETA=-1.5',
    'GOP_SIGMOID_K=1.2'
)
if (-not [string]::IsNullOrWhiteSpace($GeminiApiKey)) {
    $appSettings += "GEMINI_API_KEY=$GeminiApiKey"
}
if (-not [string]::IsNullOrWhiteSpace($InternalApiKey)) {
    $appSettings += "INTERNAL_API_KEY=$InternalApiKey"
}

Invoke-Az -Arguments (@(
    'webapp', 'config', 'appsettings', 'set',
    '--name', $WebAppName,
    '--resource-group', $ResourceGroup,
    '--settings'
) + $appSettings + @('-o', 'none')) | Out-Null

if (-not [string]::IsNullOrWhiteSpace($GitHubOidcObjectOrAppId)) {
    Write-Host "7. Granting GitHub OIDC identity '$GitHubOidcObjectOrAppId' AcrPush and Website Contributor..."
    $webAppId = (Invoke-Az -Arguments @('webapp', 'show', '--name', $WebAppName, '--resource-group', $ResourceGroup, '--query', 'id', '-o', 'tsv')).Trim()
    Invoke-Az -Arguments @('role', 'assignment', 'create', '--assignee', $GitHubOidcObjectOrAppId, '--role', 'AcrPush', '--scope', $acrId, '-o', 'none') | Out-Null
    Invoke-Az -Arguments @('role', 'assignment', 'create', '--assignee', $GitHubOidcObjectOrAppId, '--role', 'Website Contributor', '--scope', $webAppId, '-o', 'none') | Out-Null
}

$defaultHostName = (Invoke-Az -Arguments @(
    'webapp', 'show',
    '--name', $WebAppName,
    '--resource-group', $ResourceGroup,
    '--query', 'defaultHostName',
    '-o', 'tsv'
)).Trim()
$pronunciationBaseUrl = "https://$defaultHostName"

if ($LinkMainHelixApp) {
    $targetRg = if ([string]::IsNullOrWhiteSpace($MainHelixResourceGroup)) { $ResourceGroup } else { $MainHelixResourceGroup }
    Write-Host "8. Linking main App Service '$MainHelixAppName' (RG: $targetRg) to $pronunciationBaseUrl..."
    $mainSettings = @(
        'PronunciationService__Enabled=true',
        "PronunciationService__BaseUrl=$pronunciationBaseUrl",
        'PronunciationService__TimeoutSeconds=60'
    )
    if (-not [string]::IsNullOrWhiteSpace($InternalApiKey)) {
        $mainSettings += "PronunciationService__ApiKey=$InternalApiKey"
    }
    Invoke-Az -Arguments (@(
        'webapp', 'config', 'appsettings', 'set',
        '--name', $MainHelixAppName,
        '--resource-group', $targetRg,
        '--settings'
    ) + $mainSettings + @('-o', 'none')) | Out-Null
}

Write-Host ''
Write-Host '================================================================'
Write-Host 'Pronunciation Service Azure App Service provisioned!'
Write-Host "  URL            : $pronunciationBaseUrl"
Write-Host "  Health check   : $pronunciationBaseUrl/health"
Write-Host "  Container image: $fullImageName"
Write-Host ''
Write-Host 'Set these GitHub Repository Variables (Settings -> Secrets and variables -> Actions -> Variables):'
Write-Host "  AZURE_ACR_NAME                     = $AcrName"
Write-Host "  AZURE_PRONUNCIATION_WEBAPP_NAME    = $WebAppName"
Write-Host "  AZURE_PRONUNCIATION_APP_URL        = $pronunciationBaseUrl"
Write-Host '  AZURE_PRONUNCIATION_DEPLOY_ENABLED = true'
Write-Host ''
if (-not $LinkMainHelixApp) {
    Write-Host "And on your main '$MainHelixAppName' App Service Configuration, set:"
    Write-Host '  PronunciationService__Enabled        = true'
    Write-Host "  PronunciationService__BaseUrl        = $pronunciationBaseUrl"
    Write-Host '  PronunciationService__TimeoutSeconds = 60'
    if (-not [string]::IsNullOrWhiteSpace($InternalApiKey)) {
        Write-Host '  PronunciationService__ApiKey         = (the -InternalApiKey value)'
    }
}
Write-Host '================================================================'
