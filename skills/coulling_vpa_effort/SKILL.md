---
skill_slug: "coulling_vpa_effort"
skill_name: "威科夫-库林量价投入产出分析 (Coulling VPA Effort vs Result)"
version: "1.0.0"
factor_family: "威科夫量价微观结构（成交量投入 vs K线实体/影线产出匹配与真伪突破）"
source_book: "《量价分析：量价分析创始人威科夫的盘口解读方法》（A Complete Guide to Volume Price Analysis），Anna Coulling 著，肖凤娟 译，中国青年出版社 2016"
source_chapters: "第 4 章《量价分析的首要原则》（PDF p.56–84）；第 5 章《吸筹派筹与买卖高峰》（PDF p.85–121）；第 6 章《结合 K 线图的量价分析》（PDF p.122–153）；第 7 章《支撑位和阻力位》（PDF p.154–180）"
target_markets: ["US_EQUITIES", "US_OPTIONS_UNDERLYING"]
recommended_timeframes: ["5m", "1h", "1D"]
direction_support: "LONG_AND_SHORT"
repainting_policy: "STRICT_NO_REPAINT_BAR_CLOSE_ONLY"
---

# `coulling_vpa_effort` — 威科夫-库林量价投入产出分析（VPA）

## 1. 策略来源与核心思想
- **书籍出处**：《量价分析》第 4 章「六大原则与确认/异常（威科夫第三定律：投入产出定律）」（PDF p.57–80）、第 6 章「射击十字星、锤头线、长腿十字线、高低实体 K 线、放量止跌/放量止涨」（PDF p.122–153）、第 7 章「三柱孤立支点（Isolated Pivot）与区间放量真突破 vs 缩量伪突破」（PDF p.165–180）。
- **核心边缘（Edge）**：成交量是机构资金（“聪明的钱 / 局内人”）唯一无法完全隐藏的足迹。当价格大幅推进配合高成交量时为**量价确认（Validation）**，趋势真实可信；当价格大涨却缩量、或成交量激增却收窄实体/长影线时为**量价异常（Anomaly）**，揭示诱多陷阱或主力反向吸收（放量止跌/放量止涨）。
- **在 5 流派共识矩阵中的正交分工**：**唯一以“成交量 + 单/多根 K 线实体影线微观形态”为核心的独立因子**。它既是突破行情的“真伪验钞机”（一票识破无量假突破），也是极端下跌/拉升后的“主力刹车探测器”（放量止跌/止涨）。

## 2. 适用行情与推荐周期
- **最适用行情**：全行情微观校验——尤其擅长**震荡箱体放量突破确认**、**恐慌杀跌末端的放量止跌吸筹**、**高位派发的放量滞涨/射击之星识别**。
- **典型失效行情**：盘前/盘后或低流动性小盘股成交量断层失真；开盘第 1 根 5m K 线与收盘最后 1 根 5m K 线因美股集合竞价/尾盘调仓导致常规性天量（详见第 8 节处理说明）。
- **多周期适配（5m / 1h / 1D & 美股期权）**：
  - 原书第 4 章明确说明（PDF p.71）：“在 5 分钟图、小时图或日线图上进行量价分析的方法完全相同，因为成交量始终是相对历史均量的比较（第三条原则：相对性，PDF p.58–59）”。
  - 美股期权高价值场景：在 `5m / 1h` 周期中，VPA 对“放量突破区间 + 缩量回踩”的验真，能显著过滤掉消耗期权 Theta 的无量假突破。

## 3. 输入参数定义
| 参数名 | 默认值 | 建议范围 | 物理含义与原文依据 |
| :--- | :---: | :---: | :--- |
| `vol_len` | `20` | `14 ~ 50` | 相对成交量基准均线周期（原则三：相对历史成交量比较，PDF p.59） |
| `atr_len` | `14` | `10 ~ 20` | K 线振幅相对基准 ATR 周期 |
| `vol_high_mult` | `1.30` | `1.15 ~ 1.60` | “高于平均 / 放量”阈值倍数（$V_t / \text{SMA}(V, L_v)$） |
| `vol_ultra_mult` | `1.80` | `1.50 ~ 2.50` | “高 / 极高成交量（买卖高峰 / 止跌止涨）”阈值倍数 |
| `vol_low_mult` | `0.80` | `0.60 ~ 0.90` | “低成交量（无量陷阱 / 异常）”阈值倍数 |
| `wide_spread_mult` | `1.10` | `0.90 ~ 1.40` | “高实体/宽幅 K 线”相对 ATR 阈值 |
| `narrow_spread_mult` | `0.70` | `0.50 ~ 0.85` | “低实体/窄幅 K 线”相对 ATR 阈值 |
| `trend_ctx_len` | `10` | `5 ~ 20` | 第四原则“定位趋势位置”（PDF p.70, p.124）所用短期趋势均线周期 |
| `vpa_decay` | `0.75` | `0.60 ~ 0.85` | 威科夫“油轮惯性”压力指数衰减系数（原则二：耐心，PDF p.57–58） |
| `vote_thresh` | `25.0` | `15.0 ~ 40.0` | VPA 累计压力分触发 `+1 / -1` 投票的门槛值 |

