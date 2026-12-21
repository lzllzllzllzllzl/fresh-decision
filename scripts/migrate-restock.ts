// 幂等迁移：批次表和在途表加 source 列，区分种子行（seed）和店主补录的补货（restock）。
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  console.error('缺少 DATABASE_URL');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
await sql.query("ALTER TABLE batches ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'seed'");
await sql.query("ALTER TABLE incoming_shipments ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'seed'");
const rows = (await sql.query(`
  SELECT 'batches' AS table_name, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE source='seed')::int AS seed_rows FROM batches
  UNION ALL
  SELECT 'incoming_shipments', COUNT(*)::int, COUNT(*) FILTER (WHERE source='seed')::int FROM incoming_shipments
`)) as { table_name: string; n: number; seed_rows: number }[];
console.log(JSON.stringify({ ok: true, rows }, null, 2));
