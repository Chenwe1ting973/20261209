---
skill_slug: "structure_box_trendline_stall"
skill_name: "实时趋势线、箱体破位与放量滞涨 (Auto Trendlines, Consolidation Box, Breakdown & High-Volume Stalling)"
version: "2.0.0"
factor_family: "几何趋势线 + 动态盘整箱体 + 关键位真假破位 + 实时高位放量滞涨/低位放量止跌"
source_book: "综合经典实战体系：Nicolas Darvas《箱体理论》+ Victor Sperandeo《专业投机原理》趋势线法则 + Anna Coulling《量价分析》第 4/6/7 章放量滞涨与区间突破"
source_chapters: "趋势线（《专业投机原理》Ch 7 PDF p.84–86）；箱体支撑阻力与突破/破位（《量价分析》Ch 7 PDF p.154–180 & Darvas Box）；放量滞涨/放量止跌（《量价分析》Ch 4 p.69, Ch 6 p.124–151）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "DUAL_TRACK_LIVE_VISUAL_AND_CONFIRMED_SIGNAL"
---

# `structure_box_trendline_stall` (V2.0.0) — 实时趋势线 · 箱体图 · 破位 · 放量滞涨

## 1. 策略来源与核心思想
- **设计定位**：专门补齐实战看盘最直观、最关键的四类盘口结构信号，并直接在 TradingView 与 Wickline 图表上**实时绘制可视化图形**：
  1. **自动趋势线（Auto Trendlines）**：实时连接最近两个 ATR 显著波段低点绘制**上升支撑趋势线**，连接最近两个显著高点绘制**下降阻力趋势线**，并向右实时延伸至当前 K 线；
  2. **动态箱体图（Consolidation Box）**：自动识别价格收敛形成的水平整理箱体 `[boxTop, boxBot]`，在图表上实时画框并标出上沿压力/下沿支撑；
  3. **实时突破与破位（Breakout & Breakdown）**：明确识别向上突破箱体/下降趋势线（`BOX↑` / `TL↑`）与向下**破位**箱体/上升趋势线（`BOX↓ 破位` / `TL↓ 破位`），区分放量真破位与缩量假破位；
  4. **实时放量滞涨 / 放量止跌（High-Volume Stalling & Stopping Volume）**：在高位出现巨量冲高回落、长上影或巨量窄实体滞涨时立刻发出 **`⚠放量滞涨`** 警示（一票拦截高位追多！）；在低位出现恐慌放量长下影吸筹时发出 **`★放量止跌`** 信号。
- **双轨实时机制（解决实盘滞后痛点）**：
  - **视觉与预警轨道（Real-Time Live）**：图表上的趋势线、箱体、当前未收盘柱的“盘中破位预警”与“盘中放量滞涨预警”以及 HUD 面板**逐 Tick 实时更新**；
  - **回测与共识确认轨道（No-Repaint Confirmed）**：策略回测与正式共识入场默认严格按收盘确认，杜绝历史回测重绘。

## 2. 适用行情与推荐周期
- **最适用行情**：美股 `5m / 1h / 1D` 全周期实战盯盘、期权买方规避高位放量滞涨接盘、识别关键箱体与趋势线破位止损或反手做 Put。
- **典型失效行情**：极低流动性一字横盘小盘股（成交量断层）。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义 |
| :--- | :---: | :---: | :--- |
| `tl_piv_left` / `tl_piv_right` | `5 / 2` | `3~10 / 2~4` | 趋势线因果枢轴左右确认棒数（零未来函数） |
| `tl_min_swing_atr` | `1.0` | `0.6 ~ 2.0` | 构成趋势线锚点的最小波段振幅（ATR14 倍数） |
| `box_min_bars` | `6` | `4 ~ 15` | 形成有效水平箱体所需的最少整理 K 线数 |
| `box_max_atr` | `3.2` | `2.0 ~ 5.0` | 箱体高度上限（不超过 `3.2 × ATR14`，确保紧凑横盘） |
| `vol_len` | `20` | `14 ~ 50` | 相对成交量均线周期 |
| `stall_vol_mult` | `1.50` | `1.25 ~ 2.20` | 触发**放量滞涨 / 放量止跌**的最小放量倍数 |
| `break_vol_mult` | `1.20` | `1.00 ~ 1.80` | 确认**放量真突破 / 真破位**的量能门槛 |
| `enable_live_preview` | `true` | `true / false` | 开启当前未收盘 K 线的实时破位/放量滞涨预警显示与桌面提醒 |

