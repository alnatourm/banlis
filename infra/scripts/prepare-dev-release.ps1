<#
.SYNOPSIS
    Non-destructive Windows dev-release preflight helper for the Banlis monorepo.

.DESCRIPTION
    Performs a read-only release-readiness preflight without modifying git state,
    installing packages, or exposing environment variable values:
      1. Inspects current git branch, HEAD commit, and working tree status.
      2. Runs `infra/scripts/check-dev-toolchain.ps1` (unless -SkipToolchain).
      3. Runs `node infra/scripts/verify-monorepo.mjs` (with `--with-build` if -WithBuild).
      4. Runs `node infra/scripts/verify-edge-fixtures.mjs`.

.PARAMETER WithBuild
    Pass `--with-build` to `infra/scripts/verify-monorepo.mjs`.

.PARAMETER StrictToolchain
    Pass `-Strict` to `infra/scripts/check-dev-toolchain.ps1` so any WARN or
    MISSING toolchain check fails preflight.

.PARAMETER SkipToolchain
    Skip running `infra/scripts/check-dev-toolchain.ps1`.

.PARAMETER Json
    Emit a single machine-readable JSON readiness report to stdout.

.PARAMETER Help
    Show usage information and exit 0.
#>
[CmdletBinding()]
param(
    [switch]$WithBuild,
    [switch]$StrictToolchain,
    [switch]$SkipToolchain,
    [switch]$Json,
    [switch]$Help
)

$ErrorActionPreference = 'Stop'

