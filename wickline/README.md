# Wickline 实盘指标与回测接入指南

> 目标平台：[Wickline](https://github.com/keptaduona/wickline) 开源桌面图表软件（原生支持美股、期权链 Greeks、任意周期 `5m / 1h / 1D` 及 JavaScript 指标/回测引擎）。

---

## 一、文件清单（与 TradingView Pine v6 100% 源自同一套 `skills/*/SKILL.md`）

1. **`wickline/master_consensus_indicator.js`** — 五流派多数共识总控指标
   - 在图表右上角通过 `draw.table(...)` 实时渲染 5 流派投票状态、强度分、单流派止损与共识参考止损；
   - 默认开启 `No-repaint: bar close only = true`，仅基于**已收盘确认 K 线（`n - 2`）**触发 `BUY/SELL` 标记及 Wickline 桌面端 `notify()` 弹窗，彻底杜绝盘中闪烁；
   - 支持一键开关任意流派、权重调节、`Count / Weighted` 双模式、冷却期（Cooldown）与日内 VCP 自动缩放。
2. **`wickline/master_consensus_strategy.js`** — 五流派共识联合回测策略
   - 内置与 TradingView 对齐的回测成本模型（`capital: 100000`, `commission: 0.05%`, `slippage: 0.02%`, `fillOn: 'open'` 次根开盘成交，零未来函数）；
   - 支持 `Both / Long Only / Short Only` 方向切换与保护性硬止损单 `strategy.exit({ stopPrice })`。

---

## 二、在 Wickline 桌面端导入与运行步骤

1. 打开 Wickline 桌面端（建议 `>= 0.1.24`，以完整支持 `draw.table` 与 `notify()`）；
2. 打开目标美股图表（如 `NVDA`、`TSLA`、`QQQ`、`SPY`），切换至目标周期（`5m` / `1H` / `1D`）；
3. 点击顶部 **Script editor（脚本编辑器）** → **New ▾**；
4. 复制 `wickline/master_consensus_indicator.js` 全部代码粘贴到编辑器，按 **`Ctrl + Enter`** 保存并加载到图表；
   - 图表右上角即显示五流派共识看板，收盘触发新共识时自动弹出桌面 Toast 提醒；
5. 若需在 Wickline 中直接回测：新建脚本粘贴 `wickline/master_consensus_strategy.js`，按 **`Ctrl + Enter`** 自动打开 **Strategy Tester（策略测试器）** 查看胜率、Profit Factor、最大回撤及逐笔成交记录。

---

## 三、关于外部推送（飞书 / Telegram / 企业微信）的架构分工说明

Wickline 官方将用户脚本运行在**断网隔离的 Web Worker 沙盒**中（`fetch` / `WebSocket` 被安全移除），因此无法直接从 Wickline JS 脚本内发出 HTTP 请求。推荐实盘双端协同方案：
- **Wickline 桌面端**：承担免费实时行情看盘、美股期权链 Greeks 选合约、本地高速回测与桌面 `notify()` 即时弹窗；
- **TradingView + `alerts/webhook_relay.py`**：承担云端 7×24 守护与 `Once Per Bar Close` 动态 JSON Webhook 推送至 **飞书 / Telegram / 企业微信**。
