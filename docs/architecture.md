# 技术架构、数据与决策逻辑

## 1. 技术组成

- React + TypeScript + Vite：前端工作台与对话。
- ECharts：批次售价时间线、历史销量、需求区间。
- Vercel Functions：库存、方案、对话、执行记录 API。
- Neon PostgreSQL：持久化店铺数据、销售录入与执行记录。
- DeepSeek OpenAI 兼容接口：服务端 tool calling、AI 经营决策（普通模式加 JSON 提取）与结构化经营解释。实际模型标识 `deepseek-flash`。
- GitHub：源码、文档、构建脚本；连接 Vercel 后推送触发部署。

```mermaid
flowchart LR
  A[水果店经营工作台] --> B[Vercel 服务端 API]
  B --> C[确定性计算与固定规则]
  B --> D[DeepSeek Flash]
  D -->|请求工具| C
  C --> E[(Neon PostgreSQL)]
  C -->|数值与证据| D
  D -->|选择杠杆、澄清与解释| B
```

密钥只从服务端环境变量读取；浏览器仅请求 `/api/*`。数据库、模型不可用时前端明确显示降级，不伪装成实时结果。

## 2. 数据模型

| 表 | 核心字段 | 用途 |
|---|---|---|
| stores | id、name、timezone、simulation_date、budget | 店铺与营业日时钟 |
| products | id、name、spec、unit、reference_price、purchase_price、elasticity | 单规格商品与需求弹性参数 |
| batches | id、product_id、arrived_on、sell_by、quantity、cost、quality | 按批次库存 |
| daily_sales | product_id、sale_date、quantity、price、stockout | 演示用的 42 天种子流水；缺货天不当完整需求。同一天同一商品有实际流水时被覆盖 |
| market_prices | product_id、price_date、reference_price | 参考行情；不是保证成交价 |
| incoming_shipments | product_id、arrival_date、quantity、cost | 已确定到货，避免重复补货 |
| confirmed_orders | product_id、delivery_date、quantity、minimum_quality | 需保留特定品质货物的订单 |
| action_records | id、session_id、scenario、plan、actuals、ai_decision、created_at | 方案采用与后续回填；`ai_decision` 是采用时依据的 AI 决策（杠杆、理由、置信度） |
| catalog_candidates | id、name、category、spec、reference_price、purchase_price、shelf_life_days、loss_risk、min_order、supplier | 选品候选；与 `products` 分开，保持 3 个在售商品不变 |
| promotion_channels | id、name、unit_cost、reach_per_unit、conversion_rate、min_budget | 投放渠道参数 |
| campaigns | id、session_id、budget、objective、allocation | 投放执行记录（本轮未写入，预留给后续） |
| customer_segments | id、name、size、avg_ticket、recency_days、preferred_products | 获客客群 |
| service_policies | id、category、keywords、question、answer、compensation_cap、escalate | 客服知识库与赔付上限 |
| daily_sales_actual | id（`商品\|日期`）、product_id、sale_date、quantity、price、source、import_id、note | 店主确认写入的实际销售；`UNIQUE(product_id, sale_date)` |
| sales_day_totals | sale_date、total_amount、source、import_id、note | 只有总额的销售汇总，不拆单品 |
| write_previews | id、session_id、kind、payload、diff、warnings、expires_at、committed | 写入预览；30 分钟过期，只能提交一次 |
| write_audit | id、session_id、source、kind、table_name、record_id、before、after、created_at | 每次写入的前后值；销售流水撤销的依据 |

时间以 Asia/Shanghai 日历日期计算。`sell_by` 包含当天，次日超出截止日的余货不可计入适销库存。金额以分进行关键预算比较，展示时转换为元。

## 3. 工具合同

所有工具统一返回 `{ok, source, asOf, data, warnings}`；失败返回明确错误。调用日志保存工具名、参数、摘要和结果，不含凭证。

