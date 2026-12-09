---
skill_slug: "minervini_vcp_sepa"
skill_name: "米勒维尼趋势模板与波动收缩突破 (Minervini Stage 2/4 + VCP)"
version: "1.0.0"
factor_family: "多周期均线趋势架构 + 波动率阶梯收缩（VCP）+ 枢轴点启动"
source_book: "《股票魔法师：纵横天下股市的奥秘》（Trade Like a Stock Market Wizard），Mark Minervini 著"
source_chapters: "第 5 章《趋势模板》（PDF p.73–93）；第 10 章《波动收缩规律 VCP 与转折点》（PDF p.228–284）；第 13 章《风险管理与止损》（PDF p.357–367）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["1D", "1h", "5m"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `minervini_vcp_sepa` — 米勒维尼趋势模板与波动收缩（VCP）

## 1. 策略来源与核心思想
- **书籍出处**：《股票魔法师》第 5 章四阶段理论与 8 条「趋势模板（Trend Template）」（PDF p.73–93）、第 10 章「波动收缩规律（VCP）」「深蹲与 20 日均线防守」「转折点（Pivot Point）」（PDF p.229–283）、第 13 章止损上限（≤ 10% 与 3R 保本原则，PDF p.360–367）。
- **核心边缘（Edge）**：机构大资金建仓会在明确的长期上升趋势（第二阶段）内反复吸收浮筹，表现为整理区间内**价格波动幅度从左至右递减收缩（VCP）且末期成交量萎缩（供给枯竭）**；一旦价格向上突破最后一次收紧的枢轴阻力（“最后的阻力线”），极少量买盘即可引爆主升浪，入场点止损极窄、盈亏比极高。
- **在 5 流派共识矩阵中的正交分工**：**中长期均线多头/空头结构 + 波动递减蓄势因子**。区别于海龟（不看均线也不看收缩），本策略只在均线架构明确且经历波动收窄后的高质量突破点投赞成票；成交量仅用于验证**收缩末期的缩量干枯**（不与《量价分析》的放量爆发重复计票）。

## 2. 适用行情与推荐周期
- **最适用行情**：结构性牛市/熊市中的领涨/领跌龙头股（美股科技、AI、半导体、高 Beta 成长股及对应期权）。
- **典型失效行情**：长期无趋势死水横盘（第一阶段，均线缠绕）、V 型急跌急拉（原文第 10 章称“时间压缩”，PDF p.249）、从高点暴跌超 50%–60% 后的超跌反弹（原文“深度纠正失败前兆”，PDF p.246）。
- **多周期适配（5m / 1h / 1D & 美股期权）**：
  - `1D`（日线）：直接应用原书 50/150/200 日均线与 252 日（52 周）高低点位置标准；
  - `1h` / `5m`（日内与短波段）：默认使用**本周期等效均线结构**（50/150/200 bar 与 250 bar 相对高低点），同时提供可选开关 **`use_htf_daily_filter`**（跨周期引用日线 Stage 2/4 模板，强制 `request.security(..., "D", ..., lookahead = barmerge.lookahead_off)` 严防重绘）。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `ma_fast` / `ma_mid` / `ma_slow` | `50 / 150 / 200` | `20~50 / 100~150 / 150~200` | 趋势模板三级均线，见 PDF p.92 |
