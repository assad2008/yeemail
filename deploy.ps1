#Requires -Version 5.1
<#
.SYNOPSIS
    一键构建并发布 cloud-mail 最新代码到 Cloudflare Workers（自带失败重试）。

.DESCRIPTION
    流程：环境检查 -> 构建前端（仅一次）-> 用固定 dist 反复重试部署 -> 线上验证。

    关键点：重试时复用同一份构建产物，Cloudflare 端会按内容哈希去重，
    因此每重试一次待上传的静态资源就更少，最终只剩 Worker 脚本上传，
    可以绕开本机到 Cloudflare API 的偶发断连（fetch failed / timed out）。

.PARAMETER MaxAttempts
    最大部署尝试次数。默认 6。

.PARAMETER RetryDelaySeconds
    首次重试等待秒数，之后线性递增（单次上限 30 秒）。默认 5。

.PARAMETER ConfigFile
    wrangler 配置文件名（相对 mail-worker 目录）。默认 wrangler.toml。

.PARAMETER Message
    写入 Cloudflare 部署历史的备注。

.PARAMETER SkipBuild
    跳过前端构建，直接部署 mail-worker/dist 中已有产物。

.PARAMETER SkipVerify
    跳过部署后的线上验证。

.PARAMETER InitSecret
    部署成功后带 x-init-secret 头调用 /api/init 执行幂等数据库迁移（新增列/表/索引）。
    不传则跳过；包含 schema 变更的版本必须补一次，否则列表/收信会因缺列报错。

.EXAMPLE
    .\deploy.ps1
    构建并发布，最多重试 6 次。

.EXAMPLE
    .\deploy.ps1 -SkipBuild
    不重新构建，直接发布现有 dist（最快）。

.EXAMPLE
    .\deploy.ps1 -MaxAttempts 10 -RetryDelaySeconds 8 -Message "修复侧边栏折叠"
#>
[CmdletBinding()]
param(
    [ValidateRange(1, 50)][int]$MaxAttempts = 6,
    [ValidateRange(0, 300)][int]$RetryDelaySeconds = 5,
    [string]$ConfigFile = 'wrangler.toml',
    [string]$Message = '',
    [switch]$SkipBuild,
    [switch]$SkipVerify,
    [string]$InitSecret = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------- 路径与状态
$Root       = $PSScriptRoot
$WorkerDir  = Join-Path $Root 'mail-worker'
$VueDir     = Join-Path $Root 'mail-vue'
$DistDir    = Join-Path $WorkerDir 'dist'
$ConfigPath = Join-Path $WorkerDir $ConfigFile
$DeployToml = $null
$ExitCode   = 0
$LastNativeExit   = 0
$LastNativeOutput = @()

# ---------------------------------------------------------------- 输出辅助
function Write-Step { param([string]$Text) Write-Host "`n===== $Text =====" -ForegroundColor Cyan }
function Write-Ok   { param([string]$Text) Write-Host "[ OK ] $Text" -ForegroundColor Green }
function Write-Info { param([string]$Text) Write-Host "[info] $Text" -ForegroundColor DarkGray }
function Write-Warn { param([string]$Text) Write-Host "[warn] $Text" -ForegroundColor Yellow }
function Write-Fail { param([string]$Text) Write-Host "[FAIL] $Text" -ForegroundColor Red }

# 统一执行原生命令：临时放宽 ErrorActionPreference，
# 否则原生命令往 stderr 写一行（wrangler/pnpm 很常见）就会被 Stop 模式当终止异常抛出。
function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$Exe,
        [string[]]$Arguments = @(),
        [switch]$Capture,
        [switch]$Tee
    )

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        if ($Tee) {
            $buffer = @()
            & $Exe @Arguments 2>&1 | Tee-Object -Variable buffer | Out-Host
            $script:LastNativeOutput = @($buffer)
        } elseif ($Capture) {
            $script:LastNativeOutput = @(& $Exe @Arguments 2>&1)
        } else {
            $script:LastNativeOutput = @()
            & $Exe @Arguments
        }
        $script:LastNativeExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

