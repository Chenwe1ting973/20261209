---
skill_slug: "bollinger_stat_regime"
skill_name: "布林带统计周期与中轨回踩/背离体系 V2 (Bollinger %b Regime + Midband Pullback & Strict Divergence)"
version: "2.0.0"
factor_family: "统计学标准差相对位置（%b）+ 带宽波动周期（BandWidth）+ 严苛顶底背离与中轨回踩"
source_book: "《布林线（珍藏版）》（Bollinger on Bollinger Bands），John Bollinger 著，张轶 译，地震出版社 2012"
source_chapters: "第 8 章《%b 与带宽》（PDF p.70–77）；第 15–16 章《挤压与波动周期》（PDF p.124–133）；第 19–20 章《方法 2 与方法 3》（PDF p.158–167）；第 23 章《15 条基本规则》（PDF p.182–183）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `bollinger_stat_regime` (V2.0.0) — 布林带统计周期与中轨回踩/背离体系

## 0. V1 → V2 核心升级说明（修复“误杀强趋势”与“SAR 贴身扫损”）
- **问题 1（V1 顶背离太敏感，强牛市频繁误翻 `-1`）**：V1 只要 `RSI` 比过去 15 根最高点低 3 分（甚至在健康上升沿轨时从 72 回落到 68）就立刻触发 `bMTop` 翻空 `-1`，严重误杀主升浪并诱发逆势做空。  
  **V2 升级**：收紧 M 顶/W 底背离标准——必须出现**明确二次极值结构 + 动量背离差值 `>= 6` 分 + 反向阴/阳线实体破前低/前高确认**，彻底杜绝强趋势中的误杀翻空。
- **问题 2（V1 缺少美股胜率最高的“布林中轨回踩买点”）**：  
  **V2 升级**：新增**上升中轨回踩重启（Midband Pullback）**——当中轨向上（趋势健康）且价格回踩至中轨支撑带（`%b ∈ [0.35, 0.65]`）后收阳站稳、RSI 保持 `>= 48` 拐头向上时积极投 `+1`，把入场从高位追涨拉回统计均值优势区！
- **问题 3（V1 在极窄死水 Squeeze 中乱投票 & SAR 止损太贴身）**：  
  **V2 升级**：引入 `BandWidth` 相对收缩分位监测（极窄无方向死水期降噪观望）；移除过于敏感的 Parabolic SAR 贴身硬止损，改用**统计标准差外扩止损（`MB - 1.0×ATR` 或 `LB` 保护，且不紧于 `1.5×ATR`）**。

## 1. 策略来源与核心思想
- **书籍出处**：《布林线（珍藏版）》第 8 章 `%b`/`BandWidth`、第 15–16 章波动周期、第 19 章趋势沿轨（方法 2）、第 20 章 W 底/M 顶背离（方法 3）与第 23 章 15 条基本规则。
- **核心边缘（Edge）**：利用 20 周期均值与 2 倍标准差刻画价格在统计分布中的相对位置（`%b`），结合半周期独立动量指标 `RSI(10)`（规则 5 避免同源重复）：在**中轨回踩与健康上半区顺势看多**、在**真正二次探底底背离时提前左侧接多**、只在**确认跌破的真 M 顶顶背离时果断拦截追高**。
- **在 5 流派共识矩阵中的正交分工**：**统计学标准差分布与均值-极值动量因子**（默认采用纯价格 `RSI(10)`，与 VPA 成交量完全正交）。

