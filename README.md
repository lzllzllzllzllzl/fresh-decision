# 鲜算 · 水果店经营助手

经营工作台：https://fresh-decision.vercel.app  
产品框架：https://fresh-decision.vercel.app/framework/framework.html  
GitHub 私有仓库：https://github.com/lzllzllzllzllzl/fresh-decision

帮助水果店老板根据批次新鲜度、市场行情和需求预测，决定今日售价与次日补货。两个决定在同一轮计算中联动：今日报价影响预计销量与余货，仍适销的余货和在途商品共同影响次日采购。

## 项目范围

- 今日批次为盒装蓝莓、盒装车厘子、小番茄三个规格；折纸品类库另存 15 种水果档案与造型，其中 12 种待接入，不参与当天计算。
- 按批次管理货龄、数量、成本与可售时间。
- 真实调用 DeepSeek Flash，API 标识由模型接口验证为 `deepseek-flash`。
- Neon PostgreSQL 保存库存、销售、行情、事件与执行记录，页面实时读取，销售数据可上传更新。
- GitHub 托管源码，Vercel 部署前端和服务端 API。
- 折纸水果陈列台展示规格和库存；每个批次的折叠日历用一折表示一个剩余可售日，再用一格纸表示 5 个销售单位，折下的纸格是今日预计卖掉的存量，立着的纸格是今日结束后预计还剩的存量。
- DeepSeek Flash 直接识别售货单图片或销售文字，店主核对结构化结果后保存 Neon；支持直接录入全天销售额。
- 营业日为 2026-12-06，Asia/Shanghai；历史销量与行情为数据库初始化数据，预测与弹性为估算规则。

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

初始化店铺数据：

```bash
node --env-file=/path/to/private/runtime.env --import tsx scripts/seed.ts
```

环境变量：`DATABASE_URL`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`。密钥不进入源码、说明材料或 Git。

## 操作与验证

鲜度日历读取当前批次数据，按店铺营业日计算，截止当天仍显示一折，过期后显示零折。每张批次卡下方还有存量纸格：一格代表 5 个销售单位，立着的纸格是今日结束后预计剩余的存量，折下的是今日预计卖掉的存量；今天最后可售的批次会直接显示“今日结束 · 预计剩 X”。点击批次会同时选中对应的商品与价格曲线；窄屏改为逐品类陈列，并支持减少动态效果的系统设置。折纸品类库默认收起，展开可看到全部 15 种水果档案和折纸造型。

1. 从“蓝莓今天怎么卖，明天进多少？”开始，展开真实工具调用。
2. 切换行情下调或新增团购情景，观察两张卡同步重算。
3. 调整预算、经营做法或明日需求情景；订单不会随散客情景减少。
4. 采用方案，在经营记录回填实际收入、报损、实际执行动作和外部因素。
5. 助手读取执行记录复盘；只有明确要求用新条件重算时才更新卡片。
6. 打开“销售录入”，上传 JPG/PNG/WebP 售货单或粘贴销售记录；核对日期、实收金额和明细后保存。
7. 单张售货单与全天汇总分别记录，汇总优先，不重复累计；助手可以读取已确认记录，对照系统建议并说明缺口。

```bash
npm test
npm run test:server
node --import tsx scripts/verify-live.ts http://127.0.0.1:4173
node --import tsx scripts/verify-revision.ts http://127.0.0.1:4173
```

计算、录入、鲜度日历与品类库检查 13 项通过；真实 Neon、DeepSeek 的五条验收用例与采用/回填已通过。新增图片识别、文字汇总、数据库保存、防重与 AI 读取验证见 `docs/verification/receipt-results.json`。部署在 Vercel，生产与预览配置服务端数据库和模型环境变量。

可选构建变量 `VERIFY_DEPLOYMENT_URL` 用于在 Vercel 云端构建环境验证已就绪的生产部署。它不进入客户端，也不参与日常构建。
