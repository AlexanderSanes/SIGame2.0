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
function startServer() {
  const child = fork(path.join(work, 'server/index.js'), [], { cwd: work, env, silent: true });
  child.stdout.resume();
  child.stderr.pipe(process.stderr);
  return child;
}
async function waitReady(child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('Сервер завершился при запуске');
    try {
      if ((await fetch(base + '/healthz')).ok) return;
    } catch { /* Сервер ещё не слушает порт. */ }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Server timeout');
}
async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const end = once(child, 'exit');
  child.send('shutdown');
  await end;
}
let server = startServer();
async function run(name,args){console.log(`\n--- ${name} ---`);const p=spawn(process.execPath,args,{cwd:work,env,stdio:'inherit'});const [code]=await once(p,'exit');if(code!==0)throw Error(`${name}: exit ${code}. Стенд: ${work}`);}
try{
 await waitReady(server);
 if (browserOnly) {
   await run('browser', ['node_modules/@playwright/test/cli.js', 'test', '--config', 'test/browser/playwright.config.mjs']);
 } else {
   for (const name of ['e2e','late-judge','game','host','media','packs','special','final-resume','ui-audit','settings','unlimited-answer','improvements','edge-audit','stability','admin']) {
     await run(name, [`test/${name}.mjs`]);
   }
   await run('restart setup', ['test/restart.mjs', 'setup']);
   await stopServer(server);
   server = startServer();
   await waitReady(server);
   await run('restart verify', ['test/restart.mjs', 'verify']);
 }
 console.log(`\nВсе проверки пройдены. Стенд: ${work}`);
} finally {
  await stopServer(server);
}
