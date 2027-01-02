param (
    [string]$Version,
    [string[]]$FilePaths,
    [string]$FilePath,
    [string]$Repo = "kozhaki-vik/industrial-hub",
    [switch]$IsPreRelease,
    [string]$Body = "",
    [string]$BodyFile = "",
    [switch]$SkipSetupZip,
    [string]$Token = $env:GITHUB_TOKEN
)

if (-not $Version -or ($Version -notmatch '^\d+\.\d+\.\d+$')) {
    Write-Error "Invalid -Version '$Version'. Expected semantic version format X.Y.Z (e.g. 2.24.0 or 2.24.37)."
    exit 1
}

$isPatchPreRelease = $Version -match '^\d+\.\d+\.([1-9]\d*)$'
if ($isPatchPreRelease -and (-not $IsPreRelease)) {
    Write-Error "Versioning policy violation: version '$Version' has Z > 0 and is strictly a pre-release (test channel). Pass -IsPreRelease. Versions with Z > 0 can NEVER be published as stable releases on GitHub."
    exit 1
}
$effectivePreRelease = [bool]$IsPreRelease -or $isPatchPreRelease

# Consolidate file paths
$allFiles = @()
if ($FilePaths -and $FilePaths.Count -gt 0) {
    $allFiles += $FilePaths
}
if ($FilePath -and ($allFiles -notcontains $FilePath)) {
    $allFiles += $FilePath
}

if ($allFiles.Count -eq 0) {
    Write-Error "No files specified for upload. Please specify -FilePath or -FilePaths."
    exit 1
}

# If Token is not set via environment variable, attempt to load from local or repo root .env
if (-not $Token) {
    $envCandidates = @(
        (Join-Path $PSScriptRoot ".env"),
        (Join-Path (Split-Path -Parent $PSScriptRoot) ".env")
    )
    foreach ($envFile in $envCandidates) {
        if (Test-Path $envFile) {
            Get-Content $envFile | ForEach-Object {
                $line = $_.Trim()
                if ($line -and -not $line.StartsWith("#") -and $line -match "^GITHUB_TOKEN\s*=\s*(.*)$") {
                    $Token = $matches[1].Trim().Trim('"').Trim("'")
                }
            }
            if ($Token) { break }
        }
    }
}

if (-not $Token) {
    Write-Error "GITHUB_TOKEN is not set. Please set GITHUB_TOKEN in your .env file or environment variable."
    exit 1
}

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$tagName = "v$Version"
$releaseName = "Industrial Hub $tagName"

if ($BodyFile -and (Test-Path $BodyFile)) {
    $releaseBody = [System.IO.File]::ReadAllText((Resolve-Path $BodyFile).Path, [System.Text.Encoding]::UTF8)
} else {
    $releaseBody = $Body
}

$headers = @{
    "Authorization" = "Bearer $Token"
    "Accept" = "application/vnd.github.v3+json"
    "User-Agent" = "Industrial-Hub-Release-Script"
}

# 1. Sign all files with our certificate if needed (discover signtool dynamically and fail closed)
$signtool = $null
$winCodeSignBase = Join-Path $env:LOCALAPPDATA "electron-builder\Cache\winCodeSign"
if (Test-Path -LiteralPath $winCodeSignBase) {
    $signtool = Get-ChildItem -Path $winCodeSignBase -Recurse -Filter "signtool.exe" -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match 'x64\\signtool\.exe$' } |
        Sort-Object FullName -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $signtool) {
    $sdkBase = "C:\Program Files (x86)\Windows Kits\10\bin"
    if (Test-Path -LiteralPath $sdkBase) {
        $signtool = Get-ChildItem -Path $sdkBase -Recurse -Filter "signtool.exe" -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -match 'x64\\signtool\.exe$' } |
            Sort-Object FullName -Descending |
            Select-Object -First 1 -ExpandProperty FullName
    }
}
$expectedThumbprint = "F275C9D48A3325871DB04B0FDFB5701BE34802B7"
$allowedSigStatuses = @("Valid", "UnknownError", "UntrustedRoot")

