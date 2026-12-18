<#
.SYNOPSIS
    Non-destructive Windows diagnostic check for the Banlis local development toolchain.

.DESCRIPTION
    Reports installed versions, environment variables, and executable paths for:
      - Node.js (>= 22)
      - pnpm
      - git
      - gh (GitHub CLI)
      - java / JDK 17+ (and JAVA_HOME)
      - ANDROID_HOME / adb
      - supabase (Supabase CLI)
      - deno
      - docker

    This script is strictly read-only: it never installs software, modifies PATH,
    or alters repository files.

.PARAMETER Json
    Emit machine-readable JSON output instead of a formatted table.

.PARAMETER Strict
    Exit with code 1 if any checked tool or required version is missing/unready.
    By default, diagnostic mode exits 0 after reporting findings.
#>
[CmdletBinding()]
param(
    [switch]$Json,
    [switch]$Strict
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent (Split-Path -Parent $ScriptDir)

function Resolve-ToolCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [string[]]$FallbackPaths = @()
    )

    $cmd = Get-Command $Name -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) {
        return [pscustomobject]@{
            Found  = $true
            Path   = $cmd.Source
            OnPath = $true
        }
    }

    foreach ($candidate in $FallbackPaths) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return [pscustomobject]@{
                Found  = $true
                Path   = $candidate
                OnPath = $false
            }
        }
    }

    return [pscustomobject]@{
        Found  = $false
        Path   = $null
        OnPath = $false
    }
}

function Invoke-SafeVersionCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [string[]]$Arguments = @('--version'),
        [string]$WorkingDirectory = $null
    )

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $pushed = $false
    try {
        if ($WorkingDirectory -and (Test-Path -LiteralPath $WorkingDirectory -PathType Container)) {
            Push-Location $WorkingDirectory
            $pushed = $true
        }
        $output = & $Executable @Arguments 2>&1 | ForEach-Object { $_.ToString() }
        $exitCode = $LASTEXITCODE
        $lines = @($output | Where-Object { $_ -and $_.Trim() -ne '' })
        return [pscustomobject]@{
            ExitCode = $exitCode
            Output   = ($lines -join ' | ')
            Lines    = $lines
        }
    } catch {
        return [pscustomobject]@{
            ExitCode = 1
            Output   = $_.Exception.Message
            Lines    = @($_.Exception.Message)
        }
    } finally {
        if ($pushed) {
            Pop-Location
        }
        $ErrorActionPreference = $prevPref
    }
}

function Parse-JavaMajorVersion {
    param([string]$VersionText)
    if ($VersionText -match '"(\d+)(?:\.(\d+))?[^"]*"') {
        $first = [int]$Matches[1]
        $second = if ($Matches[2]) { [int]$Matches[2] } else { 0 }
        if ($first -eq 1 -and $second -gt 0) {
            return $second
        }
        return $first
    }
    if ($VersionText -match '\b(\d+)\.(\d+)\.') {
        $first = [int]$Matches[1]
        $second = [int]$Matches[2]
        if ($first -eq 1) { return $second }
        return $first
    }
    return $null
}

$results = New-Object System.Collections.Generic.List[object]

# 1. Node.js (>= 22)
$nodeCmd = Resolve-ToolCommand -Name 'node'
if ($nodeCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $nodeCmd.Path -Arguments @('-v')
    $rawVer = $ver.Output.Trim()
    $major = $null
    if ($rawVer -match '^v?(\d+)\.') { $major = [int]$Matches[1] }
    if ($null -ne $major -and $major -ge 22) {
        $status = 'OK'
        $notes = if ($major -eq 22) { 'Meets >=22 LTS target' } else { 'Meets >=22 (repo CI pins Node 22 LTS)' }
    } else {
        $status = 'WARN'
        $notes = 'Node >=22 is required'
    }
    $results.Add([pscustomobject]@{
        Tool    = 'node (>=22)'
        Status  = $status
        Version = $rawVer
        Path    = $nodeCmd.Path
        Notes   = $notes
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'node (>=22)'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Install Node.js 22 LTS'
    })
}