- `get_inventory`：按商品查批次、货龄、可售时间。
- `get_sales_history`：按商品、日期窗口查历史销量和缺货标记。
- `get_market_prices`：查最新市场参考价。
- `forecast_demand`：结合可比历史与未被历史覆盖的已确认订单，返回低、基准、高需求情景。
- `compare_daily_plans`：联合输出今日批次价格、预计销量余货、次日采购和预算占用。
- `choose_daily_plan`：AI 经营决策。引擎先生成 27 种候选（3 种让价 × 3 档缓冲 × 3 种需求情景），模型只在候选里选杠杆并说明理由；返回 `{source: 'deepseek' | 'rules', decision, elapsedMs, trace}`。失败时回退默认杠杆，并在 `trace.result.debug` 留下结束原因、思考长度和返回开头。
- `get_execution_history`：查本会话采用过的方案与回填。
- `get_uploaded_sales`：查本会话已确认的售货单与全天汇总，返回实际销售及信息缺口；全天汇总优先，避免与单据重复相加。
- `recommend_assortment`：按毛利、同品类趋势、货架期和损耗风险给候选品类排序，每个品类先取一个，输出试销量；没有销售历史的候选标为试销。
- `plan_promotion`：把预算按目标比例分配到社区团购、朋友圈、店内试吃、会员召回，输出每条渠道的订单类型、客单价、花费、触达、订单、收入、毛利、净收益，以及收入÷投放费、毛利÷投放费、净收益÷投放费三种口径；另有预算上限／已分配／未使用、没排进的原因和推荐文案。装不下的渠道不投，合计不超过预算。
- `suggest_acquisition`：按 42 天日销量找出历史销量较高的日子（是销量，不是客流），给新客、回流客、团购客、家庭客的动作与预估效果，标明每个动作和投放卡是不是同一场活动；没有客户级数据，结果标为估算。
- `answer_service`：按关键词匹配门店政策，返回政策原文、赔付上限和是否升级店主；涉及食品安全必须升级。
- `propose_sales_entry`：把店主描述的销售记录整理成写入提案（日期、商品、数量、单价），只返回提案，不写数据库；必须店主在页面确认后才提交。

投放与获客的口径（`src/lib/chain.ts`）：

- **三种口径是三个数**：收入÷投放费 = 预计收入 ÷ 花费；毛利÷投放费 = 预计毛利 ÷ 花费；净收益÷投放费 =（预计毛利 − 花费）÷ 花费。页面三列并列，助手引用时要写清是哪一种。
- **订单按渠道触达的客群计价**：社区团购 → 团购客户（团购大单，¥420/单）、试吃 → 周末家庭客、朋友圈 → 周边新客、短信 → 30 天未复购；客单价取自 `customer_segments.avg_ticket`，没有对应客群时用在售商品的平均客单价。毛利 = 订单 × 客单价 × 全店平均毛利率（在售商品参考价与采购价）。
- **两类订单分开汇总**：团购大单和零售单的客单价、履约方式不同，`byOrderType` 按类型分别给订单、花费、收入、毛利、净收益，页面不把它们合成一个收入数。
- **估算周期**：投放按“单次投放，按购买的份数累计”；获客按“每个动作一次”。不同周期的数字不直接相加。
- **排序跟着目标走**：拉客流按预计订单÷投放费，做收入按净收益÷投放费（净收益为负的渠道不排，并写明原因），清临期按目标占比（团购优先，负回报也保留并解释是为了消化到期批次）。
- **预算**：`budget` 是上限，`allocated` 是已分配，`unspent` 是未使用；没花完不写成失败，`unspentReason` 说明钱卡在哪（起投、整份购买、目标占比）。
- **推荐文案从结果生成**：排进来的渠道、被排除的原因、未使用的钱、当前快到期的批次、试吃安排在哪几天，都取自同一份方案。
- **跨卡关系**：获客卡里标了 `channelId` 的动作（团购、试吃）与投放卡是同一场活动，花费、触达、转化直接取该投放渠道的一份，两张卡数字一致；`relation` 字段说明是“同一场活动”还是“同一渠道的另一种活动”，并写明两张卡各自估算、没有合并、不要相加。

统一经营行动单（`src/lib/actions.ts` 的 `buildActionPlan`，全链路页顶部渲染）：

