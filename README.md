# 鲜算 · 水果店经营助手

经营工作台：https://fresh-decision.vercel.app  
产品框架：https://fresh-decision.vercel.app/framework/framework.html  
GitHub 私有仓库：https://github.com/lzllzllzllzllzl/fresh-decision

帮助水果店老板根据批次新鲜度、市场行情和需求预测，决定今日售价与次日补货。两个决定在同一轮计算中联动：今日报价影响预计销量与余货，仍适销的余货和在途商品共同影响次日采购。

## 项目范围

- 一个水果零售店，盒装蓝莓、盒装车厘子、小番茄三个规格。
- 按批次管理货龄、数量、成本与可售时间。
- 真实调用 DeepSeek Flash，API 标识由模型接口验证为 `deepseek-flash`。
- Neon PostgreSQL 保存模拟库存、销售、行情、事件与执行记录。
- GitHub 托管源码，Vercel 部署前端和服务端 API。
- 模拟营业日固定为 2026-12-06，Asia/Shanghai；演示数据不是实际水果行情。

## 文档

- [产品与构建框架](docs/product-framework.md)
- [技术架构与数据逻辑](docs/architecture.md)
- [测试与开发顺序](docs/acceptance.md)

## 开发

```bash
npm install
npm run dev
npm run build
npm test
```

`npm run dev` 启动完整本地前端与 API，地址为 `http://127.0.0.1:4173`。本地联调请在未跟踪的 `.env.local` 配置环境变量，或通过 `node --env-file=/path/to/private/runtime.env --import tsx scripts/dev-server.ts` 传入私有配置。云端 API 调用模型与数据库，浏览器不持有密钥。

初始化模拟数据：

```bash
node --env-file=/path/to/private/runtime.env --import tsx scripts/seed.ts
```

环境变量：`DATABASE_URL`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`。密钥不进入源码、说明材料或 Git。

## 操作与验证

1. 从“蓝莓今天怎么卖，明天进多少？”开始，展开真实工具调用。
2. 切换行情下调或新增团购情景，观察两张卡同步重算。
3. 调整预算、经营做法或明日需求情景；订单不会随散客情景减少。
4. 采用方案，在经营记录回填实际收入、报损、实际执行动作和外部因素。
5. 助手读取执行记录复盘；只有明确要求用新条件重算时才更新卡片。

```bash
npm test
npm run test:server
node --import tsx scripts/verify-live.ts http://127.0.0.1:4173
node --import tsx scripts/verify-revision.ts http://127.0.0.1:4173
```

计算检查 7 项通过；本地 API 连接真实 Neon、DeepSeek 的五条演示用例与采用/回填已通过，运行证据见 `docs/verification/`。部署在 Vercel，生产与预览配置服务端数据库和模型环境变量。

可选构建变量 `VERIFY_DEPLOYMENT_URL` 用于在 Vercel 云端构建环境验证已就绪的生产部署。它不进入客户端，也不参与日常构建。