foreach ($f in $allFiles) {
    if (-not (Test-Path $f)) {
        Write-Error "File not found: $f"
        exit 1
    }
    if ($f -match '\.(exe|dll|sys)$') {
        $sigObj = Get-AuthenticodeSignature -LiteralPath $f
        $sigThumb = if ($sigObj.SignerCertificate) { $sigObj.SignerCertificate.Thumbprint } else { $null }
        $sigOk = ($sigThumb -eq $expectedThumbprint) -and ($allowedSigStatuses -contains [string]$sigObj.Status)
        if (-not $sigOk) {
            if ($sigThumb -eq $expectedThumbprint -and [string]$sigObj.Status -eq "HashMismatch") {
                Write-Error "Corrupted file detected (HashMismatch): $f"
                exit 1
            }
            Write-Host "Signing $f with Industrial Studio certificate..."
            if (-not $signtool -or -not (Test-Path -LiteralPath $signtool)) {
                Write-Error "signtool.exe not found; refusing to upload unsigned binary: $f"
                exit 1
            }
            & $signtool sign /sha1 $expectedThumbprint /fd sha256 /tr http://timestamp.digicert.com /td sha256 (Resolve-Path $f).Path
            if ($LASTEXITCODE -ne 0) {
                Write-Error "Code signing failed for $f"
                exit 1
            }
            $recheck = Get-AuthenticodeSignature -LiteralPath $f
            $recheckThumb = if ($recheck.SignerCertificate) { $recheck.SignerCertificate.Thumbprint } else { $null }
            if (($recheckThumb -ne $expectedThumbprint) -or (-not ($allowedSigStatuses -contains [string]$recheck.Status))) {
                Write-Error "Post-sign verification failed for $f (status=$($recheck.Status), thumb=$recheckThumb)"
                exit 1
            }
        } else {
            Write-Host "File $f is already signed with valid certificate (status=$($sigObj.Status))."
        }
    }
}

# 1c. Generate SHA256SUMS.txt covering all release artifacts
$exeForSums = $allFiles | Where-Object { $_ -match '\.(exe|zip)$' }
if ($exeForSums.Count -gt 0) {
    $sumsDir = Split-Path -Parent (Resolve-Path ($exeForSums | Select-Object -First 1)).Path
    $sumsPath = Join-Path $sumsDir "SHA256SUMS.txt"
    $sumLines = foreach ($sf in $exeForSums) {
        $resolvedSf = (Resolve-Path $sf).Path
        $hashHex = (Get-FileHash -LiteralPath $resolvedSf -Algorithm SHA256).Hash.ToLower()
        $assetDotName = ([System.IO.Path]::GetFileName($resolvedSf)) -replace ' ', '.'
        "$hashHex  $assetDotName"
    }
    [System.IO.File]::WriteAllLines($sumsPath, $sumLines, [System.Text.UTF8Encoding]::new($false))
    $allFiles += $sumsPath
    Write-Host "Generated SHA256SUMS.txt ($($sumLines.Count) entries)."
}

# 1b. For stable releases ONLY (X.Y.0, not prerelease), package signed Setup.exe into an unencrypted .zip
# Keeps both .exe assets intact so SmartPatcher portable auto-updates continue working without changes.
if ((-not $effectivePreRelease) -and (-not $SkipSetupZip)) {
    $setupExe = $allFiles | Where-Object { $_ -match 'Setup.*\.exe$' } | Select-Object -First 1
    $alreadyHasZip = [bool]($allFiles | Where-Object { $_ -match '\.zip$' })
    if ($setupExe -and (-not $alreadyHasZip)) {
        $resolvedSetup = (Resolve-Path $setupExe).Path
        $zipName = "Industrial.Hub.Setup.$Version.zip"
        $zipPath = Join-Path (Split-Path -Parent $resolvedSetup) $zipName
        if (Test-Path -LiteralPath $zipPath) {
            Remove-Item -LiteralPath $zipPath -Force
        }
        Write-Host "Packaging stable installer $setupExe -> $zipName (no password)..."
        Add-Type -AssemblyName System.IO.Compression
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zipArchive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
        try {
            $entryName = [System.IO.Path]::GetFileName($resolvedSetup)
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zipArchive,
                $resolvedSetup,
                $entryName,
                [System.IO.Compression.CompressionLevel]::Optimal
            ) | Out-Null
        } finally {
            $zipArchive.Dispose()
        }
        $allFiles += $zipPath
        Write-Host "Created stable ZIP package: $zipPath"
    }
} else {
    Write-Host "Skipping Setup ZIP packaging (prerelease=$effectivePreRelease, skipSetupZip=$SkipSetupZip)."
}

