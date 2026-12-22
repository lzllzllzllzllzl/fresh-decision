// 幂等建表 + 写入 15 种水果的深圳四季供给分；已有行不覆盖，方便店主在表里手工微调。
import { neon } from '@neondatabase/serverless';
import { seasonScoreRows } from '../src/lib/shenzhenSeason.js';

if (!process.env.DATABASE_URL) {
  console.error('缺少 DATABASE_URL');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

await sql.query(`
  CREATE TABLE IF NOT EXISTS fruit_season_scores (
    id text PRIMARY KEY,
    name text NOT NULL,
    category text NOT NULL,
    trial_candidate boolean NOT NULL DEFAULT true,
    spring integer NOT NULL CHECK (spring BETWEEN 0 AND 100),
    summer integer NOT NULL CHECK (summer BETWEEN 0 AND 100),
    autumn integer NOT NULL CHECK (autumn BETWEEN 0 AND 100),
    winter integer NOT NULL CHECK (winter BETWEEN 0 AND 100),
    temperature_sensitivity integer NOT NULL DEFAULT 0 CHECK (temperature_sensitivity BETWEEN 0 AND 20),
    source text NOT NULL,
    source_url text NOT NULL,
    basis text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`);

const rows = seasonScoreRows();
for (const row of rows) {
  await sql`
    INSERT INTO fruit_season_scores
      (id, name, category, trial_candidate, spring, summer, autumn, winter, temperature_sensitivity, source, source_url, basis)
    VALUES
      (${row.id}, ${row.name}, ${row.category}, ${row.trialCandidate},
       ${row.spring}, ${row.summer}, ${row.autumn}, ${row.winter}, ${row.temperatureSensitivity},
       ${row.source}, ${row.sourceUrl}, ${row.basis})
    ON CONFLICT (id) DO NOTHING`;
}

const result = await sql.query('SELECT count(*)::int AS n FROM fruit_season_scores');
console.log(`水果季节分表已就绪：${result[0].n} 行（本次映射 ${rows.length} 行，已有行不覆盖）`);
