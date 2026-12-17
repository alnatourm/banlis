<#
.SYNOPSIS
    Safe Windows PowerShell local onboarding script for the Banlis monorepo.

.DESCRIPTION
    Performs non-destructive local workspace setup and verification:
      1. Runs `infra/scripts/check-dev-toolchain.ps1` and verifies `node`, `pnpm`,
         and `git` are available.
      2. Runs `pnpm install --frozen-lockfile` (unless -SkipInstall is passed).
      3. Validates `.env` templates (`infra/env/.env.example` and `.env.example`)
         using `infra/scripts/validate-env.mjs` and seeds a missing root `.env`
         from `.env.example` without ever overwriting existing `.env*` files.
      4. Runs `node infra/scripts/verify-monorepo.mjs` (with `--with-build` if
         -WithBuild is passed, unless -SkipVerify is passed).

.PARAMETER SkipInstall
    Skip `pnpm install --frozen-lockfile`.

.PARAMETER SkipEnvInit
    Do not create a missing root `.env` from `.env.example` (still validates templates).

.PARAMETER SkipVerify
    Skip running `infra/scripts/verify-monorepo.mjs`.

.PARAMETER WithBuild
    Pass `--with-build` to `infra/scripts/verify-monorepo.mjs`.
#>
[CmdletBinding()]
param(
    [switch]$SkipInstall,
    [switch]$SkipEnvInit,
    [switch]$SkipVerify,
    [switch]$WithBuild
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent (Split-Path -Parent $ScriptDir)

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [Parameter(Mandatory = $true)][scriptblock]$Command
    )

    Write-Output ""
    Write-Output "=== [$Label] ==="
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE."
    }
    Write-Output "--- [$Label] OK ---"
}

Push-Location $RepoRoot
try {
    Write-Output "Banlis local bootstrap - repository: $RepoRoot"

    # Verify essential CLI prerequisites before running steps
    foreach ($req in @('node', 'pnpm', 'git')) {
        if (-not (Get-Command $req -ErrorAction SilentlyContinue)) {
            throw "Required tool '$req' was not found on PATH. Run infra/scripts/check-dev-toolchain.ps1 for details."
        }
    }

    # 1. Toolchain diagnostic (non-destructive)
    $toolchainScript = Join-Path $ScriptDir 'check-dev-toolchain.ps1'
    Invoke-CheckedCommand -Label 'Dev toolchain check' -Command {
        & $toolchainScript
    }

    # 2. Frozen lockfile install
    if (-not $SkipInstall) {
        Invoke-CheckedCommand -Label 'Install workspace dependencies' -Command {
            pnpm install --frozen-lockfile
        }
    } else {
        Write-Output ""
        Write-Output "Skipped dependency install (-SkipInstall)."
    }

    # 3. Check .env templates without overwriting existing .env files
    Invoke-CheckedCommand -Label 'Check .env templates and local .env safety' -Command {
        $validateEnv = Join-Path $RepoRoot 'infra\scripts\validate-env.mjs'
        $infraExample = Join-Path $RepoRoot 'infra\env\.env.example'
        $rootExample = Join-Path $RepoRoot '.env.example'

        if (-not (Test-Path -LiteralPath $infraExample -PathType Leaf)) {
            throw "Missing canonical template: $infraExample"
        }

        node $validateEnv --all --check-example $infraExample
        if ($LASTEXITCODE -ne 0) { return }

        if (Test-Path -LiteralPath $rootExample -PathType Leaf) {
            node $validateEnv --all --check-example $rootExample
            if ($LASTEXITCODE -ne 0) { return }
        }

        # Report any existing .env files (never print contents, never overwrite)
        $envCandidates = @(
            (Join-Path $RepoRoot '.env'),
            (Join-Path $RepoRoot '.env.local')
        )
        $appsDir = Join-Path $RepoRoot 'apps'
        if (Test-Path -LiteralPath $appsDir -PathType Container) {
            Get-ChildItem -LiteralPath $appsDir -Directory | ForEach-Object {
                $envCandidates += (Join-Path $_.FullName '.env')
                $envCandidates += (Join-Path $_.FullName '.env.local')
            }
        }

        foreach ($envPath in $envCandidates) {
            if (Test-Path -LiteralPath $envPath -PathType Leaf) {
                $relPath = $envPath.Substring($RepoRoot.Length).TrimStart('\', '/')
                Write-Output "Preserved existing env file (not overwritten): $relPath"
            }
        }

        $rootEnv = Join-Path $RepoRoot '.env'
        if (-not (Test-Path -LiteralPath $rootEnv -PathType Leaf)) {
            if (-not $SkipEnvInit -and (Test-Path -LiteralPath $rootExample -PathType Leaf)) {
                Copy-Item -LiteralPath $rootExample -Destination $rootEnv -ErrorAction Stop
                Write-Output "Created .env from .env.example (values are empty; populate local dev secrets as needed)."
            } else {
                Write-Output "No root .env present; template verified at .env.example."
            }
        }
    }

    # 4. Run full monorepo verification
    if (-not $SkipVerify) {
        $verifyScript = Join-Path $RepoRoot 'infra\scripts\verify-monorepo.mjs'
        $verifyArgs = @($verifyScript)
        if ($WithBuild) {
            $verifyArgs += '--with-build'
        }
        Invoke-CheckedCommand -Label 'Monorepo verification' -Command {
            node @verifyArgs
        }
    } else {
        Write-Output ""
        Write-Output "Skipped monorepo verification (-SkipVerify)."
    }

    Write-Output ""
    Write-Output "Banlis local bootstrap complete."
    exit 0
} catch {
    Write-Error $_.Exception.Message
    exit 1
} finally {
    Pop-Location
}
