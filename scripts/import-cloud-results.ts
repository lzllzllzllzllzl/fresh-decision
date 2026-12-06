import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const file=process.argv[2];
assert.ok(file,'请提供已完成的云端构建日志路径');
const log=await readFile(file,'utf8');
function entries(marker:string):unknown[] {
  return log.split(/\r?\n/).filter(line=>line.startsWith(marker)).map(line=>JSON.parse(line.slice(marker.length)));
}
const meta=entries('FRESH_VERIFY_META:');
const rows=entries('FRESH_VERIFY_ROW:') as {name:string;passed:boolean}[];
const review=entries('FRESH_REVISION_REVIEW:');
const low=entries('FRESH_REVISION_LOW:');
assert.equal(meta.length,1);
assert.ok(rows.length>=6 && rows.every(row=>row.passed),'需要完整的五条测试和持久化结果；每日摘要按实际执行情况导入');
assert.equal(review.length,1);
assert.equal(low.length,1);
assert.ok(log.includes('复盘归因边界、真实工具低需求重算与确认订单约束验证通过。'));
await mkdir('docs/verification',{recursive:true});
await writeFile('docs/verification/live-results.json',JSON.stringify({
  ...(meta[0] as object),evidence:'Vercel 云端构建环境调用已就绪生产 API；工具结果已压缩，保留调用参数与状态。',
  results:rows,
},null,2)+'\n');
await writeFile('docs/verification/cloud-revision-results.json',JSON.stringify({
  ...(meta[0] as object),evidence:'与五条测试同次云端验证；摘要记录保留模型原文与返回计划。',
  review:review[0],low:low[0],
},null,2)+'\n');
console.log(`已导入 ${rows.length} 条线上验证与经营复盘、低需求重算结果。`);