# 2. Check if release already exists on $Repo (including drafts)
Write-Host "Checking for existing release $tagName on $Repo..."
$existingRelease = $null
try {
    $existingRelease = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/tags/$tagName" -Method Get -Headers $headers -ErrorAction Stop
    Write-Host "Found existing release ID: $($existingRelease.id)"
} catch {
    $statusCode = $null
    try { $statusCode = [int]$_.Exception.Response.StatusCode } catch {}
    if ($statusCode -and $statusCode -ne 404) {
        Write-Error "Failed to query GitHub release $tagName (HTTP $statusCode): $_"
        exit 1
    }
    # Check drafts as well
    try {
        $allRels = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases?per_page=30" -Method Get -Headers $headers -ErrorAction Stop
        $existingRelease = $allRels | Where-Object { $_.tag_name -eq $tagName } | Select-Object -First 1
    } catch {}
}

$releaseId = $null
$uploadBaseUrl = $null

if ($existingRelease) {
    $releaseId = $existingRelease.id
    $uploadBaseUrl = $existingRelease.upload_url.Split('{')[0]
} else {
    Write-Host "Creating DRAFT release $tagName on $Repo (will publish after all uploads succeed)..."
    $createPayload = @{
        tag_name = $tagName
        target_commitish = "main"
        name = $releaseName
        body = $releaseBody
        draft = $true
        prerelease = [bool]$effectivePreRelease
    } | ConvertTo-Json

    $utf8Body = [System.Text.Encoding]::UTF8.GetBytes($createPayload)
    $createResponse = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases" -Method Post -Headers $headers -Body $utf8Body -ContentType "application/json; charset=utf-8"
    $releaseId = $createResponse.id
    $uploadBaseUrl = $createResponse.upload_url.Split('{')[0]
}

# 3. For each file, check if asset already exists in release and delete it before uploading
$currentAssets = @()
try {
    $currentAssets = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/$releaseId/assets" -Method Get -Headers $headers -ErrorAction SilentlyContinue
} catch {}

foreach ($f in $allFiles) {
    $fileName = [System.IO.Path]::GetFileName($f)
    $dotFileName = $fileName -replace ' ', '.'
    $matchAsset = $currentAssets | Where-Object { $_.name -eq $fileName -or $_.name -eq $dotFileName }
    if ($matchAsset) {
        foreach ($oldAsset in @($matchAsset)) {
            Write-Host "Asset $($oldAsset.name) already exists in release. Deleting old asset (ID $($oldAsset.id))..."
            Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/assets/$($oldAsset.id)" -Method Delete -Headers $headers
            Start-Sleep -Seconds 1
        }
    }

    $encodedFileName = [uri]::EscapeDataString($fileName)
    $uploadUrl = "$uploadBaseUrl`?name=$encodedFileName"
    Write-Host "Uploading asset $fileName to $Repo (this may take a minute)..."

    $uploadHeaders = @{
        "Authorization" = "Bearer $Token"
        "Accept" = "application/vnd.github.v3+json"
        "User-Agent" = "Industrial-Hub-Release-Script"
    }

    try {
        Invoke-RestMethod -Uri $uploadUrl -Method Post -Headers $uploadHeaders -InFile (Resolve-Path $f).Path -ContentType "application/octet-stream" -ErrorAction Stop
        Write-Host "Uploaded $fileName successfully!"
    } catch {
        Write-Error "Upload failed for $fileName`: $_"
        exit 1
    }
}

# 4. Publish release (draft=false) only after ALL assets uploaded cleanly
$effectivePreRelease = [bool]$IsPreRelease -or ($Version -match '^\d+\.\d+\.([1-9]\d*)$')
$patchPayload = @{
    name = $releaseName
    draft = $false
    prerelease = [bool]$effectivePreRelease
}
if ($releaseBody) {
    $patchPayload["body"] = $releaseBody
}
$patchJson = $patchPayload | ConvertTo-Json
$utf8Patch = [System.Text.Encoding]::UTF8.GetBytes($patchJson)
Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/$releaseId" -Method Patch -Headers $headers -Body $utf8Patch -ContentType "application/json; charset=utf-8" | Out-Null

Write-Host "Release $tagName on $Repo successfully updated and published!"
