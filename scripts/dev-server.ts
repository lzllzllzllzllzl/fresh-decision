import { createServer } from 'node:http';
import { createServer as createViteServer } from 'vite';
import snapshot from '../api/snapshot';
import chat from '../api/chat';
import actions from '../api/actions';
import sales from '../api/sales';
import chain from '../api/chain';
import tables from '../api/tables';
import writes from '../api/writes';
import plan from '../api/plan';
const vite = await createViteServer({server:{middlewareMode:true},appType:'spa'});
const handlers:Record<string, typeof snapshot> = {'/api/snapshot':snapshot,'/api/chat':chat,'/api/actions':actions,'/api/sales':sales,'/api/chain':chain,'/api/tables':tables,'/api/writes':writes,'/api/plan':plan};
createServer((req,res)=>{
  const pathname=new URL(req.url||'/','http://localhost').pathname;
  const handler=handlers[pathname]??(pathname.startsWith('/api/writes/')?writes:undefined);
  if(handler){void handler(req,res);return;}
  vite.middlewares(req,res);
}).listen(4173,'127.0.0.1',()=>console.log('完整经营工作台与 API：http://127.0.0.1:4173'));