| `ma200_slope_len` | `20` | `15 ~ 60` | 200 均线持续上行确认窗口（原文至少 1 个月 ≈ 20 交易日），见 PDF p.92 |
| `hl_lookback` | `252` | `120 ~ 252` | 52 周（252 bar）高低点相对位置窗口，见 PDF p.93 |
| `min_above_low_pct` | `30.0` | `10.0 ~ 30.0` | 现价高于周期最低点最小涨幅（%）；日内 5m/1h 可调低至 `5.0 ~ 10.0` |
| `max_below_high_pct` | `25.0` | `10.0 ~ 25.0` | 现价距周期最高点最大回撤（%，原文处在最高价 75% 以内），见 PDF p.93 |
| `vcp_long_win` / `vcp_mid_win` / `vcp_tight_win` | `30 / 15 / 6` | `20~40 / 10~20 / 4~10` | VCP 从左到右三段递减振幅观测窗口（见假设 H2） |
| `vcp_tight_max_pct` | `8.0` | `2.0 ~ 12.0` | 最后一段紧缩区最大振幅上限（%；日内 5m 可调至 `1.5 ~ 3.0`） |
| `vol_dry_len` / `vol_base_len` | `5 / 50` | `3~8 / 30~50` | 收缩末期缩量对比窗口（原文“低于 50 日均量”，PDF p.274） |
| `max_stop_pct` | `8.0` | `2.0 ~ 10.0` | 单笔硬止损最大百分比上限（原文不超过 10%，常见 7%–8%，PDF p.360–361） |
| `use_htf_daily_filter` | `false` | `true / false` | 日内周期是否叠加日线 Stage 2/4 跨周期过滤（`lookahead_off`） |
| `allow_short_stage4` | `true` | `true / false` | 是否启用对称的第四阶段空头破位投票（适配美股 Put 期权） |

## 4. 客观数学公式与规则
> **防重绘铁律**：所有均线、窗口极值、VCP 收缩度及枢轴点均在收盘确认后计算；枢轴价严格取紧缩窗口前移 1 根的历史极值；若开启 `use_htf_daily_filter`，跨周期表达式必须采用 `request.security(syminfo.tickerid, "D", expr[1], lookahead=barmerge.lookahead_off)`（取已收盘日线）。

### 4.1 基础指标计算
1. **三级趋势均线与 20 期防守线**：
   $$M_{20} = \text{SMA}(C, 20),\quad M_{50} = \text{SMA}(C, 50),\quad M_{150} = \text{SMA}(C, 150),\quad M_{200} = \text{SMA}(C, 200)$$
2. **滚动区间极值**：
   $$H_{52w,t} = \max_{k=0..L_{hl}-1} H_{t-k}, \qquad L_{52w,t} = \min_{k=0..L_{hl}-1} L_{t-k}$$
3. **三段递减波动幅度（VCP 紧缩度量）**：
   对任意前移窗口长度 $W$，定义其百分比振幅：
   $$R(W)_t = \frac{\max_{k=1..W} H_{t-k} - \min_{k=1..W} L_{t-k}}{\max_{k=1..W} H_{t-k}} \times 100\%$$
   计算三段窗口的振幅：$R_{\text{early},t} = R(W_{\text{long}})_t$、$R_{\text{mid},t} = R(W_{\text{mid}})_t$、$R_{\text{tight},t} = R(W_{\text{tight}})_t$。
4. **ATR 相对收缩比与缩量干枯度**：
   $$\text{atr\_squeeze}_t = \frac{\text{ATR}(5)_{t-1}}{\text{ATR}(20)_{t-1}} < 0.85, \qquad \text{vol\_dryup}_t = \frac{\text{SMA}(V, 5)_{t-1}}{\text{SMA}(V, 50)_{t-1}} < 0.90$$
5. **枢轴转折点（Pivot High / Pivot Low）**：
   $$P_{\text{pivot\_hi},t} = \max_{k=1..W_{\text{tight}}} H_{t-k}, \qquad P_{\text{pivot\_lo},t} = \min_{k=1..W_{\text{tight}}} L_{t-k}$$

### 4.2 趋势模板过滤条件（Stage 2 & Stage 4）
- **多头第二阶段趋势模板（`stage2_ok`，对应原书 8 条中的 7 条纯价量规则，PDF p.92–93）**：
  1. $C_t > M_{150,t} \land C_t > M_{200,t}$
  2. $M_{150,t} > M_{200,t}$
  3. $M_{200,t} > M_{200, t - L_{\text{slope}}}$（200 均线上行）
  4. $M_{50,t} > M_{150,t} \land M_{50,t} > M_{200,t}$
  5. $C_t > M_{50,t}$
  6. $C_t \ge L_{52w,t} \cdot (1 + \text{min\_above\_low\_pct}/100)$
  7. $C_t \ge H_{52w,t} \cdot (1 - \text{max\_below\_high\_pct}/100)$
  *(注：对于 5m/1h 短周期，为避免固定 30% 门槛无法触发，代码支持按周期自适应或参数调整 `min_above_low_pct` 与 `max_below_high_pct`，或用 `atr_pct` 尺度替代，详见假设 H1)*。
