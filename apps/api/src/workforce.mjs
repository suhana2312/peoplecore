import {z} from 'zod';import {one,rows,id} from './db.mjs';import {parse,role,fail,payroll,audit,employeeAccess} from './security.mjs';import {period,empId,monthRange,toDay,workDays} from './domain.mjs';
export function serviceClient({base=process.env.WORKFORCE_URL||'http://127.0.0.1:8000',key=process.env.SERVICE_KEY||'local-dev-service-key'}={}){
 return async(path,body)=>{
  let response;try{response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-Service-Key':key},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});}catch{fail(503,'Workforce service is unavailable. Please retry.','DEPENDENCY_UNAVAILABLE')}
  if(!response.ok)fail(response.status===422?422:503,response.status===422?'Workforce calculation rejected the inputs':'Workforce service unavailable');
  return response.json();
 };
}
export function payrollRoutes(r,db,service){
 const money=z.coerce.number().finite().min(0).max(10000000);
 r.get('/salary',role('admin','payroll'),async(q,s)=>s.json({data:await rows(db,'SELECT s.*,e.name FROM salary_components s JOIN employees e ON e.tenant_id=s.tenant_id AND e.id=s.employee_id WHERE s.tenant_id=$1 ORDER BY e.name LIMIT 100',[q.user.tenantId])}));
 r.put('/salary/:id',role('admin','payroll'),async(q,s)=>{const b=parse(z.object({base:money,allowance:money,deduction:money,overtimeRate:money}),q.body);await employeeAccess(db,q.user,q.params.id,{pay:true});await db.transaction(async tx=>{await tx.query('INSERT INTO salary_components VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant_id,employee_id) DO UPDATE SET base=excluded.base,allowance=excluded.allowance,deduction=excluded.deduction,overtime_rate=excluded.overtime_rate',[q.user.tenantId,q.params.id,b.base,b.allowance,b.deduction,b.overtimeRate]);await audit(tx,q,'salary.updated',q.params.id)});s.json({data:{updated:true}});});
 r.get('/payroll',role('admin','payroll'),async(q,s)=>s.json({data:await rows(db,"SELECT r.*,COUNT(p.id)::int AS employees,COALESCE(SUM(p.net),0) AS total_net FROM payroll_runs r LEFT JOIN payslips p ON p.tenant_id=r.tenant_id AND p.run_id=r.id WHERE r.tenant_id=$1 GROUP BY r.tenant_id,r.id ORDER BY period DESC LIMIT 100",[q.user.tenantId])}));
 r.post('/payroll',role('admin','payroll'),async(q,s)=>{
  const {period:p}=parse(z.object({period}),q.body),t=q.user.tenantId,[start,end]=monthRange(p);
  const data=await db.transaction(async tx=>{
   // Tenant-level lock serializes creation and prevents duplicate periods; DB uniqueness is a second defense.
   await tx.query('SELECT id FROM tenants WHERE id=$1 FOR UPDATE',[t]);
   const existing=await one(tx,'SELECT id,status FROM payroll_runs WHERE tenant_id=$1 AND period=$2',[t,p]);if(existing)return {...existing,reused:true};
   const employees=await rows(tx,"SELECT e.id,e.name,s.base,s.allowance,s.deduction,s.overtime_rate,sh.start_time,sh.end_time FROM employees e LEFT JOIN salary_components s ON s.tenant_id=e.tenant_id AND s.employee_id=e.id LEFT JOIN shifts sh ON sh.tenant_id=e.tenant_id AND sh.id=e.shift_id WHERE e.tenant_id=$1 AND e.joined<$3 AND (e.departed IS NULL OR e.departed>=$2) AND e.status<>'onboarding' ORDER BY e.id",[t,start,end]);
   if(!employees.length)fail(409,'No eligible employees for period');
   if(employees.some(e=>e.base===null))fail(409,'Configure salary for every eligible employee');
   const holidays=new Set((await rows(tx,'SELECT day FROM holidays WHERE tenant_id=$1 AND day>=$2 AND day<$3',[t,start,end])).map(h=>toDay(h.day)));
   const last=toDay(new Date(Date.parse(end+'T00:00:00Z')-86400000)),working=workDays(start,last,holidays);if(!working)fail(409,'No working days for this period');
   const leaves=await rows(tx,"SELECT employee_id,start_date,end_date FROM leaves WHERE tenant_id=$1 AND status='approved' AND type='unpaid' AND start_date<$3 AND end_date>=$2",[t,start,end]);
   const attendance=await rows(tx,"SELECT employee_id,EXTRACT(EPOCH FROM (check_out-check_in))/3600 AS hours FROM attendance WHERE tenant_id=$1 AND work_day>=$2 AND work_day<$3 AND check_out IS NOT NULL",[t,start,end]);
   const key=id();await tx.query("INSERT INTO payroll_runs(tenant_id,id,period,status,rule_version,created_by) VALUES ($1,$2,$3,'draft','v1',$4)",[t,key,p,q.user.id]);
   for(const e of employees){
    const unpaid=leaves.filter(x=>x.employee_id===e.id).reduce((sum,x)=>sum+workDays(toDay(x.start_date)>start?toDay(x.start_date):start,toDay(x.end_date)<last?toDay(x.end_date):last,holidays),0);
    const scheduled=e.start_time&&e.end_time?((Number(e.end_time.split(':')[0])*60+Number(e.end_time.split(':')[1])-Number(e.start_time.split(':')[0])*60-Number(e.start_time.split(':')[1])+1440)%1440)/60:8;
    const overtime=attendance.filter(x=>x.employee_id===e.id).reduce((sum,x)=>sum+Math.max(0,Number(x.hours)-scheduled),0);
    const inputs={base:String(e.base),allowance:String(e.allowance),deduction:String(e.deduction),overtime_rate:String(e.overtime_rate),overtime_hours:overtime.toFixed(2),working_days:working,unpaid_days:unpaid,rule_version:'v1'};
    const result=await service('/v1/payroll/calculate',inputs);
    const out=parse(z.object({gross:z.string(),deductions:z.string(),net:z.string()}),result);
    await tx.query('INSERT INTO payslips VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',[t,id(),key,e.id,p,JSON.stringify(inputs),out.gross,out.deductions,out.net]);
   }
   await audit(tx,q,'payroll.created',key);return {id:key,status:'draft',reused:false};
  });s.status(data.reused?200:201).json({data});
 });
 r.post('/payroll/:id/finalize',role('admin','payroll'),async(q,s)=>{
  const data=await db.transaction(async tx=>{
   const t=q.user.tenantId,run=await one(tx,'SELECT * FROM payroll_runs WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[t,q.params.id]);if(!run)fail(404,'Payroll run not found');
   if(run.status==='finalized')return {id:run.id,status:run.status,reused:true};
   await tx.query("UPDATE payroll_runs SET status='finalized',finalized_by=$1 WHERE tenant_id=$2 AND id=$3",[q.user.id,t,run.id]);await tx.query("INSERT INTO outbox(tenant_id,id,event_type,payload) VALUES ($1,$2,'payroll.finalized',$3)",[t,id(),JSON.stringify({runId:run.id})]);await audit(tx,q,'payroll.finalized',run.id);return {id:run.id,status:'finalized'};
  });s.json({data});
 });
 r.get('/payslips',async(q,s)=>s.json({data:await rows(db,"SELECT p.id,p.run_id,p.employee_id,p.period,p.gross,p.deductions,p.net,e.name,r.status FROM payslips p JOIN payroll_runs r ON r.tenant_id=p.tenant_id AND r.id=p.run_id JOIN employees e ON e.tenant_id=p.tenant_id AND e.id=p.employee_id WHERE p.tenant_id=$1 AND ($3 IN ('admin','payroll') OR (p.employee_id=$2 AND r.status='finalized')) ORDER BY p.period DESC,e.name LIMIT 100",[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.get('/payslips/:id',async(q,s)=>{
  const slip=await one(db,"SELECT p.*,e.name,r.status FROM payslips p JOIN payroll_runs r ON r.tenant_id=p.tenant_id AND r.id=p.run_id JOIN employees e ON e.tenant_id=p.tenant_id AND e.id=p.employee_id WHERE p.tenant_id=$1 AND p.id=$2 AND ($4 IN ('admin','payroll') OR (p.employee_id=$3 AND r.status='finalized'))",[q.user.tenantId,q.params.id,q.user.employeeId,q.user.role]);if(!slip)fail(404,'Payslip not found');s.json({data:slip});
 });
 r.get('/payroll/:id/export',role('admin','payroll'),async(q,s)=>{
  const run=await one(db,"SELECT * FROM payroll_runs WHERE tenant_id=$1 AND id=$2 AND status='finalized'",[q.user.tenantId,q.params.id]);if(!run)fail(404,'Finalized run not found');
  const records=await rows(db,'SELECT employee_id,period,net FROM payslips WHERE tenant_id=$1 AND run_id=$2 ORDER BY employee_id',[q.user.tenantId,run.id]);
  await audit(db,q,'payroll.sandbox_export',run.id);s.type('text/csv').attachment('sandbox-payroll-'+run.period+'.csv').send('sandbox_only,employee_id,period,net_inr\n'+records.map(x=>['TRUE',x.employee_id,x.period,x.net].join(',')).join('\n'));
 });
 r.get('/analytics',role('admin','hr','manager'),async(q,s)=>{
  const t=q.user.tenantId,u=q.user,range=monthRange(new Date().toISOString().slice(0,7));
  const data=await rows(db,"SELECT status,count(*)::int AS n FROM employees WHERE tenant_id=$1 AND ($3<>'manager' OR manager_id=$2 OR id=$2) GROUP BY status",[t,u.employeeId,u.role]);
  const n=status=>data.find(d=>d.status===status)?.n||0;
  const [start,end]=range,days=workDays(start,toDay(new Date(Date.parse(end+'T00:00:00Z')-86400000)));
  const attendance=await one(db,"SELECT count(*)::int AS n FROM attendance a JOIN employees e ON a.tenant_id=e.tenant_id AND a.employee_id=e.id WHERE a.tenant_id=$1 AND a.work_day>=$4 AND a.work_day<$5 AND a.check_out IS NOT NULL AND ($3<>'manager' OR e.manager_id=$2 OR e.id=$2)",[t,u.employeeId,u.role,start,end]);
  const leave=await one(db,"SELECT COALESCE(sum(l.days),0)::int AS n FROM leaves l JOIN employees e ON l.tenant_id=e.tenant_id AND l.employee_id=e.id WHERE l.tenant_id=$1 AND l.status='approved' AND l.type<>'unpaid' AND ($3<>'manager' OR e.manager_id=$2 OR e.id=$2)",[t,u.employeeId,u.role]);
  const hires=await one(db,"SELECT count(*)::int AS n FROM employees WHERE tenant_id=$1 AND joined>=$4 AND joined<$5 AND ($3<>'manager' OR manager_id=$2 OR id=$2)",[t,u.employeeId,u.role,start,end]);
  const result=await service('/v1/analytics',{active:n('active'),onboarding:n('onboarding'),departed:n('offboarded'),attendance_days:attendance.n,expected_days:n('active')*days,approved_leave:leave.n,allocated_leave:(n('active')+n('onboarding'))*28,hires:hires.n});s.json({data:result});
 });
}
