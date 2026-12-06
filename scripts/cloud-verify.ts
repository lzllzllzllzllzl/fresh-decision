import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
const target=process.env.VERIFY_DEPLOYMENT_URL;
if(target){
  execFileSync(process.execPath,['--import','tsx','scripts/verify-live.ts',target],{stdio:'inherit'});
  const data=JSON.parse(await readFile('docs/verification/live-results.json','utf8'));
  console.log(`FRESH_VERIFY_META:${JSON.stringify({url:data.url,checkedAt:data.checkedAt})}`);
  for(const result of data.results)console.log(`FRESH_VERIFY_ROW:${JSON.stringify(result)}`);
  execFileSync(process.execPath,['--import','tsx','scripts/verify-revision.ts',target],{stdio:'inherit'});
  const revision=JSON.parse(await readFile('docs/verification/revision-results.json','utf8'));
  console.log(`FRESH_REVISION_REVIEW:${JSON.stringify(revision.review)}`);
  console.log(`FRESH_REVISION_LOW:${JSON.stringify(revision.low)}`);
}
