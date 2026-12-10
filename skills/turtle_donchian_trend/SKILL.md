---
skill_slug: "turtle_donchian_trend"
skill_name: "海龟唐奇安趋势跟踪 V2 (Turtle Donchian Trend + Regime Filter & Chandelier Stop)"
version: "2.0.0"
factor_family: "趋势通道突破（纯价格极值 + 长通道趋势过滤 + ATR 吊灯保护）"
source_book: "《海龟交易法则》（Way of the Turtle），Curtis M. Faith 著，乔江涛 译，中信出版社 2007"
source_chapters: "附录《原版海龟交易法则》（PDF p.245–267）；第 8 章《N 系数》（PDF p.124–130）；第 11–12 章《趋势过滤与系统优化》（PDF p.168–198）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `turtle_donchian_trend` (V2.0.0) — 海龟唐奇安趋势跟踪

## 0. V1 → V2 核心升级说明（解决实盘胜率低的问题）
- **问题 1（震荡市反复假突破）**：V1 照搬 1983 年期货 20 期裸突破，在现代美股均值回归特征下胜率偏低。  
  **V2 升级**：引入原书第 11 章推崇的**大级别通道趋势方向过滤**（`55 期唐奇安中轨` 定大方向），多头仅在 55 期中轨上方突破、空头仅在 55 期中轨下方破位，直接剔除大量逆大势假突破。
- **问题 2（S1 跳过过滤误杀主升浪）**：V1 默认开启 `use_s1_filter = true`，常把牛市里最稳的第二波突破跳过。  
  **V2 升级**：默认改为 `use_s1_filter = false`（保留参数可选）。
- **问题 3（突破柱过度透支追高 & 盈利回吐过多）**：  
  **V2 升级**：新增**突破质量把关**（收盘须位于 K 线强侧且不能过度透支 `> 2.5N` 防末端追高），并用 **Chandelier ATR 吊灯止损（`2.2N`）** 与 10 期反向通道共同守护利润，大幅减少盈利回吐。

## 1. 策略来源与核心思想
- **书籍出处**：《海龟交易法则》附录《原版海龟交易法则》（PDF p.248–267）、第 8 章《N 系数》（PDF p.124–130）以及第 11–12 章对通道突破加入趋势过滤与退出优化的实证探讨。
- **核心边缘（Edge）**：大趋势必然突破前期价格极值箱体（Donchian Channel）。V2 在保持**纯价格与真实波幅 $N$（零均线、零成交量、零 RSI）**的正交纯度前提下，用长短双通道嵌套过滤逆势假突破，并用波动率吊灯止损兼顾“给趋势留呼吸空间”与“锁住大波段利润”。
- **在 5 流派共识矩阵中的正交分工**：**纯价格极值通道趋势因子**，与均线 VCP、波段结构、统计标准差、量价分析保持低相关性。

## 2. 适用行情与推荐周期
- **最适用行情**：强单边趋势市、财报/宏观催化后的趋势延续、美股高流动性龙头股与指数 ETF（SPY/QQQ/NVDA/TSLA/AAPL）。
- **典型失效行情**：极窄幅无方向死水盘整（但 V2 通过 55 期中轨斜率 + 最小通道带宽过滤，已显著压低横盘开仓频率）。
- **多周期适配（`5m / 1h / 1D`）**：全周期通用 `20/10` 主通道 + `55` 长通道基线，无需额外跨周期依赖，TradingView 与 Wickline 数值 100% 对齐。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `system_mode` | `"S1_20_10"` | `"S1_20_10"` / `"S2_55_20"` | 系统 1（20 破入/10 破出）或系统 2（55 破入/20 破出），PDF p.257 |
| `use_s1_filter` | `false` | `true / false` | V2 默认关闭“上次盈利跳过”过滤，避免错过主升浪续涨 |
| `use_trend_filter` | `true` | `true / false` | 是否启用长周期唐奇安中轨（55 期）顺势方向过滤 |
| `regime_len` | `55` | `40 ~ 80` | 大趋势基线通道周期（取前移 55 期最高与最低的中轨） |
| `atr_len` | `20` | `14 ~ 25` | 海龟 $N$ 值（Wilder ATR 周期），PDF p.251 |
| `stop_n_mult` | `2.0` | `1.5 ~ 2.5` | 初始固定硬止损倍数（原版 $2N$），PDF p.262 |
| `trail_n_mult` | `2.2` | `1.8 ~ 3.0` | Chandelier 吊灯追踪止损倍数（留足呼吸空间、锁住浮盈） |
| `max_ext_n` | `2.5` | `1.8 ~ 3.5` | 突破柱最大允许透支幅度（超过 $2.5N$ 视为情绪过度拉伸，拒绝追高） |
| `min_close_pos` | `0.55` | `0.50 ~ 0.70` | 突破柱收盘位置要求（多头收盘需在本柱区间 55% 以上，过滤长上影假突破） |

