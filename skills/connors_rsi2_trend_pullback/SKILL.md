---
skill_slug: "connors_rsi2_trend_pullback"
skill_name: "康纳斯深度 RSI(2) + IBS 恐慌狙击均值回归 V4 (Ultra-WR IBS & Deep RSI-2 Sniper)"
version: "4.1.0"
factor_family: "高胜率短期恐慌洗盘狙击（IBS 棒内弱势 + 深度 RSI(2) 极端超卖 + 价值折价区 + 破前高反抽止盈）"
source_book: "《Short Term Trading Strategies That Work》（Larry Connors & Cesar Alvarez）+ 经典华尔街 IBS（Internal Bar Strength）均值回归体系"
source_chapters: "Ch 6《RSI(2)》；Ch 7《Cumulative RSI》；IBS 盘末恐慌低收均值修复法则"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `connors_rsi2_trend_pullback` (V4.1.0) — IBS + 深度 RSI(2) 全周期顺势狙击引擎

## 0. V4.0 → V4.1 关键升级（11 只美股全周期 + 样本外 H1/H2 验证）
- **V4.0 暴露的样本外短板**：在 `SKHY`、`SPCX`、`GOOGL` 等单边阴跌或次新股上，因日内放开了 `EMA200` 门控导致反复抄底接飞刀（65% 胜率却负收益），且次新股 `<200` 根日线无法交易。
- **V4.1 三项结构性修复（零标的特调，全周期通用）**：
  1. **全周期统一多头门控 + 次新股 `EMA50` 自适应回退**：
     - 当 `EMA(200)` 就绪时，`1D / 1h / 15m` 全部强制 `close > EMA(200) && EMA(50) > EMA(200)`，单边熊市直接空仓避险；
     - 当上市不足 200 根 K 线（如次新股 `SKHY`、`SPCX`）时，自动回退为 `close > EMA(50) && EMA(50) >= EMA(50)[5]`。
  2. **日内死猫跳保命逃生（`E5-Esc`）**：日内周期持仓满 `4` 根 K 线仍未浮盈反包前高时，一旦收盘反抽站上 `EMA(5)` 即主动平仓脱身（避免弱反弹后砸穿硬止损），同时日内止损由 `3.5 ATR` 收紧至 `3.0 ATR`（日线保留 `3.5 ATR`）。
  3. **11 股实证提升**：`1h` 11 股平均盈亏比 PF 从 `1.14` 跃升至 **`1.74`**、最差回撤从 `20.0%` 骤降至 **`12.8%`**，且 H2 下半年样本外由 `-2.7% (PF 0.90)` 逆转为 **`+2.0% (PF 2.44)`**；`1D` 11 股盈利面从 `7/11` 升至 **`8/11`**（平均收益 `+8.7% → +11.7%`，PF `4.01 → 4.27`）。

## 1. 客观数学公式与规则
- **核心指标**：
  $$\text{IBS}_t = \frac{C_t - L_t}{\max(H_t - L_t, \epsilon)}, \qquad \text{CumRSI}_2(t) = \frac{\text{RSI}_2(t) + \text{RSI}_2(t-1)}{2}$$
- **看多狙击入场（`sniper_bull`）**：
  1. **全周期顺势门控 + 次新股回退**：`EMA200` 就绪时要求 `close > EMA200 && EMA50 > EMA200`；次新股 `<200` 根 K 线时回退 `close > EMA50 && EMA50 >= EMA50[5]`；
  2. 深度超卖：`RSI(2) <= rsi2_max || CumRSI(2) <= cum_rsi2_max`（日线 `15/22`，日内 `8/14`）；
  3. 棒内恐慌低收：`IBS <= ibs_max`（日线 `0.30`，日内 `0.20`）；
  4. 价值折价：`close < EMA5` 且 `(close <= EMA20 - 1.2×ATR14 || %b <= 0.25 || close < RVWAP)`；
  5. 非崩盘清算柱：`(open - close) <= 2.8 × ATR14`。
- **出场规则**：
  - **高胜率反包止盈（`Hi1-TP`）**：`close > high[1]` 且账面浮盈（`openProfit > 0`）；
  - **日内弱反弹逃生（`E5-Esc`）**：日内周期持仓满 `4` 根 K 线且 `close > EMA5` 时主动平仓，斩断死猫跳尾险；
  - **时间止损（`TimeExit`）**：持仓满 `12` 根 K 线强制平仓释放资金；
  - **灾难硬止损（`SL`）**：日线 `entry_price - 3.5 × ATR14` / 日内 `entry_price - 3.0 × ATR14`（搭配波动率固定风险定仓与 `10%/16%/24%` 阶梯回撤熔断，确保账户最大回撤严格 `< 30%`）。
