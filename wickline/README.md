# Wickline 实盘指标与回测接入指南（V2.5 六流派实时版）

> 目标平台：[Wickline](https://github.com/keptaduona/wickline) 开源桌面图表软件（建议 `>= 0.1.24`，支持 `draw.line`、`draw.box`、`draw.text`、`draw.table` 及桌面 `notify()`）。

---

## 一、V2.5 核心升级亮点

1. **[master_consensus_indicator.js](master_consensus_indicator.js)** — 六流派实时共识总控指标
   - **彻底解决“实盘数据更新很慢”**：自动趋势线、活跃箱体、右上角 HUD 表格现价/量比/状态与盘中 `⚡实时:放量滞涨 / 破位预警` 均基于最新成形 K 线（`n - 1`）**实时刷新**；同时正式共识买卖箭头仍严格锁死在已收盘 K 线（`n - 2`），零重绘。
   - **新增第 6 流派可视化结构**：图表上直接自动绘制**绿色上升支撑趋势线、红色下降阻力趋势线、半透明盘整箱体图**，以及防重叠标注 `BOX↑突破`、`BOX↓破位`、`TL↑突破`、`TL↓破位`、`⚠放量滞涨`、`★放量止跌`。
   - **全面升级 V2 子流派与风控**：6 流派全部对齐 `skills/*/SKILL.md` V2.0.0，默认启用 `EMA200` 顺大势过滤与高位放量滞涨一票拦截做多。
2. **[master_consensus_strategy.js](master_consensus_strategy.js)** — 六流派共识回测策略
   - 对齐 TradingView V2.5 回测模型：`capital: 100000`、`commission: 0.03%`、`slippage: 0.01%`、`fillOn: 'open'`；
   - 根治 V1 胜率低：采用 `Auto Regime (EMA200)` 顺势过滤、`Average` 均衡止损（初始呼吸空间 `>= 1.4 ATR`）、浮盈达 `1.2R` 才启动保本追踪、以及 `2.5R` 目标止盈（`limitPrice`）。

---

## 二、关于 Wickline 美股实时速度的实用提示

- Wickline 默认免费美股行情来自 **Yahoo 公共流**，在盘中高峰期偶尔会出现几秒到十几秒的推送延迟或跳点；
- 如果你追求美股更流畅的实时流（含盘前盘后与 24/5 夜盘），Wickline 原生支持在设置里填入一个免费的 **Alpaca API Key**，美股行情刷新速度会明显优于 Yahoo 免费源。

---

## 三、导入与运行步骤

1. 打开 Wickline 桌面端（`>= 0.1.24`），切换到目标美股图表（如 `NVDA`、`QQQ`、`SPY`、`TSLA`）与周期（`5m / 1H / 1D`）；
2. 点击顶部 **Script editor** → **New ▾**；
3. 复制 `wickline/master_consensus_indicator.js` 全部代码粘贴进去，按 **`Ctrl + Enter`** 即可立刻看到实时趋势线、箱体、放量滞涨标签与右上角六流派实时看板；
4. 若需查看回测胜率与净值曲线：新建脚本粘贴 `wickline/master_consensus_strategy.js`，按 **`Ctrl + Enter`** 打开 **Strategy Tester** 查看结果。