## 4. 客观数学公式与规则
> **防重绘铁律**：所有通道边界严格前移 1 根 K 线（`[1]`），所有触发与止损判定仅在 `barstate.isconfirmed`（收盘确认）时生效。

### 4.1 基础指标计算
1. **真实波幅与 $N$ 值**：
   $$N_t = \text{ATR}(L_{\text{atr}})_t \quad (\text{默认 } L_{\text{atr}} = 20)$$
2. **前移入场/退出/基线通道**：
   $$U_{\text{entry},t} = \max_{k=1..L_{\text{entry}}} H_{t-k}, \qquad D_{\text{entry},t} = \min_{k=1..L_{\text{entry}}} L_{t-k}$$
   $$U_{\text{exit},t} = \max_{k=1..L_{\text{exit}}} H_{t-k}, \qquad D_{\text{exit},t} = \min_{k=1..L_{\text{exit}}} L_{t-k}$$
   $$U_{\text{reg},t} = \max_{k=1..L_{\text{reg}}} H_{t-k}, \qquad D_{\text{reg},t} = \min_{k=1..L_{\text{reg}}} L_{t-k}, \qquad M_{\text{reg},t} = \frac{U_{\text{reg},t} + D_{\text{reg},t}}{2}$$
3. **单柱收盘位置与突破延伸度**：
   $$\text{closePos}_t = \frac{C_t - L_t}{\max(H_t - L_t, \epsilon)}$$
   $$\text{extLong}_t = \frac{C_t - U_{\text{entry},t}}{\max(N_t, \epsilon)}, \qquad \text{extShort}_t = \frac{D_{\text{entry},t} - C_t}{\max(N_t, \epsilon)}$$

### 4.2 入场 / 转强触发条件
- **大趋势方向与通道效率过滤（`use_trend_filter == true`）**：
  - 通道未死水塌缩：$(U_{\text{entry},t} - D_{\text{entry},t}) \ge 1.5 \cdot N_t$；
  - 多头趋势区：$C_t > M_{\text{reg},t} \land M_{\text{reg},t} \ge M_{\text{reg},t-5}$；
  - 空头趋势区：$C_t < M_{\text{reg},t} \land M_{\text{reg},t} \le M_{\text{reg},t-5}$。
- **高质量通道突破**：
  $$\text{qual\_long}_t = (C_t > U_{\text{entry},t}) \land (\text{closePos}_t \ge \text{min\_close\_pos}) \land (\text{extLong}_t \le \text{max\_ext\_n}) \land \text{regime\_long}_t$$
  $$\text{qual\_short}_t = (C_t < D_{\text{entry},t}) \land (\text{closePos}_t \le 1 - \text{min\_close\_pos}) \land (\text{extShort}_t \le \text{max\_ext\_n}) \land \text{regime\_short}_t$$
- 若用户手动开启 `use_s1_filter`（且为 S1 模式），仍保留原版虚拟跟踪器 + 55 期保障突破（`C_t > U_reg` / `C_t < D_reg`）。