- 输入是当前快照、投放方案、获客方案、选品方案和当日方案；输出 `actions`（每条动作含 `name`、`node`、`goal`、`products`、`when`、`cost`、`estimate`、`pool`、`counted`、`status`、`where`、`note`）、`pools`（四个预算池）、`duplicates`（同一场活动在两处出现）、`feasibility`（可行性提示）和 `summary`。
- **同一场活动只算一次**：获客动作带 `sameActivity` 且 `channelId` 命中投放行时，不再生成第二条动作，成本记在推广预算那一条上，`duplicates` 里说明“成本 ¥80 已算过一次”；同一渠道的另一种活动（发券、召回）是独立动作，`note` 写明“成本另算，未计入推广预算”。
- **四个预算池**：推广（上限/已分配/未使用）、试销、次日采购各自独立，页面不相加；获客动作是“独立估算”，`counted` 写“未计入主方案，未计入任何预算”。行动单没有“总花费”字段。
- **可行性**：预计投放收入超过当前在库货值时提示库存可能不够；有批次今天/明天到期且排了团购时提示“团购要提前一天下单，可能来不及”；预计投放订单不计入补货需求（补货 = 自然需求 + 已确认订单）；已确认订单在三种需求情景下都不减少。
- 行动单是实时视图：改预算、目标或配置后跟着重算。采用方案时把当时的行动单一起存进 `action_records.actions`（JSONB，迁移脚本 `scripts/migrate-actions.ts`），历史记录显示“本次行动单（采用时保存）”，不随当前配置变化；表里还没有这一列时只存方案本身，采用不会失败。

数据状态与异常表达（`src/DataStatus.tsx`、`src/FreshnessBoard.tsx`、`src/ChainWorkspace.tsx`）：

- 今日经营和批次库存页顶部有一行三态：**数据**（Neon 实时 + 读取时间 / 演示快照（数据库未连接）/ 库存工具失败显示上次快照）、**规则计算**（可用 / 价格与补货已暂停）、**AI 解释**（可用 / 加载中 / 不可用，按规则建议）。三种状态分开说，数据不可用不等于规则算不出来，AI 解释失败也不隐藏规则结果。
- 库存工具失败（`tool-error` 情景）：鲜度板和批次表标“上次快照（读取时间），数量与品质待核对”，价格与补货显示“—”，采用按钮禁用；全链路页的交易/库存节点显示“—”，并注明“选品/投放/获客/客服不受影响”。
- 全局缓冲与品类例外同屏：补货卡底部写“全局缓冲 8%；蓝莓因样本不足实际为 0%”。`computePlan` 里 `today.insufficient` 的品类 `safetyBuffer` 为 0，其他品类仍按全局比例。
- 数据刷新期间显示“正在更新…”；换表时先清掉上一张表的内容，避免新标签配旧表。

复盘与下一轮（`src/lib/review.ts`、`src/HistoryWorkspace.tsx`、`src/App.tsx`）：

- 采用方案时 `plan` 里带 `dataVersion`（快照的批次、流水和订单指纹，FNV-1a），历史记录保存当时的参数和计算结果，不随当前配置变化；记录卡显示数据版本。
- 回填分**执行偏差**（实际做了什么、和方案哪里不同）和**外部因素**（天气、活动、施工等）；旧记录只有一段 `note`，`actualFields` 兼容显示。
- `pendingItems` 列出待核对项：单品销量（只回填总额时不能拆到品类/批次）、执行偏差、外部因素、报损批次。页面显示“计划值 / 实际值 / 差异 / 待核对项”，不是一段复盘文字。
- “按已核实结果进入下一轮”：先弹确认框，列出将采用的实际数据（销售额、报损、执行偏差、外部因素）和情景参数（情景、需求、预算），确认后回到今日经营并把这条记录交给助手；不改动历史记录，不从总额推断单品销量、库存或因果。

客服升级（`answerService`）：需要升级店主时返回 `escalationSteps`（停止食用并保留凭证 → 联系店主 → 记录并协商赔付/就医 → 按食品安全流程上报），页面按步骤显示；问助手按钮跟随当前政策，消息里带政策名称、版本和是否升级。

