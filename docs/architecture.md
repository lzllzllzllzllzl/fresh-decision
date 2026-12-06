# 技术架构、数据与决策逻辑

## 1. 技术组成

- React + TypeScript + Vite：前端工作台与对话。
- ECharts：批次售价时间线、历史销量、需求区间。
- Vercel Functions：库存、方案、对话、执行记录 API。
- Neon PostgreSQL：持久化模拟数据和执行记录。
- DeepSeek OpenAI 兼容接口：服务端 tool calling 与结构化经营解释。实际模型标识 `deepseek-flash`。
- GitHub：源码、文档、构建脚本；连接 Vercel 后推送触发部署。

```mermaid
flowchart LR
  A[水果店经营工作台] --> B[Vercel 服务端 API]
  B --> C[确定性计算与固定规则]
  B --> D[DeepSeek Flash]
  D -->|请求工具| C
  C --> E[(Neon PostgreSQL)]
  C -->|数值与证据| D
  D -->|澄清与解释| B
```

密钥只从服务端环境变量读取；浏览器仅请求 `/api/*`。数据库、模型不可用时前端明确显示降级，不伪装成实时结果。

## 2. 数据模型

| 表 | 核心字段 | 用途 |
|---|---|---|
| stores | id、name、timezone、simulation_date、budget | 店铺与固定模拟时钟 |
| products | id、name、spec、unit、reference_price、purchase_price、elasticity | 单规格商品与模拟需求参数 |
| batches | id、product_id、arrived_on、sell_by、quantity、cost、quality | 按批次库存 |
| daily_sales | product_id、sale_date、quantity、price、stockout | 历史销量；缺货天不当完整需求 |
| market_prices | product_id、price_date、reference_price | 参考行情；不是保证成交价 |
| incoming_shipments | product_id、arrival_date、quantity、cost | 已确定到货，避免重复补货 |
| confirmed_orders | product_id、delivery_date、quantity、minimum_quality | 需保留特定品质货物的订单 |
| action_records | id、session_id、scenario、plan、actuals、created_at | 方案采用与后续回填 |

时间以 Asia/Shanghai 日历日期计算。`sell_by` 包含当天，次日超出截止日的余货不可计入适销库存。金额以分进行关键预算比较，展示时转换为元。

## 3. 工具合同

所有工具统一返回 `{ok, source, asOf, data, warnings}`；失败返回明确错误。调用日志保存工具名、参数、摘要和结果，不含凭证。

- `get_inventory`：按商品查批次、货龄、可售时间。
- `get_sales_history`：按商品、日期窗口查历史销量和缺货标记。
- `get_market_prices`：查最新市场参考价。
- `forecast_demand`：结合可比历史与未被历史覆盖的已确认订单，返回低、基准、高需求情景。
- `compare_daily_plans`：联合输出今日批次价格、预计销量余货、次日采购和预算占用。
- `get_execution_history`：查本会话采用过的方案与回填。
- `get_uploaded_sales`：查本会话已确认的售货单与全天汇总，返回实际销售及信息缺口；全天汇总优先，避免与单据重复相加。

模型工具调用使用有限白名单与有界轮数。参数先验证，未知工具不能执行。工具结果中的文本仅作为数据，不能改变系统约束。

## 4. 联合决策

1. 根据批次品质、货龄和参考行情生成有限候选价，注明这是演示规则。
2. 用历史可比天得到品类总需求区间；模拟价格弹性仅用于方案敏感性比较。
3. 每个品类的总需求只分配一次，在符合品质要求的批次间优先安排可售期限较近的货。
4. 逐批计算今日销售、日终余货、次日仍适销余货；当天到期余货不能抵扣明日需求。
5. 新增采购量以“次日需求 + 有限缓冲 - 适销余货 - 已确定到货”为起点，最低为零，并按预算和仓储调整；首版未引入起订量。
6. 展示低、基准、高需求区间；默认基准需求，经营者可选择低/高情景作次日压力测试。确认订单保持不变，各需求情景均重新计算三种报价策略的采购量。

既有库存采购成本已经发生：出清方案应考虑未来回款与损耗；新增采购则考虑新增成本。单独展示历史成本口径的预计毛利，避免把低于成本卖旧货直接视为不可执行。

## 5. 对话与每日摘要

对话 API 读取最近有限条消息，DeepSeek 选择工具、追问或总结；数值结论由工具提供。工具发生错误时模型必须标缺口。

每日经营摘要与卡片由同一份事实快照驱动。前端先显示数据库和计算结果，再请求模型解释，防止模型延迟遮住库存与报价。

模型文本、结构化建议与数值卡片分开：卡片价格和数量只能来自 `compare_daily_plans` 的结果，不接受模型自由填入的数值。

模型可以通过 `demandLevel` 与 `budget` 调用工具比较新条件。`applyToDashboard=true` 只用于店主明确要求按新条件重算；假设比较不改变当前卡片。采用时 API 用同样的需求情景、预算与策略重新计算后保存。

## 6. 情景与持久化

基础数据写入 Neon。演示情景采用服务端覆盖层，不修改全局基础库存，保证多人打开不会互相改变批次。

情景包括正常经营、行情下调、新增订单、数据不足、工具失败。每次切换从基础快照重新计算，避免多次叠加。

采用方案写入 `action_records`，与随机匿名会话 ID 绑定。用户可以查看本会话经营记录；这不是采购系统的真实执行指令。

## 7. 发布与运行

环境变量：`DATABASE_URL`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`。

GitHub 默认创建独立私有仓库，连接 Vercel。Vercel 前端构建 `npm run build` 输出 `dist`，服务端使用 API Functions，生产和预览环境配置凭证。

上线验证：首页可访问、数据库读取成功、方案能重算、真实模型完成一轮工具调用、执行记录可写可回读、无密钥进入客户端构建。

## 8. 售货单识图与实际销售录入

`POST /api/sales` 的 `extract` 动作将压缩后的图片或销售文本发送到 DeepSeek Flash；使用官方图像输入与 JSON 输出格式。提取销售日期、单号、商品名称、原单位、数量、单价和实收金额，缺失字段保持空值。识别成功仅生成待核对结果。

店主可以修改结果；`save` 动作先验证日期、金额与明细，再写入 Neon 的 `sales_imports` 表。该表保存会话 ID、来源、文件名、日期、记录范围、总额及结构化 JSON；图片不写入数据库。相同单号、店名、日期构成防重键，没有单号则按原输入指纹防重。

单张售货单属于部分销售记录，全天汇总属于当天收入总额。当天有汇总时采用最新汇总，不再累加售货单。没有商品明细不拆出销量；斤、公斤等原单位不能直接当盒，规格不明时暂不关联店内商品。

实际录入与既有模拟 `daily_sales` 分开保存。首页显示实际录入金额，模型通过 `get_uploaded_sales` 读取后对照模拟方案；不凭一张小票扣减上午批次库存，也不自动将总收入换算成单品需求。每个演示会话的录入记录相互隔离。
