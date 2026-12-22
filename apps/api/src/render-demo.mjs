// Free-tier educational deployment: share a web instance with the sandbox
// background worker. Free instance sleep pauses the worker; a paid deployment
// should use a dedicated worker as in compose.yaml.
import {spawn} from 'node:child_process';
const children = [];
let closing = false;
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function stop(code=0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(()=>process.exit(code), 4000).unref();
  if (!children.length) process.exit(code);
}
function run(script) {
  const child = spawn(process.execPath, [new URL(script,import.meta.url).pathname], {stdio:'inherit',env:process.env});
  children.push(child);
  child.on('error',()=>stop(1));
  child.on('exit', (code) => {
    if (!closing) stop(code || 1);
    else if(children.every(c=>c.exitCode!==null||c.signalCode!==null)) process.exit(0);
  });
  return child;
}
for(const sig of ['SIGTERM','SIGINT']) process.on(sig,()=>stop(0));
run('./index.mjs');
for(let i=0;i<60&&!closing;i++){
  try {
    const ready=await fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/ready',{signal:AbortSignal.timeout(1000)});
    if(ready.ok){ run('./worker.mjs');break; }
  }catch{}
  if(i===59) stop(1);
  await sleep(1000);
}