## 4. 客观数学公式与规则

### 4.1 自动因果趋势线（上升支撑线 & 下降阻力线）
- 在当前柱检测因果枢轴 `ph = pivothigh(H, L, R)`、`pl = pivotlow(L, L, R)`，过滤振幅 `>= tl_min_swing_atr × ATR14`：
  - **下降阻力趋势线（当 $P_{H1} < P_{H2}$ 且 $x_{H1} > x_{H2}$）**：
    $$\text{TL}_{\text{dn}}(t) = P_{H1} + \frac{P_{H1} - P_{H2}}{x_{H1} - x_{H2}} \cdot (t - x_{H1})$$
  - **上升支撑趋势线（当 $P_{L1} > P_{L2}$ 且 $x_{L1} > x_{L2}$）**：
    $$\text{TL}_{\text{up}}(t) = P_{L1} + \frac{P_{L1} - P_{L2}}{x_{L1} - x_{L2}} \cdot (t - x_{L1})$$
- **趋势线突破与破位**：
  - **向上突破下降趋势线（`tl_breakout`）**：$C_t > \text{TL}_{\text{dn}}(t) \land C_{t-1} \le \text{TL}_{\text{dn}}(t-1) \land C_t > O_t \land \text{closePos}_t \ge 0.55$；
  - **向下破位上升趋势线（`tl_breakdown`）**：$C_t < \text{TL}_{\text{up}}(t) \land C_{t-1} \ge \text{TL}_{\text{up}}(t-1) \land C_t < O_t \land \text{closePos}_t \le 0.45$。

### 4.2 动态盘整箱体（Consolidation Box）与箱体突破 / 破位
- **箱体形成**：在无活跃箱体时，若最近 `box_min_bars` 根已收盘 K 线（`1..box_min_bars`）满足：
  $$H_{\text{win}} = \max_{k=1..M} H_{t-k}, \qquad L_{\text{win}} = \min_{k=1..M} L_{t-k}, \qquad H_{\text{win}} - L_{\text{win}} \le \text{box\_max\_atr} \cdot \text{ATR}_{14,t}$$
  则确立新活跃箱体：`boxTop = H_win`、`boxBot = L_win`、`boxStart = t - M`、`boxActive = true`。
- **箱体延伸**：只要价格持续在箱体内波动（`close <= boxTop && close >= boxBot`），箱体右边界实时向右延伸至当前 K 线 `t`（同时轻微允许上下影线毛刺但不破坏收盘箱体，直到有效突破或破位）。
- **箱体突破与破位**：
  - **箱体向上突破（`box_breakout`）**：`boxActive` 且收盘实质站上箱顶 $C_t > \text{boxTop} + 0.10 \cdot \text{ATR}_{14}$ 且收阳（`closePos >= 0.55`），标记真突破（若 `volRatio >= break_vol_mult` 为强放量突破）；结束当前箱体绘制并记录 `lastBrokenBoxTop = boxTop`、`lastBrokenBoxBot = boxBot`；
  - **箱体向下破位（`box_breakdown`）**：`boxActive` 且收盘实质跌破箱底 $C_t < \text{boxBot} - 0.10 \cdot \text{ATR}_{14}$ 且收阴（`closePos <= 0.45`），标记 **`BOX↓ 破位`**；结束当前箱体绘制。
- **反抽假破位识别（False Breakdown / Fakeout）**：
  - 若在破位后 `<= 3` 根内收盘重新强力收回 `boxBot` 上方（收阳且 `closePos >= 0.60`），撤销空头破位态，提示诱空收回。

