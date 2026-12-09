# 五流派多数共识量化交易系统（TradingView + Wickline）

基于五部交易经典原著构建的**低相关性、防重绘、多空双向**多数表决共识量化体系，覆盖「原书规则提取 → 标准化 Skill 规范 → 单流派 Pine Script v6 指标与回测 → 多数共识总控引擎 → TradingView 动态 JSON 警报 / 多渠道 Webhook 转发 / Wickline 原生 JS 脚本」。

---

## 一、核心流派与正交架构

| 编号 | 原著来源 | 底层正交因子 | Skill 规范文档 |
| :---: | :--- | :--- | :--- |
| **1** | 《海龟交易法则》（Curtis M. Faith） | 唐奇安通道极值突破（20/55）+ ATR(20) 止损 | [turtle_donchian_trend](skills/turtle_donchian_trend/SKILL.md) |
| **2** | 《股票魔法师》（Mark Minervini） | Stage 2/4 均线架构 + VCP 波动递减收缩与枢轴突破 | [minervini_vcp_sepa](skills/minervini_vcp_sepa/SKILL.md) |
| **3** | 《专业投机原理》（Victor Sperandeo） | 价格行为波段结构反转（1-2-3 法则 + 2B 假突破） | [sperandeo_123_2b](skills/sperandeo_123_2b/SKILL.md) |
| **4** | 《布林线（珍藏版）》（John Bollinger） | 统计分布相对位置 `%b` + W 底 / M 顶背离拦截（RSI 确认） | [bollinger_stat_regime](skills/bollinger_stat_regime/SKILL.md) |
| **5** | 《量价分析》（Anna Coulling） | 威科夫投入产出微观结构（VPA 确认/异常与突破验真） | [coulling_vpa_effort](skills/coulling_vpa_effort/SKILL.md) |

- **默认适用标的与周期**：美股与美股期权（正股信号驱动 Call/Put），`5m / 1h / 1D`，多空双向。
- **默认共识阈值**：5 个流派中至少 `>= 3/5` 同向赞成触发信号（面板支持按权重、阈值与冷却期动态调节）。
- **硬性防重绘约束**：
  - TradingView Pine Script v6 全部信号严格限定在 `barstate.isconfirmed` 后生效，所有 `request.security()` 显式关闭未来函数（`lookahead = barmerge.lookahead_off`）；
  - Wickline JS 严格仅评估至 `n - 2`（最近一根已收盘 K 线）。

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
