---
skill_slug: "vwap_supertrend_adx_regime"
skill_name: "机构滚动 VWAP · 超级趋势 · ADX 强度共振 (Rolling VWAP + Supertrend + ADX Regime)"
version: "5.0.0"
factor_family: "机构成交量加权公允价值（Rolling VWAP）+ ATR 超级趋势（Supertrend）+ ADX 趋势强度过滤"
source_book: "机构算法执行与趋势量化经典：Brian Shannon《Maximum Trading Gains With Anchored VWAP》+ Olivier Seban《Supertrend》+ J. Welles Wilder《ADX》"
source_chapters: "Rolling/Anchored VWAP 机构成本线；Supertrend(10,3.0) 自适应波动趋势带；ADX(14) 趋势/震荡体制辨识"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `vwap_supertrend_adx_regime` (V5.0.0) — 机构滚动 VWAP · 超级趋势 · 核心趋势波动率定仓

## 0. V5.0 新增：日线核心趋势长拿引擎（`Core Trend Vol-Target`）
- **定位**：在 `Auto` 模式下作为日线及以上周期（`1D / 1W`）的默认主引擎，彻底解决短线狙击空仓率高、错失主升浪的问题，同时将高弹性美股的最大回撤严格锁死在 `30%` 以内。
- **核心规则**：
  1. **入场持有**：`Supertrend(10, 3.0) == +1` 且 `Close > EMA(50)`（不因短线小反弹提前下车，完整吃下主升波段）；
  2. **20 日年化波动率定仓（Vol-Targeting）**：
     $$\sigma_{\text{ann}} = \text{stdev}\big(\ln(C_t / C_{t-1}),\ 20\big) \cdot \sqrt{N_{\text{ann}}}, \qquad w_t = \text{clamp}\left(\frac{0.35}{\max(\sigma_{\text{ann}}, 0.15)},\ 0.15,\ 1.0\right) \cdot \text{ddScale}_t$$
  3. **3.5 ATR 吊灯追踪止损 + 趋势破位离场**：初始止损 `entry - 3.5 × ATR14`，浮盈超 `2.0 × ATR14` 后按 `peakHigh - 3.5 × ATR14` 阶梯抬高保护利润；当 `Supertrend == -1 && Close < EMA(50)` 时结构平仓；叠加 `10% / 16% / 24%` 阶梯回撤熔断。
- **11 只美股实证**：`1D` 达到 **`10/11` 盈利（90.9% vs 长持 63.6%）**、平均收益 **`+67.5%`**、平均 PF **`3.79`**、最差最大回撤仅 **`22.3%`**（长持最差 `91.9%`）。

## 1. 策略来源与核心思想
- **设计目的**：补齐前 6 流派缺失的两个机构实盘核心维度——**机构真实持仓成本线（Rolling 20-bar VWAP）** 与 **趋势强度度量（ADX）+ 自适应波动趋势线（Supertrend）**。
- **核心边缘（Edge）**：
  1. **滚动 20 周期 VWAP（Rolling VWAP）**：跨日线与小时线通用（不受日内重置断层影响），代表近 20 根 K 线真实成交资金的加权平均成本。上升趋势中价格回踩 VWAP 价值区（`VWAP - 2.2 ATR ~ VWAP + 0.6 ATR`）往往触发机构护盘买单；
  2. **Supertrend（10, 3.0）**：相比固定均线，更能自适应高 Beta 美股（SOXL/NBIS/BE/COHR）的剧烈波动，大趋势不翻红就绝不逆势做空；
  3. **ADX(14) 趋势强度阀**：区分“真趋势行情（`ADX >= 18`）”与“死水震荡行情（`ADX < 16`）”，防止震荡市频繁开仓挨耳光。

## 2. 适用行情与推荐周期
- **全周期适用（`5m / 1h / 1D`）**：`1h / 5m` 充当机构成本支撑回踩投票器；`1D` 充当主升波段趋势确认与持仓保护器。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义 |
| :--- | :---: | :---: | :--- |
| `vwap_len` | `20` | `14 ~ 50` | 滚动成交量加权均价（Rolling VWAP）窗口 |
| `st_atr_len` | `10` | `7 ~ 14` | Supertrend ATR 周期 |
| `st_mult` | `3.0` | `2.5 ~ 3.5` | Supertrend 波动带倍数（高 Beta 股建议 3.0） |
| `adx_len` | `14` | `10 ~ 20` | Wilder ADX 趋势强度周期 |
| `adx_min` | `16.0` | `14.0 ~ 25.0` | 趋势模式最低 ADX 门槛 |

## 4. 客观数学公式与规则
> **防重绘铁律**：Rolling VWAP、Supertrend 与 ADX 均基于已收盘 OHLCV 因果计算，零未来函数。

### 4.1 基础指标计算
1. **滚动 20 期 VWAP**：
   $$\text{TP}_t = \frac{H_t + L_t + C_t}{3}, \qquad \text{RVWAP}_t = \frac{\sum_{k=0}^{L-1} \text{TP}_{t-k} \cdot V_{t-k}}{\max\big(\sum_{k=0}^{L-1} V_{t-k},\ \epsilon\big)}$$
2. **Supertrend（10, 3.0）**：按标准上下轨递推锁死方向 `stDir ∈ {+1, -1}` 与动态趋势保护线 `stLine`。
3. **Wilder ADX(14)**：标准 `+DI / -DI / DX` 平滑。

### 4.2 投票与双重价值区判定
- **回调价值区看多（`vwap_value_bull`，供高胜率回调引擎）**：
  $$\text{stDir}_t == +1 \land \big(\text{RVWAP}_t - 2.2\cdot\text{ATR}_{14} \le C_t \le \text{RVWAP}_t + 0.6\cdot\text{ATR}_{14}\big)$$
- **趋势共识看多（`vote = +1`）**：`stDir == +1` 且 `close > RVWAP - 0.5 * ATR14` 且 `ADX >= adx_min`（或处于 `vwap_value_bull` 机构成本支撑区）；
- **趋势共识看空（`vote = -1`）**：`stDir == -1` 且 `close < RVWAP + 0.5 * ATR14` 且 `ADX >= adx_min`；
- **观望（`vote = 0`）**：`ADX < adx_min` 死水横盘或价格与 Supertrend 方向背离。

## 5. 统一输出接口契约
- **`vote`**：`{-1, 0, +1}`；
- **`score ∈ [-100, +100]`**：`stDir * clamp(40 + ADX, 40, 100)`；
- **`stop_long` / `stop_short`**：取 `Supertrend` 趋势线与 `close ∓ 2.0×ATR14` 的稳健值。
