---
skill_slug: "turtle_donchian_trend"
skill_name: "海龟唐奇安通道趋势跟踪 (Turtle Donchian Breakout)"
version: "1.0.0"
factor_family: "趋势通道突破（纯价格极值 + ATR 波动率风控）"
source_book: "《海龟交易法则》（Way of the Turtle），Curtis M. Faith 著，乔江涛 译，中信出版社 2007"
source_chapters: "附录《原版海龟交易法则》（PDF p.245–267）；第 8 章《N 系数》（PDF p.124–130）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `turtle_donchian_trend` — 海龟唐奇安通道趋势跟踪

## 1. 策略来源与核心思想
- **书籍出处**：《海龟交易法则》附录《原版海龟交易法则》（PDF p.248–267），包含波动性指标 $N$（PDF p.251–252）、系统 1（20/10）与系统 2（55/20）入市退出法则（PDF p.257–259, p.265–266）以及 $2N$ 波动率止损（PDF p.261–262）。
- **核心边缘（Edge）**：市场在形成大级别单边趋势前，必然先突破过去一段时间内的价格极值箱体（Donchian Channel）。本策略放弃抄底逃顶与一切主观预测，以机械化的极值突破捕捉趋势主体，并用基于真实波动幅度 $N$ 的止损严控单笔尾部风险。
- **在 5 流派共识矩阵中的正交分工**：**纯价格通道极值趋势因子**。刻意**不使用任何移动均线、成交量或超买超卖震荡指标**，避免与《股票魔法师》《量价分析》《布林线》产生因子重复计数。

## 2. 适用行情与推荐周期
- **最适用行情**：强单边趋势市、财报/宏观催化后的趋势延续行情、高流动性龙头美股（如 NVDA/TSLA/AAPL/SPY/QQQ）。
- **典型失效行情**：宽幅或窄幅无方向横盘震荡市（假突破频发，触发连续小额止损 / Whipsaw，原书 PDF p.265 明确提示“大多数突破点都不会引发趋势，胜率往往低于 50%，靠大盈亏比盈利”）。
- **多周期适配（5m / 1h / 1D & 美股期权）**：
  - `1D`（日线）：直接对应原版 20/10（系统 1）与 55/20（系统 2）参数，适合正股波段与中长期期权（30–90 DTE）。
  - `1h` / `5m`（日内波段）：保留同一通道结构（20/10 对应 5m 约 100 分钟结构、1h 约 3 个交易日结构），适合短期方向性期权（0–14 DTE）趋势跟随；需依托总控共识过滤日内假突破。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `system_mode` | `"S1_20_10"` | `"S1_20_10"` / `"S2_55_20"` | 系统选择：系统 1（20 破入/10 破出）或系统 2（55 破入/20 破出），见 PDF p.257 |
| `entry_len` | `20` | `15 ~ 55` | 主入场唐奇安通道回溯周期（S1=20，S2=55） |
| `exit_len` | `10` | `8 ~ 25` | 反向通道退出周期（S1=10，S2=20），见 PDF p.265–266 |
| `failsafe_len` | `55` | `40 ~ 80` | S1 过滤器跳过后的保障性长周期突破长度，见 PDF p.258 |
| `use_s1_filter` | `true` | `true / false` | 是否启用原版系统 1“上次突破盈利则跳过本次 20 期突破”过滤，见 PDF p.258 |
| `atr_len` | `20` | `14 ~ 25` | 海龟 $N$ 值（真实波幅 Wilder 平滑周期），见 PDF p.251 |
| `stop_n_mult` | `2.0` | `1.5 ~ 2.5` | 止损倍数（原版固定 $2N$，对应单单位 2% 账户风险），见 PDF p.262 |

## 4. 客观数学公式与规则
> **防重绘铁律**：所有突破与止损判定均在 `barstate.isconfirmed`（收盘确认）时执行，通道边界严格取**前一根及之前**的历史极值（偏移 1 根 K 线），杜绝当前柱自我比较。

### 4.1 基础指标计算
1. **真实波幅与 $N$ 值（PDF p.251）**：
   $$\text{TR}_t = \max\big(H_t - L_t,\ |H_t - C_{t-1}|,\ |C_{t-1} - L_t|\big)$$
   $$N_t = \frac{(L_{\text{atr}} - 1)\cdot N_{t-1} + \text{TR}_t}{L_{\text{atr}}} \quad (\text{默认 } L_{\text{atr}}=20,\ \text{等价于 Wilder RMA / }\texttt{ta.atr(20)})$$