# 2. pnpm
$pnpmCmd = Resolve-ToolCommand -Name 'pnpm'
if ($pnpmCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $pnpmCmd.Path -Arguments @('-v')
    $expectedPnpm = $null
    $pkgJsonPath = Join-Path $RepoRoot 'package.json'
    if (Test-Path -LiteralPath $pkgJsonPath) {
        try {
            $pkg = Get-Content -LiteralPath $pkgJsonPath -Raw | ConvertFrom-Json
            if ($pkg.packageManager -match '^pnpm@(.+)$') {
                $expectedPnpm = $Matches[1]
            }
        } catch { }
    }
    $rawVer = $ver.Output.Trim()
    $notes = if ($expectedPnpm -and $rawVer -ne $expectedPnpm) {
        "Repo packageManager pins pnpm@$expectedPnpm"
    } elseif ($expectedPnpm) {
        "Matches packageManager pnpm@$expectedPnpm"
    } else {
        'Installed'
    }
    $status = if ($expectedPnpm -and $rawVer -ne $expectedPnpm) { 'WARN' } else { 'OK' }
    $results.Add([pscustomobject]@{
        Tool    = 'pnpm'
        Status  = $status
        Version = $rawVer
        Path    = $pnpmCmd.Path
        Notes   = $notes
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'pnpm'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Install pnpm 10.33.0 (or enable via corepack)'
    })
}

# 3. git
$gitCmd = Resolve-ToolCommand -Name 'git'
if ($gitCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $gitCmd.Path -Arguments @('--version')
    $results.Add([pscustomobject]@{
        Tool    = 'git'
        Status  = 'OK'
        Version = $ver.Output.Trim()
        Path    = $gitCmd.Path
        Notes   = 'Installed'
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'git'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Install Git for Windows'
    })
}