# 用 curl.exe 取 HTTP 状态码（本机 Invoke-WebRequest 走 schannel 容易误报 TLS 失败）
function Get-HttpStatus {
    param([string]$Url, [int]$TimeoutSeconds = 30)

    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        $code = & curl.exe -s -L -o NUL -w '%{http_code}' --max-time $TimeoutSeconds $Url 2>$null
        return ($code | Out-String).Trim()
    }
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSeconds
        return [string]$resp.StatusCode
    } catch {
        return '000'
    }
}

# 读取页面正文
function Get-HttpBody {
    param([string]$Url, [int]$TimeoutSeconds = 30, [string[]]$Headers = @())

    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        $headerArgs = @()
        foreach ($header in $Headers) {
            $headerArgs += @('-H', $header)
        }
        return (& curl.exe -s -L @headerArgs --max-time $TimeoutSeconds $Url 2>$null) -join "`n"
    }
    try {
        $requestHeaders = @{}
        foreach ($header in $Headers) {
            $index = $header.IndexOf(':')
            if ($index -gt 0) {
                $requestHeaders[$header.Substring(0, $index).Trim()] = $header.Substring($index + 1).Trim()
            }
        }
        return (Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec $TimeoutSeconds -Headers $requestHeaders).Content
    } catch {
        return ''
    }
}

# 从 wrangler 配置里解析自定义域名（忽略通配符路由）
function Get-CustomDomain {
    param([string]$Toml)

    foreach ($m in [regex]::Matches($Toml, '(?m)^[ \t]*pattern[ \t]*=[ \t]*"([^"]+)"')) {
        $pattern = $m.Groups[1].Value.Trim()
        if ($pattern -and $pattern -notmatch '[*{}]') { return $pattern }
    }
    return $null
}