### 4.3 实时放量滞涨与放量止跌（High-Volume Stalling / Churning）
先定义高位区与低位区位置上下文：
- `pos20 = (close - lowest(low, 20)) / max(highest(high, 20) - lowest(low, 20), eps)`
- **实时高位放量滞涨（`hv_stalling`）**：
  1. **处于相对高位 / 上升波段**：`(close > EMA(20) || high >= highest(high, 10)[1]) && pos20 >= 0.65`；
  2. **显著放量**：`volRatio >= stall_vol_mult`（默认 `1.50×20期均量`）；
  3. **滞涨形态（满足任意一项）**：
     - **冲高回落长上影**：`upperWickPct >= 0.40 && closePos <= 0.50`；
     - **巨量窄幅停滞（Churning）**：`(spreadRatio <= 0.85 || bodyPct <= 0.25) && volRatio >= stall_vol_mult * 1.15`；
     - **新高放量收阴**：`high >= highest(high, 10)[1] && close < open && closePos <= 0.45`。
- **实时低位放量止跌（`hv_stopping`）**：
  1. **处于相对低位 / 下跌波段**：`(close < EMA(20) || low <= lowest(low, 10)[1]) && pos20 <= 0.35`；
  2. **显著放量**：`volRatio >= stall_vol_mult`；
  3. **止跌承接形态（满足任意一项）**：
     - **探底回升长下影**：`lowerWickPct >= 0.40 && closePos >= 0.50`；
     - **巨量窄幅承接**：`(spreadRatio <= 0.85 || bodyPct <= 0.25) && volRatio >= stall_vol_mult * 1.15`；
     - **新低放量收阳**：`low <= lowest(low, 10)[1] && close > open && closePos >= 0.55`。

### 4.4 投票状态机与退出
- **看多态（`vote = +1`）**：由 `box_breakout`、`tl_breakout` 或 `hv_stopping` 激活；
  - 若出现 **`hv_stalling`**（高位放量滞涨）或 **`box_breakdown` / `tl_breakdown`**（破位），立即翻为 `-1`（并在总控中作为“高位防接盘硬否决信号”）；
  - 若价格跌破最近多头结构保护位（`boxBot` 或 `EMA20 - 0.8×ATR14`）退回 `0`。
- **看空态（`vote = -1`）**：由 `box_breakdown`、`tl_breakdown` 或 `hv_stalling` 激活；
  - 若出现 `box_breakout`、`tl_breakout` 或 `hv_stopping` 翻为 `+1`；
  - 若价格站回 `boxTop` 或 `EMA20 + 0.8×ATR14` 退回 `0`。

## 5. 统一输出接口契约（Consensus Contract）
- **`vote`**：`{-1, 0, +1}`；
- **`trigger`**：新触发突破/破位/放量滞涨/止跌时输出 `+1 / -1`；
- **`stall_veto_long`（特供总控风控盾）**：当棒或前 2 根出现 `hv_stalling` 时为 `true`，总控可选择**强制拦截新开多单**；
- **`score ∈ [-100, +100]`**：
  - 放量真突破 / 真破位：`±95`；
  - 放量滞涨 / 放量止跌：`±85`；
  - 趋势线突破 / 破位：`±75`；
  - 延续持有态：`±55`；箱体内部整理：`0`。

## 6. 建议止损位公式与风险控制
- **多头止损位（`stop_long`）**：取最近突破箱体下沿（或箱体中轴）与上升趋势线外扩 `0.5×ATR14`，且强制不紧于 `close - 1.4×ATR14`；
- **空头止损位（`stop_short`）**：取最近破位箱体上沿与下降趋势线外扩 `0.5×ATR14`，且强制不紧于 `close + 1.4×ATR14`。

## 7. 图表实时可视化规范（TradingView & Wickline 全对齐）
- **自动趋势线**：绿色实线（上升支撑线）、红色实线（下降阻力线），向右延伸至当前最新 K 线；
- **动态箱体图**：半透明蓝灰/琥珀色矩形框（`box.new` / `draw.box`）实时包裹当前盘整区，突破后变绿、破位后变红；
- **实时事件标签**：`BOX↑突破`、`BOX↓破位`、`TL↑突破`、`TL↓破位`、`⚠放量滞涨`、`★放量止跌`（Wickline 启用 `avoidOverlap: true` 防重叠）。
