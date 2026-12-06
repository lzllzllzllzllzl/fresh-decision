import { createServer } from 'node:http';
import { createServer as createViteServer } from 'vite';
import snapshot from '../api/snapshot';
import chat from '../api/chat';
import actions from '../api/actions';
import sales from '../api/sales';
const vite = await createViteServer({server:{middlewareMode:true},appType:'spa'});
const handlers:Record<string, typeof snapshot> = {'/api/snapshot':snapshot,'/api/chat':chat,'/api/actions':actions,'/api/sales':sales};
createServer((req,res)=>{
  const handler=handlers[new URL(req.url||'/','http://localhost').pathname];
  if(handler){void handler(req,res);return;}
  vite.middlewares(req,res);
}).listen(4173,'127.0.0.1',()=>console.log('完整经营工作台与 API：http://127.0.0.1:4173'));
