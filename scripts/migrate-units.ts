// 给选品候选加采购单位两列：purchase_unit（采购单位，空表示与销售单位相同）和
// units_per_purchase_unit（一个采购单位含多少销售单位）。可重复执行；上线前运行一次。
import { database } from '../src/server/db';

const sql = database();
await sql.query('ALTER TABLE catalog_candidates ADD COLUMN IF NOT EXISTS purchase_unit text, ADD COLUMN IF NOT EXISTS units_per_purchase_unit numeric');
const rows = await sql.query(`
  SELECT column_name, data_type FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'catalog_candidates' ORDER BY ordinal_position
`);
console.log(JSON.stringify({ catalog_candidates: rows }, null, 2));
