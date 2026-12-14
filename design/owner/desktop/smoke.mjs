import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const base=path.resolve('dist');
const server=http.createServer((req,res)=>{
 const leaf=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 const file=path.resolve(base,'.'+(leaf==='/'?'/index.html':leaf));
 if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
 const type={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ogg':'audio/ogg','.mp3':'audio/mpeg'}[path.extname(file)]||'application/octet-stream';
 res.writeHead(200,{'Content-Type':type,'Content-Length':fs.statSync(file).size,'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
 fs.createReadStream(file).pipe(res)
});
server.listen(0,'127.0.0.1',()=>{
 const proc=spawn(process.execPath,['artifacts/visual-baseline/tools/native.mjs','http://127.0.0.1:'+server.address().port+'/',process.argv[2],'9567','click'],{stdio:'inherit',windowsHide:true});
 proc.on('exit',code=>{server.close();process.exitCode=code??1})
})