## 4. 客观数学公式与规则
> **防重绘铁律**：所有量价形态、三柱孤立支点与累计压力分均在 K 线收盘（`barstate.isconfirmed`）后计算；孤立支点在右柱收盘确认后记录为历史支撑/阻力（绝不回填）。

### 4.1 基础微观特征指标
对第 $t$ 根已收盘 K 线 $(O_t, H_t, L_t, C_t, V_t)$：
1. **相对成交量**：
   $$\text{volRatio}_t = \frac{V_t}{\max(\text{SMA}(V, L_v)_t,\ \epsilon)}$$
   定义四档离散量能：$\text{VolLow} = (\text{volRatio}_t < 0.80)$、$\text{VolHigh} = (\text{volRatio}_t \ge 1.30)$、$\text{VolUltra} = (\text{volRatio}_t \ge 1.80)$。
2. **K 线几何结构（第 6 章原则一至三，PDF p.123–124）**：
   $$\text{range}_t = \max(H_t - L_t,\ \epsilon), \qquad \text{body}_t = |C_t - O_t|$$
   $$\text{spreadRatio}_t = \frac{\text{range}_t}{\max(\text{ATR}_{14,t},\ \epsilon)}, \qquad \text{bodyPct}_t = \frac{\text{body}_t}{\text{range}_t}$$
   $$\text{upperWickPct}_t = \frac{H_t - \max(O_t, C_t)}{\text{range}_t}, \qquad \text{lowerWickPct}_t = \frac{\min(O_t, C_t) - L_t}{\text{range}_t}$$
   $$\text{closePos}_t = \frac{C_t - L_t}{\text{range}_t} \in [0, 1]$$
3. **趋势定位（第 6 章第四原则，PDF p.124）**：
   $$\text{in\_downtrend}_t = \big(C_{t-1} < \text{SMA}(C, L_{\text{ctx}})_{t-1}\big) \land \big(C_{t-1} < C_{t-4}\big)$$
   $$\text{in\_uptrend}_t = \big(C_{t-1} > \text{SMA}(C, L_{\text{ctx}})_{t-1}\big) \land \big(C_{t-1} > C_{t-4}\big)$$
4. **三柱孤立支点区间（第 7 章，PDF p.165 原文逐字定义）**：
   - 孤立高位支点（在 $t$ 确认 $t-1$ 为顶）：$H_{t-1} > H_{t-2} \land H_{t-1} > H_t \land L_{t-1} > L_{t-2} \land L_{t-1} > L_t$ → 更新阻力天花板 $R_{\text{ceil}} \leftarrow H_{t-1}$；
   - 孤立低位支点（在 $t$ 确认 $t-1$ 为底）：$L_{t-1} < L_{t-2} \land L_{t-1} < L_t \land H_{t-1} < H_{t-2} \land H_{t-1} < H_t$ → 更新支撑地板 $S_{\text{floor}} \leftarrow L_{t-1}$。

### 4.2 单柱量价事件得分表（`bar_impulse_t`）
每根收盘 K 线依据第 4、6、7 章原书规则计算瞬时量价冲击分 $I_t$：

