# DeepSeek API balance

Monitors your DeepSeek API account balance inside DeepSeek Harness. The chip sits in the
message composer toolbar, next to the model and send controls, and refreshes automatically.

## What it shows

- **Composer chip** — a coin icon and the current total in your account currency (`¥` or `$`),
  visible in every Session while the composer is on screen. The amount turns amber when the
  account can no longer fund API calls; a trailing `!` marks a stale amount whose latest
  refresh failed. It reads `API balance not set` until a key is configured.
- **Detail panel** — click the chip to see the total, topped-up credit, granted credit,
  the last update time, the key source, and a **Refresh** button. `Esc` or a click outside
  closes it.

## Connect an API key

Open the panel and paste an API key from the DeepSeek Platform. The Host validates the key
against `GET /user/balance` before saving it, then stores it in the plugin-owned credential
record `deepseek-balance/api-key`, so it never overwrites the model provider's key. The full
key is never displayed by the UI and never sent to the model; the browser only receives a
masked hint (`sk-…abcd`).

If no plugin key is set, the plugin reuses the model provider's `DEEPSEEK_API_KEY` credential
(or the launch environment), so an installation that already uses the DeepSeek API needs no
setup. Removing the plugin key falls back to that shared credential.

## Configuration

The plugin row accepts optional fields in `cordis.patch.yml`; all are optional:

| Field | Default | Meaning |
|---|---|---|
| `apiKeyEnv` | `DEEPSEEK_API_KEY` | Credential reference resolved for the balance request. |
| `apiKey` | empty | Explicit key that wins over the credential store; useful for private deployments. |
| `origin` | `https://api.deepseek.com` | Balance origin; only its scheme and host are used. |
| `refreshIntervalMs` | `60000` | Host-side poll interval (15 s – 30 min). |
| `requestTimeoutMs` | `10000` | Deadline of one balance request (2 s – 60 s). |

The browser polls the Host every 15 seconds and the Host refreshes the DeepSeek API on its
own interval, so an open page picks up a new balance within one interval.

## Installation

The bundle is installed from this directory as a linked package named
`@local/deepseek-balance`, so keep the folder in place: moving or deleting it disables the
plugin on the next start. Manage it from **Settings → Plugins** like any other bundle.

## Privacy and limits

- The only network request is `GET <origin>/user/balance` with the configured key; the
  plugin assembles no model requests and adds nothing to prompts or Session logs.
- The balance is account-level, so every API key of the same account reports the same
  amounts. There is no per-key usage history or chart.
- The configuration and balance routes require the Web GUI's browser authentication when
  the composition provides it; the Host must be able to reach `api.deepseek.com`.
- Removing the bundle from **Plugins** removes the chip and the routes; the plugin-owned key
  record stays in the credential store until you clear it from the panel.

---

# 中文说明

在 DeepSeek Harness 的消息输入框工具栏（模型选择与发送按钮之间）显示 DeepSeek API 账户余额，并自动刷新。

- **输入框余额芯片**：显示硬币图标与当前总余额（货币符号为 `¥` 或 `$`），在会话中始终可见；账户余额不足以继续调用 API 时变为警示色，最近一次刷新失败时显示上次结果并在末尾加上 `!`；未配置密钥时显示「API 余额未设置」。
- **详情面板**：点击芯片打开，显示总余额、充值余额、赠送余额、上次更新时间、密钥来源，并提供**刷新**按钮；按 `Esc` 或点击面板外关闭。

**连接 API Key**：首次打开面板时粘贴 DeepSeek 开放平台的 API Key。Host 会先调用
`GET /user/balance` 验证，通过后保存到本机凭据存储中插件自己的记录
（`deepseek-balance/api-key`），不会覆盖模型提供方的密钥。完整密钥不会在界面显示，也不会
发送给模型，浏览器只能看到掩码（`sk-…abcd`）。如果插件密钥未设置，会自动复用模型提供方
使用的 `DEEPSEEK_API_KEY` 凭据（或启动环境变量），无需额外设置。

**配置项**见上表；**隐私**：插件只发起余额查询请求，不产生模型请求，也不写入会话日志；
余额是账户级数据，同一账户的不同 Key 查询结果相同。
