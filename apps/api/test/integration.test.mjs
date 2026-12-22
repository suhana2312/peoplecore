import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import request from 'supertest';import {connectDb,migrate,rows} from '../src/db.mjs';import {seed,DEMO_PASSWORD,seedPublicDemo,PUBLIC_DEMO_EMAIL,PUBLIC_DEMO_PASSWORD} from '../src/fixtures.mjs';import {createApp} from '../src/app.mjs';import {workDays,shiftDay,monthRange} from '../src/domain.mjs';
let db,app,tokens={};
const fakeService=async(path,p)=>{
 if(path==='/v1/payroll/calculate'){const gross=Number(p.base)+Number(p.allowance);const deduction=Number(p.deduction);return {gross:gross.toFixed(2),deductions:deduction.toFixed(2),net:(gross-deduction).toFixed(2)}}
 if(path==='/v1/chunk')return {version:'hash-bow-v1',chunks:[{content:p.content,embedding:[1,...Array(63).fill(0)]}]};
 if(path==='/v1/embed')return {embedding:[1,...Array(63).fill(0)]};
 if(path==='/v1/answer')return {answer:p.evidence?.[0]?.text||'No evidence',sources:p.evidence?.length?[p.evidence[0].id]:[],mode:'fixture',prompt_version:'hr-qa-v1'};
 return {};
};
const api=(method,path,who='maya',body)=>{const r=request(app)[method]('/api/v1'+path);if(tokens[who])r.set('Authorization','Bearer '+tokens[who]);if(body!==undefined)r.send(body);return r};
beforeAll(async()=>{db=await connectDb();await migrate(db);await seed(db);app=createApp(db,{service:fakeService,quiet:true});for(const u of ['maya','avery','priya','daniel','sofia','private']){const r=await request(app).post('/api/v1/auth/login').send({email:u+'@example.test',password:DEMO_PASSWORD});expect(r.status).toBe(200);tokens[u]=r.body.data.accessToken;}},60000);
afterAll(async()=>{await db.close()});
describe('Role and tenant access',()=>{
 it('blocks anonymous access',async()=>expect((await api('get','/employees','anon')).status).toBe(401));
 it('restricts employee directory and all salary data',async()=>{const r=await api('get','/employees');expect(r.status).toBe(200);expect(r.body.data.map(e=>e.id)).toEqual(['E103']);expect((await api('get','/salary')).status).toBe(403);expect((await api('get','/payroll','priya')).status).toBe(403)});
 it('manager only sees own team',async()=>{const r=await api('get','/employees','daniel');expect(r.body.data.some(e=>e.id==='E103')).toBe(true);expect(r.body.data.some(e=>e.id==='E105')).toBe(false)});
 it('different tenant cannot read document',async()=>expect((await api('get','/documents/private','avery')).status).toBe(404));
 it('rejects malformed employee data',async()=>expect((await api('post','/employees','avery',{name:'Bad'})).status).toBe(400));
 it('forbids regular employee from creating department',async()=>expect((await api('post','/departments','maya',{name:'No'})).status).toBe(403));
});
describe('Time and leave',()=>{
 let leave;
 it('rejects overlapping leave',async()=>{const old=(await api('get','/leaves')).body.data[0];const d=String(old.start_date).slice(0,10);const r=await api('post','/leaves','maya',{type:'annual',startDate:d,endDate:d,reason:'Overlap'});expect([400,409]).toContain(r.status)});
 it('requires manager before HR and decrements only once',async()=>{
  const y=new Date().getUTCFullYear(),date=y+'-11-02';let r=await api('post','/leaves','maya',{type:'annual',startDate:date,endDate:y+'-11-04',reason:'Vacation'});expect(r.status).toBe(201);leave=r.body.data.id;const days=r.body.data.days;
  expect((await api('post','/leaves/'+leave+'/decision','priya',{approve:true})).status).toBe(409);
  expect((await api('post','/leaves/'+leave+'/decision','daniel',{approve:true})).body.data.status).toBe('manager_approved');
  expect((await api('post','/leaves/'+leave+'/decision','priya',{approve:true})).body.data.status).toBe('approved');
  expect((await api('post','/leaves/'+leave+'/decision','priya',{approve:true})).status).toBe(409);
  const b=(await api('get','/leave-balances')).body.data.find(x=>x.type==='annual');expect(b.remaining).toBe(18-days);
 });
 it('clock out without open session fails, duplicate clock in fails',async()=>{
  expect((await api('post','/attendance/clock','maya',{action:'out'})).status).toBe(409);
  expect((await api('post','/attendance/clock','maya',{action:'in'})).status).toBe(200);
  expect((await api('post','/attendance/clock','maya',{action:'in'})).status).toBe(409);
  expect((await api('post','/attendance/clock','maya',{action:'out'})).status).toBe(200);
 });
 it('overnight shifts and leap-year dates',()=>{expect(shiftDay('2026-12-22T23:00:00Z',{timezone:'Asia/Kolkata',start_time:'22:00:00',end_time:'06:00:00'})).toBe('2026-12-22');expect(workDays('2024-02-29','2024-02-29')).toBe(1);expect(monthRange('2024-02')).toEqual(['2024-02-01','2024-03-01'])});
});
describe('Payroll capstone',()=>{
 let run;
 it('creates once even when requests race',async()=>{const [a,b]=await Promise.all([api('post','/payroll','sofia',{period:'2026-10'}),api('post','/payroll','sofia',{period:'2026-10'})]);expect([a.status,b.status].sort()).toEqual([200,201]);expect(a.body.data.id).toBe(b.body.data.id);run=a.body.data.id;const slips=await rows(db,'SELECT * FROM payslips WHERE run_id=$1',[run]);expect(slips.length).toBe(9);expect(new Set(slips.map(s=>s.employee_id)).size).toBe(9)});
 it('hides draft slips and finalizes exactly once',async()=>{expect((await api('get','/payslips')).body.data.length).toBe(0);expect((await api('post','/payroll/'+run+'/finalize','sofia',{})).status).toBe(200);expect((await api('post','/payroll/'+run+'/finalize','sofia',{})).body.data.reused).toBe(true);const slips=(await api('get','/payslips')).body.data;expect(slips.length).toBe(1);expect(slips[0].employee_id).toBe('E103');expect((await api('get','/payroll/'+run+'/export','maya')).status).toBe(403);expect((await api('get','/payroll/'+run+'/export','sofia')).text).toContain('sandbox_only')});
 it('rolls back a failed calculation',async()=>{const bad=createApp(db,{quiet:true,service:async()=>{throw Error('simulated service outage')}});const r=await request(bad).post('/api/v1/payroll').set('Authorization','Bearer '+tokens.sofia).send({period:'2026-09'});expect(r.status).toBe(500);expect((await rows(db,"SELECT id FROM payroll_runs WHERE period='2026-09'")).length).toBe(0);});
});
describe('AI and bounded actions',()=>{
 it('returns evidence without other tenant documents',async()=>{const r=await api('post','/ai/ask','maya',{question:'Annual leave policy'});expect(r.status).toBe(200);expect(r.body.data.references.length).toBeGreaterThan(0);expect(r.body.data.references.some(e=>e.id==='private')).toBe(false)});
 it('keeps full PostgreSQL timestamp precision and repairs stale document chunks',async()=>{
  await db.query("UPDATE documents SET updated_at='2026-11-01T12:34:56.123456Z' WHERE tenant_id='demo' AND id='handbook'");
  const rebuilt=await api('post','/ai/ask','maya',{question:'Annual leave policy'});
  expect(rebuilt.status).toBe(200);expect(rebuilt.body.data.references.length).toBeGreaterThan(0);
  const fresh=await rows(db,"SELECT c.source_updated_at=d.updated_at AS exact FROM document_chunks c JOIN documents d ON d.tenant_id=c.tenant_id AND d.id=c.document_id WHERE c.tenant_id='demo' AND c.document_id='handbook'");
  expect(fresh.length).toBeGreaterThan(0);expect(fresh.every(x=>x.exact)).toBe(true);
  await db.query("UPDATE document_chunks SET source_updated_at='2026-11-01T12:34:56.123Z' WHERE tenant_id='demo' AND document_id='handbook'");
  expect((await api('post','/ai/ask','maya',{question:'Annual leave policy'})).status).toBe(200);
  const corrected=await rows(db,"SELECT c.source_updated_at=d.updated_at AS exact FROM document_chunks c JOIN documents d ON d.tenant_id=c.tenant_id AND d.id=c.document_id WHERE c.tenant_id='demo' AND c.document_id='handbook'");
  expect(corrected.length).toBeGreaterThan(0);expect(corrected.every(x=>x.exact)).toBe(true);
 });
 it('unapproved tool fails and tools scope is self',async()=>{expect((await api('post','/ai/tool/arbitrary_sql','maya',{})).status).toBe(404);expect((await api('post','/ai/tool/lookup_leave_balance','maya',{employeeId:'E105'})).status).toBe(400)});
 it('agent waits, requires authorization, and approval is idempotent',async()=>{const key='0eeacaaf-3157-4fe2-b8d0-9698de8271c3';expect((await api('post','/ai/agents','maya',{employeeId:'E106',idempotencyKey:key})).status).toBe(403);const r=await api('post','/ai/agents','daniel',{employeeId:'E106',idempotencyKey:key});expect(r.body.data.state).toBe('awaiting_approval');expect((await rows(db,'SELECT id FROM outbox WHERE id=$1',[key])).length).toBe(0);expect((await api('post','/ai/agents/'+key+'/decision','daniel',{approve:true})).body.data.state).toBe('completed');expect((await api('post','/ai/agents/'+key+'/decision','daniel',{approve:true})).body.data.reused).toBe(true);expect((await rows(db,'SELECT id FROM outbox WHERE id=$1',[key])).length).toBe(1)});
});

