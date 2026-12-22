import express from 'express';import helmet from 'helmet';import cors from 'cors';import rateLimit from 'express-rate-limit';import {ZodError} from 'zod';import swagger from 'swagger-ui-express';import fs from 'node:fs';
import {rows,one} from './db.mjs';import {audit} from './security.mjs';import {randomUUID} from 'node:crypto';import {authenticate,authRoutes,HttpError} from './security.mjs';import {peopleRoutes} from './people.mjs';import {timeRoutes} from './time.mjs';import {payrollRoutes,serviceClient} from './workforce.mjs';import {aiRoutes} from './ai.mjs';
export function createApp(db,{secret=process.env.JWT_SECRET||'development-only-key-replace-before-deployment',service=serviceClient(),quiet=false}={}){
 if(process.env.NODE_ENV==='production'&&(!process.env.JWT_SECRET||secret.length<32))throw Error('JWT_SECRET required in production');
 const app=express();app.disable('x-powered-by');app.use(helmet());app.use(cors({origin:process.env.WEB_ORIGIN||'http://localhost:3000',credentials:true}));app.use(express.json({limit:'64kb'}));
 const metrics={requests:0,errors:0,durationMs:0};
 app.use((q,s,next)=>{const start=Date.now();q.requestId=randomUUID();s.set('X-Request-ID',q.requestId);s.on('finish',()=>{metrics.requests++;metrics.errors+=+(s.statusCode>=500);metrics.durationMs+=Date.now()-start;if(!quiet)console.log(JSON.stringify({requestId:q.requestId,method:q.method,status:s.statusCode,ms:Date.now()-start}));});next()});
 app.get('/health',(q,s)=>s.json({status:'ok'}));app.get('/ready',async(q,s)=>{await db.query('SELECT 1');s.json({status:'ready'})});
 app.use('/api/v1/auth',rateLimit({windowMs:60000,limit:45,standardHeaders:true,legacyHeaders:false,message:{error:{message:'Too many authentication requests'}}}));
 authRoutes(app,db,secret);
 const r=express.Router();r.use(authenticate(db,secret));r.use('/ai',rateLimit({windowMs:60000,limit:20,standardHeaders:true,legacyHeaders:false,message:{error:{message:'AI rate limit reached'}}}));
 peopleRoutes(r,db);timeRoutes(r,db);payrollRoutes(r,db,service);aiRoutes(r,db,service);
 r.get('/metrics',(q,s)=>{if(q.user.role!=='admin')throw new HttpError(403,'Forbidden');s.json({data:metrics});});

 r.get('/calendar/leave',async(q,s)=>{
  const items=await rows(db,"SELECT id,start_date,end_date,type FROM leaves WHERE tenant_id=$1 AND employee_id=$2 AND status='approved'",[q.user.tenantId,q.user.employeeId]);
  const day=v=>(typeof v==='string'?v.slice(0,10):v.toISOString().slice(0,10)).replaceAll('-','');
  const next=v=>new Date(new Date(v).getTime()+86400000);
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//PeopleCore//Synthetic Leave//EN'];
  for(const item of items)lines.push('BEGIN:VEVENT','UID:'+item.id+'@peoplecore.invalid','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z','DTSTART;VALUE=DATE:'+day(item.start_date),'DTEND;VALUE=DATE:'+day(next(item.end_date)),'SUMMARY:Approved '+item.type+' leave','END:VEVENT');
  lines.push('END:VCALENDAR');s.type('text/calendar').attachment('peoplecore-leave.ics').send(lines.join('\r\n')+'\r\n');
 });
 r.get('/jobs',async(q,s)=>{if(q.user.role!=='admin')throw new HttpError(403,'Forbidden');s.json({data:await rows(db,'SELECT id,event_type,status,attempts,created_at FROM outbox WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100',[q.user.tenantId])});});
 app.use('/api/v1',r);
 app.get('/openapi.json',(q,s)=>s.json(JSON.parse(fs.readFileSync(new URL('../../../docs/openapi.json',import.meta.url),'utf8'))));
 app.use('/docs',swagger.serve,swagger.setup(undefined,{swaggerOptions:{url:'/openapi.json'}}));
 app.use((q,s)=>s.status(404).json({error:{code:'NOT_FOUND',message:'Route not found',requestId:q.requestId}}));
 app.use((e,q,s,next)=>{const status=e instanceof ZodError?400:e instanceof HttpError?e.status:e.status===400?400:['23505','23503','23514'].includes(e.code)?409:500;const message=e instanceof ZodError?e.issues.map(i=>i.path.join('.')+': '+i.message).join('; '):e instanceof HttpError?e.message:status===409?'Conflicting or invalid record':status===400?'Invalid request body':'Unexpected server error';s.status(status).json({error:{code:e.code||'REQUEST_FAILED',message,requestId:q.requestId}});});
 return app;
}