- **对称空头第四阶段模板（`stage4_ok`，仅当 `allow_short_stage4 == true`）**：
  1. $C_t < M_{50,t} < M_{150,t} < M_{200,t}$
  2. $M_{200,t} < M_{200, t - L_{\text{slope}}}$
  3. $C_t \le L_{52w,t} \cdot (1 + \text{max\_below\_high\_pct}/100)$（贴近周期低点弱势区）

### 4.3 VCP 蓄势与入场触发条件
- **VCP 波动收缩成立（`vcp_ready_t`）**：
  $$\text{vcp\_ready}_t = (R_{\text{tight},t} < R_{\text{mid},t}) \land (R_{\text{mid},t} \le R_{\text{early},t}) \land (R_{\text{tight},t} \le \text{vcp\_tight\_max\_pct}) \land (R_{\text{early},t} \le 50\%) \land (\text{atr\_squeeze}_t \lor \text{vol\_dryup}_t)$$
  *(其中 $R_{\text{early},t} \le 50\%$ 直接对应原书 PDF p.246“拒绝深度纠正超过 50%–60% 的股票”)*。
- **多头枢轴突破触发（`bull_trigger_t`）**：
  $$\text{bull\_trigger}_t = \text{stage2\_ok}_t \land \text{vcp\_ready}_t \land (C_t > P_{\text{pivot\_hi},t}) \land (C_t > O_t)$$
- **空头枢轴破位触发（`bear_trigger_t`）**：
  $$\text{bear\_trigger}_t = \text{allow\_short\_stage4} \land \text{stage4\_ok}_t \land \text{vcp\_ready}_t \land (C_t < P_{\text{pivot\_lo},t}) \land (C_t < O_t)$$

### 4.4 退出 / 状态失效条件
维护持仓状态 `state_t ∈ {-1, 0, +1}` 与入场锁定止损 $S_{\text{long}}$ / $S_{\text{short}}$：
- **多头退出（`state == +1` → `0`）**：
  1. 触及硬止损：$C_t \le S_{\text{long}}$；
  2. 突破失败 / 趋势破坏（原文 PDF p.279, p.283：“一旦股票成功突围，价格应该能连续保持在其 20 日均线以上；若深蹲跌破 20 日均线则恢复概率大降”）：连续 2 根收盘低于 $M_{20}$ 且低于 $M_{50}$，**或**单根收盘跌破 $M_{50}$；
  3. 触发反向 `bear_trigger` 则翻转。
- **空头退出（`state == -1` → `0`）**：
  1. 触及硬止损：$C_t \ge S_{\text{short}}$；
  2. 连续 2 根收盘站上 $M_{20}$ 且站上 $M_{50}$，**或**单根收盘站上 $M_{50}$；
  3. 触发反向 `bull_trigger` 则翻转。

