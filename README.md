# 鲜算 · 水果店经营助手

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

Vite 用于前端开发；完整 API 联调用 `vercel dev`，或使用已部署环境。云端 API 调用模型与数据库，浏览器不持有密钥。

初始化模拟数据：

```bash
node --env-file=/path/to/private/runtime.env --import tsx scripts/seed.ts
```

环境变量：`DATABASE_URL`、`DEEPSEEK_API_KEY`、`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`。密钥不进入源码、说明材料或 Git。

## 状态

当前按产品框架持续构建；构建结果、测试记录和线上地址将在完成部署后补充。
