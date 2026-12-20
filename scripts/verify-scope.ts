import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { database } from '../src/server/db';

/**
 * 记录范围的只读验证（整改 T04）：数据底表接口对每张表标明范围（全店共用 / 本店全部会话），
 * 会话表带上会话 ID 时标出哪些行属于当前会话，并且不改变列出的范围。只读，不写任何数据。
 * 用法：先启动本地服务，再执行 node --env-file=.env.runtime.local --import tsx scripts/verify-scope.ts [target]
 */
const target=process.argv[2]||'http://127.0.0.1:4173';
assert.ok(target.startsWith('https://')||/^http:\/\/127\.0\.0\.1:\d+$/.test(target),'只允许本地地址或 HTTPS 地址');
type Meta={name:string;scope?:'store'|'session'};
type Rows={table:string;scope?:string;sessions?:number;mine?:boolean[];columns:string[];rows:Record<string,unknown>[];total:number};
const get=async<T>(path:string)=>{const response=await fetch(`${target}${path}`,{signal:AbortSignal.timeout(30000)});assert.ok(response.ok,`${path} ${response.status}`);return await response.json() as T;};

const list=await get<{tables:Meta[]}>('/api/tables');
const sessionTables=list.tables.filter(table=>table.scope==='session').map(table=>table.name);
assert.deepEqual(sessionTables,['action_records','campaigns','sales_imports','write_audit']);
assert.ok(list.tables.filter(table=>table.scope!=='session').every(table=>table.scope==='store'));
console.log(`通过：${list.tables.length} 张表都标了范围，其中会话表 ${sessionTables.length} 张`);

// 找一个真实存在、有经营记录的会话和一个空会话，对比“本会话”标记。
const owner=await database().query('SELECT session_id FROM action_records GROUP BY session_id ORDER BY COUNT(*) DESC LIMIT 1');
const nobody=randomUUID();
if(owner.length){
  const sessionId=String(owner[0].session_id);
  const mine=await get<Rows>(`/api/tables?table=action_records&limit=200&sessionId=${sessionId}`);
  const other=await get<Rows>(`/api/tables?table=action_records&limit=200&sessionId=${nobody}`);
  assert.equal(mine.scope,'session');
  assert.equal(mine.sessions,Number((await database().query('SELECT COUNT(DISTINCT session_id)::int AS n FROM action_records'))[0].n));
  assert.equal(mine.mine?.length,mine.rows.length);
  assert.ok(mine.mine!.some(Boolean),'有记录的会话应当看到“本会话”的行');
  assert.ok(other.mine?.every(value=>!value),'空会话不应看到“本会话”的行');
  assert.equal(mine.total,other.total);
  assert.deepEqual(mine.rows.map(row=>row.id),other.rows.map(row=>row.id));
  assert.ok(mine.rows.every(row=>/^[0-9a-f]{8}…$/i.test(String(row.session_id))),'会话 ID 只显示前 8 位');
  console.log(`通过：经营记录 ${mine.total} 行来自 ${mine.sessions} 个会话，带会话 ID 时标出本会话的行，列出的范围不变`);
}else console.log('跳过：库里还没有经营记录，无法对比“本会话”标记');

const invalid=await get<Rows>(`/api/tables?table=action_records&sessionId=not-a-uuid`);
assert.ok(invalid.mine?.every(value=>!value));
console.log('通过：会话 ID 不合法时忽略，不影响读取');

const store=await get<Rows>(`/api/tables?table=batches&sessionId=${nobody}`);
assert.equal(store.scope,'store');
assert.equal(store.mine,undefined);assert.equal(store.sessions,undefined);
console.log('通过：全店表标为全店共用，不带会话标记');

const imports=await get<Rows>('/api/tables?table=sales_imports&limit=5');
assert.ok(imports.columns.includes('session_id'));
assert.ok(imports.rows.every(row=>!/^[0-9a-f-]{36}$/.test(String(row.session_id))));
assert.ok(!imports.columns.includes('document')&&!imports.columns.includes('fingerprint'));
console.log('通过：销售录入表显示脱敏的会话 ID，仍不暴露原文和指纹');