## 5. 主观转量化假设（审核必填项）
| 编号 | 原书主观/非K线描述（附页码） | 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | 趋势模板第 8 条依赖外部付费榜单《每日投资者报》IBD 相对动力排名 RS Rating ≥ 70（PDF p.93）；且第 6/7 条（高于 52 周低点 30%、距高点 25% 内）是按美股**日线**设定。 | 1. 截面 RS 排名在单标的技术指标中不可得，**以内置相对强度动量代理（现价位于过去 `hl_lookback` 区间分位 `>= 0.70`）及前 7 条结构条件替代**（回测期不引入外部股票池偏差）；<br>2. 在 `5m / 1h` 周期上，允许将 `min_above_low_pct` / `max_below_high_pct` 调小（或启用 `use_htf_daily_filter` 直接校验日线 Stage 2）。 | 保证单标的 TradingView/Wickline 零外部依赖运行；代价是无法筛选财报 EPS 增速（代码 33），纯反映技术面 SEPA。 |
| **H2** | 原书 VCP 的“2T–6T 阶梯收缩”（如 `8W 22/2 3T`，PDF p.231–236）依赖人工肉眼数波段收缩次数。 | 用**三层嵌套前移窗口振幅单调递减**（$R_{\text{tight}} < R_{\text{mid}} \le R_{\text{early}}$ 且 $R_{\text{tight}} \le \text{上限}$）叠加短/长 ATR 收缩比与缩量干枯来客观刻画。 | 避免主观画箱体与滞后的 ZigZag 未来函数；极少数非标准平底形态（Flat Base）可能因前两段振幅接近被略微漏掉，故用 $\le$ 放宽前两段。 |
| **H3** | 原书明确只做多第二阶段股票，不做空（PDF p.86 仅强调避开第四阶段）。 | 为配合用户确认的**美股多空双向（Call/Put）**需求，对称构建了 Stage 4 空头模板 + 波动收缩向下破位作为 `-1` 投票，并配备 `allow_short_stage4` 开关可随时切回纯多头。 | 增强做空/买 Put 时的共识覆盖度；若仅做正股多头可关闭该开关。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：
  - `state_t == +1` → **`+1`**（Stage 2 有效 VCP 突破后处于多头延续态）
  - `state_t == -1` → **`-1`**（Stage 4 有效收缩破位后处于空头延续态）
  - `state_t == 0` → **`0`**（观望；包括满足 Stage 2 但尚未完成 VCP 突破的“蓄势等待态”）
- **`trigger`**：`state_t` 首次从非 `+1` 变为 `+1` 时输出 `+1`；首次从非 `-1` 变为 `-1` 时输出 `-1`；其余 `0`。
- **`score ∈ [-100, +100]`**：
  - 趋势模板基础分：满足 `stage2_ok` 得 `+35`（`stage4_ok` 得 `-35`）；
  - VCP 紧缩加分：`vcp_ready` 成立同向加 `±25`；
  - 突破确认持仓分：`state == +1` 额外 `+40`（`state == -1` 额外 `-40`），合计范围 `[-100, +100]`。
  - *(注：即使 `vote == 0` 的“Stage 2 + VCP 就绪待破”状态也会给出 `+60` 的强预备分，方便图表监测)*。

## 7. 建议止损位公式与风险控制
- **多头初始止损位（`stop_long`）**：取紧缩枢轴区低点与最大容忍跌幅（原文 ≤ 10%，默认 8%）及 $1.5 \times \text{ATR}(14)$ 的较保守值：
  $$S_{\text{long}} = \max\Big(P_{\text{pivot\_lo},t_{\text{entry}}} - 0.1\cdot\text{ATR}_{14},\ P_{\text{entry}} \cdot (1 - \text{max\_stop\_pct}/100)\Big)$$
  *(当盈利达到 $3 \times (P_{\text{entry}} - S_{\text{long}})$ 时，按原文 PDF p.367 将止损上移至盈亏平衡点 $P_{\text{entry}}$)*。
- **空头初始止损位（`stop_short`）**：
  $$S_{\text{short}} = \min\Big(P_{\text{pivot\_hi},t_{\text{entry}}} + 0.1\cdot\text{ATR}_{14},\ P_{\text{entry}} \cdot (1 + \text{max\_stop\_pct}/100)\Big)$$

## 8. 已知局限与多平台转译注意事项
- **已知局限**：在熊市初期或大盘剧烈震荡期，即使个股符合 Stage 2 与 VCP，假突破率也会显著抬升（原书第 13 章指出约 50% 胜率，靠 2:1~3:1 盈亏比与严格止损获胜）；不具备基本面催化剂与财报避雷能力，实盘做美股期权时须人工避开财报日 IV Crush。
- **Pine Script v6 / Wickline JS 一致性**：
  - Wickline JS 无跨周期 `request.security()` 原生接口，因此在 Wickline 端默认运行本周期等效 50/150/200 模板（与 TradingView 默认 `use_htf_daily_filter = false` 保持 100% 数值对齐）；TradingView 端额外提供可选日线跨周期过滤开关。
