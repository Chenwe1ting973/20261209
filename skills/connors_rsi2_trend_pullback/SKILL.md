---
skill_slug: "connors_rsi2_trend_pullback"
skill_name: "康纳斯 RSI(2) 顺势回调均值回归 (Connors RSI-2 Trend Pullback)"
version: "3.0.0"
factor_family: "高胜率短期情绪超卖回调均值回归（大趋势顺势过滤 + 2周期极端情绪释放 + 均线反弹止盈）"
source_book: "《Short Term Trading Strategies That Work》（Larry Connors & Cesar Alvarez 著）+ 美股高胜率均值回归量化实证体系"
source_chapters: "Ch 6《RSI(2) Strategy》；Ch 7《Cumulative RSI》；Ch 8《200-Day Moving Average Regime Filter》"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `connors_rsi2_trend_pullback` (V3.0.0) — 康纳斯 RSI(2) 顺势回调高胜率引擎

## 1. 策略来源与核心思想
- **为什么新增本流派？**：前 6 个流派中多数属于“右侧突破/动量追随”因子，在美股 `1h / 5m` 及高波动 AI/半导体个股中天然胜率受限于 `40%~52%`。本流派引入量化界实证胜率最高（经典美股回测 `65%~75%`）的**顺大趋势短期恐慌回踩均值回归因子**，与突破流派形成天然互补。
- **核心边缘（Edge）**：在明确的多头大趋势（`close > EMA200` 且 `EMA50 > EMA200`）中，短期连续 1–3 根急跌造成 `RSI(2)` 极度超卖（情绪恐慌洗盘），而主趋势机构买盘未散，随后 2–6 根 K 线大概率出现向短期均线（`EMA8`）的快速均值修复。
- **在 8 流派共识矩阵中的正交分工**：
  1. **作为高胜率回调引擎的核心扳机**：当价格回踩至超卖情绪区并出现企稳反抽信号时投 **`+1`**；
  2. **作为趋势突破引擎的防追高护盾**：当 `RSI(2) > 95` 且偏离 `EMA20 > 2.2 ATR` 时发出短线过热警示，防止盲目追高接盘。

## 2. 适用行情与推荐周期
- **最适用行情**：美股多头趋势股（NVDA / MU / SOXL / NBIS / BE / COHR / QQQ / SPY）的 `1h` 与 `1D` 回调波段，以及日内 `5m` 顺势回踩买点。
- **典型失效行情**：破位进入熊市主跌浪（`close < EMA200` 且 `EMA50 < EMA200`）——本策略通过严格 `EMA50/EMA200` 大势过滤自动规避接飞刀。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义 |
| :--- | :---: | :---: | :--- |
| `rsi_len` | `2` | `2 ~ 3` | 超短周期情绪释放 RSI 长度（Connors 经典值为 2） |
| `oversold_thr` | `30.0` | `10.0 ~ 35.0` | 单棒 `RSI(2)` 超卖触发门槛（或 2 棒均值 `<= oversold_thr + 8`） |
| `overbought_thr` | `70.0` | `65.0 ~ 90.0` | 空头顺势反抽超买门槛 |
| `exit_rsi` | `80.0` | `70.0 ~ 85.0` | 均值回归止盈 RSI(2) 目标（配合 `close > EMA8` 落袋） |
| `exit_ema_len` | `8` | `5 ~ 10` | 均值回归反弹止盈参考均线 |
| `stop_atr_mult` | `2.5` | `2.0 ~ 3.2` | 回调宽幅止损倍数（避免被急跌惯性毛刺扫损） |

## 4. 客观数学公式与规则
> **防重绘铁律**：全部均线、RSI(2) 与 K 线企稳确认均在 `barstate.isconfirmed` 后计算。

### 4.1 基础指标计算
- $\text{RSI}_2(t) = \text{RSI}(C, 2)_t$，两棒累积情绪 $\text{CumRSI}_2(t) = \frac{\text{RSI}_2(t) + \text{RSI}_2(t-1)}{2}$；
- 大势均线：`EMA50`、`EMA200`；均值止盈线：`EMA8`；短期防追高线：`EMA20`。

### 4.2 入场与退出条件
- **看多回调触发（`vote = +1`）**：
  1. 大势多头保护：$C_t > \text{EMA}_{200,t} \land \text{EMA}_{50,t} > \text{EMA}_{200,t}$；
  2. 短期超卖释放：$\text{RSI}_2(t) \le \text{oversold\_thr} \lor \text{CumRSI}_2(t) \le \text{oversold\_thr} + 8$；
  3. 企稳反抽确认：$C_t > O_t \lor \text{closePos}_t \ge 0.55 \lor C_t > C_{t-1}$；
  4. 防追高约束：$C_t - \text{EMA}_{20,t} \le 1.5 \cdot \text{ATR}_{14,t}$。
- **看空反抽触发（`vote = -1`）**：完全对称（$C_t < \text{EMA}_{200} \land \text{EMA}_{50} < \text{EMA}_{200}$ + $\text{RSI}_2 \ge 70$ + 阴线遇阻确认）。
- **均值回归止盈退出（`vote -> 0`）**：
  - 多头：价格反弹站上 `EMA8` 且 `RSI(2) >= exit_rsi`（默认 80），或跌破 `EMA200` / 触及 `2.5×ATR14` 止损；
  - 空头：对称跌破 `EMA8` 且 `RSI(2) <= 100 - exit_rsi`。

## 5. 统一输出接口契约
- **`vote`**：`{-1, 0, +1}`；
- **`score ∈ [-100, +100]`**：顺势超卖反转给 `+85`（对称 `-85`），其余按 `EMA50/200` 趋势与 `50 - RSI(2)` 映射；
- **`stop_long` / `stop_short`**：`close - 2.5 × ATR14` / `close + 2.5 × ATR14`（留足恐慌下影缓冲空间，显著提高胜率）。