2. **前移唐奇安通道边界**：
   $$U_{\text{entry},t} = \max_{k=1..L_{\text{entry}}} H_{t-k}, \qquad D_{\text{entry},t} = \min_{k=1..L_{\text{entry}}} L_{t-k}$$
   $$U_{\text{exit},t} = \max_{k=1..L_{\text{exit}}} H_{t-k}, \qquad D_{\text{exit},t} = \min_{k=1..L_{\text{exit}}} L_{t-k}$$
   $$U_{\text{fs},t} = \max_{k=1..L_{\text{fs}}} H_{t-k}, \qquad D_{\text{fs},t} = \min_{k=1..L_{\text{fs}}} L_{t-k}$$

### 4.2 入场 / 转强触发条件
- **基础通道突破**：
  $$\text{raw\_long}_t = (C_t > U_{\text{entry},t}), \qquad \text{raw\_short}_t = (C_t < D_{\text{entry},t})$$
- **保障性 55 期突破（仅在启用 S1 过滤时生效）**：
  $$\text{fs\_long}_t = (C_t > U_{\text{fs},t}), \qquad \text{fs\_short}_t = (C_t < D_{\text{fs},t})$$
- **有效触发信号**：
  - 若 `system_mode == "S2_55_20"` 或 `use_s1_filter == false`：
    $$\text{bull\_trigger}_t = \text{raw\_long}_t, \qquad \text{bear\_trigger}_t = \text{raw\_short}_t$$
  - 若 `system_mode == "S1_20_10"` 且 `use_s1_filter == true`：
    $$\text{bull\_trigger}_t = (\text{raw\_long}_t \land \neg \text{last\_s1\_win}_{t-1}) \lor \text{fs\_long}_t$$
    $$\text{bear\_trigger}_t = (\text{raw\_short}_t \land \neg \text{last\_s1\_win}_{t-1}) \lor \text{fs\_short}_t$$

### 4.3 过滤条件（原版虚拟跟踪器）
- **原版 S1 盈利跳过过滤器（PDF p.258）**：系统在后台独立维护一个“虚拟 S1 突破状态机”（无论真实仓位是否跳过）：
  - 当出现 `raw_long` 或 `raw_short` 时记录虚拟入场价 $P_{\text{virt}} = C_t$ 与初始 $N_{\text{virt}} = N_t$；
  - 若价格先向不利方向触及 $2 N_{\text{virt}}$（或收盘跌破/突破该止损位），则标记 `last_s1_win = false`（上次为亏损突破，下次 20 期突破允许执行）；
  - 若价格在触发 $2 N_{\text{virt}}$ 之前先通过 10 期反向通道退出且退出价优于 $P_{\text{virt}}$，则标记 `last_s1_win = true`（上次为盈利突破，下次 20 期突破跳过，改等 55 期保障突破）。

### 4.4 退出 / 状态失效条件
维护当前多空持仓态 `state_t ∈ {-1, 0, +1}`、入场价 $P_{\text{entry}}$ 与入场时波动值 $N_{\text{entry}}$：
- **多头退出（`state == +1` → `0`）**：
  $$\text{bull\_exit}_t = (C_t < D_{\text{exit},t}) \lor (C_t \le P_{\text{entry}} - k_{\text{stop}} \cdot N_{\text{entry}})$$
- **空头退出（`state == -1` → `0`）**：
  $$\text{bear\_exit}_t = (C_t > U_{\text{exit},t}) \lor (C_t \ge P_{\text{entry}} + k_{\text{stop}} \cdot N_{\text{entry}})$$
- 若当根 K 线同时触发反向入场信号（`bear_trigger` / `bull_trigger`），则直接翻转 `state` 并重置 $P_{\text{entry}}, N_{\text{entry}}$。