# 4. gh (GitHub CLI)
$ghCmd = Resolve-ToolCommand -Name 'gh' -FallbackPaths @([string](Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'), [string](Join-Path $env:LOCALAPPDATA 'Programs\GitHub CLI\gh.exe'))
if ($ghCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $ghCmd.Path -Arguments @('--version')
    $firstLine = if ($ver.Lines.Count -gt 0) { $ver.Lines[0] } else { $ver.Output }
    $notes = if ($ghCmd.OnPath) { 'Installed' } else { 'Found off-PATH' }
    $results.Add([pscustomobject]@{
        Tool    = 'gh'
        Status  = if ($ghCmd.OnPath) { 'OK' } else { 'WARN' }
        Version = $firstLine
        Path    = $ghCmd.Path
        Notes   = $notes
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'gh'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Needed for PR/repo CLI automation'
    })
}

# 5. java / JDK 17
$javaHomeVal = $env:JAVA_HOME
$javaCmd = Resolve-ToolCommand -Name 'java'
$javacCmd = Resolve-ToolCommand -Name 'javac'

$jdk17Candidates = @()
$jdkRoots = @(
    (Join-Path $env:ProgramFiles 'Java'),
    (Join-Path $env:ProgramFiles 'Eclipse Adoptium'),
    (Join-Path $env:ProgramFiles 'Microsoft'),
    (Join-Path $env:ProgramFiles 'Zulu'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Eclipse Adoptium')
)
foreach ($root in $jdkRoots) {
    if ($root -and (Test-Path -LiteralPath $root -PathType Container)) {
        Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue | ForEach-Object {
            $javacExe = Join-Path $_.FullName 'bin\javac.exe'
            if (Test-Path -LiteralPath $javacExe -PathType Leaf) {
                $jdk17Candidates += $_.FullName
            }
        }
    }
}

if ($javaCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $javaCmd.Path -Arguments @('-version')
    $firstLine = if ($ver.Lines.Count -gt 0) { $ver.Lines[0] } else { $ver.Output }
    $javaMajor = Parse-JavaMajorVersion -VersionText $ver.Output
    $hasJavac = $javacCmd.Found
    $homeNote = if ($javaHomeVal) { "JAVA_HOME=$javaHomeVal" } else { 'JAVA_HOME unset' }

    if ($null -ne $javaMajor -and $javaMajor -ge 17 -and $hasJavac -and $javaHomeVal) {
        $status = 'OK'
        $notes = "JDK $javaMajor ready ($homeNote)"
    } elseif ($null -ne $javaMajor -and $javaMajor -ge 17) {
        $status = 'WARN'
        $missingParts = @()
        if (-not $hasJavac) { $missingParts += 'javac missing (JRE only)' }
        if (-not $javaHomeVal) { $missingParts += 'JAVA_HOME unset' }
        $notes = "Java $javaMajor found; " + ($missingParts -join ', ')
    } else {
        $status = 'WARN'
        $extra = if ($jdk17Candidates.Count -gt 0) {
            " (candidate JDK dir: $($jdk17Candidates -join ', '))"
        } else {
            ''
        }
        $notes = "JDK 17+ required for Android Gradle; active Java is $javaMajor, $homeNote$extra"
    }

    $results.Add([pscustomobject]@{
        Tool    = 'java / JDK 17'
        Status  = $status
        Version = $firstLine
        Path    = $javaCmd.Path
        Notes   = $notes
    })
} else {
    $notes = if ($jdk17Candidates.Count -gt 0) {
        "Not on PATH; found JDK dir(s): $($jdk17Candidates -join ', ')"
    } else {
        'Install JDK 17 (Temurin/Microsoft OpenJDK) and set JAVA_HOME'
    }
    $results.Add([pscustomobject]@{
        Tool    = 'java / JDK 17'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = $notes
    })
}

# 6. ANDROID_HOME / adb
$androidHomeVal = $env:ANDROID_HOME
$androidSdkRootVal = $env:ANDROID_SDK_ROOT
$defaultSdkDir = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$sdkCandidate = if ($androidHomeVal) {
    $androidHomeVal
} elseif ($androidSdkRootVal) {
    $androidSdkRootVal
} elseif (Test-Path -LiteralPath $defaultSdkDir -PathType Container) {
    $defaultSdkDir
} else {
    $null
}

$adbFallbacks = @()
if ($sdkCandidate) {
    $adbFallbacks += (Join-Path $sdkCandidate 'platform-tools\adb.exe')
}
$adbCmd = Resolve-ToolCommand -Name 'adb' -FallbackPaths $adbFallbacks

$androidNotes = @()
if ($androidHomeVal) {
    $existsHome = Test-Path -LiteralPath $androidHomeVal -PathType Container
    $androidNotes += if ($existsHome) { "ANDROID_HOME=$androidHomeVal" } else { "ANDROID_HOME=$androidHomeVal (missing dir)" }
} else {
    $androidNotes += 'ANDROID_HOME unset'
    if (Test-Path -LiteralPath $defaultSdkDir -PathType Container) {
        $androidNotes += "SDK found at $defaultSdkDir"
    }
}
if ($androidSdkRootVal) {
    $androidNotes += "ANDROID_SDK_ROOT=$androidSdkRootVal"
}

if ($adbCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $adbCmd.Path -Arguments @('version')
    $firstLine = if ($ver.Lines.Count -gt 0) { $ver.Lines[0] } else { $ver.Output }
    if (-not $adbCmd.OnPath) {
        $androidNotes += 'adb not on PATH'
    }
    $status = if ($androidHomeVal -and (Test-Path -LiteralPath $androidHomeVal -PathType Container) -and $adbCmd.OnPath) {
        'OK'
    } else {
        'WARN'
    }
    $results.Add([pscustomobject]@{
        Tool    = 'ANDROID_HOME / adb'
        Status  = $status
        Version = $firstLine
        Path    = $adbCmd.Path
        Notes   = ($androidNotes -join '; ')
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'ANDROID_HOME / adb'
        Status  = 'MISSING'
        Version = '-'
        Path    = if ($sdkCandidate) { $sdkCandidate } else { '-' }
        Notes   = ($androidNotes -join '; ')
    })
}

# 7. supabase (run from TEMP so CLI update-check never writes supabase/.temp inside the repo)
$supabaseCmd = Resolve-ToolCommand -Name 'supabase' -FallbackPaths @(
    (Join-Path $RepoRoot 'node_modules\.bin\supabase.cmd'),
    (Join-Path $env:USERPROFILE 'scoop\shims\supabase.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\supabase\supabase.exe')
)
if ($supabaseCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $supabaseCmd.Path -Arguments @('--version') -WorkingDirectory $env:TEMP
    $notes = if ($supabaseCmd.OnPath) { 'Installed' } else { 'Found locally/off-PATH' }
    $results.Add([pscustomobject]@{
        Tool    = 'supabase'
        Status  = if ($supabaseCmd.OnPath) { 'OK' } else { 'WARN' }
        Version = $ver.Output.Trim()
        Path    = $supabaseCmd.Path
        Notes   = $notes
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'supabase'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Needed for local Supabase stack, migrations, and Edge Functions'
    })
}

# 8. deno
$denoCmd = Resolve-ToolCommand -Name 'deno' -FallbackPaths @(
    (Join-Path $env:USERPROFILE '.deno\bin\deno.exe')
)
if ($denoCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $denoCmd.Path -Arguments @('--version')
    $firstLine = if ($ver.Lines.Count -gt 0) { $ver.Lines[0] } else { $ver.Output }
    $results.Add([pscustomobject]@{
        Tool    = 'deno'
        Status  = if ($denoCmd.OnPath) { 'OK' } else { 'WARN' }
        Version = $firstLine
        Path    = $denoCmd.Path
        Notes   = if ($denoCmd.OnPath) { 'Installed' } else { 'Found off-PATH' }
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'deno'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Needed for local Supabase Edge Functions checks'
    })
}

# 9. docker
$dockerCmd = Resolve-ToolCommand -Name 'docker' -FallbackPaths @(
    (Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe')
)
if ($dockerCmd.Found) {
    $ver = Invoke-SafeVersionCommand -Executable $dockerCmd.Path -Arguments @('--version')
    $results.Add([pscustomobject]@{
        Tool    = 'docker'
        Status  = if ($dockerCmd.OnPath) { 'OK' } else { 'WARN' }
        Version = $ver.Output.Trim()
        Path    = $dockerCmd.Path
        Notes   = if ($dockerCmd.OnPath) { 'CLI installed' } else { 'Found off-PATH' }
    })
} else {
    $results.Add([pscustomobject]@{
        Tool    = 'docker'
        Status  = 'MISSING'
        Version = '-'
        Path    = '-'
        Notes   = 'Needed for local Supabase containers'
    })
}

$okCount = @($results | Where-Object { $_.Status -eq 'OK' }).Count
$warnCount = @($results | Where-Object { $_.Status -eq 'WARN' }).Count
$missingCount = @($results | Where-Object { $_.Status -eq 'MISSING' }).Count

if ($Json) {
    $payload = [pscustomobject]@{
        repoRoot = $RepoRoot
        summary  = [pscustomobject]@{
            ok      = $okCount
            warn    = $warnCount
            missing = $missingCount
            total   = $results.Count
        }
        tools    = $results
    }
    $payload | ConvertTo-Json -Depth 4
} else {
    Write-Output "Banlis Windows Dev Toolchain Diagnostic (non-destructive)"
    Write-Output "Repository: $RepoRoot"
    Write-Output ""
    $results | Format-Table -AutoSize -Wrap -Property Tool, Status, Version, Path, Notes | Out-String -Width 240 | Write-Output
    Write-Output "Summary: $okCount OK, $warnCount WARN, $missingCount MISSING (out of $($results.Count) checks)."
}

if ($Strict -and ($warnCount -gt 0 -or $missingCount -gt 0)) {
    exit 1
}

exit 0