| 形态事件（原书出处） | 客观数学判定条件 | 冲击分 $I_t$ |
| :--- | :--- | :---: |
| **1. 放量真阳线确认**（Ch 4 p.62, Ch 6 p.140） | $(C_t > O_t) \land (\text{spreadRatio}_t \ge 1.10) \land (\text{bodyPct}_t \ge 0.55) \land (\text{closePos}_t \ge 0.70) \land \text{VolHigh}_t$ | `+45` |
| **2. 放量真阴线确认**（Ch 4 p.75, Ch 6 p.140） | $(C_t < O_t) \land (\text{spreadRatio}_t \ge 1.10) \land (\text{bodyPct}_t \ge 0.55) \land (\text{closePos}_t \le 0.30) \land \text{VolHigh}_t$ | `-45` |
| **3. 放量止跌 / 强力锤头线**（Ch 6 p.131–135, p.147–150） | $\text{in\_downtrend}_t \land (\text{lowerWickPct}_t \ge 0.45) \land (\text{closePos}_t \ge 0.55) \land \text{VolHigh}_t$（若 $\text{VolUltra}$ 额外增强） | `+50`（极量 `+65`） |
| **4. 放量止涨 / 射击之星 / 吊人线**（Ch 6 p.124–131, p.145–151） | $\text{in\_uptrend}_t \land \big[(\text{upperWickPct}_t \ge 0.45 \land \text{closePos}_t \le 0.45) \lor (\text{lowerWickPct}_t \ge 0.50 \land \text{bodyPct}_t \le 0.30)\big] \land \text{VolHigh}_t$ | `-50`（极量 `-65`） |
| **5. 高量窄幅吸收异常**（Ch 4 p.69, Ch 6 p.143–145） | $(\text{spreadRatio}_t \le 0.70 \lor \text{bodyPct}_t \le 0.25) \land \text{VolUltra}_t$：<br>• 若发生在下跌后（主力吸筹承接）→ 看多；<br>• 若发生在上涨后（主力高位派发滞涨）→ 看空。 | 下跌后 `+35`<br>上涨后 `-35` |
| **6. 无量宽幅诱多/诱空陷阱**（Ch 4 p.64–66, Ch 6 p.143） | $(\text{spreadRatio}_t \ge 1.10) \land (\text{bodyPct}_t \ge 0.55) \land \text{VolLow}_t$：<br>• 无量长阳（多头陷阱）→ 反向警示；<br>• 无量长阴（空头陷阱）→ 反向警示。 | 无量长阳 `-25`<br>无量长阴 `+25` |
| **7. 放量有效突破区间天花板/地板**（Ch 7 p.171–176） | • 向上真突破：$(C_t > R_{\text{ceil}}) \land (C_{t-1} \le R_{\text{ceil}}) \land \text{VolHigh}_t$；<br>• 向下真跌破：$(C_t < S_{\text{floor}}) \land (C_{t-1} \ge S_{\text{floor}}) \land \text{VolHigh}_t$；<br>• 若突破伴随 $\text{VolLow}_t$ 则判定为伪突破陷阱，不加分反扣分。 | 真上破 `+55`<br>真下破 `-55`<br>伪上破 `-20` / 伪下破 `+20` |

*(注：同一根 K 线若触发多项互斥/叠加特征，取总和并截断在 `[-100, +100]` 内；无显著特征的普通平稳 K 线按方向与常规量给微弱延续分 $I_t = 0$)*。

### 4.3 油轮惯性累计压力状态机（入场与退出）
依据原书第 4 章第二条原则“市场如巨型油轮，需多根 K 线持续印证”（PDF p.57–58），建立指数衰减的 VPA 累计压力分 $P_t$：
$$P_t = \text{clamp}\big(\lambda \cdot P_{t-1} + I_t,\ -100,\ +100\big), \qquad \lambda = \text{vpa\_decay} \ (\text{默认 } 0.75)$$
- **入场 / 看多态（`vote = +1`）**：$P_t \ge \text{vote\_thresh}$（默认 `+25`）**且**当根 K 线非无量诱多陷阱（防止在异常无量拉升柱上买单）；
- **入场 / 看空态（`vote = -1`）**：$P_t \le -\text{vote\_thresh}$（默认 `-25`）**且**当根 K 线非无量诱空陷阱；
- **退出 / 观望态（`vote = 0`）**：$|P_t| < \text{vote\_thresh}$（量价动量衰减耗尽或遭遇反向异常抵消），或当根出现无量宽幅陷阱时暂停表决。

## 5. 主观转量化假设（审核必填项）
> **重要说明**：原书作者在第 4 章第一条原则（PDF p.57）与第 11 章（PDF p.255）明确声明“量价分析是一门艺术而非纯科学，依赖人工主观对比”。因此本 Skill 是 5 本书中**「主观转量化假设」最核心的模块**，请重点审核以下 4 条量化桥梁：

