import {Queue,Worker} from 'bullmq';import Redis from 'ioredis';import {connectDb,rows,one} from './db.mjs';
import fs from 'node:fs/promises';import path from 'node:path';
const db=await connectDb(),connection=new Redis(process.env.REDIS_URL||'redis://127.0.0.1:6379',{maxRetriesPerRequest:null});
const queue=new Queue('peoplecore-outbox',{connection});
const dir=process.env.SANDBOX_INTEGRATION_DIR||'.data/integrations';await fs.mkdir(dir,{recursive:true});
let polling=false;
async function poll(){if(polling)return;polling=true;try{
 for(const event of await rows(db,"SELECT tenant_id,id FROM outbox WHERE status IN ('pending','queued') ORDER BY created_at LIMIT 100")){
  const jobId=event.tenant_id+'-'+event.id;await queue.add('outbox',event,{jobId,attempts:3,backoff:{type:'exponential',delay:1000},removeOnComplete:false,removeOnFail:false});
  await db.query("UPDATE outbox SET status='queued' WHERE tenant_id=$1 AND id=$2 AND status='pending'",[event.tenant_id,event.id]);
 }
}catch(e){console.error(JSON.stringify({event:'outbox.poll_failed'}))}finally{polling=false}}
const worker=new Worker('peoplecore-outbox',async job=>{
 const {tenant_id,id}=job.data,record=await one(db,'SELECT * FROM outbox WHERE tenant_id=$1 AND id=$2',[tenant_id,id]);if(!record||record.status==='delivered')return;
 // Sandbox adapter: no external email or bank traffic. File name is stable, retries overwrite identical content.
 const key=Buffer.from(tenant_id+'-'+id).toString('hex'),file=path.join(dir,key+'.json');
 const temp=file+'.tmp';await fs.writeFile(temp,JSON.stringify({sandbox:true,type:record.event_type,payload:record.payload},null,2),{mode:0o600});await fs.rename(temp,file);
 await db.query("UPDATE outbox SET status='delivered',attempts=$1 WHERE tenant_id=$2 AND id=$3",[job.attemptsMade+1,tenant_id,id]);
},{connection,concurrency:2});
worker.on('failed',async(job,e)=>{if(job&&job.attemptsMade>=3)await db.query("UPDATE outbox SET status='failed',attempts=$1 WHERE tenant_id=$2 AND id=$3",[job.attemptsMade,job.data.tenant_id,job.data.id]);console.error(JSON.stringify({event:'outbox.job_failed',jobId:job?.id,attempts:job?.attemptsMade}));});
const timer=setInterval(poll,5000);await poll();for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{clearInterval(timer);await worker.close();await queue.close();await connection.quit();await db.close();process.exit(0)});
