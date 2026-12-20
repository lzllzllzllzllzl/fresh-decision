// 幂等建表 + 演示种子：只新增全链路所需的 5 张表，不修改现有 9 张表。
import { neon } from '@neondatabase/serverless';
import { staticChainConfig } from '../src/lib/chain.js';

if (!process.env.DATABASE_URL) {
  console.error('缺少 DATABASE_URL');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const config = staticChainConfig();

await sql.query(`
  CREATE TABLE IF NOT EXISTS catalog_candidates (
    id text PRIMARY KEY,
    name text NOT NULL,
    category text NOT NULL,
    spec text NOT NULL,
    unit text NOT NULL,
    reference_price numeric NOT NULL,
    purchase_price numeric NOT NULL,
    elasticity numeric NOT NULL,
    shelf_life_days integer NOT NULL,
    loss_risk text NOT NULL,
    min_order integer NOT NULL,
    supplier text NOT NULL,
    active boolean NOT NULL DEFAULT false
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS promotion_channels (
    id text PRIMARY KEY,
    name text NOT NULL,
    unit text NOT NULL,
    unit_cost numeric NOT NULL,
    reach_per_unit integer NOT NULL,
    conversion_rate numeric NOT NULL,
    min_budget numeric NOT NULL,
    note text NOT NULL
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS campaigns (
    id text PRIMARY KEY,
    session_id text NOT NULL,
    budget numeric NOT NULL,
    objective text NOT NULL,
    allocation jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS customer_segments (
    id text PRIMARY KEY,
    name text NOT NULL,
    size integer NOT NULL,
    avg_ticket numeric NOT NULL,
    recency_days integer,
    preferred_products text NOT NULL,
    note text NOT NULL
  )
`);
await sql.query(`
  CREATE TABLE IF NOT EXISTS service_policies (
    id text PRIMARY KEY,
    category text NOT NULL,
    keywords text NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    compensation_cap text,
    escalate boolean NOT NULL DEFAULT false,
    policy_version text NOT NULL DEFAULT '2026-12'
  )
`);

for (const candidate of config.catalogCandidates) {
  await sql`
    INSERT INTO catalog_candidates
      (id, name, category, spec, unit, reference_price, purchase_price, elasticity, shelf_life_days, loss_risk, min_order, supplier, active)
    VALUES
      (${candidate.id}, ${candidate.name}, ${candidate.category}, ${candidate.spec}, ${candidate.unit},
       ${candidate.referencePrice}, ${candidate.purchasePrice}, ${candidate.elasticity},
       ${candidate.shelfLifeDays}, ${candidate.lossRisk}, ${candidate.minOrder}, ${candidate.supplier}, ${candidate.active})
    ON CONFLICT (id) DO NOTHING`;
}

for (const channel of config.promotionChannels) {
  await sql`
    INSERT INTO promotion_channels (id, name, unit, unit_cost, reach_per_unit, conversion_rate, min_budget, note)
    VALUES (${channel.id}, ${channel.name}, ${channel.unit}, ${channel.unitCost}, ${channel.reachPerUnit}, ${channel.conversionRate}, ${channel.minBudget}, ${channel.note})
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name, unit = EXCLUDED.unit, unit_cost = EXCLUDED.unit_cost,
      reach_per_unit = EXCLUDED.reach_per_unit, conversion_rate = EXCLUDED.conversion_rate,
      min_budget = EXCLUDED.min_budget, note = EXCLUDED.note`;
}

for (const segment of config.customerSegments) {
  await sql`
    INSERT INTO customer_segments (id, name, size, avg_ticket, recency_days, preferred_products, note)
    VALUES (${segment.id}, ${segment.name}, ${segment.size}, ${segment.avgTicket}, ${segment.recencyDays}, ${segment.preferredProducts.join(',')}, ${segment.note})
    ON CONFLICT (id) DO NOTHING`;
}

for (const policy of config.servicePolicies) {
  await sql`
    INSERT INTO service_policies (id, category, keywords, question, answer, compensation_cap, escalate, policy_version)
    VALUES (${policy.id}, ${policy.category}, ${policy.keywords.join(',')}, ${policy.question}, ${policy.answer}, ${policy.compensationCap}, ${policy.escalate}, '2026-12')
    ON CONFLICT (id) DO NOTHING`;
}

const counts = (await sql`
  SELECT 'catalog_candidates' AS table_name, COUNT(*)::int AS n FROM catalog_candidates
  UNION ALL SELECT 'promotion_channels', COUNT(*)::int FROM promotion_channels
  UNION ALL SELECT 'campaigns', COUNT(*)::int FROM campaigns
  UNION ALL SELECT 'customer_segments', COUNT(*)::int FROM customer_segments
  UNION ALL SELECT 'service_policies', COUNT(*)::int FROM service_policies`) as { table_name: string; n: number }[];

console.log(JSON.stringify({ ok: true, counts }, null, 2));