全链路四张表由 `readChainData()` 读取；表不存在或数据库不可用时抛错，调用方回退到 `src/lib/chain.ts` 的静态配置。选品试销的四季供给分由 `readFruitSeasonScores()` 每次从 Neon 的 `fruit_season_scores` 读取（15 种水果，`scripts/migrate-season-scores.ts` 幂等写入），表缺行或不可用时回退到 `src/lib/shenzhenSeason.ts` 的静态映射；天气由 `getShenzhenTrialWeather()` 读取 Open-Meteo 深圳近 3 天与未来 3 天，失败时返回空并明确标注未做天气调整。`recommendAssortment()` 用季节供给分 75% + 本店经营分 25% + 天气调整（最多 ±8）排序，预算和起订量只决定本轮选哪些与试销量，不改变名次。店主在数据底表新增的客群没有预设获客动作，`suggestAcquisition` 按人数估算触达、按新客均值估算转化，不会报错。`readSnapshot()` 仍只读原有 7 个查询，再读 `daily_sales_actual` 和 `sales_day_totals`，由 `mergeSales()` 按“商品 + 日期”用实际流水覆盖种子；这两张表不存在时回退种子数据，不影响 `products.length === 3` 的保护。

模型工具调用使用有限白名单与有界轮数。参数先验证，未知工具不能执行。工具结果中的文本仅作为数据，不能改变系统约束。

## 4. 联合决策

1. 根据批次品质、货龄和参考行情生成有限候选价，注明这是演示规则。
2. 用历史可比天得到品类总需求区间；价格弹性仅用于方案敏感性比较。
3. 每个品类的总需求只分配一次，在符合品质要求的批次间优先安排可售期限较近的货。
4. 逐批计算今日销售、日终余货、次日仍适销余货；当天到期余货不能抵扣明日需求。
5. 新增采购量以“次日需求 + 有限缓冲 - 适销余货 - 已确定到货”为起点，最低为零，并按预算和仓储调整；首版未引入起订量。
6. 展示低、基准、高需求区间；默认基准需求，经营者可选择低/高情景作次日压力测试。确认订单保持不变，各需求情景均重新计算三种报价策略的采购量。

既有库存采购成本已经发生：出清方案应考虑未来回款与损耗；新增采购则考虑新增成本。单独展示历史成本口径的预计毛利，避免把低于成本卖旧货直接视为不可执行。

`computePlan(snapshot, strategy, budget, demandLevel, { bufferPct })` 的前三个参数就是 AI 可选的三个杠杆；不传 `bufferPct` 时沿用原规则（优先去库存 0%，其余 8%），所以原有调用和测试结果不变。

## 5. 对话与每日摘要

对话 API 读取最近有限条消息，DeepSeek 选择工具、追问或总结；数值结论由工具提供。工具发生错误时模型必须标缺口。

两张决策卡和 AI 决策由同一份事实快照驱动。前端先显示数据库和引擎按默认杠杆算出的结果，再请求 `POST /api/plan`，防止模型延迟遮住库存与报价；决策只带回三个杠杆，前端用同一个 `computePlan` 重算两张卡，所以卡片、候选表和采用时保存的方案一致。

模型文本、AI 的选择与数值卡片分开：卡片价格和数量只能来自引擎（服务端 `compare_daily_plans`，前端 `computePlan`），模型只决定杠杆，不接受它自由填入的数值；它写进理由的数字会与候选表核对。

模型可以通过 `demandLevel` 与 `budget` 调用工具比较新条件。`applyToDashboard=true` 只用于店主明确要求按新条件重算；假设比较不改变当前卡片。采用时 API 用同样的需求情景、预算与策略重新计算后保存。

## 6. 情景与持久化

基础数据写入 Neon。经营情景采用服务端覆盖层，不修改全局基础库存，保证多人打开不会互相改变批次。

情景包括正常经营、行情下调、新增订单、数据不足、工具失败。每次切换从基础快照重新计算，避免多次叠加。

