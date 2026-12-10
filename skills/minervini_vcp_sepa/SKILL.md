---
skill_slug: "minervini_vcp_sepa"
skill_name: "米勒维尼趋势架构与波动收缩突破 V2 (Minervini Trend Architecture + Armed VCP & Pullback)"
version: "2.0.0"
factor_family: "多周期均线趋势架构 + 波动收缩蓄势（Armed VCP）+ 强势回踩接力"
source_book: "《股票魔法师：纵横天下股市的奥秘》（Trade Like a Stock Market Wizard），Mark Minervini 著"
source_chapters: "第 5 章《趋势模板》（PDF p.73–93）；第 10 章《波动收缩规律 VCP、自然回调与转折点》（PDF p.228–284）；第 13 章《风险管理与止损》（PDF p.357–367）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["1D", "1h", "5m"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `minervini_vcp_sepa` (V2.0.0) — 米勒维尼趋势架构与波动收缩（VCP）

## 0. V1 → V2 核心升级说明（解决日内长期沉默投 `0` 的核心痛点）
- **问题 1（V1 在 `5m/1h` 上 95% 时间沉默投 `0`）**：V1 要求 8 条日线苛刻条件 + 严格三段单调递减振幅必须在**同一根突破 K 线上同时成立**，导致日内几乎不发声，总控共识被迫退化成“4 选 3”。  
  **V2 升级**：
  1. **周期自适应均线架构**：日线仍用原书 `SMA50 > SMA150 > SMA200`，日内（`5m/1h`）自动映射为更灵敏且等价的 `EMA21 > SMA50 > SMA150` + 趋势斜率 + 价格处于滚动区间强势分位（`>= 0.65`），彻底消除 252 根百分比硬门槛卡死日内的问题；
  2. **VCP 蓄势记忆窗口（`vcp_armed`，保留 6 根 K 线）**：只要近期出现波动率/振幅显著收窄（`ATR5/ATR20 < 0.85` 或近 6 根振幅显著低于近 20 根振幅）叠加缩量干枯，即进入“上膛蓄势态”，随后 6 根 K 线内出现强势阳线突破枢轴即刻触发；
  3. **新增「Stage 2 均线回踩企稳入场（Pullback / Squat Recovery）」**（忠实于第 10 章“深蹲后重新站回 20 均线”与自然回调买点，PDF p.279–283）：在明确多头架构中，缩量回踩 `EMA21` 附近不破 `SMA50` 并收强阳重夺前高时同样激活看多票，胜率显著高于单纯追突破。
- **问题 2（V1 退出过脆，被洗盘震出）**：  
  **V2 升级**：退出由“2 根破 SMA20 即出”改为“有效跌破 `EMA21 - 0.5×ATR14`（连续 2 根）或跌破 `SMA50` 或触及硬止损”，并在浮盈达 `2.0R` 时即启动保本保护（原 V1 为 `3.0R`，太难触发）。

## 1. 策略来源与核心思想
- **书籍出处**：《股票魔法师》第 5 章第二阶段趋势模板（PDF p.73–93）、第 10 章 VCP 波动收缩与回踩起爆（PDF p.228–284）、第 13 章风险控制与保本原则（PDF p.357–367）。
- **核心边缘（Edge）**：只在明确的多头均线架构（Stage 2）中做多、空头架构（Stage 4）中做空；并只在“波动收窄后的起爆点”或“趋势中健康缩量回踩后的重启点”出手，天然回避逆势飞刀与高位透支追涨。
- **在 5 流派共识矩阵中的正交分工**：**中长期均线趋势架构 + 波动收缩/缩量干枯蓄势因子**（核心识别“趋势秩序”与“筹码锁定度”）。

