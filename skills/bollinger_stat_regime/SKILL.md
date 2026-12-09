---
skill_slug: "bollinger_stat_regime"
skill_name: "布林带统计区间与背离拦截体系 (Bollinger %b Statistical Regime & Divergence)"
version: "1.0.0"
factor_family: "统计学均值-标准差相对位置（%b）+ 独立动量背离（W底/M顶拦截）"
source_book: "《布林线（珍藏版）》（Bollinger on Bollinger Bands），John Bollinger 著，张轶 译，地震出版社 2012"
source_chapters: "第 8 章《布林通道指标 %b 与带宽》（PDF p.70–77）；第 12–14, 19–20 章（PDF p.158–167）；第 23 章《布林通道的 15 条基本规则》（PDF p.182–183）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `bollinger_stat_regime` — 布林带统计区间与背离拦截体系

## 1. 策略来源与核心思想
- **书籍出处**：《布林线（珍藏版）》第 8 章 `%b` 与 `BandWidth` 公式及 W 底量化示例（PDF p.70–73）、第 19 章「方法 2：趋势跟踪与指标半周期原则」（PDF p.158–162）、第 20 章「方法 3：通道极值反转与顶底背离」（PDF p.163–167）、第 23 章「布林通道 15 条基本规则」（PDF p.182–183）。
- **核心边缘（Edge）**：依据布林格“一切高低皆相对”思想（第 1 章 / 规则 1），用 `SMA(20) ± 2σ` 构建自适应波动率的统计边界，并通过 `%b` 度量当前价格在统计分布中的相对位置。**关键铁律（规则 15）**：触及上/下轨本身不是买卖信号，必须结合**非同源独立指标**（规则 5）判断当前是“强势沿轨行走（Walking the Band）”还是“动能衰减的 M 顶/W 底反转”。
- **在 5 流派共识矩阵中的正交分工**：**唯一基于统计学标准差分布的相对位置因子**（已按阶段 1 确认方案采用**“统计健康区 + 极值背离拦截”双态模式**）：
  1. 主动放弃“纯 Squeeze 收缩突破”（避免与海龟通道突破和米勒维尼 VCP 重复计票）；
  2. 独立确认指标默认使用**纯价格动量 `RSI(10)`**（遵循第 19 章“确认指标周期 = 布林周期一半”原则，PDF p.159，同时避免与《量价分析》的成交量重复计数；另保留 `MFI(10)` 可选开关）；
  3. 在底部 W 底/背离或中轨上方健康多头区投 `+1`，而一旦价格冲至上轨极值且动量背离走弱则果断投 **`-1`（精准拦截高位追涨/买 Call 接盘）**。

## 2. 适用行情与推荐周期
- **最适用行情**：震荡箱体反转（捕捉 W 底/M 顶）+ 趋势行情的统计学健康度监控（允许沿轨主升、拦截末端背离衰竭）。
- **典型失效行情**：极端情绪化单边暴拉或暴跌（持续钝化在 `%b > 1.0` 且动量反复背离仍继续逼空；故原书要求以 Parabolic SAR 或均线破坏作为硬止损）。
- **多周期适配（5m / 1h / 1D & 美股期权）**：
  - 原书第 16 章明确说明（PDF p.130）：“虽在日线开发，短线交易者可用于 5 分钟图，波段可用于小时图或日线图，本质无区别”。
  - 美股期权提示：当 `BandWidth` 处于极端高位并由升转跌（原书第 15 章“扩张反转”，PDF p.128）且出现上轨顶背离时，往往对应正股见顶叠加期权 IV 回落，极度适合平多或反手布局 Put。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `bb_len` | `20` | `10 ~ 50` | 布林带中轨 SMA 与标准差计算周期（默认 20，规则 9/12，PDF p.182–183） |