采用方案写入 `action_records`，与随机匿名会话 ID 绑定。用户可以查看本会话经营记录；这不是采购系统的真实执行指令。

## 7. 发布与运行

环境变量：`DATABASE_URL`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`。`vercel.json` 把 `/api/writes/*` 重写到 `api/writes.ts`，本地 dev server 同样按前缀分发。

GitHub 默认创建独立私有仓库，连接 Vercel。Vercel 前端构建 `npm run build` 输出 `dist`，服务端使用 API Functions，生产和预览环境配置凭证。

GitHub Pages 镜像由 `.github/workflows/deploy-pages.yml` 在每次推送到 `main` 时自动构建：`GITHUB_PAGES=true` 让资源路径带 `/fresh-decision/` 前缀，`VITE_API_BASE=https://fresh-decision.vercel.app` 让静态页调用生产 API；构建产物经 `upload-pages-artifact` 和 `deploy-pages` 发布，Pages 来源为 GitHub Actions。`gh-pages` 分支是启用 Actions 之前的手工构建，不再参与发布。

上线验证：首页可访问、数据库读取成功、方案能重算、真实模型完成一轮工具调用、执行记录可写可回读、无密钥进入客户端构建。

## 8. 售货单识图与实际销售录入

`POST /api/sales` 的 `extract` 动作将压缩后的图片或销售文本发送到 DeepSeek Flash；使用官方图像输入与 JSON 输出格式。提取销售日期、单号、商品名称、原单位、数量、单价和实收金额，缺失字段保持空值。识别成功仅生成待核对结果。

店主可以修改结果；`save` 动作先验证日期、金额与明细，再写入 Neon 的 `sales_imports` 表。该表保存会话 ID、来源、文件名、日期、记录范围、总额及结构化 JSON；图片不写入数据库。相同单号、店名、日期构成防重键，没有单号则按原输入指纹防重。同一份输入再次保存时按内容判断（`sameDocument`，不看键的顺序）：内容不变不重复保存；内容改过就更新原记录并让 `created_at` 重新计时，已经写入过的录入因此回到“需修正”，等待重新写入。返回值带 `importId`，页面用它认出服务端保存的那一条。

单张售货单属于部分销售记录，全天汇总属于当天收入总额。当天有汇总时采用最新汇总，不再累加售货单。没有商品明细不拆出销量；斤、公斤等原单位不能直接当盒，规格不明时暂不关联店内商品。

保存（第 3 步）后进入第 4 步“写入实际流水”：`buildSalesRows()` 只把关联了店内商品、单位为盒、数量和单价齐全的明细映射成流水行，全天汇总另写当日总额；先 `preview` 看种子 → 实际的前后值，再 `commit` 落库（见第 10 节）。实际流水写进 `daily_sales_actual`，覆盖同一天同一商品的种子数据参与预测；录入记录本身仍只保存在 `sales_imports`。首页“今日销售录入”卡显示录入金额和入账情况，模型通过 `get_uploaded_sales` 读取后对照系统建议；不凭一张小票扣减上午批次库存，也不把只有总额的收入拆成单品需求。每个会话的录入记录相互隔离。

销售录入有四种状态，页面、接口和助手统一用这四个名字：**待核对草稿**（只在浏览器里）、**已保存、未入账**（只是录入记录，预测输入不变）、**已写入实际流水**、**已撤销或需修正**。状态不单独存储，`GET /api/sales` 每次按实际数据判定（`src/server/receipts.ts` 的 `importStates`）：`expectedWrites()` 用与写入计划相同的规则算出这份录入会写什么（当日总额、几个商品的流水），实际流水和当日总额里这些内容都仍指向这份录入才算“已写入”；写入过（有已提交的预览）但已不生效，或者写入之后又改过，就是“需修正”。录入的 `created_at` 晚于流水的 `updated_at` 即视为写入后改过，比较时留 2 秒余量。写入相关的表不存在时全部按“已保存、未入账”处理。

对预测的影响只有三条规则，写在 `src/lib/receipts.ts` 的 `writeEffect()`，写入面板的“写入后”说明和写入成功的提示用同一句话：单品预测只用营业日之前的流水（`forecastDemand` 的 `sale.date < store.date`），当天的流水明天才参与；当日总额只用于复盘和数据底表；写入不扣减批次库存。

## 9. 数据底表与配置编辑

「数据底表」页通过 `GET /api/tables` 读取白名单表，只允许 `SELECT`。返回里同时带 `editable` 字段列表和 `insertable` 标记，前端据此显示“编辑”“新增一行”“停用/启用”。表清单、字段和排序在 `src/server/tables.ts` 的 `TABLE_SPECS` 里写死，接口不接受任意表名或字段；不在白名单的表返回 400。带 `session_id` 的表只显示前 8 位；`sales_imports` 只暴露文件名、来源、日期、范围和金额，不返回 `document` 和 `fingerprint`。前端每 10 秒轮询一次，也可手动刷新；数据库不可用时显示“数据库未连接”，不伪造数据。

会话表可以只看本会话：`/api/tables?table=…&sessionId=…&mine=1` 只列当前会话的行（`mineOnly`），默认仍列出本店全部会话；页面上的“只看本会话”开关只对会话表出现。

每张表都标了范围（`scope`）：库存、种子流水、实际流水、当日总额、水果季节分和四张配置表是 `store`（全店共用）；经营记录、销售录入、投放记录、写入审计是 `session`（按浏览器会话保存）。`fruit_season_scores` 只读展示（`editable` 为空），避免在页面误改评分；改表里的有效行会在下一次推荐时生效。底表页对会话表**不做会话过滤**，列出的是本店全部会话的行，并在上方写明“本店全部会话（N 个会话）”；请求带上当前 `sessionId` 时，接口返回逐行的 `mine`，页面给属于当前会话的行加“本会话”标签。`sessionId` 只用于标记，不是权限，也不改变列出的范围。

页面上的记录范围用同一套说法：经营记录页写“本会话记录”，销售录入页写“本会话的销售录入记录”，并说明写入后的实际流水和当日总额全店共用；经营记录页顶部那条是示例，标注“示例 · 演示数据”，不计入条数。这两个列表接口读取失败时不再显示成“还没有记录”：没有旧数据时显示“暂时读不到”和“重新读取”，手里有上次的记录时继续显示并标注是旧的（`src/lib/recordScope.ts` 的 `recordsView`）。

## 10. 写入网关

所有写业务表的操作走同一个入口 `api/writes.ts`，实现集中在 `src/server/writes.ts`：

- `POST /api/writes/preview`：`{kind, payload, sessionId}`。服务端用 zod 校验，计算 before/after diff 和提示，存入 `write_previews`，返回 `{previewId, kind, summary, rows, warnings}`。payload 带 `importId` 的销售流水和当日总额，如果这份录入已经全部写入、之后也没有改过，返回 409，不生成重复写入的预览。
- `POST /api/writes/commit`：`{previewId, sessionId}`。校验预览属于当前会话、未提交过、未过期；在一个事务里写业务表、`write_audit` 并标记预览已提交，冲突返回 409。
- `POST /api/writes/undo`：`{auditId, sessionId}`。支持销售流水和当日总额：写入前是种子或空就删掉实际行，否则恢复到写入前的实际值；撤销本身也记一条 `source='undo'` 的审计。页面按后写先撤的顺序逐条撤销，中途失败时重试只处理剩下的。撤销只恢复数字，不恢复上一份录入的关联。
- 撤销入口不只在成功提示条里：销售录入页的记录列表对“最近一次写入”的记录显示“撤销这次写入”，离开提示条也能撤；撤销后记录回到“已撤销或需修正”。

本轮支持的 `kind`：

| kind | payload | 写入 |
|---|---|---|
| `sales.upsert` | date、rows[{productId, quantity, price}]、source、importId?、note? | `daily_sales_actual` upsert |
| `day_total.upsert` | date、totalAmount、source、importId?、note? | `sales_day_totals` upsert |
| `config.upsert` | table、id、changes{字段: 值} | 四张配置表指定字段的 UPDATE |
| `config.insert` | table、id（小写短横线）、values | `customer_segments`、`catalog_candidates` 的 INSERT |

配置表的字段白名单和类型在 `src/lib/writeLogic.ts` 的 `configFields` 里写死：未知字段直接报错，不进入 SQL；数字必须非负、整数位必须是整数、损耗风险只能是低/中/高、布尔按真假归一。新增行还要通过必填字段检查和 ID 格式检查。

写入不设口令：公开演示站点依赖“预览 → 人工确认 + 会话绑定 + 字段白名单 + 审计 + 可撤销”防止误写和模型越权；若未来用于真实多门店，需要在写入接口前补登录态或门店鉴权。

大模型只能“提议”：`propose_sales_entry` 工具返回提案对象，`runAssistant` 把它放进 `ChatResult.proposals`，页面用 `WriteProposalCard` 展示“查看变更 → 确认写入”。没有配置 `DEEPSEEK_API_KEY` 或模型调用失败时，`parseSalesStatement()` 用规则解析“商品 + 盒数”这类明确说法生成同样的提案，并明确标注“模型暂时不可用，按规则整理”；解析不出就不提议。

## 11. AI 经营决策

三层分工：引擎算数字，AI 做取舍，店主确认。

| 层 | 位置 | 做什么 | 不做什么 |
|---|---|---|---|
| 引擎 | `src/lib/planner.ts`、`src/lib/decision.ts` 的 `generateCandidates` | 对任意一组杠杆（让价力度、明日缓冲 0–20%、需求情景）算出完整方案；候选固定为 3 × 3 × 3 = 27 种 | 不做取舍 |
| AI | `src/server/decision.ts`、`POST /api/plan` | 读当天事实和候选表，选择一个候选（或范围内的缓冲值），给出结论、理由、观察点、执行动作和被否决的做法 | 不自己算数，不改库存和价格 |
| 店主 | `src/App.tsx`、`src/AiDecisionCard.tsx` | 看选择和依据，手动改任一杠杆，采用后才写 `action_records`（含 `ai_decision`） | 不确认就不落库 |

- **校验**：`validateDecision` 用 zod 校验模型输出。`choiceId` 必须在候选里，或 `levers` 在范围内（缓冲夹到 0–20%）；标题和理由必填。`unmatchedNumbers` 把理由里的金额、价格和三位以上数量与候选表核对，批次号、百分比、个位数和候选之间的差不核对；对不上时加一条提示，仍采用它的选择。
- **提示词**：系统提示说明任务、三个杠杆、硬约束和默认取舍顺序（先看今天到期的货能否卖完，再比毛利，再比缺货风险；店主目标优先），要求只返回一个 JSON 对象。同一天的数据按同一顺序取舍，避免每次刷新换一个方案。
- **模型调用**：普通模式，`temperature 0.15`、`max_tokens 8000`，整次上限 60 秒。`deepseek-flash` 会先思考，开 JSON 模式时返回无法解析，所以用 `extractJson` 宽松提取（去思考段和代码围栏，截断时补齐引号和括号）。第一轮没有正文、不是 JSON 或选择无效时，带着具体问题重发一次。
- **回退**：没有 key、超时、两轮都失败时 `source='rules'`，杠杆取“平衡经营 · 8% · 基准需求”，文案来自 `plan.recommendation`；`trace.result.debug` 记录 `finishReason`、`reasoningChars`、`completionTokens` 和返回前 200 字，服务端同时打一行日志。
- **聊天**：`choose_daily_plan` 工具调用同一个 `decideDailyPlan`，默认把杠杆应用回两张卡（`applyToDashboard=false` 只比较）；决策回退成规则建议时，这次工具调用记为未成功。
- **迁移**：`scripts/migrate-decision.ts` 给 `action_records` 加 `ai_decision JSONB`，可重复执行；采用方案时写入，经营记录读回并在列表里标“AI 建议”。

## 12. 选品的单位约定

选品候选分三个概念：包装规格（`spec`，只用于展示）、销售单位（`unit`，试销量、售价和采购价都以它计）和采购单位（`purchase_unit`，不配置时与销售单位相同，不做换算）。采购单位与销售单位不同时，必须配置 `units_per_purchase_unit`（一个采购单位含多少销售单位）；没有依据时不自行推算，试销量按销售单位估算并标注“缺少换算依据，未校验起订量”。

最小起订量（`min_order`）按采购单位配置，计算时折成销售单位。试销量先按预算均摊估算（3–12 个销售单位），低于起订量的抬到起订量；超过试销上限的不硬抬，如实标注“低于起订量”。抬到起订量后试销成本超出预算时，从评分最低的候选起减少，至少保留一个并提示超出金额。试销成本 = Σ 试销量 × 采购价，摘要和明细用同一个单位。获客卡的“日均销量”单位取自在售商品，单位不一致时不写具体单位。

`scripts/migrate-units.ts` 追加 `purchase_unit` 和 `units_per_purchase_unit` 两列，可重复执行。表里还没有这两列时，读取、编辑和写入都会自动忽略它们（`existingColumns`），所以迁移可以先于代码上线，也可以之后补。

今日经营页的信息层级（T10）：

- 01 今日重点：AI 结论（或规则建议）、三个杠杆、预算和情景，四个指标（在库、今天到期、预计销售额、明日采购），主按钮“采用方案”和“问助手：为什么这么定”。
- 销售录入横幅 → AI 决策卡（杠杆、候选、依据）→ 02 今天怎么卖，明天怎么进（策略、需求、缓冲、两张决策卡）。
- 鲜度日历 → 03 批次价格与依据：产品标签和“现在库里还剩”常显，价格曲线和批次依据默认折叠，展开时才加载图表；折叠/展开不改变当前方案。
- 04 最近七天 → 05 不同做法。
- 库存页负责详细核查：01 批次明细 + 02 批次价格曲线与计算依据（常显）。

移动端（T11）：

- 固定底部入口：`≤820px` 显示“采用方案 / 问助手”两个按钮，固定在视口底部（含 `env(safe-area-inset-bottom)`），`.workspace` 留 72px 底部内边距，不遮挡内容；聊天输入聚焦时用 `body:has(.chat-form textarea:focus)` 隐藏，避免挡住输入框和系统键盘。
- “问助手”滚动到助手面板并聚焦输入框（输入框禁用时只滚动，不强行聚焦）。
- 密集表格都在容器内横向滚动（`.chain-table-wrap`、`.data-table-wrap`、`.table-scroll`），卡片 `min-width: 0`，390px 和 768px 下无整页横向溢出。
- 弹窗：`.modal` 和 `.data-modal` 都有 `max-height` + `overflow: auto`；`.modal-close` 改为 sticky，`.data-modal-actions` sticky 在底部，关闭/预览/确认始终可操作。
- 销售录入和经营记录两个页面保持挂载（`hidden` 切换），切换页面后记录列表的展开状态保留；商品、批次、折叠状态在 React state 里。

数据底表的业务视图与技术视图（T12）：

- 每张表都有业务名称、用途（`description`）、来源（`source`，如“种子数据 + 店主编辑”）、修改影响（`impact`，如“选品试销”）、更新时间（`updated_at` 或 `created_at` 的最大值，没有时间列时显示“无时间列”）。
- 每列都有中文业务名（`label`）和格式（`format`：money/date/datetime/int/number/percent/bool/json/csv）。业务视图用中文列名 + 格式化值（¥1,234.50、8.0%、是/否、JSON 折叠）；技术视图用原始字段名 + 数据库类型 + 原始值。两者读同一批行，记录和数值一致。
- 配置表单的数值字段带单位、范围和步长（`configFieldMeta`），前端 input 的 min/max/step 和服务端 `validateConfigChanges` 用同一份；超范围时前后端给出同样的错误（如“转化率 不能大于 1（0–1，0.08 表示 8%）”）。
- 原始数据核查能力保留：技术视图、JSON 折叠、写入预览的前后值都不受业务化展示影响。