## 2. 适用行情与推荐周期
- **最适用行情**：强趋势龙头股（NVDA/META/MSFT/AMZN/TSLA）及指数 ETF（SPY/QQQ）的主升波段与日内单边趋势日。
- **典型失效行情**：均线粘合的无趋势横盘市（此时模板自动投 `0` 屏蔽噪音，属于设计内的保护行为）。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `auto_intraday_scale` | `true` | `true / false` | 日内周期自动切换为 `21/50/150` 架构与自适应紧缩阈值 |
| `vcp_arm_bars` | `6` | `3 ~ 12` | VCP 波动收缩“上膛记忆”有效 K 线数（避免突破当根刚放量就失效） |
| `enable_pullback` | `true` | `true / false` | 是否启用 Stage 2/4 架构内回踩 `EMA21` 企稳接力触发 |
| `allow_short_stage4` | `true` | `true / false` | 是否启用对称 Stage 4 空头架构投票 |
| `max_stop_pct` | `6.0` | `2.0 ~ 10.0` | 日线硬止损最大百分比上限（日内自动缩放为 `2.0% ~ 3.5%`），PDF p.360 |
| `be_r_mult` | `2.0` | `1.5 ~ 3.0` | 浮盈达 `2R` 后止损自动上移至入场保本位 |
| `use_htf_daily_filter` | `false` | `true / false` | TradingView 可选叠加日线 Stage 2/4 过滤（强制 `lookahead_off`） |

## 4. 客观数学公式与规则
> **防重绘铁律**：所有均线、窗口极值、蓄势状态及枢轴点均严格在收盘确认后更新；枢轴高低点严格前移 1 根；跨周期日线过滤严格取 `[1]` + `lookahead_off`。

### 4.1 趋势架构（Stage 2 / Stage 4）
- **日线模式（或关闭日内自适应）**：
  - 均线：`M_fast = SMA(50)`、`M_mid = SMA(150)`、`M_slow = SMA(200)`，观察窗 `L_hl = 252`，斜率窗 `20`；
- **日内自适应模式（`5m / 1h`）**：
  - 均线：`M_fast = EMA(21)`、`M_mid = SMA(50)`、`M_slow = SMA(150)`，观察窗 `L_hl = 120`，斜率窗 `15`；
- 区间位置分位：$\text{rsPos}_t = \frac{C_t - L_{hl,t}}{\max(H_{hl,t} - L_{hl,t}, \epsilon)}$，均线防守线 $M_{\text{def}} = \text{EMA}(C, 21)$。
- **Stage 2 多头架构（`stage2_ok`）**：
  $$(C_t > M_{\text{fast},t}) \land (M_{\text{fast},t} > M_{\text{mid},t}) \land (M_{\text{mid},t} > M_{\text{slow},t}) \land (M_{\text{slow},t} > M_{\text{slow},t - L_{\text{slope}}}) \land (\text{rsPos}_t \ge 0.65)$$
- **Stage 4 空头架构（`stage4_ok`）**：完全对称（$C_t < M_{\text{fast}} < M_{\text{mid}} < M_{\text{slow}}$、慢线向下、$\text{rsPos}_t \le 0.35$）。

### 4.2 VCP 蓄势上膛与双模式触发
1. **波动收缩检测（`vcp_tight_now`）**：
   - 计算前移紧缩振幅 $R_{\text{tight}} = \frac{\max_{1..6} H - \min_{1..6} L}{\max_{1..6} H}$ 与前移基准振幅 $R_{\text{base}} = \frac{\max_{1..24} H - \min_{1..24} L}{\max_{1..24} H}$；
   - 满足相对收缩：$(R_{\text{tight}} < 0.72 \cdot R_{\text{base}}) \land (R_{\text{base}} \le 0.45)$ **或** 波动率压缩 $(\text{ATR}(5)_{t-1} / \text{ATR}(20)_{t-1} < 0.85)$；
   - 同时满足缩量干枯或低波收敛：$(\text{SMA}(V, 5)_{t-1} < 0.95 \cdot \text{SMA}(V, 30)_{t-1}) \lor (\text{ATR}(5)_{t-1} / \text{ATR}(20)_{t-1} < 0.78)$。
   - 一旦 `vcp_tight_now` 成立，重置计数器 `vcp_arm_cnt = vcp_arm_bars`（默认 6 根内保持上膛态 `vcp_armed = vcp_arm_cnt > 0`），并锁定紧缩区枢轴高/低点 $P_{\text{piv\_hi}}, P_{\text{piv\_lo}}$。