if ($Help) {
    Write-Output @"
Banlis Windows dev-release preflight helper (non-destructive)

Usage:
  powershell -NoProfile -ExecutionPolicy Bypass -File infra/scripts/prepare-dev-release.ps1 [options]

Options:
  -WithBuild         Run monorepo verification with --with-build (includes pnpm build).
  -StrictToolchain   Fail preflight if check-dev-toolchain.ps1 reports WARN or MISSING.
  -SkipToolchain     Skip check-dev-toolchain.ps1.
  -Json              Emit machine-readable JSON readiness summary.
  -Help              Show this help and exit.

Exit codes: 0 ready (no FAIL checks), 1 not ready (one or more FAIL checks).
"@
    exit 0
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent (Split-Path -Parent $ScriptDir)

function Invoke-NativeCaptured {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [string[]]$Arguments = @(),
        [switch]$StreamOutput
    )

    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    try {
        if ($StreamOutput) {
            & $Executable @Arguments | Out-Host
            $exitCode = if ($null -ne $LASTEXITCODE) { [int]$LASTEXITCODE } else { 0 }
            $sw.Stop()
            return [pscustomobject]@{
                ExitCode = $exitCode
                Lines    = @()
                Output   = ''
                Seconds  = [math]::Round($sw.Elapsed.TotalSeconds, 2)
            }
        } else {
            $raw = & $Executable @Arguments 2>&1 | ForEach-Object { $_.ToString() }
            $exitCode = if ($null -ne $LASTEXITCODE) { [int]$LASTEXITCODE } else { 0 }
            $sw.Stop()
            $lines = @($raw | Where-Object { $null -ne $_ })
            return [pscustomobject]@{
                ExitCode = $exitCode
                Lines    = $lines
                Output   = ($lines -join "`n")
                Seconds  = [math]::Round($sw.Elapsed.TotalSeconds, 2)
            }
        }
    } catch {
        $sw.Stop()
        return [pscustomobject]@{
            ExitCode = 1
            Lines    = @($_.Exception.Message)
            Output   = $_.Exception.Message
            Seconds  = [math]::Round($sw.Elapsed.TotalSeconds, 2)
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }
}

$checks = New-Object System.Collections.Generic.List[object]
$gitInfo = [pscustomobject]@{
    branch            = $null
    commit            = $null
    clean             = $false
    dirtyCount        = 0
    isProtectedBranch = $false
}
$toolchainSummary = $null

Push-Location $RepoRoot
try {
    if (-not $Json) {
        Write-Output "Banlis Dev-Release Preflight (non-destructive)"
        Write-Output "Repository: $RepoRoot"
        Write-Output ""
    }

    # 1. Git branch & status check
    if (-not $Json) {
        Write-Output "=== [1/4] Git branch and working tree ==="
    }
    $gitSw = [System.Diagnostics.Stopwatch]::StartNew()
    $branchRes = Invoke-NativeCaptured -Executable 'git' -Arguments @('rev-parse', '--abbrev-ref', 'HEAD')
    $commitRes = Invoke-NativeCaptured -Executable 'git' -Arguments @('rev-parse', '--short', 'HEAD')
    $statusRes = Invoke-NativeCaptured -Executable 'git' -Arguments @('status', '--porcelain')
    $gitSw.Stop()
    $gitSec = [math]::Round($gitSw.Elapsed.TotalSeconds, 2)

    if ($branchRes.ExitCode -ne 0 -or $commitRes.ExitCode -ne 0 -or $statusRes.ExitCode -ne 0) {
        $checks.Add([pscustomobject]@{
            name            = 'Git branch & status'
            status          = 'FAIL'
            exitCode        = 1
            durationSeconds = $gitSec
            notes           = 'Failed to inspect git repository state'
        })
        if (-not $Json) {
            Write-Output "FAIL: Unable to inspect git state."
            Write-Output ""
        }
    } else {
        $branchName = $branchRes.Output.Trim()
        $commitSha = $commitRes.Output.Trim()
        $dirtyLines = @($statusRes.Lines | Where-Object { $_.Trim() -ne '' })
        $isClean = ($dirtyLines.Count -eq 0)
        $isProtected = ($branchName -eq 'main' -or $branchName -eq 'dev')

        $gitInfo = [pscustomobject]@{
            branch            = $branchName
            commit            = $commitSha
            clean             = $isClean
            dirtyCount        = $dirtyLines.Count
            isProtectedBranch = $isProtected
        }

        $gitNotes = @("branch=$branchName", "commit=$commitSha")
        if ($isProtected) { $gitNotes += 'on protected branch (use a feature branch)' }
        if ($isClean) { $gitNotes += 'clean working tree' } else { $gitNotes += "$($dirtyLines.Count) uncommitted entry(ies)" }

        $gitStatus = if ($isProtected -or -not $isClean) { 'WARN' } else { 'PASS' }
        $checks.Add([pscustomobject]@{
            name            = 'Git branch & status'
            status          = $gitStatus
            exitCode        = 0
            durationSeconds = $gitSec
            notes           = ($gitNotes -join '; ')
        })
        if (-not $Json) {
            Write-Output "$gitStatus`: $($gitNotes -join '; ')"
            Write-Output ""
        }
    }

    # 2. Dev toolchain check
    if ($SkipToolchain) {
        $checks.Add([pscustomobject]@{
            name            = 'Dev toolchain (check-dev-toolchain.ps1)'
            status          = 'SKIP'
            exitCode        = 0
            durationSeconds = 0
            notes           = 'Skipped (-SkipToolchain)'
        })
        if (-not $Json) {
            Write-Output "=== [2/4] Dev toolchain ==="
            Write-Output "SKIP: Skipped by -SkipToolchain."
            Write-Output ""
        }
    } else {
        if (-not $Json) {
            Write-Output "=== [2/4] Dev toolchain ==="
        }
        $toolchainScript = Join-Path $ScriptDir 'check-dev-toolchain.ps1'
        $tcArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $toolchainScript, '-Json')
        if ($StrictToolchain) {
            $tcArgs += '-Strict'
        }
        $tcRes = Invoke-NativeCaptured -Executable 'powershell' -Arguments $tcArgs

        $parsedTc = $null
        try {
            $parsedTc = $tcRes.Output | ConvertFrom-Json
        } catch {
            $parsedTc = $null
        }

        if ($null -ne $parsedTc -and $null -ne $parsedTc.summary) {
            $toolchainSummary = $parsedTc.summary
            $tcNotes = "$($parsedTc.summary.ok) OK, $($parsedTc.summary.warn) WARN, $($parsedTc.summary.missing) MISSING (of $($parsedTc.summary.total))"
        } else {
            $tcNotes = "Toolchain exit code $($tcRes.ExitCode)"
        }

        $tcStatus = if ($tcRes.ExitCode -ne 0) {
            'FAIL'
        } elseif ($null -ne $toolchainSummary -and ($toolchainSummary.warn -gt 0 -or $toolchainSummary.missing -gt 0)) {
            'WARN'
        } else {
            'PASS'
        }

        $checks.Add([pscustomobject]@{
            name            = 'Dev toolchain (check-dev-toolchain.ps1)'
            status          = $tcStatus
            exitCode        = $tcRes.ExitCode
            durationSeconds = $tcRes.Seconds
            notes           = $tcNotes
        })

        if (-not $Json) {
            Write-Output "$tcStatus`: $tcNotes"
            Write-Output ""
        }
    }

    # 3. Monorepo verification
    if (-not $Json) {
        Write-Output "=== [3/4] Monorepo verification (verify-monorepo.mjs) ==="
    }
    $verifyScript = Join-Path $ScriptDir 'verify-monorepo.mjs'
    $verifyArgs = @($verifyScript)
    if ($WithBuild) {
        $verifyArgs += '--with-build'
    }
    $verifyRes = Invoke-NativeCaptured -Executable 'node' -Arguments $verifyArgs -StreamOutput:(-not $Json)
    $verifyStatus = if ($verifyRes.ExitCode -eq 0) { 'PASS' } else { 'FAIL' }
    $verifyNotes = if ($WithBuild) { 'verify-monorepo.mjs --with-build' } else { 'verify-monorepo.mjs' }
    $checks.Add([pscustomobject]@{
        name            = 'Monorepo verify (verify-monorepo.mjs)'
        status          = $verifyStatus
        exitCode        = $verifyRes.ExitCode
        durationSeconds = $verifyRes.Seconds
        notes           = "$verifyNotes (exit $($verifyRes.ExitCode))"
    })
    if (-not $Json) {
        Write-Output ""
    }

    # 4. Edge webhook fixture verification
    if (-not $Json) {
        Write-Output "=== [4/4] Edge webhook fixtures (verify-edge-fixtures.mjs) ==="
    }
    $edgeScript = Join-Path $ScriptDir 'verify-edge-fixtures.mjs'
    $edgeRes = Invoke-NativeCaptured -Executable 'node' -Arguments @($edgeScript) -StreamOutput:(-not $Json)
    $edgeStatus = if ($edgeRes.ExitCode -eq 0) { 'PASS' } else { 'FAIL' }
    $checks.Add([pscustomobject]@{
        name            = 'Edge fixtures (verify-edge-fixtures.mjs)'
        status          = $edgeStatus
        exitCode        = $edgeRes.ExitCode
        durationSeconds = $edgeRes.Seconds
        notes           = "verify-edge-fixtures.mjs (exit $($edgeRes.ExitCode))"
    })

    $passCount = @($checks | Where-Object { $_.status -eq 'PASS' }).Count
    $warnCount = @($checks | Where-Object { $_.status -eq 'WARN' }).Count
    $failCount = @($checks | Where-Object { $_.status -eq 'FAIL' }).Count
    $skipCount = @($checks | Where-Object { $_.status -eq 'SKIP' }).Count
    $ready = ($failCount -eq 0)

    if ($Json) {
        $payload = [pscustomobject]@{
            ready     = $ready
            repoRoot  = $RepoRoot
            options   = [pscustomobject]@{
                withBuild       = [bool]$WithBuild
                strictToolchain = [bool]$StrictToolchain
                skipToolchain   = [bool]$SkipToolchain
            }
            git       = $gitInfo
            toolchain = $toolchainSummary
            checks    = $checks
            summary   = [pscustomobject]@{
                pass  = $passCount
                warn  = $warnCount
                fail  = $failCount
                skip  = $skipCount
                total = $checks.Count
            }
        }
        $payload | ConvertTo-Json -Depth 5
    } else {
        Write-Output ""
        Write-Output "=== Dev-Release Readiness Summary ==="
        $checks | Format-Table -AutoSize -Wrap -Property name, status, durationSeconds, notes | Out-String -Width 240 | Write-Output
        if ($ready) {
            Write-Output "Readiness: READY ($passCount PASS, $warnCount WARN, $skipCount SKIP, 0 FAIL)."
        } else {
            Write-Output "Readiness: NOT READY ($failCount FAIL, $warnCount WARN, $passCount PASS, $skipCount SKIP)."
        }
    }

    if ($ready) {
        exit 0
    } else {
        exit 1
    }
} finally {
    Pop-Location
}
