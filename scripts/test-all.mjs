// Все тесты — в отдельной копии, без доступа к рабочей БД.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fork,spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browserOnly=process.argv.includes('--browser');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'sigame-tests-'));
for(const name of ['server','client','test','config.js','package.json','package-lock.json','node_modules'])fs.cpSync(path.join(root,name),path.join(work,name),{recursive:true});
fs.mkdirSync(path.join(work,'deploy'));
fs.copyFileSync(path.join(root,'deploy/nginx.conf'),path.join(work,'deploy/nginx.conf'));
const socket=net.createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
for(const name of fs.readdirSync(path.join(work,'test'))){if(!name.endsWith('.mjs'))continue;const p=path.join(work,'test',name);fs.writeFileSync(p,fs.readFileSync(p,'utf8').replaceAll('http://localhost:3000',`http://localhost:${port}`));}
const base=`http://${browserOnly ? '127.0.0.1' : 'localhost'}:${port}`;
const env={...process.env,PORT:String(port),HOST:'127.0.0.1',DATA_DIR:path.join(work,'data'),TEST_BASE:base,PUBLIC_URL:browserOnly ? base : ''};
const server=fork(path.join(work,'server/index.js'),[],{cwd:work,env,silent:true});server.stdout.resume();server.stderr.pipe(process.stderr);
async function run(name,args){console.log(`\n--- ${name} ---`);const p=spawn(process.execPath,args,{cwd:work,env,stdio:'inherit'});const [code]=await once(p,'exit');if(code!==0)throw Error(`${name}: exit ${code}. Стенд: ${work}`);}
try{
 let ready=false;for(let i=0;i<100;i++){try{if((await fetch(`${base}/healthz`)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,50));}if(!ready)throw Error('Server timeout');
 if (browserOnly) {
   await run('browser', ['node_modules/@playwright/test/cli.js', 'test', '--config', 'test/browser/playwright.config.mjs']);
 } else {
   for (const name of ['e2e','late-judge','game','host','media','packs','special','final-resume','ui-audit','settings','unlimited-answer','improvements','edge-audit','stability','admin']) {
     await run(name, [`test/${name}.mjs`]);
   }
 }
 console.log(`\nВсе проверки пройдены. Стенд: ${work}`);
}finally{if(server.exitCode===null){const end=once(server,'exit');server.send('shutdown');await end;}}
