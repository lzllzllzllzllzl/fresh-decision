// 给 action_records 加 actions：采用方案时保存的统一行动单（试销、投放、获客、补货），历史记录不随当前配置改写。可重复执行。
import { database } from '../src/server/db';

const sql = database();
await sql.query('ALTER TABLE action_records ADD COLUMN IF NOT EXISTS actions JSONB');
const rows = await sql.query(`
  SELECT column_name, data_type FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'action_records' ORDER BY ordinal_position
`);
console.log(JSON.stringify({ action_records: rows }, null, 2));