# ---------------------------------------------------------------- 主流程
try {
    # ---------------- 1. 环境检查
    Write-Step '环境检查'

    foreach ($exe in @('node', 'pnpm', 'npx')) {
        if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) {
            throw "未找到 $exe，请先安装并加入 PATH。"
        }
    }

    Invoke-Native -Exe 'node' -Arguments @('--version') -Capture
    $nodeVer = ($LastNativeOutput | Out-String).Trim()
    Invoke-Native -Exe 'pnpm' -Arguments @('--version') -Capture
    $pnpmVer = ($LastNativeOutput | Out-String).Trim()
    Write-Ok ("node {0} / pnpm {1}" -f $nodeVer, $pnpmVer)

    if (-not (Test-Path -LiteralPath $WorkerDir)) { throw "目录不存在：$WorkerDir" }
    if (-not (Test-Path -LiteralPath $ConfigPath)) { throw "配置文件不存在：$ConfigPath" }

    if (-not (Test-Path -LiteralPath (Join-Path $WorkerDir 'node_modules'))) {
        Write-Warn 'mail-worker 缺少 node_modules，正在安装依赖...'
        Push-Location $WorkerDir
        try {
            Invoke-Native -Exe 'pnpm' -Arguments @('install')
            if ($LastNativeExit -ne 0) { throw "mail-worker 依赖安装失败（exit $LastNativeExit）" }
        } finally { Pop-Location }
    }

    # Cloudflare 登录态（失败不致命，真正部署时还会再报错）
    Push-Location $WorkerDir
    try {
        Invoke-Native -Exe 'npx' -Arguments @('--yes', 'wrangler', 'whoami') -Capture
        if ($LastNativeExit -ne 0) {
            Write-Warn 'wrangler 未登录，请先执行：npx wrangler login'
        } else {
            $m = [regex]::Match(($LastNativeOutput | Out-String), '\|\s*([^|]+?)\s*\|\s*([0-9a-f]{32})\s*\|')
            if ($m.Success) {
                Write-Info ("当前账号：{0} ({1})" -f $m.Groups[1].Value.Trim(), $m.Groups[2].Value)
            }
        }
    } finally { Pop-Location }

    # ---------------- 2. 构建前端（只做一次）
    if (-not $SkipBuild) {
        Write-Step '构建前端 (mail-vue)'
        if (-not (Test-Path -LiteralPath $VueDir)) { throw "目录不存在：$VueDir" }

        Push-Location $WorkerDir
        try {
            Write-Info '安装前端依赖...'
            Invoke-Native -Exe 'pnpm' -Arguments @('--prefix', '../mail-vue', 'install')
            if ($LastNativeExit -ne 0) { throw "pnpm install 失败（exit $LastNativeExit）" }

            Write-Info '执行 vite build...'
            Invoke-Native -Exe 'pnpm' -Arguments @('--prefix', '../mail-vue', 'run', 'build')
            if ($LastNativeExit -ne 0) { throw "前端构建失败（exit $LastNativeExit）" }
        } finally { Pop-Location }

        Write-Ok '前端构建完成'
    } else {
        Write-Warn '已跳过构建，直接使用现有 dist 产物'
    }

    $indexHtml = Join-Path $DistDir 'index.html'
    if (-not (Test-Path -LiteralPath $indexHtml)) {
        throw "未找到构建产物：$indexHtml（请去掉 -SkipBuild 重新构建）"
    }
    $assetCount = @(Get-ChildItem -LiteralPath $DistDir -Recurse -File -Force).Count
    Write-Info ("dist 产物：{0} 个文件" -f $assetCount)

    # ---------------- 3. 生成部署用配置（去掉 [build] 钩子）
    Write-Step '准备部署配置'

    $toml = Get-Content -LiteralPath $ConfigPath -Raw
    # 删除 [build] 段（到下一个表头或文件末尾），避免重试时重复构建、导致资源哈希反复变化
    $buildSection = '(?ms)^[ \t]*\[build\][^\r\n]*\r?\n.*?(?=^[ \t]*\[|\z)'
    $stripped = [regex]::Replace($toml, $buildSection, '')

    if ($stripped -match '(?m)^[ \t]*\[build\]') {
        throw '无法从配置中移除 [build] 段，请检查 wrangler.toml 格式。'
    }

    $DeployToml = Join-Path $WorkerDir ("wrangler-deploy.{0}.toml" -f $PID)
    # 无 BOM 写入，避免 TOML 解析异常
    [System.IO.File]::WriteAllText($DeployToml, $stripped, (New-Object System.Text.UTF8Encoding($false)))
    Write-Ok ("已生成临时配置：{0}" -f (Split-Path -Leaf $DeployToml))

    $customDomain = Get-CustomDomain -Toml $toml
    if ($customDomain) { Write-Info "自定义域名：$customDomain" } else { Write-Warn '未在配置中找到自定义域名路由' }

    # ---------------- 4. 部署（失败自动重试，复用同一份 dist）
    Write-Step '部署到 Cloudflare Workers'

    $env:WRANGLER_SEND_METRICS = 'false'
    $deployArgs = @('--yes', 'wrangler', 'deploy', '-c', $DeployToml)
    if ($Message) { $deployArgs += @('--message', $Message) }

    $deployed = $false
    $deployLog = @()

    Push-Location $WorkerDir
    try {
        for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
            Write-Host ("--- 第 {0}/{1} 次尝试 ---" -f $attempt, $MaxAttempts) -ForegroundColor Cyan

            Invoke-Native -Exe 'npx' -Arguments $deployArgs -Tee
            $code = $LastNativeExit
            $deployLog = @($LastNativeOutput)

            if ($code -eq 0) { $deployed = $true; break }

            if ($attempt -lt $MaxAttempts) {
                $delay = [Math]::Min([Math]::Max($RetryDelaySeconds, 1) * $attempt, 30)
                if (($deployLog | Out-String) -match 'fetch failed|timed out|connectivity|ECONN|socket') {
                    Write-Warn ("疑似网络抖动，{0} 秒后重试（已上传资源按哈希复用，不会重复上传）" -f $delay)
                } else {
                    Write-Warn ("部署失败（exit {0}），{1} 秒后重试" -f $code, $delay)
                }
                Start-Sleep -Seconds $delay
            }
        }
    } finally { Pop-Location }

    if (-not $deployed) {
        throw "连续 $MaxAttempts 次部署均失败，请检查网络，或先执行 npx wrangler login 后重试。"
    }

    # ---------------- 5. 解析部署结果
    Write-Step '部署结果'

    $logText = $deployLog | Out-String
    $versionId = $null
    $workersDev = $null

    $m = [regex]::Match($logText, 'Current Version ID:\s*([0-9a-fA-F-]{36})')
    if ($m.Success) { $versionId = $m.Groups[1].Value }

    $m = [regex]::Match($logText, '(https://[A-Za-z0-9][A-Za-z0-9.-]*\.workers\.dev)')
    if ($m.Success) { $workersDev = $m.Groups[1].Value }

    if ($versionId)  { Write-Ok "版本 ID：$versionId" } else { Write-Warn '未能从输出中解析版本 ID' }
    if ($workersDev) { Write-Info "Workers 域名：$workersDev" }

    # ---------------- 6. 线上验证
    $targetUrl = $null
    if ($customDomain) { $targetUrl = "https://$customDomain" } elseif ($workersDev) { $targetUrl = $workersDev }

    if ($InitSecret) {
        if (-not $targetUrl) {
            Write-Warn '没有可用域名，跳过数据库初始化'
        } else {
            Write-Step '数据库初始化'
            $initUrl = "$targetUrl/api/init"
            $initBody = (Get-HttpBody -Url $initUrl -TimeoutSeconds 90 -Headers @("x-init-secret: $InitSecret")).Trim()
            if ($initBody -eq 'success') {
                Write-Ok '数据库迁移完成'
            } else {
                Write-Warn "数据库初始化未成功：$initBody"
            }
        }
    } else {
        Write-Warn '未提供 -InitSecret；若本次包含 schema 变更，请带 x-init-secret 头手动调用 /api/init'
    }

    if ($SkipVerify) {
        Write-Warn '已跳过线上验证'
    } elseif ($targetUrl) {
        Write-Step '线上验证'

        $status = $null
        for ($i = 1; $i -le 3; $i++) {
            $status = Get-HttpStatus -Url "$targetUrl/" -TimeoutSeconds 30
            if ($status -eq '200') { break }
            if ($i -lt 3) { Start-Sleep -Seconds 3 }
        }

        if ($status -eq '200') {
            Write-Ok "$targetUrl 返回 200"
        } else {
            Write-Warn "$targetUrl 返回 $status（如使用自定义域名，可能需要等待证书或 DNS 生效）"
        }

        # 比对本地与线上入口资源哈希，确认新代码确实已生效
        if ($status -eq '200') {
            $localIndexContent = Get-Content -LiteralPath $indexHtml -Raw
            $localMatch = [regex]::Match($localIndexContent, 'src="(/assets/index-[^"]+\.js)"')
            $liveHtml = Get-HttpBody -Url "$targetUrl/" -TimeoutSeconds 30
            $liveMatch = [regex]::Match($liveHtml, 'src="(/assets/index-[^"]+\.js)"')

            if ($localMatch.Success -and $liveMatch.Success) {
                $localEntry = $localMatch.Groups[1].Value
                $liveEntry = $liveMatch.Groups[1].Value
                if ($localEntry -eq $liveEntry) {
                    Write-Ok "入口资源一致：$localEntry"
                } else {
                    Write-Warn "入口资源不一致（本地 $localEntry / 线上 $liveEntry），可能是 CDN 缓存，稍后刷新重试"
                }
            } else {
                Write-Info '未能解析入口资源，跳过一致性比对'
            }
        }
    } else {
        Write-Warn '没有可用域名用于验证'
    }

    # ---------------- 7. 完成
    Write-Step '发布完成'
    if ($targetUrl) { Write-Host "  地址：$targetUrl" -ForegroundColor Green }
    if ($versionId) { Write-Host "  版本：$versionId" -ForegroundColor Green }
}
catch {
    Write-Fail $_.Exception.Message
    $ExitCode = 1
}
finally {
    if ($DeployToml -and (Test-Path -LiteralPath $DeployToml)) {
        Remove-Item -LiteralPath $DeployToml -Force -ErrorAction SilentlyContinue
    }
}

exit $ExitCode