### 4.3 退出 / 状态失效条件（初始 $2N$ + Chandelier 吊灯追踪）
维护持仓状态 `state_t ∈ {-1, 0, +1}`、入场价 $P_{\text{entry}}$、入场波动 $N_{\text{entry}}$ 及持仓期最高/最低价 $H_{\text{peak}}, L_{\text{trough}}$：
- **多头止损线（仅单调上移，绝不回撤）**：
  - 入场时锁定 $S_{\text{long}} = P_{\text{entry}} - k_{\text{stop}} \cdot N_{\text{entry}}$；
  - 持仓期间当盈利超过 $1.0 \cdot N_{\text{entry}}$（即 $H_{\text{peak}} \ge P_{\text{entry}} + N_{\text{entry}}$）后，启动吊灯追踪：
    $$S_{\text{long},t} = \max\Big(S_{\text{long},t-1},\ H_{\text{peak},t} - k_{\text{trail}} \cdot N_t\Big)$$
- **多头退出（`state == +1` → `0`）**：
  $$(C_t < D_{\text{exit},t}) \lor (C_t \le S_{\text{long},t})$$
- **空头止损与退出**：完全对称（$L_{\text{trough}} \le P_{\text{entry}} - N_{\text{entry}}$ 后启动 $L_{\text{trough},t} + k_{\text{trail}} \cdot N_t$ 下移追踪；收盘站上 $U_{\text{exit},t}$ 或 $S_{\text{short},t}$ 退出）。

## 5. 主观转量化假设（审核必填项）
| 编号 | 原书描述与实盘痛点 | V2 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | 原书按盘中触价入场，且未限制单柱过度透支。 | 收盘确认 + `closePos >= 0.55` + 突破延伸 `<= 2.5N`。 | 彻底消除假突破长上影骗线与消息面暴涨末端追高；代价是极少数一字暴涨突破会被刻意放过。 |
| **H2** | 原书第 11 章指出加入趋势方向过滤可显著改善现代市场夏普比率。 | 用**纯唐奇安 55 期中轨**（非均线）做大方向过滤，且要求 `U_entry - D_entry >= 1.5N`。 | 既提升胜率，又保持 100% 纯价格通道因子，不与流派 2 的 SMA/EMA 产生共线性。 |
| **H3** | 原版仅靠 10 期反向低点离场，大幅盈利后容易回撤过深。 | 盈利达 `1N` 后启用 `2.2N` Chandelier 吊灯追踪止损（未达 `1N` 前严守 `2N` 初始缓冲，绝不紧逼现价）。 | 既给刚入场的突破留足回踩呼吸空间（解决 V1 扫损），又在走出趋势后自动锁利。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：`state_t ∈ {-1, 0, +1}`。
- **`trigger`**：`state_t` 首次切换至 `+1` 输出 `+1`，首次切换至 `-1` 输出 `-1`，其余 `0`。
- **`score ∈ [-100, +100]`**：
  - 若 `vote == +1`：$\text{clamp}\big(55 + 25 \cdot \frac{C_t - U_{\text{entry},t}}{\max(N_t, \epsilon)},\ 30,\ 100\big)$；
  - 若 `vote == -1`：$\text{clamp}\big(-55 - 25 \cdot \frac{D_{\text{entry},t} - C_t}{\max(N_t, \epsilon)},\ -100,\ -30\big)$；
  - 若 `vote == 0`：$\text{clamp}\big(35 \cdot \frac{C_t - M_{\text{reg},t}}{\max(0.5 \cdot (U_{\text{reg},t} - D_{\text{reg},t}), \epsilon)},\ -35,\ 35\big)$。

## 7. 建议止损位公式与风险控制
- **多头参考止损位（`stop_long`）**：持仓态直接输出 $S_{\text{long},t}$（初始严格为 $P_{\text{entry}} - 2N$，**不再用紧贴现价的 10 期低点去强行收紧初始止损**）；空仓态输出 $C_t - 2.0 N_t$。
- **空头参考止损位（`stop_short`）**：持仓态输出 $S_{\text{short},t}$；空仓态输出 $C_t + 2.0 N_t$。

## 8. 已知局限与多平台转译注意事项
- 在极端 V 型暴跌反抽行情中，55 期中轨过滤会使系统耐心等待结构修复后再入场，略晚于左侧抄底。
- Pine `ta.atr(20)` 与 Wickline `ta.atr(20)` 均为 Wilder RMA，逐棒数值一致。