## 2. 适用行情与推荐周期
- **最适用行情**：趋势中的中轨回踩波段 + 震荡箱体的真 W 底/M 顶转折（全周期 `5m / 1h / 1D` 通用）。
- **典型失效行情**：极端情绪化连续单边逼空（V2 已大幅收紧 M 顶翻空条件，避免再被逼空轧死）。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `bb_len` | `20` | `14 ~ 30` | 布林带中轨与标准差周期（规则 9/12） |
| `bb_mult` | `2.0` | `1.9 ~ 2.2` | 标准差倍数（规则 11） |
| `osc_type` | `"RSI"` | `"RSI"` / `"MFI"` | 独立确认指标（默认 `RSI` 保持与 VPA 正交） |
| `osc_len` | `10` | `7 ~ 14` | 半周期独立确认指标长度（第 19 章原则） |
| `div_lookback` | `15` | `10 ~ 25` | W 底 / M 顶统计背离回溯窗口 |
| `div_osc_gap` | `6.0` | `4.0 ~ 10.0` | V2 严苛背离最小 RSI 差值（防止轻微回落误杀主升浪） |
| `bw_squeeze_pct` | `0.15` | `0.05 ~ 0.30` | 极窄死水横盘过滤阈值（Bandwidth 处于近 50 根低分位且无方向时降噪） |

## 4. 客观数学公式与规则
> **防重绘铁律**：所有标准差、`%b`、`BandWidth`、`RSI` 与历史极值对比均严格在 `barstate.isconfirmed` 后计算，回溯窗口全部前移。

### 4.1 基础统计指标
$$\text{MB}_t = \text{SMA}(C, 20), \qquad \sigma_t = \text{StDev}(C, 20), \qquad \text{UB}_t = \text{MB}_t + 2\sigma_t, \qquad \text{LB}_t = \text{MB}_t - 2\sigma_t$$
$$\%b_t = \frac{C_t - \text{LB}_t}{\max(\text{UB}_t - \text{LB}_t, \epsilon)}, \qquad \text{BW}_t = \frac{\text{UB}_t - \text{LB}_t}{\max(\text{MB}_t, \epsilon)}$$
- 中轨趋势斜率：$\Delta \text{MB}_t = \text{MB}_t - \text{MB}_{t-5}$（V2 由 3 根拉长至 5 根，更稳健抗抖动）。
- 死水压缩态：`dead_squeeze = (BW_t <= ta.lowest(BW, 50) * 1.15) && (0.35 <= %b_t <= 0.65)`（极窄波动且贴中轨时暂停盲目切换）。

### 4.2 三类统计信号判定
1. **严苛 W 底 / M 顶背离（方法 3，防误杀）**：
   - **真 W 底看多（`bb_w_bottom`）**：
     - 过去 `2..div_lookback` 根曾刺破下轨（$\min \%b < 0.0$）；
     - 当前二次回踩处于低位但相对抬高（$(\%b_{t-1} < 0.25 \lor \%b_t < 0.30) \land \%b_t > \min \%b + 0.12$）；
     - 独立动量明显底背离且收阳确认：$(O_t > \min O + \text{div\_osc\_gap}) \land (O_t > O_{t-1}) \land (C_t > O_{\text{open},t}) \land (C_t > H_{t-1})$。
   - **真 M 顶看空拦截（`bb_m_top`）**：
     - 过去 `2..div_lookback` 根曾冲破上轨（$\max \%b > 1.0$）；
     - 当前二次冲高未能创新强（$\%b_{t-1} \ge 0.85 \lor \%b_t \ge 0.80$）且**必须收阴跌破前一根低点**（$C_t < O_{\text{open},t} \land C_t < L_{t-1}$）；
     - 且动量明显顶背离走弱：$(O_t < \max O - \text{div\_osc\_gap}) \land (O_t < O_{t-1})$。
     *(彻底删去 V1 中 `pb > 0.95 && osc < 55` 这种单根误杀规则)*。
2. **中轨健康回踩买点 / 卖点（V2 核心高胜率形态）**：
   - **多头中轨回踩重启（`bb_mid_pullback_bull`）**：
     - $(\Delta \text{MB}_t > 0)$（中轨稳步向上），过去 3 根曾回踩至中轨附近（$\min_{1..3} L \le \text{MB}_t + 0.3\cdot\text{ATR}_{14}$ 且收盘未跌破下轨）；
     - 当根收盘重新站稳中轨上方（$\%b_t \ge 0.52 \land \%b_t \le 0.88$），收阳且动量拐头向上（$C_t > O_{\text{open},t} \land O_t \ge 48 \land O_t > O_{t-1}$）。
   - **空头中轨反抽受阻（`bb_mid_pullback_bear`）**：完全对称（$\Delta \text{MB}_t < 0$、反抽中轨受阻、$0.12 \le \%b_t \le 0.48$、收阴且 $O_t \le 52 \land O_t < O_{t-1}$）。
