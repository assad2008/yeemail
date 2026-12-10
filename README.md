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

> 本项目基于 [maillab/cloud-mail](https://github.com/maillab/cloud-mail) 演进而来，详见文末[致谢](#致谢)。

## 功能特性

### 邮件收发

- **多域名 · 多账号**：`domain` 可配置多个域名，用户可在角色允许的域名下创建多个邮箱地址；支持账号置顶、独立签名、默认收件箱、全部收取与单邮箱收取切换。
- **完整邮件体验**：HTML / 纯文本邮件、抄送与密送、附件上传与在线预览（超过 2 MB 的附件需下载后查看）、会话（Thread）视图、打印、原始邮件 `.eml` 下载（受 `raw_email_days` 保留期与 25 MB 上限约束）。邮件正文里的外链图片会改写成签名代理地址（`/proxy`，链接 1 小时有效，代理端 10 秒超时、10 MB 上限、最多 5 次重定向），避免收信时把发件人服务器暴露给阅读者。
- **草稿与撤销发送**：草稿在服务端保存并在本地 Dexie 缓存；发送后有 3 / 5 / 8 / 10 秒（默认 8 秒）的撤销窗口，关闭页面也会在下次打开时补发。
- **定时发送**：写入 `outbox` 队列，由每分钟触发的 Cron 派发；失败按 1 / 5 / 15 分钟退避重试（默认最多 3 次），可在界面查看与手动重试。
- **整理与检索**：标签与文件夹、星标、归档、回收站（默认保留 30 天，可配置）、联系人（支持 CSV 导入与自动记录）、关键词与高级条件搜索（发件人、收件人、主题、正文、日期区间、是否有附件、是否未读/星标），搜索条件可命名保存。
- **邮件规则**：按发件人、发件人名称、收件人、主题、正文、原始邮件头组合条件（包含 / 等于 / 前缀 / 后缀 / 存在），自动执行转发、删除、标记已读、归档，并支持「命中后停止」；基于 AI 分类的规则在分析完成后二次执行，但只允许归档 / 标已读，避免模型误判导致误删或误转发。
- **转发式代收**：把 Gmail、QQ、163、Outlook、iCloud、飞书、新浪以及任意自定义邮箱的来信聚合到本服务。无需保存外部邮箱密码，通过专属接收地址秒级到达，支持来源配色、自动标签、严格来源校验、暂停 / 恢复与一键更换接收地址（每个用户默认上限 20 个来源）。
- **实时推送**：基于 Durable Object + WebSocket，新邮件到达即推送到浏览器，支持浏览器桌面通知与 PWA。

### AI 邮件助手

支持 Workers AI 与任意 OpenAI 兼容接口，可分别配置「快速模型」和「高质量模型」。

- **入站自动分析**：新邮件到达后通过 `ctx.waitUntil` 异步生成摘要、分类（安全 / 账单 / 通知 / 个人 / 推广 / 垃圾邮件）、优先级（高 / 普通 / 低）与钓鱼风险（安全 / 注意 / 危险），并提取验证码与 Magic Link 及其是否为跨域链接，不阻塞收信主链路。命中「隐私排除域名」的发件人不会送入模型。
- **阅读辅助**：单封或整个会话的 AI 总结（流式 SSE，命中缓存直接返回 JSON）、正文分段翻译与划词翻译、就当前邮件提问（Ask this Email）。
- **写信辅助**：3 条智能快捷回复、AI 写作（润色 / 扩写 / 精简 / 改语气 / 翻译）、发送前体检（漏写主题、正文为空、没有收件人、提到附件但未上传、未替换占位符、身份证/银行卡等敏感号码），AI 不可用时自动退回本地确定性检查。
- **邮箱级智能**：自然语言搜索（自动解析成白名单筛选条件）、每日 AI 简报（可配置生成小时，默认 UTC 8 点）、从邮件中提取日程并生成 `.ics`（`GET /api/ai/calendar`）。
- **语义检索**：配置 1024 维 Vectorize 索引（`@cf/baai/bge-m3`）后按语义搜索历史邮件，未配置或开关关闭时自动回退到关键词搜索，`/api/ai/semanticSearch` 返回 `enabled: false`。
- **可观测与配额**：按功能、模型、用户统计 Token 消耗、调用次数、缓存命中与平均延迟；支持角色级每日交互调用上限（`aiDailyLimit`，默认 50，`-1` 禁止 / `0` 不限）、入站分析上限（`aiInboundLimit`，默认 200）和全站每日入站上限（默认 300）。调用失败且未产出内容时会退回额度。

### 自动化与通知

- **Telegram 推送**：把收到的邮件推送到 Telegram 机器人（支持多个 chat id），可自定义显示发件人 / 收件人 / 正文，并提供 30 天有效的 Web 预览页。
- **Webhook**：以 JSON POST 推送入站邮件，可配置 Authorization 密钥与重试次数（0–5），单次请求 10 秒超时。URL 必须是 https 公网地址，内网/回环/元数据地址与明文 http 会被拒绝，请求不跟随 3xx 跳转。
- **站外转发**：通过 Cloudflare `send_email` 绑定（`forward`）转发到其他已校验地址。
- **Resend**：按域名配置 Resend Token 发信，并接收投递状态 Webhook（送达、退信、投诉、延迟）；配置 `resend_webhook_secret` 后强制校验 Svix 签名与 5 分钟时间窗。
- **第三方登录**：GitHub、Google OAuth 登录与账号绑定。
- **人机验证**：集成 Cloudflare Turnstile，在登录、注册、添加邮箱等入口校验，并可设置同一 IP 的验证频控次数。

### 管理、安全与扩展

- **用户管理**：新增、停用、删除、恢复、改密、重置发信额度、查看名下邮箱。
- **RBAC 权限**：角色绑定权限点，并可限制账号数量、可用域名、拦截的发件地址（发件人或域名，`*` 表示全部）、发信策略与 AI 额度。
- **注册密钥**：生成带次数、角色、有效期的注册码，控制开放注册的入口，并可查看使用记录。
- **全局审计**：管理员可查看全站邮件并按条件检索、批量删除。
- **系统设置**：站点标题 / Logo / 登录背景与透明度 / 公告、注册与收信开关、邮箱前缀规则、黑名单、自动清理、R2 与 S3 兼容存储、通知、OAuth、AI 配置。
- **数据看板**：ECharts 展示收发趋势、用户与邮件增长、发件人分布，以及 AI Token 用量与健康度。
- **验证码短信转发**：把指定邮箱收到的验证码提取后，通过自建 SMS 网关转发到手机（详见下文）。
- **开放能力**：内置 MCP Server（HTTP JSON-RPC）、public token 公开 API。
- **PWA 与多端体验**：响应式布局、明暗主题、中英文双语（服务端同时下发中英文错误文案）、可安装到桌面。

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 运行时 | Cloudflare Workers（ES Modules），`compatibility_date = 2025-06-04` |
| Web 框架 | [Hono](https://hono.dev/) |
| ORM | [Drizzle ORM](https://orm.drizzle.team/) |
| 数据库 | [Cloudflare D1](https://developers.cloudflare.com/d1/)（SQLite） |
| 缓存与会话 | [Cloudflare KV](https://developers.cloudflare.com/kv/) |
| 对象存储 | [Cloudflare R2](https://developers.cloudflare.com/r2/) 或任意 S3 兼容存储（`@aws-sdk/client-s3`） |
| 实时通信 | Durable Objects + WebSocket |
| AI | Workers AI / OpenAI 兼容接口，Vectorize（可选，`@cf/baai/bge-m3`） |
| 邮件能力 | Cloudflare Email Routing / Email Sending、Resend、`postal-mime`、`linkedom` |
| 服务端其他 | `i18next`（错误文案中英双语）、`ua-parser-js`、`dayjs`、`uuid` |
| 前端 | Vue 3、Vite、Element Plus、Pinia、Vue Router、Vue I18n、ECharts、Dexie、DOMPurify |
| 测试 | Vitest + `@cloudflare/vitest-pool-workers` |
| 部署工具 | Wrangler 4（随 `mail-worker` 依赖安装） |

## 系统架构

![Yee Mail 系统架构](./assets/system-architecture.png)

> 架构图为矢量绘制，源文件见 [`assets/system-architecture.json`](./assets/system-architecture.json)，矢量版见 [`assets/system-architecture.svg`](./assets/system-architecture.svg)。图由 [fireworks-tech-graph](https://github.com/yizhiyanhua-ai/fireworks-tech-graph) 生成，修改后重新执行 `render architecture` 即可。

图中三层分别是**访问入口**（发件人、浏览器 / PWA、MCP 与公开 API）、**Cloudflare 边缘**（Email Routing、Worker 运行时、MailHub Durable Object）、**数据 · AI · 投递**（D1、KV、R2/S3、Workers AI 与外部投递通道）。真实部署时 Workers AI 也可替换为任意 OpenAI 兼容接口，语义检索可额外绑定 Vectorize。

**请求路由**

Worker 入口按路径分流：`/realtime` 交给 Durable Object 做 WebSocket 升级，`/proxy` 走签名校验后的外链图代理，`/api/*` 交给 Hono，`/oss/*`、`/static/*`、`/attachments/*` 直接从 R2 取对象（`raw/` 前缀始终 404，原始邮件只能通过鉴权接口 `/api/email/raw` 读取），其余路径交给静态资源绑定（Workers Assets 提供 Vue 前端）。`wrangler.toml` 中的 `run_worker_first` 正是这几个前缀。

**一次收信的链路**

1. Cloudflare Email Routing 把邮件投递给 Worker 的 `email()` 处理器。
2. 解析 MIME，识别收件账号或代收通道；先查角色黑名单与域名可用性，附件写入 R2，邮件落库 D1，可选地把原始 MIME 存到 `raw/<emailId>.eml`。
3. 执行全局黑名单与用户邮件规则：按发件人、发件人名称、收件人、主题、正文、邮件头、AI 分类执行转发、删除、标已读、归档。
4. 推送 WebSocket，并触发 Telegram、Webhook、站外转发或验证码短信。
5. 入站 AI 异步生成摘要、分类、验证码与风险提示；AI 分类落库后，带 `aiCategory` 条件的规则可再次执行归档 / 标已读。

**一次发信的链路**

1. 前端调用 `/api/email/send`，服务端校验权限点 `email:send`、账号归属、发件人黑名单与发信额度。
2. 有 Cloudflare `email` 绑定时优先走 Email Sending；否则使用该域名配置的 Resend Token。
3. 仅投递给站内用户时，无需外部发信服务。
4. 定时发送先写入 `outbox`，由每分钟触发的 Cron 在到点后派发；失败按 1 / 5 / 15 分钟退避重试。

**定时任务（`[triggers] crons`）**

| Cron | 频率 | 执行内容 |
| --- | --- | --- |
| `* * * * *` | 每分钟 | 派发到点的 `outbox`；处理验证码短信任务（仅在配置了 `OTP_SMS_GATEWAY_URL` 时） |
| `0 * * * *` | 每小时 | AI 日常维护与每日 AI 简报（KV 去重，每人每天一次）；每小时还会跑验证记录清理、UTC 0 点重置每日发信额度、补全「全部收取」、自动清理、回收站清理、原始 MIME 清理、看板缓存刷新、未绑定 OAuth 用户清理 |

## 部署

下面按「首次部署」的顺序说明，所有命令都来自本仓库，按步骤执行即可。已经创建好 Cloudflare 资源的项目，可以直接跳到第 5 步「构建与部署」。

本仓库支持两种部署方式：

| 方式 | 适用场景 | 说明 |
| --- | --- | --- |
| Wrangler CLI | 首次部署、本地手动部署 | 手动创建 D1 / KV / R2，再执行 `pnpm deploy` |
| `deploy.ps1` | Windows 本地部署 | 自动构建、失败重试，可通过 `-InitSecret` 自动初始化 |

如需 CI 自动部署，可在自己 Fork 的仓库里按第 5 步末尾的说明，基于 `wrangler-action.toml` 模板接 GitHub Actions；本仓库当前不包含 `.github/workflows` 目录。

### 前置条件

| 依赖 | 要求 |
| --- | --- |
| Cloudflare 账号 | 具备 Workers、D1、KV、R2 权限；如需发信还需开通 Email Sending 或使用 Resend |
| 域名 | 已托管在 Cloudflare（NS 接入），并计划启用 Email Routing |
| Node.js | ≥ 20.19，推荐 22 或 24 |
| pnpm | ≥ 10 |
| Wrangler | 随 `mail-worker` 依赖安装（`wrangler ^4`），无需全局安装 |

### 1. 克隆并安装

```bash
git clone https://github.com/assad2008/yeemail.git
cd yeemail/mail-worker
pnpm install
pnpm wrangler login
```

下面的第 2–4 步默认都在 `mail-worker` 目录执行。前端依赖会在构建时由 `wrangler.toml` 的 `[build]` 自动安装，无需预先 `pnpm install`。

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
| `main` / `compatibility_date` | 保持默认（`src/index.js` / `2025-06-04`） |
| `[[routes]]` → `pattern` | 自定义域名，例如 `mail.example.com` |
| `[[d1_databases]]` → `database_id`、`database_name` | 上一步创建的 D1 ID 与库名 |
| `[[kv_namespaces]]` → `id` | 上一步创建的 KV ID |
| `[[r2_buckets]]` → `bucket_name` | R2 存储桶名称 |
| `[vars]` → `domain` | 邮箱域名数组，例如 `["example.com"]` |
| `[vars]` → `admin` | 超级管理员邮箱，建议使用 `domain` 中的域名 |
| `[[send_email]]` | `email`（Cloudflare Email Sending）与 `forward`（站外转发）；不用的可以删掉 |
| `[ai]` | Workers AI 绑定，保留即可 |
| `[[vectorize]]` | 语义检索索引，默认注释掉，见「语义检索」一节 |
| `[triggers]` → `crons` | 必须保留 `["0 * * * *", "* * * * *"]`，否则定时发送与清理不会执行 |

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

`db`、`kv`、`r2`、`assets`、`ws` 这些绑定名在代码中是固定的，请保持默认。`[assets]`、`[[durable_objects.bindings]]` 与 `[[migrations]]` 也不需要改动；其中 `[assets] run_worker_first` 必须保留 `/api/*`、`/oss/*`、`/static/*`、`/attachments/*`、`/proxy`、`/realtime` 这六个前缀。

### 4. 配置密钥

```bash
pnpm wrangler secret put password
pnpm wrangler secret put jwt_secret
```

| 密钥 | 必需 | 用途 |
| --- | --- | --- |
| `password` | ✅ | 首次初始化时创建管理员账号的密码；之后请在界面中修改密码，修改该密钥不会重置已有密码 |
| `jwt_secret` | ✅ | 签发与校验登录 Token，同时是 `/api/init` 的校验密钥；修改后所有已登录会话立即失效 |
| `resend_webhook_secret` | 可选 | 校验 Resend Webhook 的 Svix 签名；未配置时 `/api/webhooks` 一律 401 |
| `OTP_SMS_GATEWAY_URL` | 可选 | 验证码短信网关 HTTPS 基址 |
| `OTP_SMS_DEVICE_KEY` | 可选 | 验证码短信网关上签发给本站的设备 Key |
| `OTP_SMS_ACCESS_CLIENT_ID` | 可选 | Cloudflare Access 的 Service Token ID |
| `OTP_SMS_ACCESS_CLIENT_SECRET` | 可选 | Cloudflare Access 的 Service Token Secret |

`jwt_secret` 建议使用 32 位以上的随机字符串，并避免包含 `?`、`%`、`#`、`/`、`\` 等字符。`OTP_SMS_*` 四项通常一起配置，缺任一项时验证码短信功能会报「网关地址或设备 API Key 未配置」。

### 5. 构建与部署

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

脚本会先构建一次前端，再用同一份 `dist` 重试部署（重试时复用同一份构建产物，Cloudflare 按内容哈希去重，只补传剩余资源），规避本机到 Cloudflare 的偶发断连；部署完成后会做线上验证，并在传入 `-InitSecret` 时自动调用 `/api/init`。

| 参数 | 说明 |
| --- | --- |
| `-MaxAttempts` | 最大部署尝试次数，默认 6 |
| `-RetryDelaySeconds` | 首次重试等待秒数（默认 5），之后线性递增，单次上限 30 秒 |
| `-ConfigFile` | wrangler 配置文件名（相对 `mail-worker`），默认 `wrangler.toml` |
| `-SkipBuild` | 跳过构建，直接部署现有 `dist`（需已存在 `mail-worker/dist/index.html`） |
| `-SkipVerify` | 跳过部署后的线上验证 |
| `-Message` | 写入 Cloudflare 部署历史的备注 |
| `-InitSecret` | 部署后带 `x-init-secret` 头调用 `/api/init` 的密钥 |

脚本还会比对本地与线上的入口资源哈希，用来确认新代码确实已生效。

**可选：GitHub Actions**

本仓库不包含 `.github/workflows`（历史上曾内置 `deploy-cloudflare.yml`，已在「清理 CI 配置」提交中移除）。如果需要在 CI 中部署，可以基于 `mail-worker/wrangler-action.toml` 模板自建 workflow：该模板用 `${NAME}`、`${CUSTOM_DOMAIN}`、`${D1_DATABASE_ID}`、`${KV_NAMESPACE_ID}`、`${R2_BUCKET_NAME}`、`${DOMAIN}`、`${ADMIN}`、`${PASSWORD}`、`${JWT_SECRET}`、`${AI_MODEL}`、`${ANALYSIS_CACHE}`、`${PROJECT_LINK}` 占位，部署前需替换成实际值。

> 用模板做 CI 部署时，`PASSWORD`、`JWT_SECRET` 会以普通变量写进配置。对密钥管理要求较高时，建议改用前两种方式，或部署后再执行一次 `pnpm wrangler secret put password` / `jwt_secret`。

> **注意**：`/api/init` 只接受 `x-init-secret` 请求头，不接受把密钥拼在路径里的旧写法：
>
> ```bash
> curl -sL -H "x-init-secret: $JWT_SECRET" "$WORKER_URL/api/init"
> ```

### 6. 初始化数据库

```bash
curl -H "x-init-secret: <你的 jwt_secret>" https://mail.example.com/api/init
```

返回 `success` 即表示完成。该接口是幂等的，会创建缺失的表、索引、默认权限点与默认角色，并使用 `admin` + `password` 创建管理员账号；`admin` 或 `password` 为空时只建表、不建管理员。

- 自定义域名还没生效时，可以先用 Wrangler 输出的 `https://<worker>.<subdomain>.workers.dev/api/init`。
- 返回 `❌ JWT secret mismatch` 表示请求头里的值与 Worker 的 `jwt_secret` 不一致。
- Windows PowerShell 中如果 `curl` 被解析成别名，请改用 `curl.exe`。

每次升级包含数据库结构变更的版本后，都需要重新调用一次，否则可能出现 `no such column` 之类的错误。当前 `init()` 会顺序执行 `intDB` 到 `v5_7DB` 共 30+ 段迁移，全部幂等。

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

- 站点标题、Logo、登录背景与透明度、公告（位置 / 宽度 / 时长）
- 注册开关、注册密钥、OAuth（GitHub / Google）、Turnstile、验证频控、登录域名限制
- 邮箱前缀规则、未知收件人策略、同步删除、自动清理、黑名单
- 角色与权限、发信额度、AI 额度
- Telegram、Webhook、Resend、站外转发
- 存储：R2 自定义域名或 S3 兼容存储
- AI 引擎与模型、入站分析开关与上限、排除域名、每日简报、语义检索、MCP 访问密钥

### 9. 部署检查

- 访问 `https://mail.example.com`，页面与登录页正常加载。
- `/api/init` 返回 `success`，且 `pnpm wrangler tail` 没有持续报错。
- 能用 `admin` 邮箱和 `password` 登录。
- 创建第二个邮箱账号后，站内互发邮件成功。
- 从外部邮箱向你的域名发信，能在收件箱看到；同时确认 WebSocket 能实时收到推送。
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
| `db` | D1 | ✅ | 用户、邮箱、邮件、草稿、规则、标签、联系人、AI 记录等业务数据 |
| `kv` | KV | ✅ | 登录态（`auth-uid:`）、设置缓存（`setting:`）、每日发信计数、看板缓存、public token |
| `r2` | R2 | ✅ | 附件（`attachments/`）、Logo 与背景（`static/`）、原始 MIME（`raw/`） |
| `assets` | Workers Assets | ✅ | 前端构建产物 |
| `ws` | Durable Object `MailHub` | ✅ | 实时推送 |
| `email` | Send Email | 可选 | Cloudflare Email Sending 发信，存在时优先于 Resend |
| `forward` | Send Email | 可选 | 站外转发 |
| `ai` | Workers AI | 可选 | 默认 AI 引擎与 embedding |
| `VECTOR_INDEX` | Vectorize | 可选 | 语义检索（1024 维） |

### 变量（`[vars]`）

| 变量 | 示例 | 说明 |
| --- | --- | --- |
| `domain` | `["example.com", "example.org"]` | 可开通的邮箱域名列表，未写入的域名无法建号 |
| `admin` | `admin@example.com` | 超级管理员邮箱，跳过普通权限校验 |
| `ai_model` | `@cf/meta/llama-3.1-8b-instruct-fast` | 默认快速模型；后台配置了 `aiFastModel` 时以后台为准 |
| `analysis_cache` | `false` | 是否缓存数据看板统计结果 |
| `orm_log` | `false` | 是否输出 SQL 日志，生产环境建议关闭 |
| `raw_email_days` | `7` | 原始 MIME 在对象存储中的保留天数，`0` 或不填表示不保存（单封上限 25 MB） |
| `trash_retain_days` | `30` | 回收站保留天数，非法或 ≤ 0 时回退为 30 |
| `forward_source_limit` | `20` | 每个用户可创建的代收来源上限 |
| `project_link` | `false` | 兼容上游的开关：会以 `projectLink` 字段随站点配置下发，当前前端未使用；填 `false` 以外的值都按 `true` 处理 |

### 密钥（Secrets）

| 密钥 | 必需 | 说明 |
| --- | --- | --- |
| `password` | ✅ | 初始化管理员账号的密码（`/api/init` 使用，之后改密请走界面） |
| `jwt_secret` | ✅ | 登录 Token 签名与 `/api/init` 校验 |
| `resend_webhook_secret` | 可选 | 校验 Resend Webhook 的 Svix 签名；**未配置时 `/api/webhooks` 直接拒绝请求**（投递状态不会回写） |
| `OTP_SMS_GATEWAY_URL` / `OTP_SMS_DEVICE_KEY` / `OTP_SMS_ACCESS_CLIENT_ID` / `OTP_SMS_ACCESS_CLIENT_SECRET` | 可选 | 验证码短信转发所需 |

### 后台系统设置

登录管理员账号后，可以在「系统设置」中在线调整，无需重新部署：

| 分类 | 主要配置 |
| --- | --- |
| 站点 | 注册开关、登录域名限制、注册密钥模式、添加邮箱、多邮箱、同步删除、邮箱前缀 |
| 个性化 | 标题、Logo、登录背景、登录框透明度、公告 |
| 注册与登录 | OAuth（GitHub / Google）、Turnstile（站点 Key / Secret Key）、注册 / 登录 / 添加邮箱的验证方式与频控 |
| 邮箱 | 添加邮箱、多邮箱、前缀长度与过滤规则、未知收件人策略、自动清理与排除规则、黑名单（发件人 / 主题 / 正文） |
| 发信 | 发信开关、按域名配置 Resend Token、Cloudflare Email Sending 状态 |
| 通知 | Telegram（Bot Token / Chat ID / 展示字段）、Webhook（URL / 密钥 / 重试；URL 仅支持 https 公网地址）、站外转发 |
| 存储 | R2 自定义域名、S3 兼容存储（Endpoint / Region / Bucket / AK / SK / Path Style） |
| AI | 引擎与模型、入站分析开关与上限、排除域名、每日简报与生成小时、语义检索、MCP 访问密钥 |

### 脚本与命令

| 命令 | 目录 | 说明 |
| --- | --- | --- |
| `pnpm dev` | `mail-worker` | `wrangler dev -c wrangler-dev.toml`，本地模拟运行 |
| `pnpm start` | `mail-worker` | `wrangler dev`（使用默认 `wrangler.toml`） |
| `pnpm deploy` | `mail-worker` | 构建前端并部署到 Cloudflare |
| `pnpm deploy:test` | `mail-worker` | 用 `wrangler-test.toml` 部署到测试环境 |
| `pnpm test` | `mail-worker` | Vitest 单元测试（`test/**/*.spec.js`，Node 环境） |
| `pnpm test:integration` | `mail-worker` | Workers 集成测试（`test-integration/**/*.spec.js`，`@cloudflare/vitest-pool-workers`） |
| `pnpm dev` | `mail-vue` | Vite 开发服务器，默认 `http://localhost:3001` |
| `pnpm remote` | `mail-vue` | 以 `remote` 模式启动，接口指向 `.env.remote` 中的地址 |
| `pnpm build` | `mail-vue` | 以 `release` 模式构建，产物输出到 `../mail-worker/dist`（`prebuild` 会先跑 i18n 校验） |
| `pnpm check:i18n` | `mail-vue` | 校验中英文案是否对齐 |

## AI 能力

### 引擎选择

- **Workers AI**：默认方式，只需 `[ai]` 绑定，无需额外 Key。未在后台指定模型时使用 `@cf/meta/llama-3.1-8b-instruct-fast`（即 `[vars] ai_model`，再回退到内置默认）。
- **OpenAI 兼容接口**：在后台填写 Base URL、API Key、快速模型与高质量模型即可，适配大多数兼容 OpenAI 协议的服务（如 DeepSeek、自建网关等）。

系统分两档模型：**快速模型**用于入站分析、智能回复等低延迟场景，**高质量模型**用于总结、写作、问答等；未填高质量模型时回退到快速模型。

### 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/ai/meta` | 批量取邮件的摘要、分类、验证码、风险等级 |
| POST | `/api/ai/summarize` | 单封 / 整条会话总结（未命中缓存时 SSE 流式返回） |
| POST | `/api/ai/translate` | 按段落翻译正文，SSE 逐段下发 |
| POST | `/api/ai/translateBody` | 把译文写回 HTML 文本节点，保留链接与样式 |
| POST | `/api/ai/translateText` | 划词翻译，纯流式，不写缓存 |
| POST | `/api/ai/smartReplies` | 3 条快捷回复 |
| POST | `/api/ai/compose` | 润色 / 扩写 / 精简 / 改语气 / 翻译，流式 |
| POST | `/api/ai/parseSearch` | 自然语言查询解析成筛选条件 |
| POST | `/api/ai/ask` | 就当前邮件提问（Ask this Email） |
| POST | `/api/ai/preSendCheck` | 发送前体检，AI 不可用时降级为本地规则 |
| GET | `/api/ai/calendar` | 提取日程并下载 `.ics` |
| GET | `/api/ai/digest` | 今日 AI 简报 |
| POST | `/api/ai/semanticSearch` | 语义检索，未启用时返回 `enabled: false` |
| GET/POST/DELETE | `/api/ai/keys` | 管理 MCP 访问密钥 |

所有 `/api/ai/*` 接口都要求 `ai:use` 权限点，并按角色与全站配额计费。

### 入站自动分析

新邮件进入后通过 `ctx.waitUntil` 异步处理，不阻塞收信与推送：

- 一句话摘要、详细摘要、分类（安全 / 账单 / 通知 / 个人 / 推广 / 垃圾邮件）、优先级（高 / 普通 / 低）
- 验证码与 Magic Link 提取，并标记是否为跨域链接
- 钓鱼风险等级（安全 / 注意 / 危险）与原因
- 结果写入 `email_ai` 表，供列表、规则（`aiCategory` 条件）和 MCP 读取

支持按角色设置每日入站分析上限、全站每日上限，以及「隐私排除域名」列表，命中的发件人不会送入模型。入站分析与每日简报默认关闭，需要在系统设置中开启。索引写入 Vectorize 失败只记日志，不影响收信。

### 配额与成本

- 角色维度：`aiDailyLimit`（交互式调用 / 日，默认 50）与 `aiInboundLimit`（入站分析 / 日，默认 200）。取值 `-1` 表示禁止、`0` 表示不限。
- 全站维度：系统设置中的入站每日上限（默认 300）。
- 单次调用失败且未产出任何内容时会退回额度；已开始输出后再中断不退，避免「已生成但前端断开」被重复白用。
- 数据看板提供按功能、模型、用户的 Token 消耗、调用次数、缓存命中与平均延迟统计。

### 语义检索（可选）

1. 创建一个 **1024 维** 的 Vectorize 索引（与 `@cf/baai/bge-m3` 的向量维度一致）。
2. 在 `wrangler.toml` 中启用注释掉的 `[[vectorize]]` 段，绑定名使用 `VECTOR_INDEX`。
3. 在后台开启「语义检索」。

未配置 `VECTOR_INDEX` 或未绑定 `ai` 时，AI 搜索与 MCP 的 `search_emails` 会自动回退到关键词匹配。

## 验证码短信转发

管理员从侧栏「管理 → 验证码短信转发」进入独立页面（`/otp-sms`），该入口在前端只对持有 `*` 权限的超级管理员显示。可选多个普通收件箱或外部邮箱代收来源，共用一个接收手机号和一份可选发件人白名单（最多 30 项）。注意被监听的邮箱必须属于超级管理员本人（`[vars] admin`），其他用户的邮箱不会被处理。新安装默认关闭，升级保留原有配置和记录。

1. 部署更新并按「初始化数据库」执行一次 `/api/init` 更新 D1。
2. 在 4G 网关的「系统设置 → 业务 API Key」为 YeeMail 签发一把设备 Key。
3. 在 `mail-worker` 下执行以下命令。网关地址填 HTTPS 基址，如 `https://sms-api.pubapp.dev`。使用该域名时，Zero Trust 中对应的 Access 应用需添加授权 YeeMail Service Token 的 **Service Auth** 策略。

   ```powershell
   pnpm wrangler secret put OTP_SMS_GATEWAY_URL --config wrangler.toml
   pnpm wrangler secret put OTP_SMS_DEVICE_KEY --config wrangler.toml
   pnpm wrangler secret put OTP_SMS_ACCESS_CLIENT_ID --config wrangler.toml
   pnpm wrangler secret put OTP_SMS_ACCESS_CLIENT_SECRET --config wrangler.toml
   ```

4. 在独立页面选择监听邮箱并填写手机号（支持 `+8613800138000` 或 11 位国内号码，后者自动补 `+86`）。保存设置，发送测试短信（每分钟限一条），在「发送记录」查看结果。
5. 开启自动转发后，用真实验证码邮件验证。邮件须通过 Cloudflare 对原始发件域的验证。Gmail 代收还校验 SMTP 转发信封与 Gmail 来源，其他代收来源核对邮件原始收件人或抄送人。

识别模式有三种，在页面「识别文字方式」中切换：

| 模式 | 行为 |
| --- | --- |
| `rules` | 只走内置与自定义规则，规则没提取到就放弃 |
| `trial` | 规则没提取到时代码会调用 AI 试识别，但**只把结果记到诊断记录，不发短信**，用来评估 AI 识别效果 |
| `assist` | 规则 + AI 辅助识别，识别到验证码后真正发出短信 |

需要识别特定服务的邮件时，在「验证码识别规则」添加该服务的发件邮箱或域名，选择匹配主题或正文，再填写带 `{code}` 的模板，例如 `登录口令是 {code}`（最多 20 条）。自定义规则优先，未提取到验证码时使用内置规则。同一批规则匹配到不同验证码时跳过转发。自定义规则也受发件人白名单和邮件来源校验约束。页面还提供「诊断」面板，可查看每封邮件为什么没有触发转发。

Worker 发送 `POST /api/v1/outbox`，请求正文为 `{to, text}`，重试沿用同一个 `Idempotency-Key`。202 表示网关受理，200 表示幂等重放返回原任务。Worker 使用同一设备 API Key 调用 `GET /api/v1/outbox/{id}` 查询任务。使用 Access 保护的公网域名时，两种请求都携带 `CF-Access-Client-Id` 和 `CF-Access-Client-Secret`，设备 Key 放在 `Authorization: Bearer …`。

发送记录显示最近 7 天的来源邮箱、发码服务域名及发件地址、脱敏手机号和发送结果。管理员点击「发送内容 → 查看」可读取发送给网关的原始短信文本，随记录保留 7 天。升级前已处理且未保存短信内容的记录显示暂无内容。网关分别记录运营商提交与终端送达。YeeMail 在任务创建后 24 小时内查询送达回执，收到回执后可显示送达或送达失败，部分运营商可能不会提供回执。失败详情使用设备返回的错误码及运营商状态码。旧记录中未保存的来源和发件地址可从仍存在的关联数据读取。验证码任务仅处理新邮件，并在有效期内重试提交。受理后的发送时限由网关队列控制。可开启「转发后标记原邮件为已读」。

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

# 3. 批量创建用户（roleName 可选，用于指定角色；password 省略时随机生成）
curl -X POST https://mail.example.com/api/public/addUser \
  -H "Authorization: <public token>" \
  -H "Content-Type: application/json" \
  -d '{"list":[{"email":"user1@example.com","password":"Passw0rd!"}]}'
```

公开 API 返回统一结构：`{ "code": 200, "message": "success", "data": ... }`。

`emailList` 支持 `toEmail`、`sendEmail`、`sendName`、`subject`、`content`、`type`、`isDel`、`timeSort`、`num`、`size`。所有字符串条件都是 `LIKE` 模糊匹配（大小写不敏感），需要模糊匹配时记得带 `%`；`size` 最大 50，非法或越界会被钳位到 1 / 50。返回的正文里外链图片同样会被改写成 `/proxy?url=` 形式。

`addUser` 只会创建 `[vars] domain` 中列出的域名下的账号，任何一条不合法都会让整批失败。

### MCP Server

在「系统设置 → AI 配置 → MCP 访问密钥」生成 `cmk_` 开头的密钥（只显示一次，库里只存 SHA-256 哈希），即可让支持 HTTP MCP 的 AI 客户端访问你的邮箱。密钥为**每用户独立**，只能读取该用户自己的邮件；每个用户可建多把，删除后对应客户端立即失效。

```bash
curl https://mail.example.com/api/mcp \
  -H "x-api-key: cmk_xxxxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

- 端点：`POST /api/mcp`（MCP Streamable HTTP，JSON-RPC 2.0）；`GET` 返回 405
- 鉴权：`x-api-key`，或 `Authorization: Bearer <key>`；不走 JWT，因此不受登录态过期影响
- 支持方法：`initialize`、`ping`、`tools/list`、`tools/call`；通知类消息返回 202
- 工具：`search_emails`（`query` 必填、`limit` 1–20）、`get_email`（`emailId`）、`list_recent`（`limit` 1–20）
- 范围：默认 `mail:read`，只能读取当前用户自己的邮件

## 权限模型

超级管理员由 `[vars] admin` 指定，直接跳过权限校验。其他用户通过角色获得权限点，角色同时决定资源额度：

| 字段 | 作用 |
| --- | --- |
| `sendCount` + `sendType` | 发信策略：禁止（`ban`）、仅站内（`internal`）、每日额度（`day`）或总额度（`count`） |
| `accountCount` | 可创建的邮箱账号数量 |
| `availDomain` | 允许使用的邮箱域名（为空表示不限制） |
| `banEmail` | 拦截的发件地址或域名，`*` 表示全部拦截；收信与发信两个方向都会校验 |
| `aiDailyLimit` | 每日交互式 AI 调用次数（`-1` 禁止，`0` 不限，默认 50） |
| `aiInboundLimit` | 每日入站 AI 分析封数（`-1` 禁止，默认 200） |
| `isDefault` | 新注册用户与注册密钥的默认角色 |

权限点分两类：**菜单可见性**（`user:query`、`role:query`、`setting:query`、`analysis:query`、`reg-key:query`、`all-email:query`）与**操作授权**（`email:send`、`email:delete`、`account:add`、`account:query`、`account:delete`、`user:add`、`user:delete`、`user:set-pwd`、`user:set-status`、`user:set-type`、`user:reset-send`、`role:add`、`role:set`、`role:delete`、`setting:set`、`all-email:delete`、`reg-key:add`、`reg-key:delete`、`analysis:query`、`ai:use`、`my:delete`）。注册密钥可以绑定指定角色与可用次数。

服务端在 `security.js` 中按「请求路径 → 权限点」的映射表逐条校验，前端 `v-perm` 只是隐藏按钮，不能作为安全边界。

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
│   ├── test                     # 单元测试（Node 环境）
│   ├── test-integration         # Workers 集成测试（miniflare 环境）
│   ├── dist                     # 前端构建产物（部署时上传，已被 .gitignore 忽略）
│   ├── wrangler.toml            # 生产配置
│   ├── wrangler-dev.toml        # 本地开发配置（pnpm dev）
│   ├── wrangler-test.toml       # 测试环境部署（pnpm deploy:test）
│   ├── wrangler-vitest.toml     # 集成测试用配置
│   └── wrangler-action.toml     # CI 模板（含 ${VAR} 占位）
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
│   │   ├── request              # 接口封装（含 AI 流式请求）
│   │   ├── router               # 路由配置
│   │   ├── store                # Pinia 状态
│   │   ├── utils                # 工具函数
│   │   ├── views                # 页面组件
│   │   ├── websocket            # 实时连接
│   │   ├── App.vue
│   │   ├── main.js
│   │   └── style.css
│   ├── public                   # PWA 图标等静态资源
│   ├── scripts                  # i18n 校验等脚本
│   ├── .env.dev / .env.remote / .env.release  # 三种构建模式的环境变量
│   └── vite.config.js
│
├── assets                       # 架构图源文件与导出（JSON / SVG / PNG）
├── docs                         # 设计与实施方案（本地保留，已被 .gitignore 忽略）
├── deploy.ps1                   # Windows 一键部署脚本
├── LICENSE
└── README.md
```

> 说明：`docs/` 目录在当前 `.gitignore` 中被忽略，因此只存在于本地工作区，克隆仓库后不会出现；历史提交里的 `doc/`（演示图）与 `.github/`（Issue 模板、部署 workflow）已在清理提交中移除。

### 前端路由与页面

| 路径 | 页面 | 权限点 |
| --- | --- | --- |
| `/inbox` | 收件箱 | 登录即可 |
| `/:mailbox(inbox\|starred\|sent\|all-mail\|deleted\|archive\|label)/messages` | 邮件内容 / 会话 | 登录即可 |
| `/archive`、`/label/:labelId` | 归档、标签与文件夹 | 登录即可 |
| `/trash` | 回收站 | 登录即可（侧栏入口需 `email:delete`） |
| `/contacts` | 联系人 | 登录即可 |
| `/sent`、`/drafts` | 已发送、草稿 | `email:send` |
| `/settings` | 个人设置 | 登录即可 |
| `/dashboard` | 数据看板 | `analysis:query` |
| `/all-users` | 用户管理 | `user:query` |
| `/role` | 角色与权限 | `role:query` |
| `/invite-code` | 注册密钥 | `reg-key:query` |
| `/all-mail` | 全站邮件 | `all-email:query` |
| `/system-settings` | 系统设置 | `setting:query` |
| `/otp-sms` | 验证码短信转发 | 仅超级管理员 |

## 本地开发

**后端**

```bash
cd mail-worker
pnpm install
# wrangler-dev.toml 中是维护者的测试资源 ID；本地开发默认使用本地模拟，
# 如需连接远程资源或部署，请替换成自己的 D1 / KV
pnpm dev
```

`pnpm dev` 使用 `wrangler-dev.toml`，默认监听 `0.0.0.0:8787`；该配置里 `orm_log = true`、`r2` 与 `ai` 绑定默认注释掉，需要附件或 AI 时自行取消注释。首次启动后同样要调用一次 `/api/init` 建表：

```bash
curl -H "x-init-secret: <你的 jwt_secret>" http://127.0.0.1:8787/api/init
```

本地开发可以把 `jwt_secret` 写在 `mail-worker/.dev.vars`（已被 `.gitignore` 忽略），不要提交到仓库。生产环境请使用 `pnpm wrangler secret put`。

**前端**

```bash
cd mail-vue
pnpm install
pnpm dev
```

前端默认运行在 `http://localhost:3001`，`.env.dev` 中的 `VITE_BASE_URL` 指向 `http://127.0.0.1:8787/api`。三种模式对应三份 env：`dev`（本地联调）、`remote`（连远端地址，`pnpm remote`）、`release`（构建产物输出到 `../mail-worker/dist`）。

**测试与检查**

```bash
cd mail-worker
pnpm test              # 单元测试（test/，Node 环境）
pnpm test:integration  # Workers 集成测试（test-integration/，需要 miniflare 资源）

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

检查发信开关、角色额度（`sendType` 为 `ban` / `internal` 时限制更强）、收件人是否为站外地址，以及是否配置了 Cloudflare Email Sending（`email` 绑定）或对应域名的 Resend Token。发信额度在 UTC 0 点重置。

**附件或图片打不开**

确认 R2 绑定有效；如果使用 S3 兼容存储，检查 Endpoint、Region、Bucket、密钥和 Path Style 配置。配置了自定义附件域名时，还要确认该域名可访问。邮件正文里的外链图走 `/proxy` 代理，链接只有 1 小时有效期，过期需要重新打开邮件。

**AI 功能不可用**

确认已配置 `[ai]` 绑定或 OpenAI 兼容接口，并检查角色与全站的每日额度。入站分析默认关闭，需要在后台手动开启。

**WebSocket 不推送**

确认 `wrangler.toml` 的 `run_worker_first` 包含 `/realtime`，并且 `ws` Durable Object 绑定未被修改。

**部署时报 `fetch failed` / `timed out`**

多为本机到 Cloudflare API 的网络波动。可重试，或用 `deploy.ps1` 复用同一份构建产物重试；如果自建了 CI，可基于 `wrangler-action.toml` 模板做重试。

**修改 `jwt_secret` 后所有人都掉线了**

这是预期行为。`jwt_secret` 用于签发登录 Token，修改后旧 Token 全部失效，重新登录即可。

**登录或注册提示验证失败**

Turnstile 未配置或站点 Key / Secret Key 不匹配。检查「系统设置 → 注册与登录」中的 Turnstile 配置，或临时关闭该验证方式；同时确认验证频控次数没有设得过低。

**定时发送没有发出**

先确认 `[triggers] crons` 仍包含 `* * * * *`，再在 `pnpm wrangler tail` 中观察每分钟的调度日志。单封邮件默认最多重试 3 次，超过后状态变为失败，可在界面手动重试。

**代收邮件收不到**

确认代收来源状态是 `active`（`pending` 表示还没完成验证向导），并检查是否开启「严格来源校验」。每个用户的代收来源数量受 `forward_source_limit` 限制。

**验证码短信没发出去**

确认四个 `OTP_SMS_*` 都已在 Worker Secret 中配置，网关地址是 HTTPS 且可访问；在页面的「诊断」中查看失败原因，并注意同一批规则匹配到不同验证码时会跳过转发。

**上传的 Logo / 背景图不显示**

这些文件存放在 R2 的 `static/` 前缀下，配置了自定义附件域名时要确认该域名可访问对应对象；未配置时由 Worker 通过 `/static/*` 代理读取。

## 安全建议

- 使用高强度随机 `jwt_secret` 和管理员密码，并且只通过 `wrangler secret` 保存，不要写进 `wrangler.toml`。
- `jwt_secret` 必须在调用 `/api/init` **之前**配置好：未配置时 `/api/init` 会返回 500（fail-closed），不再放行任何请求。
- 登录 token 有 **30 天绝对有效期**（`TOKEN_EXPIRE` 同时写进 JWT 的 `exp`）：即使每天都在用，到期后也要重新登录，避免被盗 token 靠活跃续期长期有效。
- 同一个邮箱连续 10 次密码错误会被锁定 15 分钟（计数在 KV 的 `login-fail:` 前缀下，登录成功后清零）；未知邮箱与密码错误返回同一文案，无法用于枚举账号。
- `admin` 指向的邮箱不允许注册或通过「添加邮箱」创建：超管身份按邮箱判定，放开等于允许抢注。
- 匿名对象路由（`/oss/*`、`/attachments/*`、`/static/*`）只放行 `attachments/` 与 `static/` 前缀，其余键（包括 KV 业务键与 `raw/`）一律 404。
- 站点公告等后台富文本按白名单净化后才写入并下发，只保留排版标签与 http(s) 链接。
- 对外开放注册时启用 Turnstile，或改为「注册密钥」模式；必要时在 Cloudflare WAF 中限制 `/api/login`、`/api/register` 的请求频率。
- 管理员邮箱尽量使用独立地址，并妥善保管；开启 GitHub / Google OAuth 时检查回调地址配置。
- public token 与 MCP 访问密钥具备实际的邮箱访问能力，不要写进前端代码或提交到仓库；一旦泄露，立即重新签发 public token 或删除对应密钥。
- MCP 密钥在数据库中只保存 SHA-256 哈希且明文仅显示一次，但请仍按密码对待；不再使用时及时删除。
- R2 存储桶保持私有，附件优先通过 Worker 代理访问；配置自定义附件域名前先评估公开访问的风险。原始邮件（`raw/` 前缀）始终禁止直连，只能通过鉴权的 `/api/email/raw` 读取。
- 生产环境关闭 `orm_log`，避免 SQL 与业务数据进入日志；同时关注 `[observability]` 的日志保留策略。
- Resend Webhook 必须配置 `resend_webhook_secret`：未配置时 `/api/webhooks` 一律返回 401，任何人都无法伪造投递状态（未开启投递状态回写时可以不配）。
- 定期备份 D1：

  ```bash
  cd mail-worker
  pnpm wrangler d1 export cloud-mail --remote --output=backup.sql
  ```

- 为角色设置合理的发信与 AI 额度，避免账号被滥用或产生意外费用。

## 致谢

Yee Mail 的起点、整体架构与大量核心实现来自开源项目 **Cloud Mail**，在此郑重致谢：

- **[maillab/cloud-mail](https://github.com/maillab/cloud-mail)** —— 基于 Cloudflare 的一站式邮箱服务平台，作者 [@aslost](https://github.com/aslost)。本项目的 Worker + Vue 目录结构、D1 / KV / R2 数据模型、Hono 路由与鉴权骨架、RBAC 权限、邮件收发流程与前端界面等，均建立在该项目的基础之上。
- Cloud Mail 采用 [MIT 许可证](https://github.com/maillab/cloud-mail/blob/main/LICENSE)，其版权声明（Copyright (c) 2025 aslost）同样适用于衍生自该项目的部分。再次感谢作者的无私开源。
- 同时感谢 Cloudflare Workers / D1 / R2、Hono、Drizzle ORM、Vue 3、Element Plus 等所有上游项目的维护者。

如果你觉得本项目有用，也请给 [maillab/cloud-mail](https://github.com/maillab/cloud-mail) 点一颗 Star ⭐。
