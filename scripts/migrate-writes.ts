// 幂等建表：实际销售流水、当日总额、写入预览、写入审计。只新增，不修改现有表。
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  console.error('缺少 DATABASE_URL');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

await sql.query(`
  CREATE TABLE IF NOT EXISTS daily_sales_actual (
    id text PRIMARY KEY,
    product_id text NOT NULL,
    sale_date text NOT NULL,
    quantity numeric NOT NULL CHECK (quantity >= 0),
    price numeric NOT NULL CHECK (price >= 0),
    source text NOT NULL CHECK (source IN ('manual','assistant','receipt','undo')),
    import_id uuid,
    note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(product_id, sale_date)
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS sales_day_totals (
    sale_date text PRIMARY KEY,
    total_amount numeric NOT NULL CHECK (total_amount >= 0),
    source text NOT NULL,
    import_id uuid,
    note text,
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS write_previews (
    id uuid PRIMARY KEY,
    session_id text NOT NULL,
    kind text NOT NULL,
    payload jsonb NOT NULL,
    diff jsonb NOT NULL,
    warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
    committed boolean NOT NULL DEFAULT false
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS write_audit (
    id uuid PRIMARY KEY,
    session_id text NOT NULL,
    source text NOT NULL,
    kind text NOT NULL,
    table_name text NOT NULL,
    record_id text,
    before jsonb,
    after jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  )
`);
await sql.query('CREATE INDEX IF NOT EXISTS write_audit_session ON write_audit(session_id, created_at DESC)');

const counts = (await sql.query(`
  SELECT 'daily_sales_actual' AS table_name, COUNT(*)::int AS n FROM daily_sales_actual
  UNION ALL SELECT 'sales_day_totals', COUNT(*)::int FROM sales_day_totals
  UNION ALL SELECT 'write_previews', COUNT(*)::int FROM write_previews
  UNION ALL SELECT 'write_audit', COUNT(*)::int FROM write_audit
`)) as { table_name: string; n: number }[];
console.log(JSON.stringify({ ok: true, counts }, null, 2));
