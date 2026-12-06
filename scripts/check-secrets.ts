import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const paths=[...tracked,...(await readdir('dist/assets')).map(f=>`dist/assets/${f}`)];
const forbidden=[process.env.DEEPSEEK_API_KEY,process.env.DATABASE_URL].filter((v):v is string=>!!v);
for(const path of paths){
  if(path.startsWith('.env') || path.startsWith('.vercel/'))throw new Error(`私有配置进入提交：${path}`);
  const value=await readFile(path,'utf8');
  if(forbidden.some(secret=>value.includes(secret)) || /sk-[a-zA-Z0-9]{24,}|postgres(?:ql)?:\/\/[^/\s]+:[^@\s]+@/.test(value))throw new Error(`检测到凭证：${path}`);
}
console.log(`凭证检查通过：${paths.length} 个源码或构建文件，无凭证内容。`);
