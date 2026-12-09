# TradingView 实盘警报与 Webhook 推送配置手册（阶段 5）

> 对应指标脚本：[master_consensus_indicator.pine](../tradingview/master_consensus_indicator.pine)
> 对应 JSON 规范：[consensus_alert_schema.json](consensus_alert_schema.json)
> 对应转发服务：[webhook_relay.py](webhook_relay.py)

---

## 一、TradingView `Once Per Bar Close` 动态 JSON 警报配置步骤

1. **加载指标与确认参数**
   - 将 [master_consensus_indicator.pine](../tradingview/master_consensus_indicator.pine) 添加到目标美股图表（如 `NASDAQ:NVDA`、`AMEX:SPY`、`NASDAQ:QQQ`），切至目标周期（`5m`、`1h` 或 `1D`）；
   - 打开指标设置面板（⚙）：
     - 确认「最少赞成票数」（默认 `3`）、「同向信号冷却 K 线数」（默认 `5`）及各流派权重；
     - 确认「启用动态 JSON 实盘警报 `alert()`」已勾选；
     - 若对接外网 Webhook，强烈建议在「Webhook 校验密钥」填入随机强密钥（与 `alerts/relay_config.json` 中的 `shared_secret` 保持一致）。

2. **创建警报（关键：必须选 `Any alert() function call`）**
   - 点击图表顶部 **Alert（警报 / 闹钟图标）** → **Create Alert**；
   - **Condition（条件）**：第一栏选 `Master Consensus Engine | 五流派多数共识总控 [No-Repaint]`，第二栏选择 **`Any alert() function call`**；
     > **为什么选 `Any alert() function call` 而不是静态 `Master Consensus BUY`？**
     > 只有 `Any alert() function call` 才会原样发送代码内 `alert(payload, alert.freq_once_per_bar_close)` 生成的动态结构化 JSON（包含实时赞成流派列表 `agreeing_schools`、实时参考止损位 `stop_loss`、精确赞成票数 `votes` 与综合分 `net_score`）。且代码内部已写死 `alert.freq_once_per_bar_close` + `barstate.isconfirmed`，天然锁死**每根 K 线收盘仅触发一次（Once Per Bar Close）**，绝不盘中重绘弹窗！
   - **Expiration（有效期）**：按需设为 Open-ended（或最长有效期）；
   - **Alert Name（警报名称）**：例如 `NVDA 1H Master Consensus`。

3. **配置通知渠道（Notifications 标签页）**
   - **TradingView App 推送**：勾选 `Notify in app` + `Show toast notification`（无需付费 Webhook 即可在手机 App 与网页端实时收到完整 JSON 警报）；
   - **飞书 / Telegram / 企业微信推送**（需 TradingView Essential 及以上付费套餐支持 Webhook）：
     - 勾选 `Webhook URL`，填入你的公网转发地址，例如：`https://your-domain.com/webhook/tradingview`（或云服务器 IP:8787 + HTTPS 反向代理）。

---

## 二、部署轻量 Webhook 转发服务（零第三方依赖）

本目录提供的 [webhook_relay.py](webhook_relay.py) 仅使用 Python 3 标准库，无需 `pip install` 任何外部包：

1. **创建配置文件**：
   ```powershell
   Copy-Item alerts\relay_config.example.json alerts\relay_config.json
   ```
   编辑 `alerts/relay_config.json`：
   - 修改 `shared_secret` 与 TradingView 指标面板中的密钥一致；
   - 按需将 `feishu` / `telegram` / `wecom` 的 `enabled` 设为 `true` 并填入对应机器人 Webhook URL 或 `bot_token` + `chat_id`（飞书若开启“签名校验”，同时填入 `sign_secret`，脚本已内置 HMAC-SHA256 签名逻辑）。

2. **离线自测消息排版**：
   ```powershell
   python alerts\webhook_relay.py --test
   ```

3. **启动监听服务**：
   ```powershell
   python alerts\webhook_relay.py --config alerts\relay_config.json
   ```
   - 健康检查端点：`GET /health` → 返回 `{"status": "ok", "service": "master_consensus_relay"}`；
   - 生产公网部署建议前置 Nginx / Caddy / Cloudflare Tunnel 提供 HTTPS 443 端口（TradingView Webhook 仅支持标准 80/443 端口）。

---

## 三、实盘美股与期权执行风控备忘

1. **收到 `BUY`（`option_bias = CALL_OR_LONG`）**：
   - 正股可直接参考 `price` 与 `stop_loss`（`stop_distance_pct`）计算仓位（如单笔风险控制为总资金 1%：股数 $= \frac{\text{总资金}\times 1\%}{|\text{price} - \text{stop\_loss}|}$）；
   - 期权买 Call 建议在 Wickline 打开标的期权链（带 Greeks），优选 Delta `0.45 ~ 0.65`、到期日覆盖预期持仓周期 2–3 倍的流动性合约，以**正股收盘跌破 `stop_loss`** 为硬止损纪律，避开财报日前夕高 IV 陷阱。
2. **收到 `SELL`（`option_bias = PUT_OR_SHORT`）**：
   - 持多头者作为减仓/离场参考，做空或买 Put 者以正股收盘站上 `stop_loss` 为止损位。