| 编号 | 原书主观描述（附页码） | 量化替代规则 | 引入原因与潜在偏差 |
| :-: | :--- | :--- | :--- |
| **H1** | “低、平均、高、极高成交量”（PDF p.132, p.140）未提供精确数值倍数。 | 相对 20 期均量比值 `volRatio` 切分：`< 0.80` 为低量、`>= 1.30` 为高量、`>= 1.80` 为极高量（均可调参）。 | 忠实于原则三“相对性”；在美股 5m 图的开盘前 15 分钟与尾盘 15 分钟，正常成交量天然偏高，可能高估 `volRatio`，阶段 3/4 将评估是否加“日内量能平滑”或提醒用户。 |
| **H2** | “高实体/低实体 K 线”与“长上影/长下影”（PDF p.123–145）为纯视觉判定。 | 用 `range / ATR(14)` 量化 K 线宽窄（`>= 1.10` 宽幅、`<= 0.70` 窄幅），用 `body / range` 与 `wick / range >= 0.45` 量化实体与影线比例。 | 消除跨价格尺度与跨波动率品种差异（适用于 \$20 到 \$1000 的不同美股）。 |
| **H3** | “市场如油轮不会一根 K 线立刻反转，需连续 2–3 根验证确认”（PDF p.57–58, p.125, p.150）。 | 用指数衰减累计压力分 $P_t = 0.75 P_{t-1} + I_t$ 建模：单根中强信号（如放量真阳 `+45` 或放量止跌 `+50`）可立即可见，连续 2–3 根同向信号会叠加至 `+80~+100`，而后续若出现反向异常（如高位放量射击之星 `-50`）会迅速将压力分拉回中性或翻空。 | 将“多柱串联解读”转化为无滞后、零重绘的连续数值模型，且极易在 TradingView 与 Wickline 间逐柱复现。 |
| **H4** | 原书第 7 章称支撑阻力是“像橡皮筋一样有弹性的区间”，突破需见“清晰的水流”（PDF p.164, p.174）。 | 用原书第 7 章精确给出的三柱孤立支点（PDF p.165）自动更新天花板 $R_{\text{ceil}}$ 与地板 $S_{\text{floor}}$，以**收盘价实质站上/跌破**作为“清晰的水流”。 | 完全客观化；无法像人工看图那样自动合并数月前的多层级历史密集成交区（VAP），该部分留作人工复核加分项。 |

## 6. 统一输出接口契约（Consensus Contract）
- **`vote`**：
  - $P_t \ge \text{vote\_thresh}$ 且非无量诱多陷阱 → **`+1`**
  - $P_t \le -\text{vote\_thresh}$ 且非无量诱空陷阱 → **`-1`**
  - 否则 → **`0`**
- **`trigger`**：`vote` 从非 `+1` 变为 `+1` 输出 `+1`；从非 `-1` 变为 `-1` 输出 `-1`；其余 `0`。
- **`score ∈ [-100, +100]`**：直接输出累计量价压力分 $P_t$（天然落在 `[-100, +100]`，直观反映量价主导强度）。

## 7. 建议止损位公式与风险控制
忠实于原书第 7 章（PDF p.179）与第 11 章（PDF p.255, p.259）原则：“将止损设置在被突破盘整区间的相反一侧 / 最近孤立支点外侧，利用市场自身形成的价格保护层”：
- **多头参考止损位（`stop_long`）**：
  $$S_{\text{long},t} = \max\Big(S_{\text{floor},t} - 0.25\cdot\text{ATR}_{14,t},\ C_t - 2.0\cdot\text{ATR}_{14,t}\Big)$$
  *(若当前 `S_floor` 尚未形成或高于现价，则回退至 $L_t - 1.5\cdot\text{ATR}_{14,t}$)*。
- **空头参考止损位（`stop_short`）**：
  $$S_{\text{short},t} = \min\Big(R_{\text{ceil},t} + 0.25\cdot\text{ATR}_{14,t},\ C_t + 2.0\cdot\text{ATR}_{14,t}\Big)$$
  *(若当前 `R_ceil` 尚未形成或低于现价，则回退至 $H_t + 1.5\cdot\text{ATR}_{14,t}$)*。

## 8. 已知局限与多平台转译注意事项
- **已知局限**：
  1. 原书第 5 章（PDF p.119）作者自己坦承“暗池交易（Dark Pool）会掩盖部分机构大宗成交量”；
  2. 美股 5m 日内图呈现典型的“U 型成交量曲线”（开盘 9:30–10:00 与尾盘 15:30–16:00 成交量天然远高于午盘），使用固定 20 根均量时，早盘前 30 分钟容易触发高 `volRatio`，盘中静默期则偏低；回测时需重点检查 5m 周期的信号分布，必要时在阶段 3 对比调整 `vol_len` 或加入日内时段提示。
- **Pine Script v6 / Wickline JS 一致性**：
  - 需处理极少数无成交量数据品种（`na(volume)` 或 `volume == 0`）：若连续 20 根均量为 0，则强制 `vote = 0, score = 0`，避免除零 NaN 污染共识总控。