| `bb_mult` | `2.0` | `1.9 ~ 2.2` | 标准差倍数（规则 11：周期 10→1.9，20→2.0，50→2.1，PDF p.182） |
| `osc_type` | `"RSI"` | `"RSI"` / `"MFI"` | 独立确认指标类型：默认 `RSI` 保持与 VPA 正交；可选原书方法 2 的 `MFI` |
| `osc_len` | `10` | `7 ~ 14` | 独立指标周期（原书第 19 章原则：布林周期的一半 ≈ 10，PDF p.159） |
| `pct_b_hi` / `pct_b_lo` | `0.85 / 0.15` | `0.80~0.95 / 0.05~0.20` | 上下轨极值监测区边界（对应方法 2/3 的 0.8/0.2 与 0.95/0.05） |
| `osc_bull_confirm` / `osc_bear_confirm` | `60 / 40` | `55~70 / 30~45` | 沿轨强势确认（RSI 对应 60/40，若切 MFI 则映射为 70/30 或 80/20） |
| `div_lookback` | `15` | `8 ~ 25` | 监测 W 底 / M 顶统计背离（两次极值对比）的因果回溯窗口 |
| `sar_step` / `sar_max` | `0.02 / 0.20` | `0.01~0.03 / 0.15~0.25` | 抛物线转向（Parabolic SAR）追踪止损参数（原书第 16/19 章推荐止损，PDF p.131, p.162） |

## 4. 客观数学公式与规则
> **防重绘铁律**：标准差、SMA、%b、RSI 及背离极值对比均仅使用已收盘 K 线数据（`barstate.isconfirmed`），所有历史极值比较均严格前移（`1..div_lookback`），零未来函数。

### 4.1 基础指标计算
1. **布林带三轨（规则 9, 12，PDF p.182–183）**：
   $$\text{MB}_t = \text{SMA}(C, L_{bb}), \qquad \sigma_t = \sqrt{\frac{1}{L_{bb}}\sum_{k=0}^{L_{bb}-1}(C_{t-k} - \text{MB}_t)^2}$$
   $$\text{UB}_t = \text{MB}_t + m \cdot \sigma_t, \qquad \text{LB}_t = \text{MB}_t - m \cdot \sigma_t$$
   *(注：Pine `ta.stdev` 与 Wickline `ta.stdev` 均采用总体标准差除以 $N$，完全一致)*。
2. **`%b` 与 `BandWidth`（第 8 章，PDF p.70, p.72）**：
   $$\%b_t = \frac{C_t - \text{LB}_t}{\max(\text{UB}_t - \text{LB}_t,\ \epsilon)}, \qquad \text{BW}_t = \frac{\text{UB}_t - \text{LB}_t}{\max(\text{MB}_t,\ \epsilon)}$$
3. **独立确认指标 $O_t$（第 19 章半周期原则，PDF p.159）**：
   - 默认 $O_t = \text{RSI}(C, L_{\text{osc}})$（范围 `[0, 100]`）；若选择 `MFI` 则 $O_t = \text{MFI}(H, L, C, V, L_{\text{osc}})$。
   - 中轨斜率：$\Delta \text{MB}_t = \text{MB}_t - \text{MB}_{t-3}$。

### 4.2 双态核心信号判定（统计健康区 + 极值背离拦截）

#### A. 极值背离反转 / 拦截信号（忠实于第 8 章 p.72 与第 20 章方法 3 p.163–167）
- **W 底 / 下轨看多反转（`bb_w_bottom`）**：
  - 过去 `div_lookback` 根内曾出现过有效下轨跌破：$\exists k \in [2, L_{\text{div}}],\ \%b_{t-k} < 0.0$；
  - 且当前二次回踩处于低位但不破下轨（或相对前低 `%b` 显著抬高）：$(\%b_{t-1} < 0.20 \lor \%b_t < 0.25) \land (\%b_t > \min_{k=2..L_{\text{div}}} \%b_{t-k} + 0.10)$；
  - 叠加独立动量企稳转强：$(O_t > O_{t-1}) \land (O_t > \min_{k=2..L_{\text{div}}} O_{t-k} + 3.0) \land (C_t > O_{\text{open},t})$。
