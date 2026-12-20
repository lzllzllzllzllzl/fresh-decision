// 只读检查：列出 public schema 的表、字段和行数，不修改任何数据。
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  console.error('缺少 DATABASE_URL');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

type TableRow = { table_name: string };
type ColumnRow = {
  table_name: string;
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
};

const tables = (await sql`
  SELECT table_name
  FROM information_schema.tables
  WHERE table_schema = 'public'
  ORDER BY table_name`) as TableRow[];

const columns = (await sql`
  SELECT table_name, column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
  WHERE table_schema = 'public'
  ORDER BY table_name, ordinal_position`) as ColumnRow[];

const counts: Record<string, number> = {};
for (const { table_name } of tables) {
  const safeName = `"${table_name.replace(/"/g, '""')}"`;
  const rows = (await sql.query(`SELECT COUNT(*)::int AS n FROM ${safeName}`)) as { n: number }[];
  counts[table_name] = rows[0]?.n ?? 0;
}

console.log(JSON.stringify({
  tables: tables.map(t => t.table_name),
  counts,
  columns: columns.map(c => ({
    table: c.table_name,
    column: c.column_name,
    type: c.data_type,
    nullable: c.is_nullable,
    default: c.column_default,
  })),
}, null, 2));
