// 给 action_records 加 ai_decision：采用方案时依据的 AI 决策（杠杆、理由、置信度）。可重复执行。
import { database } from '../src/server/db';

const sql = database();
await sql.query('ALTER TABLE action_records ADD COLUMN IF NOT EXISTS ai_decision JSONB');
const rows = await sql.query(`
  SELECT column_name, data_type FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'action_records' ORDER BY ordinal_position
`);
console.log(JSON.stringify({ action_records: rows }, null, 2));