- **M 顶 / 上轨看空背离拦截（`bb_m_top_intercept`）**：
  - 过去 `div_lookback` 根内曾出现过上轨冲高：$\exists k \in [2, L_{\text{div}}],\ \%b_{t-k} > 1.0$；
  - 且当前再次冲入高位区（$\%b_t \ge 0.85 \lor \%b_{t-1} \ge 0.90$）但动量未能确认（顶背离或走弱）：
    $$(O_t < \max_{k=2..L_{\text{div}}} O_{t-k} - 3.0) \land (O_t < O_{t-1}) \land (C_t < \max_{k=1..2} H_{t-k})$$
  - **或**单次极端超买背离（原书第 20 章 p.167）：$(\%b_t > 0.95) \land (O_t < 55) \land (O_t < O_{t-1})$（价格冲破上轨但动量疲软）。

#### B. 统计健康多空区间与沿轨行走（忠实于第 14 章 & 第 19 章方法 2，解决共识相位对齐）
- **健康统计多头区（`bb_healthy_bull`）**：
  - 价格站稳中轨上方且未触发顶背离拦截：
    1. **温和健康区**：$(0.55 < \%b_t < 0.95) \land (\Delta \text{MB}_t \ge 0) \land (O_t \ge 50) \land \neg \text{bb\_m\_top\_intercept}_t$；
    2. **强势沿轨行走（Walking the Band）**：$(\%b_t \ge 0.95) \land (O_t \ge \text{osc\_bull\_confirm}) \land (O_t \ge O_{t-1} - 2.0) \land \neg \text{bb\_m\_top\_intercept}_t$。
- **健康统计空头区（`bb_healthy_bear`）**：
  - 价格处于中轨下方且未触发底背离反转：
    1. **温和弱势区**：$(0.05 < \%b_t < 0.45) \land (\Delta \text{MB}_t \le 0) \land (O_t \le 50) \land \neg \text{bb\_w\_bottom}_t$；
    2. **强势沿下轨下跌**：$(\%b_t \le 0.05) \land (O_t \le \text{osc\_bear\_confirm}) \land (O_t \le O_{t-1} + 2.0) \land \neg \text{bb\_w\_bottom}_t$。

### 4.3 投票状态机与退出 / 失效规则
- **看多态（`vote = +1`）**：由 `bb_w_bottom` 或 `bb_healthy_bull` 确立；
  - 退出回 `0`：跌破中轨噪声下沿（$\%b_t < 0.45$）且未达空头条件，或触及 Parabolic SAR 止损且 `%b < 0.50`；
  - 立即翻空 `-1`：一旦触发 **`bb_m_top_intercept`**（哪怕仍在布林上轨附近，直接撤回多票并投反对票！）或进入 `bb_healthy_bear`。
- **看空态（`vote = -1`）**：由 `bb_m_top_intercept` 或 `bb_healthy_bear` 确立；
  - 退出回 `0`：收复中轨噪声上沿（$\%b_t > 0.55$）且未达多头条件；
  - 立即翻多 `+1`：一旦触发 **`bb_w_bottom`** 或进入 `bb_healthy_bull`。
- **观望态（`vote = 0`）**：价格在中轨统计噪声区（$0.45 \le \%b_t \le 0.55$）且无背离反转，或趋势方向与动量互相矛盾。