2. **触发方式 A（VCP 枢轴突破）**：
   - 多头：`stage2_ok && vcp_armed && close > P_piv_hi && close > open && closePos >= 0.55`（且现价未过度远离 `EMA21` 超过 `3.0 × ATR14`，防追高）；
   - 空头：对称 `stage4_ok && vcp_armed && close < P_piv_lo && close < open && closePos <= 0.45`。
3. **触发方式 B（Stage 2/4 健康回踩重启，`enable_pullback == true`）**：
   - 多头：`stage2_ok` 成立，近 3 根曾回踩至 `EMA21 + 0.5×ATR14` 下方但收盘未有效跌破 `SMA50`，当根收强阳线站上 `EMA21` 且突破前一根高点（`close > high[1] && close > open && closePos >= 0.60`）；
   - 空头：完全对称（Stage 4 反抽 `EMA21` 受阻后收强阴破 `low[1]`）。

### 4.3 退出 / 状态失效条件
- **多头退出（`state == +1` → `0`）**：
  1. 收盘触及有效止损 $C_t \le S_{\text{long}}$（盈利达 `2.0R` 后止损自动上移至保本位 $P_{\text{entry}}$）；
  2. 收盘跌破 $M_{\text{mid}}$（日内为 `SMA50`，日线为 `SMA50`）；
  3. 连续 2 根收盘低于 `EMA21 - 0.5 × ATR14`（允许单根毛刺回踩，不再轻易被洗出）。
- **空头退出**：完全对称。

## 5. 主观转量化假设（审核必填项）
| 编号 | 原书描述与 V1 局限 | V2 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | 原书基于美股日线 50/150/200 与 52 周涨跌幅；V1 直接照搬导致 5m/1h 几乎不触发。 | 日内自动映射为 `EMA21 / SMA50 / SMA150` + `120` 根区间分位 `>= 0.65`。 | 使米勒维尼在 `5m / 1h` 恢复正常的参与率与高胜率趋势过滤能力；日线仍严格保留 50/150/200。 |
| **H2** | V1 要求突破当根仍满足静态三段振幅递减，导致大量真 VCP 漏报。 | 引入 `vcp_arm_bars = 6` 上膛记忆窗口锁定枢轴极值。 | 忠实还原“先紧缩、再起爆”的先后因果时序，显著提高真实 VCP 捕获率。 |
| **H3** | 原书第 10 章强调自然回调与 20 均线支撑二次买点，但 V1 缺失。 | 增加 `enable_pullback` 回踩 `EMA21` 企稳重启买点，并限制距 `EMA21` 延伸不超过 `3×ATR` 防追高。 | 把入场位置前移至低风险支撑区，直接提升单流派胜率与盈亏比。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：`state_t ∈ {-1, 0, +1}`。
- **`trigger`**：`state_t` 首次切换至 `+1` 或 `-1` 时输出对应方向，其余 `0`。
- **`score ∈ [-100, +100]`**：
  - 趋势架构基础分：`stage2_ok` 得 `+35`（`stage4_ok` 得 `-35`）；
  - VCP 上膛预备分：`vcp_armed` 同向加 `±25`；
  - 持仓确认分：`state == ±1` 加 `±40`（合计截断在 `[-100, +100]`）。

## 7. 建议止损位公式与风险控制
- **多头初始止损位（`stop_long`）**：取紧缩枢轴低点 / 回踩低点与 `1.5×ATR14` 的稳健缓冲，且不超过最大百分比硬顶：
  $$S_{\text{long}} = \max\Big(\min(P_{\text{piv\_lo}},\ L_{\text{recent3}}) - 0.35\cdot\text{ATR}_{14},\ P_{\text{entry}} \cdot (1 - \text{max\_stop\_pct}/100)\Big)$$
  并强制确保初始止损不紧于 `P_entry - 1.2×ATR14`（除非触及百分比上限），避免单根波动噪音扫损。
- **空头初始止损位（`stop_short`）**：完全对称。

## 8. 已知局限与多平台转译注意事项
- 均线类架构在趋势刚发生 V 型反转的前 15–20 根 K 线内反应慢于波段结构（由流派 3 与流派 4 补足早期拐点）；
- TradingView 与 Wickline 在默认 `use_htf_daily_filter = false` 时算法与参数 100% 一致。
