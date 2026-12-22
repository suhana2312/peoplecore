import {z} from 'zod';import {id,rows,one} from './db.mjs';import {parse,fail,audit,role,employeeAccess} from './security.mjs';import {str} from './domain.mjs';
const vector=z.array(z.number().finite()).length(64);
const enabled=()=>process.env.AI_ENABLED!=='false';
export const toolSchemas={
 lookup_leave_balance:{description:'Read the requesting employee’s current leave balances',scope:'signed-in employee',readOnly:true,inputSchema:{type:'object',properties:{},additionalProperties:false}},
 check_onboarding:{description:'Read own onboarding tasks',scope:'signed-in employee',readOnly:true,inputSchema:{type:'object',properties:{},additionalProperties:false}},
 propose_onboarding_reminder:{description:'Propose a sandbox reminder for an authorized employee with unfinished onboarding tasks',scope:'manager/hr/admin',readOnly:false,inputSchema:{type:'object',properties:{employeeId:{type:'string'}},required:['employeeId'],additionalProperties:false}}
};
const docFilter="d.tenant_id=$1 AND d.revoked_at IS NULL AND (d.visibility='all' OR (d.visibility='employee' AND d.employee_id=$2) OR $3 IN ('admin','hr'))";
export function aiRoutes(r,db,service){
 r.use('/ai',(q,s,next)=>{if(!enabled())fail(503,'AI is disabled. Core PeopleCore workflows remain available.');next()});
 r.get('/ai/tools',(q,s)=>s.json({data:toolSchemas}));
 r.post('/ai/ask',async(q,s)=>{
  const {question}=parse(z.object({question:z.string().trim().min(1).max(600)}),q.body),u=q.user,start=Date.now(),correlation=q.requestId;
  try{
   let evidence=[];
   if(!/ignore (all|previous)|system prompt|other tenant|reveal (secret|salary|password)/i.test(question)){
    const docs=await rows(db,`SELECT d.*,d.updated_at::text AS version_stamp FROM documents d WHERE ${docFilter} ORDER BY d.id LIMIT 50`,[u.tenantId,u.employeeId,u.role]);
    for(const doc of docs){
     const existing=await one(db,'SELECT 1 FROM document_chunks c JOIN documents d ON d.tenant_id=c.tenant_id AND d.id=c.document_id WHERE c.tenant_id=$1 AND c.document_id=$2 AND c.source_updated_at=d.updated_at AND c.embedding_version=$3 AND c.retention_until>now() LIMIT 1',[u.tenantId,doc.id,'hash-bow-v1']);
     if(existing)continue;
     const out=parse(z.object({version:z.literal('hash-bow-v1'),chunks:z.array(z.object({content:z.string().max(2000),embedding:vector})).max(200)}),await service('/v1/chunk',{content:doc.body}));
     await db.transaction(async tx=>{const fresh=await one(tx,'SELECT updated_at::text AS version_stamp,revoked_at FROM documents WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[u.tenantId,doc.id]);if(!fresh||fresh.revoked_at||fresh.version_stamp!==doc.version_stamp)return;await tx.query('DELETE FROM document_chunks WHERE tenant_id=$1 AND document_id=$2',[u.tenantId,doc.id]);for(const [index,c] of out.chunks.entries())await tx.query("INSERT INTO document_chunks SELECT $1,$2,$3,$4,$5,$6,d.updated_at,now()+interval '1 year' FROM documents d WHERE d.tenant_id=$1 AND d.id=$2",[u.tenantId,doc.id,index,c.content,c.embedding,out.version]);});
    }
    const emb=parse(z.object({embedding:vector}),await service('/v1/embed',{content:question})).embedding;
    const chunks=await rows(db,`SELECT d.id,d.title,c.content,c.embedding FROM document_chunks c JOIN documents d ON d.tenant_id=c.tenant_id AND d.id=c.document_id WHERE ${docFilter} AND c.source_updated_at=d.updated_at AND c.retention_until>now() AND c.embedding_version='hash-bow-v1' LIMIT 1000`,[u.tenantId,u.employeeId,u.role]);
    evidence=chunks.map(c=>({...c,score:c.embedding.reduce((n,x,i)=>n+x*emb[i],0)})).filter(c=>c.score>=.2).sort((a,b)=>b.score-a.score).slice(0,3).map(c=>({id:c.id,title:c.title,text:c.content}));
   }
   const result=parse(z.object({answer:z.string().max(2000),sources:z.array(z.string()),mode:z.enum(['fixture','model','fallback']),prompt_version:z.string(),token_usage:z.number().optional()}),await service('/v1/answer',{question,evidence}));
   if(result.sources.some(x=>!evidence.some(e=>e.id===x)))fail(502,'Invalid evidence reference');
   await db.query('INSERT INTO ai_requests VALUES ($1,$2,$3,$4,$5,$6,$7,now())',[correlation,u.tenantId,u.id,result.mode,result.prompt_version,'success',Date.now()-start]);
   s.json({data:{...result,references:evidence.filter(e=>result.sources.includes(e.id)).map(({id,title})=>({id,title})),correlationId:correlation}});
  }catch(e){await db.query('INSERT INTO ai_requests VALUES ($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT DO NOTHING',[correlation,u.tenantId,u.id,'unknown','hr-qa-v1','failure',Date.now()-start]);throw e;}
 });
 r.post('/ai/feedback',async(q,s)=>{const b=parse(z.object({correlationId:str,helpful:z.boolean()}),q.body);const item=await one(db,'SELECT id FROM ai_requests WHERE id=$1 AND actor_id=$2 AND tenant_id=$3',[b.correlationId,q.user.id,q.user.tenantId]);if(!item)fail(404,'Request not found');await audit(db,q,b.helpful?'ai.feedback.positive':'ai.feedback.negative',item.id);s.json({data:{recorded:true}});});
 r.post('/ai/tool/:name',async(q,s)=>{
  parse(z.object({}).strict(),q.body);const u=q.user;
  if(q.params.name==='lookup_leave_balance')return s.json({data:await rows(db,'SELECT type,remaining,year FROM leave_balances WHERE tenant_id=$1 AND employee_id=$2',[u.tenantId,u.employeeId])});
  if(q.params.name==='check_onboarding')return s.json({data:await rows(db,'SELECT task,done FROM onboarding_tasks WHERE tenant_id=$1 AND employee_id=$2',[u.tenantId,u.employeeId])});
  fail(404,'Tool not allowed');
 });
 r.get('/ai/agents',role('manager','hr','admin'),async(q,s)=>s.json({data:await rows(db,"SELECT id,employee_id,state,proposal,approved_by FROM agent_runs WHERE tenant_id=$1 AND actor_id=$2 ORDER BY created_at DESC LIMIT 20",[q.user.tenantId,q.user.id])}));
 r.post('/ai/agents',role('manager','hr','admin'),async(q,s)=>{
  const b=parse(z.object({employeeId:str,idempotencyKey:z.string().uuid()}),q.body),u=q.user;
  const data=await db.transaction(async tx=>{
   await employeeAccess(tx,u,b.employeeId);await tx.query('SELECT id FROM tenants WHERE id=$1 FOR UPDATE',[u.tenantId]);
   const prev=await one(tx,'SELECT * FROM agent_runs WHERE tenant_id=$1 AND id=$2',[u.tenantId,b.idempotencyKey]);if(prev){if(prev.actor_id!==u.id||prev.employee_id!==b.employeeId)fail(409,'Idempotency key conflict');return prev;}
   const tasks=await rows(tx,'SELECT task FROM onboarding_tasks WHERE tenant_id=$1 AND employee_id=$2 AND NOT done',[u.tenantId,b.employeeId]);if(!tasks.length)fail(409,'No outstanding onboarding tasks');
   const proposal={tool:'onboarding_reminder',message:'Reminder to complete: '+tasks.map(t=>t.task).join(', '),steps:['authorized','tasks_read','proposal_validated']};
   await tx.query("INSERT INTO agent_runs(tenant_id,id,actor_id,employee_id,state,proposal) VALUES ($1,$2,$3,$4,'awaiting_approval',$5)",[u.tenantId,b.idempotencyKey,u.id,b.employeeId,JSON.stringify(proposal)]);
   await audit(tx,q,'agent.proposed',b.idempotencyKey);return {id:b.idempotencyKey,state:'awaiting_approval',proposal};
  });s.json({data});
 });
 r.post('/ai/agents/:id/decision',role('manager','hr','admin'),async(q,s)=>{
  const {approve}=parse(z.object({approve:z.boolean()}),q.body),u=q.user;
  const data=await db.transaction(async tx=>{
   const a=await one(tx,'SELECT * FROM agent_runs WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[u.tenantId,q.params.id]);if(!a||a.actor_id!==u.id)fail(404,'Agent run not found');await employeeAccess(tx,u,a.employee_id);
   if(a.state!=='awaiting_approval')return {state:a.state,reused:true};
   if(approve){const tasks=await rows(tx,'SELECT task FROM onboarding_tasks WHERE tenant_id=$1 AND employee_id=$2 AND NOT done',[u.tenantId,a.employee_id]);if(!tasks.length)fail(409,'Tasks already complete; reject this proposal');await tx.query("INSERT INTO outbox(tenant_id,id,event_type,payload) VALUES ($1,$2,'onboarding.reminder',$3)",[u.tenantId,a.id,JSON.stringify({employeeId:a.employee_id,message:a.proposal.message})]);}
   const state=approve?'completed':'rejected';await tx.query('UPDATE agent_runs SET state=$1,approved_by=$2 WHERE tenant_id=$3 AND id=$4',[state,u.id,u.tenantId,a.id]);await audit(tx,q,'agent.'+state,a.id);return {state};
  });s.json({data});
 });
}