## 5. 主观转量化假设（审核必填项）
| 编号 | 原书主观描述（附页码） | 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | 原书第 12–13 章用亚瑟·美林的 16 种 W 底/M 顶图形进行视觉分类，第 20 章结合人工观察背离（PDF p.72, p.165–167）。 | 用因果回溯窗 `div_lookback = 15` 内的历史 `%b` 突破极值（`< 0` 或 `> 1`）与当前二次测试的 `%b` / `RSI(10)` 数值差（`+0.10` 与 `±3.0`）精确量化 W 底/M 顶背离。 | 保证零重绘与跨平台完全一致；宽大跨度（>30 根）的双底/双顶需通过增大 `div_lookback` 捕捉。 |
| **H2** | 原书第 19 章（方法 2，趋势）与第 20 章（方法 3，反转）在书中作为两套独立系统分别介绍。 | 在确认的**双态架构**下，将二者整合为单一正交投票模块：健康中上轨与无背离沿轨行情投 `+1`（与趋势流派对齐相位），上轨背离/M 顶立即翻 `-1`（保留反转流派的极值拦截力）。 | 避免纯均值回归与海龟/VCP 长期互斥导致 5 票共识永远凑不齐的“逆相位抵消”缺陷。 |
| **H3** | 原书第 18–20 章推荐的辅助指标包含成交量指标（MFI、21 日日内强度 II、累积派发 AD）。 | 默认改用纯价格动量 `RSI(10)`（原书第 19 章 PDF p.159 明确提到 MFI 80 等效于 RSI 70，第 21 章专章探讨 RSI 标准化），同时在参数中保留 `MFI` 开关。 | 严格遵守布林格规则 5（避免重复确认）与本项目因子正交要求，将成交量因子完整留给流派 5（《量价分析》）。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：`{+1, 0, -1}`（如 4.3 节定义）。
- **`trigger`**：`vote` 从非 `+1` 切换至 `+1`（或新触发 `bb_w_bottom`）时输出 `+1`；从非 `-1` 切换至 `-1`（或新触发 `bb_m_top_intercept`）时输出 `-1`；其余 `0`。
- **`score ∈ [-100, +100]`**：
  - 若触发 `bb_w_bottom`：`+90`；若触发 `bb_m_top_intercept`：`-90`；
  - 否则以统计偏移与动量合成：
    $$\text{raw\_score}_t = 60 \cdot \text{clamp}\big(2 \cdot (\%b_t - 0.5),\ -1.2,\ 1.2\big) + 0.8 \cdot (O_t - 50)$$
    再截断至 `[-100, +100]`（若处于背离压制区间，符号强制与 `vote` 保持一致）。

## 7. 建议止损位公式与风险控制
忠实于原书第 16、19 章止损方案（PDF p.131, p.162）：
- **多头参考止损位（`stop_long`）**：
  - 若由 **W 底反转**入场：取近 `div_lookback` 根低点与布林下轨的较近保护位，或 Parabolic SAR（若 SAR 在现价下方）：
    $$S_{\text{long},t} = \max\Big(\min_{k=0..5} L_{t-k} - 0.2\cdot\text{ATR}_{14},\ \text{SAR}_{\text{bull},t}\Big)$$
  - 若为 **健康多头/沿轨行走**：取 $\max(\text{MB}_t - 0.5\cdot\text{ATR}_{14},\ \text{SAR}_{\text{bull},t})$（若 SAR 高于现价则回退至下轨 $\text{LB}_t$）。
- **空头参考止损位（`stop_short`）**：
  - 对称取 $\min(\text{MB}_t + 0.5\cdot\text{ATR}_{14},\ \text{SAR}_{\text{bear},t})$（M 顶反转时取近 5 根最高点 $+ 0.2\cdot\text{ATR}_{14}$ 与 SAR 的较紧值）。

## 8. 已知局限与多平台转译注意事项
- **已知局限**：在极窄波动率横盘期（Squeeze 中段），价格围绕中轨反复穿插，`%b` 在 `0.45~0.55` 附近震荡，单策略可能处于观望或短促切换；极强逼空行情中若仅靠 RSI 背离可能过早拦截，需在阶段 3 回测中核验拦截阈值。
- **Pine Script v6 / Wickline JS 一致性**：
  - Parabolic SAR 在 Pine 中为 `ta.sar(0.02, 0.02, 0.2)`，在 Wickline JS 中为 `ta.psar(0.02, 0.2)`；
  - 务必保护 `UB - LB == 0` 时的除零异常（极冷门或盘前停牌平坦 K 线，用 `epsilon = 1e-10` 兜底，此时 `%b = 0.5`）。