## 5. 主观转量化假设（审核必填项）
| 编号 | 原书主观/实盘操作描述（附页码） | 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | 原书（PDF p.257）要求盘中价格突破极值“一个最小变动单位”即刻入市，不等收盘。 | **改为 K 线收盘价确认**（`C_t > U_entry` 且 `barstate.isconfirmed`），退出/止损在投票状态机中亦按收盘判定；独立回测策略的保护性硬止损可按 `strategy.exit` 盘中触发。 | 严格满足本项目“零重绘、无盘中闪烁假信号”硬约束；会比盘中突破略晚半根到一根 K 线，滑点更可控且避免针刺假突破。 |
| **H2** | 原书（PDF p.259–263）包含最多 4 单位、每 $0.5N$ 金字塔加仓及跨 20 个期货品种的账户风险配额。 | 单标的指标投票模块简化为**标准 1 单位持仓状态机**（`vote ∈ {-1, 0, +1}`）；止损按基准入场价 $\pm 2N$ 计算。 | 共识投票引擎面向单标的逐 K 线方向表决，仓位管理留作实盘资金管理层，不污染信号投票逻辑。 |
| **H3** | 原书未定义连续强度分（原版为纯二值信号）。 | 引入通道位置与 $N$ 归一化强度分 `score`（见第 6 节）。 | 便于阶段 4 总控引擎在“等权投票”与“加权评分”两种模式间无缝切换。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：
  - `state_t == +1` → **`+1`（看多）**
  - `state_t == -1` → **`-1`（看空）**
  - `state_t == 0` → **`0`（观望）**
- **`trigger`**：
  - `state_t == +1 and state_{t-1} != +1` → **`+1`**
  - `state_t == -1 and state_{t-1} != -1` → **`-1`**
  - 否则 → **`0`**
- **`score ∈ [-100, +100]`**：
  - 记通道中轨 $M_t = \frac{U_{\text{entry},t} + D_{\text{entry},t}}{2}$：
  - 若 `vote == +1`：$\text{score}_t = \text{clamp}\big(50 + 25 \cdot \frac{C_t - U_{\text{entry},t}}{\max(N_t, \epsilon)},\ 20,\ 100\big)$（突破越深、顺势越强越接近 `+100`）；
  - 若 `vote == -1`：$\text{score}_t = \text{clamp}\big(-50 - 25 \cdot \frac{D_{\text{entry},t} - C_t}{\max(N_t, \epsilon)},\ -100,\ -20\big)$；
  - 若 `vote == 0`：$\text{score}_t = \text{clamp}\big(30 \cdot \frac{C_t - M_t}{\max(0.5\cdot(U_{\text{entry},t} - D_{\text{entry},t}), \epsilon)},\ -30,\ 30\big)$（反映通道内相对偏向但未突破）。
- **`stop_long` / `stop_short`**：见第 7 节。

## 7. 建议止损位公式与风险控制
- **多头参考止损位（`stop_long`）**：
  $$\text{stop\_long}_t = \begin{cases} \max\big(P_{\text{entry}} - 2 N_{\text{entry}},\ D_{\text{exit},t}\big), & \text{若 } \text{vote}_t = +1 \\ \max\big(C_t - 2 N_t,\ D_{\text{exit},t}\big), & \text{若尚未入场（预估参考）} \end{cases}$$
- **空头参考止损位（`stop_short`）**：
  $$\text{stop\_short}_t = \begin{cases} \min\big(P_{\text{entry}} + 2 N_{\text{entry}},\ U_{\text{exit},t}\big), & \text{若 } \text{vote}_t = -1 \\ \min\big(C_t + 2 N_t,\ U_{\text{exit},t}\big), & \text{若尚未入场（预估参考）} \end{cases}$$
- **美股期权实盘提示**：海龟通道在 5m/1h 周期突破时往往伴随隐含波动率（IV）短期抬升，买 Call/Put 时建议严格以**正股跌破 `stop_long` / 突破 `stop_short`** 作为期权止损依据，而非盲目死扛到期权归零。

## 8. 已知局限与多平台转译注意事项
- **已知局限**：单策略在无趋势震荡行情中胜率偏低（通常 35%–45%），必须依靠大趋势的高盈亏比或与其它流派共识过滤来抬升胜率；美股盘前盘后大跳空可能直接越过 $2N$ 止损价，导致实际滑点大于理论 $2N$。
- **Pine Script v6 / Wickline JS 一致性**：
  - Pine `ta.atr(20)` 与 Wickline `ta.atr(20)` 均采用 Wilder RMA 平滑，与原书递推式 $N_t = (19 N_{t-1} + \text{TR}_t)/20$ 完全一致；
  - 通道计算务必在 Pine 中使用 `ta.highest(high, len)[1]`、在 Wickline JS 中使用 `ta.shift(ta.highest(high, len), 1)`，保证严格前移 1 根，零未来函数。