describe('Public demonstration account',()=>{
 it('uses an isolated employee tenant and cannot sign into privileged accounts',async()=>{
  await seedPublicDemo(db);await seedPublicDemo(db);
  const login=await request(app).post('/api/v1/auth/login').send({email:PUBLIC_DEMO_EMAIL,password:PUBLIC_DEMO_PASSWORD});
  expect(login.status).toBe(200);expect(login.body.data.user.role).toBe('employee');expect(login.body.data.user.tenantId).toBe('public-demo');
  const publicToken=login.body.data.accessToken;
  const send=(method,path,body)=>{const r=request(app)[method]('/api/v1'+path).set('Authorization','Bearer '+publicToken);if(body)r.send(body);return r};
  expect((await send('get','/employees')).body.data.map(e=>e.id)).toEqual(['E-PUBLIC-DEMO']);
  expect((await send('get','/salary')).status).toBe(403);
  expect((await send('get','/payroll')).status).toBe(403);
  expect((await send('post','/departments',{name:'Not allowed'})).status).toBe(403);
  expect((await send('get','/documents/private')).status).toBe(404);
  expect((await send('get','/leave-balances')).body.data.find(x=>x.type==='annual').remaining).toBe(18);
  expect((await request(app).post('/api/v1/auth/login').send({email:'avery@example.test',password:PUBLIC_DEMO_PASSWORD})).status).toBe(401);
  expect((await api('get','/employees','avery')).body.data.some(x=>x.id==='E-PUBLIC-DEMO')).toBe(false);
 });
});