3. **统计健康多空延续区（方法 2，相位对齐）**：
   - **健康多头区（`bb_healthy_bull`）**：$\neg \text{bb\_m\_top} \land \neg \text{dead\_squeeze} \land (\%b_t > 0.55) \land (\Delta \text{MB}_t \ge 0) \land (O_t \ge 52)$（允许强势沿轨行走，不再因 `%b > 0.95` 无端翻空）；
   - **健康空头区（`bb_healthy_bear`）**：完全对称（$\%b_t < 0.45 \land \Delta \text{MB}_t \le 0 \land O_t \le 48$）。

### 4.3 状态机退出与缓冲滞回（防中轨来回震荡）
- **多头态（`vote = +1`）**：由 `bb_w_bottom`、`bb_mid_pullback_bull` 或 `bb_healthy_bull` 激活；
  - 仅当触发 `bb_m_top` / `bb_healthy_bear` 时翻 `-1`，或有效跌破中轨下缓冲（$\%b_t < 0.38$，比 V1 的 `0.45` 更抗洗盘）才退回 `0`。
- **空头态（`vote = -1`）**：对称（有效站上 $\%b_t > 0.62$ 才退回 `0`）。

## 5. 主观转量化假设（审核必填项）
| 编号 | 原书描述与 V1 局限 | V2 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | V1 的 M 顶拦截在健康单边沿轨中过早翻空。 | 背离门槛提至 `div_osc_gap = 6.0` 且强制要求收阴破前低（W 底收阳破前高）确认。 | 保留拦截真顶部能力，同时不再错杀美股强趋势主升浪。 |
| **H2** | V1 退出门槛 `0.45 / 0.55` 紧贴中轨，中轨震荡反复打脸。 | 滞回退出缓冲拓宽至 `0.38 / 0.62`，并新增中轨回踩买点 + 死水 Squeeze 降噪。 | 显著降低中轨附近噪音翻转次数，并把买点前移到高胜率回踩区。 |
| **H3** | V1 使用 Parabolic SAR 导致止损离现价过近。 | 改用统计中轨/下轨外扩缓冲止损（至少距现价 `1.5×ATR14`）。 | 避免与总控止损叠加后产生 `0.5 ATR` 贴身扫损。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：`{-1, 0, +1}`。
- **`trigger`**：首次切换至 `+1 / -1` 或新触发 `bb_w_bottom / bb_m_top / bb_mid_pullback` 输出对应方向。
- **`score ∈ [-100, +100]`**：
  - `bb_w_bottom` 给 `+90`、`bb_mid_pullback_bull` 给 `+80`、`bb_m_top` 给 `-90`、`bb_mid_pullback_bear` 给 `-80`；
  - 其余按 $55 \cdot \text{clamp}(2(\%b_t - 0.5), -1.2, 1.2) + 0.8 \cdot (O_t - 50)$ 截断至 `[-100, +100]`。

## 7. 建议止损位公式与风险控制
- **多头参考止损位（`stop_long`）**：
  - W 底反转：$\min\big(\min_{0..5} L - 0.5\cdot\text{ATR}_{14},\ C_t - 1.5\cdot\text{ATR}_{14}\big)$；
  - 中轨回踩/健康多头：$\min\big(\max(\text{MB}_t - 1.0\cdot\text{ATR}_{14},\ \text{LB}_t),\ C_t - 1.5\cdot\text{ATR}_{14}\big)$。
- **空头参考止损位（`stop_short`）**：完全对称。

## 8. 已知局限与多平台转译注意事项
- 极快 V 型单棒反转需等收阳破前高确认；
- 保留 `UB - LB < epsilon` 除零保护，Pine 与 Wickline 100% 数值一致。
