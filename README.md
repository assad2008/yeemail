<h1 align="center">Yee Mail</h1>

<p align="center">
  <strong>基于 Cloudflare Workers 的 Serverless 邮箱服务平台</strong><br />
  一个域名，一套 Worker，即可运行多用户、多域名、带 AI 助手的邮箱系统。
</p>

---

## 简介

Yee Mail 是一个可以完全跑在 Cloudflare 边缘网络上的多用户邮箱服务平台。邮件收发、数据存储、登录鉴权、定时任务、AI 分析全部由 Workers 生态完成，不需要购买或维护服务器。

只要把域名接入 Cloudflare，就能开通多个邮箱地址，给家人、团队成员或不同项目分配账号。它也适合用作注册验证码收件箱，或把 Gmail、iCloud、QQ 等外部邮箱的来信聚合到一个界面里统一处理。

**典型场景**

- 个人或团队的自有域名邮箱
- 多项目、多环境的测试邮箱与验证码收件箱
- 把多个外部邮箱的来信汇总到一个收件箱
- 给 AI 客户端（MCP）提供只读的邮箱访问能力

## 功能特性

### 邮件收发

- **多域名 · 多账号**：`domain` 可配置多个域名，用户可在角色允许的域名下创建多个邮箱地址；支持账号置顶、独立签名、全部收取与单邮箱收取切换。
- **完整邮件体验**：HTML / 纯文本邮件、抄送与密送、附件上传与在线预览、会话（Thread）视图、原始邮件 `.eml` 下载。
- **草稿与撤销发送**：草稿在服务端保存并在本地 Dexie 缓存；发送后可在倒计时内撤销，关闭页面也会在下次打开时补发。
- **定时发送**：写入 `outbox` 队列，由每分钟触发的 Cron 派发；失败按 1 / 5 / 15 分钟退避重试，可在界面查看与手动重试。
- **整理与检索**：标签与文件夹、星标、归档、回收站（默认保留 30 天，可配置）、联系人（支持导入与自动记录）、关键词与高级条件搜索。
- **邮件规则**：按发件人、收件人、主题、正文、原始邮件头组合条件，自动执行转发、删除、标记已读、归档；基于 AI 分类的规则在分析完成后执行归档 / 标已读，避免模型误判导致误删或误转发。
- **转发式代收**：把 Gmail、iCloud、QQ、Outlook 等外部邮箱的来信聚合到本服务。无需保存外部邮箱密码，通过专属接收地址秒级到达，支持来源配色、自动标签、严格来源校验与一键更换接收地址。
- **实时推送**：基于 Durable Object + WebSocket，新邮件到达即推送到浏览器，支持系统通知与 PWA。

### AI 邮件助手

支持 Workers AI 与任意 OpenAI 兼容接口，可分别配置「快速模型」和「高质量模型」。

- **入站自动分析**：新邮件到达后异步生成摘要、分类、优先级与钓鱼风险提示，并提取验证码和验证链接，不阻塞收信主链路。
- **阅读辅助**：单封或整个会话的 AI 总结、正文分段翻译与划词翻译、就当前邮件提问（Ask this Email）。
- **写信辅助**：3 条智能快捷回复、AI 写作（润色 / 扩写 / 精简 / 改语气 / 翻译）、发送前体检（漏写主题、提到附件但未上传、占位符、敏感号码等）。
- **邮箱级智能**：自然语言搜索（自动解析成筛选条件）、每日 AI 简报、从邮件中提取日程并生成 `.ics`（`GET /ai/calendar`）。
- **语义检索**：配置 Vectorize 后按语义搜索历史邮件，未配置时自动回退到关键词搜索。
- **可观测与配额**：按功能、模型、用户统计 Token 消耗与调用次数；支持角色级每日调用上限、入站分析上限和全站上限。

### 自动化与通知

- **Telegram 推送**：把收到的邮件推送到 Telegram 机器人，支持自定义显示字段和 Web 预览页。
- **Webhook**：以 JSON POST 推送入站邮件，可配置 Authorization 密钥与重试次数。
- **站外转发**：通过 Cloudflare `send_email` 绑定转发到其他邮箱。
- **Resend**：按域名配置 Resend Token 发信，并接收投递状态 Webhook（送达、退信、失败）。
- **第三方登录**：GitHub、Google OAuth 登录与账号绑定。
- **人机验证**：集成 Cloudflare Turnstile，在登录、注册、添加邮箱等入口校验。

### 管理与安全

