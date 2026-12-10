# 六流派实时多数共识量化交易系统 V2.5（TradingView + Wickline）

基于五部交易经典原著 + 实战盘口结构体系构建的**低相关性、双轨实时（视觉实时刷新 + 信号收盘防重绘）、多空双向**多数表决共识量化体系。

---

## 一、六大核心流派与正交架构（V2.0.0）

| 编号 | 来源 | 底层正交因子 | Skill 规范文档 |
| :---: | :--- | :--- | :--- |
| **1** | 《海龟交易法则》 | 唐奇安通道突破 + 55中轨过滤 + 盈利激活 2.2N 吊灯追踪 | [turtle_donchian_trend](skills/turtle_donchian_trend/SKILL.md) |
| **2** | 《股票魔法师》 | Stage 2/4 均线架构（日内自动映射）+ 6棒蓄势 VCP + EMA21 回踩 | [minervini_vcp_sepa](skills/minervini_vcp_sepa/SKILL.md) |
| **3** | 《专业投机原理》 | ATR 显著波段枢轴 + 1-2-3 / BOS 结构延续 + 严苛 2B | [sperandeo_123_2b](skills/sperandeo_123_2b/SKILL.md) |
| **4** | 《布林线（珍藏版）》 | `%b` 统计分布 + 中轨回踩买点 + 严苛背离 + 死水压缩降噪 | [bollinger_stat_regime](skills/bollinger_stat_regime/SKILL.md) |
| **5** | 《量价分析》 | 威科夫连续量价推力 + 无抛压（No Supply）锁票 + 5柱支点 | [coulling_vpa_effort](skills/coulling_vpa_effort/SKILL.md) |
| **6** | 实战盘口结构体系 | **实时自动趋势线 + 动态盘整箱体图 + 突破/破位 + 实时放量滞涨/止跌** | [structure_box_trendline_stall](skills/structure_box_trendline_stall/SKILL.md) |

- **默认风控升级（V2.5）**：`EMA200` 顺大势自动多空过滤 + 高位放量滞涨一票拦截做多 + `Average` 均衡止损（初始呼吸空间 `>= 1.4 ATR`）+ 浮盈 `1.2R` 启动保本追踪 + `2.5R` 目标止盈。
- **双轨实时机制**：趋势线、箱体、右上角 HUD 看板现价与盘中放量滞涨/破位预警**逐 Tick 实时刷新**；正式买卖箭头与回测严格遵循收盘确认（零重绘）。

---

## 二、目录结构

```text
.
├── notes/                          # 阶段 1：原书目录、核心章节摘要、正交性体检与 PDF 提取工具
│   ├── 00_book_inventory_and_orthogonality.md
│   └── 01_turtle_trading.md ... 05_coulling_vpa.md
├── skills/                         # 阶段 2：跨平台标准化量化 Skill 规范（单一事实源）
│   ├── SKILL_TEMPLATE.md
│   └── <strategy_slug>/SKILL.md
├── tradingview/                    # 阶段 3 & 4：TradingView Pine Script v6
│   ├── indicators/                 # 5 个单流派独立指标
│   ├── strategies/                 # 5 个单流派防重绘回测策略
│   ├── master_consensus_indicator.pine   # 五流派多数共识总控指标（含 HUD + 动态 JSON alert()）
│   ├── master_consensus_strategy.pine    # 五流派多数共识联合回测策略
│   └── BACKTEST_VALIDATION_CHECKLIST.md  # 单策略与共识对比验收清单
├── wickline/                       # 阶段 5：Wickline 原生 JS 脚本与桌面通知
│   ├── master_consensus_indicator.js
│   ├── master_consensus_strategy.js
│   └── README.md
└── alerts/                         # 阶段 5：TradingView 警报配置与 Webhook 多渠道转发
    ├── consensus_alert_schema.json
    ├── relay_config.example.json
    ├── webhook_relay.py            # 零第三方依赖 Python 3 转发器（飞书 / Telegram / 企业微信）
    └── TRADINGVIEW_ALERT_SETUP.md
```

---

## 三、跨电脑迁移与快速启动

本项目全部核心脚本与转发服务**零第三方依赖、零硬编码绝对路径**，克隆或解压到任意 Windows / macOS / Linux 电脑即可直接使用：

### 1. TradingView 指标与实盘警报
1. 在 TradingView Pine Editor 导入 `tradingview/master_consensus_indicator.pine`（实盘看板与警报）或 `tradingview/master_consensus_strategy.pine`（策略回测）。
2. 创建警报时，Condition 选择 `Master Consensus Engine` → **`Any alert() function call`**（代码内部已锁死 `alert.freq_once_per_bar_close`）。
3. 详细配置见 [alerts/TRADINGVIEW_ALERT_SETUP.md](alerts/TRADINGVIEW_ALERT_SETUP.md)。

### 2. 飞书 / Telegram / 企业微信 Webhook 转发（可选，需 Python 3.8+）
```bash
# 1. 生成本地配置文件（该文件已被 .gitignore 排除，切勿提交到 Git）
cp alerts/relay_config.example.json alerts/relay_config.json

# 2. 编辑 alerts/relay_config.json，填入 shared_secret 与目标通知渠道凭据

# 3. 离线自测消息解析与排版
python alerts/webhook_relay.py --test

# 4. 启动 HTTP 转发服务（公网建议前置 HTTPS 反向代理或 Cloudflare Tunnel）
python alerts/webhook_relay.py --config alerts/relay_config.json
```

### 3. Wickline 本地实盘与回测
1. 安装并打开 [Wickline](https://github.com/keptaduona/wickline) 客户端。
2. 打开 Script Editor，粘贴 `wickline/master_consensus_indicator.js` 或 `wickline/master_consensus_strategy.js`，按 `Ctrl+Enter` 运行。
3. 详细说明见 [wickline/README.md](wickline/README.md)。

### 4. 可选：重新解析原始书籍 PDF
日常使用与迭代完全不需要 PDF 环境。若未来新增书籍 PDF 并需重新运行 `notes/` 下的提取脚本，把 `.pdf` 文件放入项目根目录并安装 PyMuPDF 即可：
```bash
pip install pymupdf
```