- **用户管理**：新增、停用、删除、恢复、改密、重置发信额度、查看名下邮箱。
- **RBAC 权限**：角色绑定权限点，并可限制账号数量、可用域名、拦截的发件地址、发信策略与 AI 额度。
- **注册密钥**：生成带次数、角色、有效期的注册码，控制开放注册的入口。
- **全局审计**：管理员可查看全站邮件并按条件检索、批量删除。
- **系统设置**：站点标题 / Logo / 背景、公告、注册与收信开关、邮箱前缀规则、黑名单、自动清理、存储、通知与 AI 配置。
- **数据看板**：ECharts 展示收发趋势、用户增长、发件人分布，以及 AI Token 用量与健康度。

### 开放能力

- **MCP Server**：内置 MCP Server（HTTP JSON-RPC），AI 客户端可直接搜索和读取邮箱（只读范围）。
- **公开 API**：管理员签发 public token 后，可批量创建用户、按条件查询邮件。
- **PWA 与多端体验**：响应式布局、明暗主题、中英文双语、可安装到桌面。

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 运行时 | Cloudflare Workers（ES Modules） |
| Web 框架 | [Hono](https://hono.dev/) |
| ORM | [Drizzle ORM](https://orm.drizzle.team/) |
| 数据库 | [Cloudflare D1](https://developers.cloudflare.com/d1/)（SQLite） |
| 缓存与会话 | [Cloudflare KV](https://developers.cloudflare.com/kv/) |
| 对象存储 | [Cloudflare R2](https://developers.cloudflare.com/r2/) 或任意 S3 兼容存储 |
| 实时通信 | Durable Objects + WebSocket |
| AI | Workers AI / OpenAI 兼容接口，Vectorize（可选） |
| 邮件能力 | Cloudflare Email Routing / Email Sending、Resend、`postal-mime` |
| 前端 | Vue 3、Vite、Element Plus、Pinia、Vue Router、Vue I18n、ECharts、Dexie |
| 测试 | Vitest + `@cloudflare/vitest-pool-workers` |

## 系统架构

```mermaid
flowchart LR
    subgraph Client["客户端"]
        B["浏览器 / PWA"]
        M["AI 客户端 / MCP"]
    end

    subgraph Edge["Cloudflare 边缘"]
        ER["Email Routing<br/>入站邮件"]
        W["Worker · Hono<br/>API · 定时任务"]
        AS["Assets<br/>Vue 静态资源"]
        DO["Durable Object<br/>MailHub"]
        ES["Email Sending"]
        RS["Resend<br/>可选"]
        D1[("D1")]
        KV[("KV")]
        R2[("R2 / S3")]
        AI["Workers AI /<br/>OpenAI 兼容"]
        V[("Vectorize<br/>可选")]
        TG["Telegram /<br/>Webhook"]
    end

    B -->|HTTPS| AS
    B -->|"/api/*"| W
    B <-->|"WebSocket /realtime"| DO
    M -->|"/api/mcp"| W
    ER -->|"email handler"| W
    W --> D1
    W --> KV
    W --> R2
    W --> AI
    AI -.->|embedding| V
    W --> DO
    W -->|发信| ES
    W -.->|发信| RS
    W -->|通知| TG
```

**一次收信的链路**

1. Cloudflare Email Routing 把邮件投递给 Worker 的 `email()` 处理器。
2. 解析 MIME，识别收件账号或代收通道，附件写入 R2，邮件落库 D1。
3. 执行全局黑名单与用户邮件规则：按发件人、收件人、主题、正文、邮件头执行转发、删除、标已读、归档。
4. 推送 WebSocket，并触发 Telegram、Webhook 或站外转发。
5. 入站 AI 异步生成摘要、分类、验证码与风险提示；AI 分类落库后，带 `aiCategory` 条件的规则可再次执行归档 / 标已读。

**一次发信的链路**

1. 前端调用 `/api/email/send`，服务端校验权限、账号归属与发信额度。
2. 有 Cloudflare `email` 绑定时优先走 Email Sending；否则使用该域名配置的 Resend Token。
3. 仅投递给站内用户时，无需外部发信服务。
4. 定时发送先写入 `outbox`，由 Cron 在到点后派发。

## 部署

下面按「首次部署」的顺序说明，所有命令都来自本仓库，按步骤执行即可。已经创建好 Cloudflare 资源的项目，可以直接跳到第 5 步「构建与部署」。

本仓库支持三种部署方式：

| 方式 | 适用场景 | 说明 |
| --- | --- | --- |
| Wrangler CLI | 首次部署、本地手动部署 | 手动创建 D1 / KV / R2，再执行 `pnpm deploy` |
| `deploy.ps1` | Windows 本地部署 | 自动构建、失败重试，可通过 `-InitSecret` 自动初始化 |
| GitHub Actions | 配置后自动部署 | 需要配置 Cloudflare 凭据，详见第 5 步 |

### 前置条件

| 依赖 | 要求 |
| --- | --- |
| Cloudflare 账号 | 具备 Workers、D1、KV、R2 权限 |
| 域名 | 已托管在 Cloudflare（NS 接入） |
| Node.js | ≥ 20.19，推荐 22 或 24 |
| pnpm | ≥ 10 |
| Wrangler | 随 `mail-worker` 依赖安装，无需全局安装 |

### 1. 克隆并安装

```bash
git clone https://github.com/assad2008/yeemail.git
cd yeemail/mail-worker
pnpm install
pnpm wrangler login
```

下面的第 2–4 步默认都在 `mail-worker` 目录执行。

### 2. 创建 Cloudflare 资源

```bash
pnpm wrangler d1 create cloud-mail
pnpm wrangler kv namespace create cloud-mail
pnpm wrangler r2 bucket create cloud-mail
```

记录每条命令输出的 `database_id` / `id`，下一步填入配置。仓库中的 `wrangler.toml` 带有示例资源 ID，必须替换成你刚创建的值，不能直接用于生产部署。

### 3. 修改 `mail-worker/wrangler.toml`

| 配置项 | 说明 |
| --- | --- |
| `name` | 你的 Worker 名称 |
| `[[routes]]` → `pattern` | 自定义域名，例如 `mail.example.com` |
| `[[d1_databases]]` → `database_id` | 上一步创建的 D1 ID |
| `[[kv_namespaces]]` → `id` | 上一步创建的 KV ID |
| `[[r2_buckets]]` → `bucket_name` | R2 存储桶名称 |
| `[vars]` → `domain` | 邮箱域名数组，例如 `["example.com"]` |
| `[vars]` → `admin` | 超级管理员邮箱，建议使用 `domain` 中的域名 |

`domain`、`admin` 和 `[[routes]]` 中的示例值都要替换成你自己的域名与邮箱。

最小改动示例：

```toml
name = "cloud-mail"

[[routes]]
pattern = "mail.example.com"
custom_domain = true

[[d1_databases]]
binding = "db"
database_name = "cloud-mail"
database_id = "<D1_ID>"

[[kv_namespaces]]
binding = "kv"
id = "<KV_ID>"

[[r2_buckets]]
binding = "r2"
bucket_name = "cloud-mail"

[vars]
domain = ["example.com"]
admin = "admin@example.com"
```

`db`、`kv`、`r2`、`assets`、`ws` 这些绑定名在代码中是固定的，请保持默认。`[assets]`、`[[durable_objects.bindings]]` 与 `[[migrations]]` 也不需要改动。

### 4. 配置密钥

```bash
pnpm wrangler secret put password
pnpm wrangler secret put jwt_secret
```

| 密钥 | 用途 |
| --- | --- |
| `password` | 首次初始化时创建管理员账号的密码；之后请在界面中修改密码，修改该密钥不会重置已有密码 |
| `jwt_secret` | 签发与校验登录 Token，同时是 `/api/init` 的校验密钥；修改后所有已登录会话立即失效 |

`jwt_secret` 建议使用 32 位以上的随机字符串，并避免包含 `?`、`%`、`#`、`/`、`\` 等字符。

### 5. 构建与部署（三选一）

**方式一：Wrangler**

```bash
# 在 mail-worker 目录执行
pnpm deploy
```

`wrangler.toml` 中的 `[build]` 会先安装 `mail-vue` 依赖，把前端构建到 `mail-worker/dist`，然后上传 Worker 与静态资源。部署成功后终端会输出 `*.workers.dev` 地址和自定义域名；查看实时日志：

```bash
pnpm wrangler tail
```

**方式二：Windows 一键脚本**

在仓库根目录执行：

```powershell
.\deploy.ps1 -InitSecret "<你的 jwt_secret>"
```

脚本会先构建一次前端，再用同一份 `dist` 重试部署，规避本机到 Cloudflare 的偶发断连；传入 `-InitSecret` 时，还会在部署完成后自动调用 `/api/init`。

| 参数 | 说明 |
| --- | --- |
| `-MaxAttempts` | 最大部署尝试次数，默认 6 |
| `-RetryDelaySeconds` | 首次重试等待秒数，之后线性递增 |
| `-SkipBuild` | 跳过构建，直接部署现有 `dist` |
| `-SkipVerify` | 跳过部署后的线上验证 |
| `-Message` | 写入 Cloudflare 部署历史的备注 |
| `-InitSecret` | 部署后执行数据库迁移的密钥 |

**方式三：GitHub Actions**

仓库内置 `.github/workflows/deploy-cloudflare.yml`，工作流默认监听 `main` 分支；如果仓库的默认分支是 `master`，请先同步修改 workflow 中的 `branches`。部署需要在仓库 Secrets 中配置：

`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`NAME`、`CUSTOM_DOMAIN`、`DOMAIN`（JSON 数组字符串）、`ADMIN`、`PASSWORD`、`JWT_SECRET`，以及可选的 `D1_DATABASE_ID`、`KV_NAMESPACE_ID`、`R2_BUCKET_NAME`、`AI_MODEL`、`EMAIL`、`ANALYSIS_CACHE`。

`CLOUDFLARE_API_TOKEN` 需要具备 Workers Scripts、D1、KV、R2 的编辑权限；`CLOUDFLARE_ACCOUNT_ID` 可以在 Cloudflare 控制台的账户概览或 Workers 页面地址中找到。

未提供 D1 / KV ID 时，工作流会尝试自动创建对应资源。

> GitHub Actions 方式会按 `wrangler-action.toml` 的模板把 `PASSWORD`、`JWT_SECRET` 写入普通变量。对密钥管理要求较高时，建议使用前两种方式，并在首次部署后通过 `pnpm wrangler secret put` 保存这些值。

> **注意**：`/api/init` 现在只接受 `x-init-secret` 请求头。如果工作流中的初始化步骤仍是把密钥拼在路径里的旧写法，请改为：
>
> ```bash
> curl -sL -H "x-init-secret: $JWT_SECRET" "$WORKER_URL/api/init"
> ```
>
> 或者部署完成后手动执行一次初始化。

### 6. 初始化数据库

```bash
curl -H "x-init-secret: <你的 jwt_secret>" https://mail.example.com/api/init
```

返回 `success` 即表示完成。该接口是幂等的，会创建缺失的表、索引和默认角色，并使用 `admin` + `password` 创建管理员账号。

- 自定义域名还没生效时，可以先用 Wrangler 输出的 `https://<worker>.<subdomain>.workers.dev/api/init`。
- 返回 `❌ JWT secret mismatch` 表示请求头里的值与 Worker 的 `jwt_secret` 不一致。
- Windows PowerShell 中如果 `curl` 被解析成别名，请改用 `curl.exe`。

每次升级包含数据库结构变更的版本后，都需要重新调用一次，否则可能出现 `no such column` 之类的错误。

### 7. 接入邮件收发

**收信**

1. 在 Cloudflare 控制台进入 **Email → Email Routing**，为目标域名启用邮件路由，按提示添加 MX / TXT 记录。
2. 在路由规则中把 **Catch-all** 指向你的 Worker（默认名称 `cloud-mail`）。
3. 确认该域名已写入 `[vars] domain`。

**发信**

- **Cloudflare Email Sending**：保留 `[[send_email]] name = "email"`，并在 Cloudflare 账号中开通 Email Sending、完成域名配置。
- **Resend**：在后台「系统设置」中为域名填写 Resend Token；在 Resend 控制台把 Webhook 指向 `https://mail.example.com/api/webhooks`，并把签名密钥配置为 Worker Secret `resend_webhook_secret`，用于回写投递状态。
- **仅站内互发**：不需要任何外部发信服务。
- **站外转发**：保留 `[[send_email]] name = "forward"` 绑定。

> Cloudflare Email Sending 未对账号开放时，直接使用 Resend 即可；只做收信或站内互发则不需要外部发信服务。

SPF、DKIM、DMARC 等 DNS 记录请按所选发信服务商的文档配置，避免重复 SPF 记录。

### 8. 登录并完成站点配置

打开 `https://mail.example.com`，使用 `admin` 邮箱与刚才设置的 `password` 登录，然后按需完成：

- 站点标题、Logo、登录背景与公告
- 注册开关、注册密钥、Turnstile、邮箱前缀规则
- 角色与权限、发信额度、AI 额度
- Telegram、Webhook、Resend
- AI 引擎、模型、入站分析与每日上限

### 9. 部署检查

- 访问 `https://mail.example.com`，页面与登录页正常加载。
- `/api/init` 返回 `success`，且 `pnpm wrangler tail` 没有持续报错。
- 能用 `admin` 邮箱和 `password` 登录。
- 创建第二个邮箱账号后，站内互发邮件成功。
- 从外部邮箱向你的域名发信，能在收件箱看到。
- 需要发信时，确认 Cloudflare Email Sending 或对应域名的 Resend Token 已生效。

### 10. 更新部署

```bash
git pull
cd mail-worker
pnpm install
pnpm deploy
```

部署完成后重新调用一次 `/api/init`。使用 `deploy.ps1` 时加上 `-InitSecret` 可以自动完成这一步。

## 配置参考

### 绑定（Bindings）

| 绑定名 | 类型 | 必需 | 用途 |
| --- | --- | --- | --- |
| `db` | D1 | ✅ | 用户、邮箱、邮件、规则、AI 记录等业务数据 |
| `kv` | KV | ✅ | 登录态、设置缓存、每日发信计数、分析缓存、public token |
| `r2` | R2 | ✅ | 附件、Logo / 背景、原始 MIME |
| `assets` | Workers Assets | ✅ | 前端构建产物 |
| `ws` | Durable Object `MailHub` | ✅ | 实时推送 |
| `email` | Send Email | 可选 | Cloudflare Email Sending 发信 |
| `forward` | Send Email | 可选 | 站外转发 |
| `ai` | Workers AI | 可选 | 默认 AI 引擎 |
| `VECTOR_INDEX` | Vectorize | 可选 | 语义检索 |

### 变量（`[vars]`）

| 变量 | 示例 | 说明 |
| --- | --- | --- |
| `domain` | `["example.com", "example.org"]` | 可开通的邮箱域名列表 |
| `admin` | `admin@example.com` | 超级管理员邮箱，跳过普通权限校验 |
| `ai_model` | `@cf/meta/llama-3.1-8b-instruct-fast` | 默认快速模型，可在后台覆盖 |
| `analysis_cache` | `false` | 是否缓存数据看板统计结果 |
| `orm_log` | `false` | 是否输出 SQL 日志，生产环境建议关闭 |
| `raw_email_days` | `7` | 原始 MIME 在对象存储中的保留天数，`0` 表示不保存 |
| `trash_retain_days` | `30` | 回收站保留天数 |
| `forward_source_limit` | `20` | 每个用户可创建的代收来源上限 |

### 密钥（Secrets）

| 密钥 | 必需 | 说明 |
| --- | --- | --- |
| `password` | ✅ | 初始化管理员账号的密码 |
| `jwt_secret` | ✅ | 登录 Token 签名与 `/api/init` 校验 |
| `resend_webhook_secret` | 可选 | 校验 Resend Webhook 签名 |

### 后台系统设置

登录管理员账号后，可以在「系统设置」中在线调整，无需重新部署：

| 分类 | 主要配置 |
| --- | --- |
| 站点 | 标题、Logo、登录背景、透明度、公告 |
| 注册与登录 | 注册开关、注册密钥、OAuth（GitHub / Google）、Turnstile、验证频控、登录域名限制 |
| 邮箱 | 添加邮箱、多邮箱、前缀长度与过滤规则、未知收件人策略、同步删除、自动清理、黑名单 |
| 发信 | 发信开关、Resend Token、Cloudflare Email Sending 状态 |
| 通知 | Telegram、Webhook、站外转发 |
| 存储 | R2 自定义域名、S3 兼容存储（Endpoint / Region / Bucket / AK / SK / Path Style） |
| AI | 引擎与模型、入站分析、排除域名、每日上限、简报、语义检索 |

## AI 能力

### 引擎选择

- **Workers AI**：默认方式，只需 `[ai]` 绑定，无需额外 Key。
- **OpenAI 兼容接口**：在后台填写 Base URL、API Key、快速模型与高质量模型即可，适配大多数兼容 OpenAI 协议的服务。

### 入站自动分析

新邮件进入后通过 `ctx.waitUntil` 异步处理，不阻塞收信与推送：

- 一句话摘要、分类（安全 / 账单 / 通知 / 个人 / 推广 / 垃圾邮件）、优先级
- 验证码与 Magic Link 提取
- 钓鱼风险等级与原因
- 结果会写入 AI 表，供列表、规则（`aiCategory`）和 MCP 读取

支持按角色设置每日入站分析上限、全站每日上限，以及「隐私排除域名」列表，命中的发件人不会送入模型。入站分析与每日简报默认关闭，需要在系统设置中开启。

### 配额与成本

- 角色维度：`aiDailyLimit`（交互式调用 / 日）与 `aiInboundLimit`（入站分析 / 日）。
- 全站维度：系统设置中的入站每日上限。
- 数据看板提供按功能、模型、用户的 Token 消耗与调用健康度统计。

### 语义检索（可选）

1. 创建一个 **1024 维** 的 Vectorize 索引（与 `bge-m3` 的向量维度一致）。
2. 在 `wrangler.toml` 中启用注释掉的 `[[vectorize]]` 段，绑定名使用 `VECTOR_INDEX`。
3. 在后台开启「语义检索」。

未配置时，AI 搜索与 MCP 的 `search_emails` 会自动回退到关键词匹配。

## 验证码短信转发

管理员从侧栏「管理 → 验证码短信转发」进入独立页面（`/otp-sms`）。可选多个普通收件箱或外部邮箱代收来源，共用一个接收手机号和一份可选发件人白名单。新安装默认关闭，升级保留原有配置和记录。

1. 部署更新并按「初始化数据库」执行一次 `/api/init` 更新 D1。
2. 在 4G 网关的「系统设置 → 业务 API Key」为 YeeMail 签发一把设备 Key。
3. 在 `mail-worker` 下执行以下命令。网关地址填 HTTPS 基址，如 `https://sms-api.pubapp.dev`。使用该域名时，Zero Trust 中对应的 Access 应用需添加授权 YeeMail Service Token 的 **Service Auth** 策略。

   ```powershell
   pnpm wrangler secret put OTP_SMS_GATEWAY_URL --config wrangler.toml
   pnpm wrangler secret put OTP_SMS_DEVICE_KEY --config wrangler.toml
   pnpm wrangler secret put OTP_SMS_ACCESS_CLIENT_ID --config wrangler.toml
   pnpm wrangler secret put OTP_SMS_ACCESS_CLIENT_SECRET --config wrangler.toml
   ```

4. 在独立页面选择监听邮箱并填写手机号。可填写允许的发件邮箱或域名。保存设置，发送测试短信，在「发送记录」查看结果。
5. 开启自动转发后，用真实验证码邮件验证。邮件须通过 Cloudflare 对原始发件域的验证。Gmail 代收还校验 SMTP 转发信封与 Gmail 来源，其他代收来源核对邮件原始收件人或抄送人。

需要识别特定服务的邮件时，在「验证码识别规则」添加该服务的发件邮箱或域名，选择匹配主题或正文，再填写带 `{code}` 的模板，例如 `登录口令是 {code}`。自定义规则优先，未提取到验证码时使用内置规则。同一批规则匹配到不同验证码时跳过转发。自定义规则也受发件人白名单和邮件来源校验约束。

Worker 发送 `POST /api/v1/outbox`，请求正文为 `{to, text}`，重试沿用同一个 `Idempotency-Key`。202 表示网关受理，200 表示幂等重放返回原任务。Worker 使用同一设备 API Key 调用 `GET /api/v1/outbox/{id}` 查询任务。使用 Access 保护的公网域名时，两种请求都携带 `CF-Access-Client-Id` 和 `CF-Access-Client-Secret`，设备 Key 放在 `Authorization: Bearer …`。

发送记录显示最近 7 天的来源邮箱、发码服务域名及发件地址、脱敏手机号和发送结果。管理员点击「发送内容 → 查看」可读取发送给网关的原始短信文本，随记录保留 7 天。升级前已处理且未保存短信内容的记录显示暂无内容。网关分别记录运营商提交与终端送达。YeeMail 在任务创建后 24 小时内查询送达回执，收到回执后可显示送达或送达失败，部分运营商可能不会提供回执。失败详情使用设备返回的错误码及运营商状态码。旧记录中未保存的来源和发件地址可从仍存在的关联数据读取。验证码任务仅处理新邮件，并在有效期内重试提交。受理后的发送时限由网关队列控制。

## 开放 API 与 MCP

### Public API

public token 是全局单例，只有已登录的超级管理员可以签发；再次签发会使旧 token 立即失效。管理员登录后可在浏览器 `localStorage` 的 `token` 中取得自己的 JWT。

```bash
# 1. 用管理员登录后的 JWT 换取 public token
curl -X POST https://mail.example.com/api/token/public \
  -H "Authorization: <管理员 JWT>"

# 2. 按条件查询邮件
curl -X POST https://mail.example.com/api/public/emailList \
  -H "Authorization: <public token>" \
  -H "Content-Type: application/json" \
  -d '{"toEmail":"%@example.com","num":1,"size":20}'

# 3. 批量创建用户（roleName 可选，用于指定角色）
curl -X POST https://mail.example.com/api/public/addUser \
  -H "Authorization: <public token>" \
  -H "Content-Type: application/json" \
  -d '{"list":[{"email":"user1@example.com","password":"Passw0rd!"}]}'
```

公开 API 返回统一结构：`{ "code": 200, "message": "success", "data": ... }`。

`emailList` 支持 `toEmail`、`sendEmail`、`sendName`、`subject`、`content`、`type`、`isDel`、`timeSort`、`num`、`size`，其中 `size` 最大 50。

### MCP Server

在「系统设置 → AI 配置 → MCP 访问密钥」生成 `cmk_` 开头的密钥（只显示一次），即可让支持 HTTP MCP 的 AI 客户端访问你的邮箱。

```bash
curl https://mail.example.com/api/mcp \
  -H "x-api-key: cmk_xxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

- 端点：`POST /api/mcp`（JSON-RPC 2.0）
- 鉴权：`x-api-key`，或 `Authorization: Bearer <key>`
- 工具：`search_emails`、`get_email`、`list_recent`
- 范围：默认 `mail:read`，只能读取当前用户自己的邮件

## 权限模型

超级管理员由 `[vars] admin` 指定，直接跳过权限校验。其他用户通过角色获得权限点，角色同时决定资源额度：

| 字段 | 作用 |
| --- | --- |
| `sendCount` + `sendType` | 发信策略：禁止（`ban`）、仅站内（`internal`）、每日额度（`day`）或总额度（`count`） |
| `accountCount` | 可创建的邮箱账号数量 |
| `availDomain` | 允许使用的邮箱域名 |
| `banEmail` | 拦截的发件地址或域名，`*` 表示全部拦截 |
| `aiDailyLimit` | 每日交互式 AI 调用次数（`-1` 禁止，`0` 不限） |
| `aiInboundLimit` | 每日入站 AI 分析封数 |
| `isDefault` | 新注册用户的默认角色 |

常用权限点包括 `email:send`、`email:delete`、`account:add`、`account:delete`、`user:query`、`role:add`、`setting:set`、`all-email:query`、`analysis:query`、`reg-key:add`、`ai:use`、`my:delete` 等；注册密钥可以绑定指定角色与可用次数。

## 目录结构

```text
cloud-mail
├── mail-worker                  # Cloudflare Worker 后端
│   ├── src
│   │   ├── api                  # Hono 路由
│   │   ├── const                # 业务、KV、实体与 AI 常量
│   │   ├── dao                  # 数据访问辅助
│   │   ├── email                # 入站邮件解析与入库
│   │   ├── entity               # Drizzle 表结构
│   │   ├── error                # 业务异常
│   │   ├── hono                 # Hono 实例与全局错误处理
│   │   ├── i18n                 # 服务端多语言
│   │   ├── init                 # 建表与版本迁移
│   │   ├── lib                  # D1 绑定分片、列表列、数据作用域
│   │   ├── model                # 统一响应体
│   │   ├── security             # JWT 与权限校验中间件
│   │   ├── service              # 业务逻辑（ai/ 为 AI 子模块）
│   │   ├── template             # 邮件模板
│   │   ├── utils                # 工具函数
│   │   ├── websocket            # MailHub Durable Object 与推送
│   │   └── index.js             # Worker 入口（fetch / email / scheduled）
│   ├── test                     # 单元测试
│   ├── test-integration         # Workers 集成测试
│   └── wrangler.toml            # 生产配置
│
├── mail-vue                     # Vue 3 前端
│   ├── src
│   │   ├── axios                # Axios 实例与拦截器
│   │   ├── components           # 通用组件与 AI 组件
│   │   ├── db                   # Dexie 本地草稿与待发队列
│   │   ├── echarts              # 图表注册
│   │   ├── enums                # 前端枚举
│   │   ├── i18n                 # 中英文案
│   │   ├── icons                # 图标
│   │   ├── init                 # 启动初始化
│   │   ├── layout               # 布局与侧边栏
│   │   ├── perm                 # 前端权限路由
│   │   ├── request              # 接口封装
│   │   ├── router               # 路由配置
│   │   ├── store                # Pinia 状态
│   │   ├── utils                # 工具函数
│   │   ├── views                # 页面组件
│   │   ├── websocket            # 实时连接
│   │   ├── App.vue
│   │   ├── main.js
│   │   └── style.css
│   ├── scripts                  # i18n 校验等脚本
│   └── vite.config.js
│
├── doc                          # 图片资源
├── docs                         # 设计与实施方案
├── .github/workflows            # GitHub Actions 部署
├── deploy.ps1                   # Windows 一键部署脚本
└── LICENSE
```

## 本地开发

**后端**

```bash
cd mail-worker
pnpm install
# wrangler-dev.toml 中是维护者的测试资源 ID；本地开发默认使用本地模拟，
# 如需连接远程资源或部署，请替换成自己的 D1 / KV
pnpm dev
```

本地开发可以把 `jwt_secret` 写在 `mail-worker/.dev.vars`（已被 `.gitignore` 忽略），不要提交到仓库。生产环境请使用 `pnpm wrangler secret put`。

**前端**

```bash
cd mail-vue
pnpm install
pnpm dev
```

前端默认运行在 `http://localhost:3001`，`.env.dev` 中的 `VITE_BASE_URL` 指向 `http://127.0.0.1:8787/api`。

**测试与检查**

```bash
cd mail-worker
pnpm test              # 单元测试
pnpm test:integration  # Workers 集成测试

cd ../mail-vue
pnpm check:i18n        # 校验中英文案是否对齐
```

## 常见问题

**提示 KV / D1 未绑定**

确认 `wrangler.toml` 中的绑定名仍是 `kv`、`db`、`r2`，然后重新部署。代码通过绑定名访问资源，改名会导致运行时找不到对象。

**升级后报 `no such column`**

数据库结构没有升级，调用一次 `/api/init`（带 `x-init-secret` 请求头）即可。

**收不到邮件**

依次检查：域名的 MX 记录与 Email Routing 是否生效、Catch-all 是否指向 Worker、域名是否写进 `[vars] domain`、收件地址是否存在且角色允许该域名、全站收信开关是否关闭、是否命中全局黑名单。

**发不出邮件**

检查发信开关、角色额度、收件人是否为站外地址，以及是否配置了 Cloudflare Email Sending 或对应域名的 Resend Token。

**附件或图片打不开**

确认 R2 绑定有效；如果使用 S3 兼容存储，检查 Endpoint、Region、Bucket、密钥和 Path Style 配置。配置了自定义附件域名时，还要确认该域名可访问。

**AI 功能不可用**

确认已配置 `[ai]` 绑定或 OpenAI 兼容接口，并检查角色与全站的每日额度。入站分析默认关闭，需要在后台手动开启。

**WebSocket 不推送**

确认 `wrangler.toml` 的 `run_worker_first` 包含 `/realtime`，并且 `ws` Durable Object 绑定未被修改。

**部署时报 `fetch failed` / `timed out`**

多为本机到 Cloudflare API 的网络波动。可重试，或使用 `deploy.ps1` 复用同一份构建产物重试；CI 场景可改用 `wrangler-action.toml`。

**修改 `jwt_secret` 后所有人都掉线了**

这是预期行为。`jwt_secret` 用于签发登录 Token，修改后旧 Token 全部失效，重新登录即可。

## 安全建议

- 使用高强度随机 `jwt_secret` 和管理员密码，并且只通过 `wrangler secret` 保存，不要写进 `wrangler.toml`。
- 对外开放注册时启用 Turnstile，或改为「注册密钥」模式；必要时在 Cloudflare WAF 中限制 `/api/login`、`/api/register` 的请求频率。
- 管理员邮箱尽量使用独立地址，并妥善保管；开启 GitHub / Google OAuth 时检查回调地址配置。
- public token 与 MCP 访问密钥具备实际的邮箱访问能力，不要写进前端代码或提交到仓库；一旦泄露，立即重新签发 public token 或删除对应密钥。
- R2 存储桶保持私有，附件优先通过 Worker 代理访问；配置自定义附件域名前先评估公开访问的风险。
- 生产环境关闭 `orm_log`，避免 SQL 与业务数据进入日志；同时关注 `[observability]` 的日志保留策略。
- 定期备份 D1：

  ```bash
  cd mail-worker
  pnpm wrangler d1 export cloud-mail --remote --output=backup.sql
  ```

- 为角色设置合理的发信与 AI 额度，避免账号被滥用或产生意外费用。
