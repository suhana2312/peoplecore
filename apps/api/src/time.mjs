import {z} from 'zod';import {rows,one,id} from './db.mjs';import {role,parse,fail,audit,employeeAccess,hr} from './security.mjs';import {date,str,note,iso,workDays,shiftDay,toDay} from './domain.mjs';
const types=z.enum(['annual','sick','unpaid']);
const scoped="($3 IN ('admin','hr') OR a.employee_id=$2 OR ($3='manager' AND e.manager_id=$2))";
export function timeRoutes(r,db){
 r.get('/attendance',async(q,s)=>s.json({data:await rows(db,`SELECT a.*,e.name FROM attendance a JOIN employees e ON e.tenant_id=a.tenant_id AND e.id=a.employee_id WHERE a.tenant_id=$1 AND ${scoped} ORDER BY work_day DESC LIMIT 100`,[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.post('/attendance/clock',async(q,s)=>{
  const {action}=parse(z.object({action:z.enum(['in','out'])}),q.body),t=q.user.tenantId,eid=q.user.employeeId,now=new Date().toISOString();
  const data=await db.transaction(async tx=>{
   const e=await one(tx,'SELECT * FROM employees WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[t,eid]);if(e.status!=='active')fail(409,'Only active employees can clock in');
   const shift=await one(tx,'SELECT * FROM shifts WHERE tenant_id=$1 AND id=$2',[t,e.shift_id]);if(!shift)fail(409,'No assigned shift');
   const day=shiftDay(now,shift);
   const open=await one(tx,'SELECT * FROM attendance WHERE tenant_id=$1 AND employee_id=$2 AND check_out IS NULL ORDER BY check_in DESC LIMIT 1 FOR UPDATE',[t,eid]);
   if(action==='in'){
    if(open)fail(409,'Clock out of your open session first');
    const same=await one(tx,'SELECT id FROM attendance WHERE tenant_id=$1 AND employee_id=$2 AND work_day=$3',[t,eid,day]);if(same)fail(409,'Already clocked today');
    const key=id();await tx.query('INSERT INTO attendance(tenant_id,id,employee_id,work_day,check_in) VALUES ($1,$2,$3,$4,$5)',[t,key,eid,day,now]);await audit(tx,q,'attendance.clock_in',key);return {id:key,workDay:day};
   }
   if(!open)fail(409,'No open clock-in');
   if(+new Date(now)<=+new Date(open.check_in))fail(409,'Clock-out must follow clock-in');
   await tx.query('UPDATE attendance SET check_out=$1 WHERE tenant_id=$2 AND id=$3',[now,t,open.id]);await audit(tx,q,'attendance.clock_out',open.id);return {id:open.id,workDay:toDay(open.work_day)};
  });s.json({data});
 });
 r.get('/corrections',async(q,s)=>s.json({data:await rows(db,`SELECT a.*,e.name FROM corrections a JOIN employees e ON e.tenant_id=a.tenant_id AND e.id=a.employee_id WHERE a.tenant_id=$1 AND ${scoped} ORDER BY a.id LIMIT 100`,[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.post('/corrections',async(q,s)=>{
  const b=parse(z.object({attendanceId:str,checkIn:iso,checkOut:iso,reason:note}),q.body);if(new Date(b.checkOut)<=new Date(b.checkIn))fail(400,'Clock out must follow clock in');
  const item=await one(db,'SELECT * FROM attendance WHERE tenant_id=$1 AND id=$2',[q.user.tenantId,b.attendanceId]);if(!item)fail(404,'Attendance not found');await employeeAccess(db,q.user,item.employee_id,{manager:false,hrRole:false});const key=id();
  await db.transaction(async tx=>{await tx.query('INSERT INTO corrections(tenant_id,id,employee_id,attendance_id,check_in,check_out,reason) VALUES ($1,$2,$3,$4,$5,$6,$7)',[q.user.tenantId,key,item.employee_id,item.id,b.checkIn,b.checkOut,b.reason]);await audit(tx,q,'correction.requested',key)});s.status(201).json({data:{id:key}});
 });
 r.post('/corrections/:id/decision',role('manager','hr','admin'),async(q,s)=>{
  const {approve}=parse(z.object({approve:z.boolean()}),q.body);
  await db.transaction(async tx=>{const item=await one(tx,'SELECT * FROM corrections WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[q.user.tenantId,q.params.id]);if(!item)fail(404,'Correction not found');await employeeAccess(tx,q.user,item.employee_id,{self:false});if(item.status!=='pending')fail(409,'Already decided');if(item.employee_id===q.user.employeeId)fail(403,'Cannot approve own request');if(approve){const existing=await one(tx,'SELECT work_day FROM attendance WHERE tenant_id=$1 AND id=$2',[q.user.tenantId,item.attendance_id]);const closed=await one(tx,"SELECT id FROM payroll_runs WHERE tenant_id=$1 AND period=to_char($2::date,'YYYY-MM')",[q.user.tenantId,existing.work_day]);if(closed)fail(409,'Payroll snapshot exists; use a documented adjustment in next period');await tx.query('UPDATE attendance SET check_in=$1,check_out=$2 WHERE tenant_id=$3 AND id=$4',[item.check_in,item.check_out,q.user.tenantId,item.attendance_id]);}await tx.query('UPDATE corrections SET status=$1 WHERE tenant_id=$2 AND id=$3',[approve?'approved':'rejected',q.user.tenantId,item.id]);await audit(tx,q,'correction.decided',item.id)});s.json({data:{approved:approve}});
 });
 r.get('/holidays',async(q,s)=>s.json({data:await rows(db,'SELECT day,name FROM holidays WHERE tenant_id=$1 ORDER BY day',[q.user.tenantId])}));
 r.post('/holidays',role('hr','admin'),async(q,s)=>{const b=parse(z.object({day:date,name:str}),q.body);await db.transaction(async tx=>{await tx.query('INSERT INTO holidays VALUES ($1,$2,$3)',[q.user.tenantId,b.day,b.name]);await audit(tx,q,'holiday.created',b.day)});s.status(201).json({data:b});});
 r.get('/leave-balances',async(q,s)=>s.json({data:await rows(db,'SELECT year,type,remaining FROM leave_balances WHERE tenant_id=$1 AND employee_id=$2 ORDER BY type',[q.user.tenantId,q.user.employeeId])}));
 r.get('/leaves',async(q,s)=>s.json({data:await rows(db,`SELECT a.*,e.name,e.manager_id FROM leaves a JOIN employees e ON e.tenant_id=a.tenant_id AND e.id=a.employee_id WHERE a.tenant_id=$1 AND ${scoped} ORDER BY a.created_at DESC LIMIT 100`,[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.post('/leaves',async(q,s)=>{
  const b=parse(z.object({type:types,startDate:date,endDate:date,reason:note}),q.body);if(b.startDate.slice(0,4)!==b.endDate.slice(0,4))fail(400,'Split leave by calendar year');
  const t=q.user.tenantId,eid=q.user.employeeId,key=id();
  const data=await db.transaction(async tx=>{
   const e=await one(tx,'SELECT * FROM employees WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[t,eid]);if(e.status!=='active')fail(409,'Only active employees can request leave');
   const hol=new Set((await rows(tx,'SELECT day FROM holidays WHERE tenant_id=$1 AND day BETWEEN $2 AND $3',[t,b.startDate,b.endDate])).map(x=>toDay(x.day)));
   const days=workDays(b.startDate,b.endDate,hol);if(days===0)fail(400,'No workdays in this range');
   const overlap=await one(tx,"SELECT id FROM leaves WHERE tenant_id=$1 AND employee_id=$2 AND status IN ('pending','manager_approved','approved') AND start_date<=$4 AND end_date>=$3",[t,eid,b.startDate,b.endDate]);if(overlap)fail(409,'Overlapping leave request');
   if(b.type!=='unpaid'){
    const balance=await one(tx,'SELECT remaining FROM leave_balances WHERE tenant_id=$1 AND employee_id=$2 AND year=$3 AND type=$4',[t,eid,Number(b.startDate.slice(0,4)),b.type]);if(!balance||balance.remaining<days)fail(409,'Insufficient leave balance');
   }
   await tx.query('INSERT INTO leaves(tenant_id,id,employee_id,type,start_date,end_date,days,reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',[t,key,eid,b.type,b.startDate,b.endDate,days,b.reason]);
   await audit(tx,q,'leave.requested',key);return {id:key,days,status:'pending'};
  });s.status(201).json({data});
 });
 r.post('/leaves/:id/decision',role('admin','hr','manager'),async(q,s)=>{
  const {approve}=parse(z.object({approve:z.boolean()}),q.body);
  const data=await db.transaction(async tx=>{
   const t=q.user.tenantId,item=await one(tx,'SELECT * FROM leaves WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[t,q.params.id]);if(!item)fail(404,'Leave request not found');
   const e=await employeeAccess(tx,q.user,item.employee_id,{self:false});if(e.id===q.user.employeeId)fail(403,'Cannot approve your own leave');
   let status;if(q.user.role==='manager'){if(item.status!=='pending')fail(409,'Manager stage is closed');status=approve?'manager_approved':'rejected';}
   else{if(item.status!=='manager_approved'&&!(item.status==='pending'&&!e.manager_id))fail(409,'Manager approval required first');status=approve?'approved':'rejected';}
   if(status==='approved'&&item.type!=='unpaid'){
    const b=await one(tx,'SELECT remaining FROM leave_balances WHERE tenant_id=$1 AND employee_id=$2 AND year=$3 AND type=$4 FOR UPDATE',[t,e.id,Number(toDay(item.start_date).slice(0,4)),item.type]);if(!b||b.remaining<item.days)fail(409,'Insufficient balance at approval');
    await tx.query('UPDATE leave_balances SET remaining=remaining-$1 WHERE tenant_id=$2 AND employee_id=$3 AND year=$4 AND type=$5',[item.days,t,e.id,Number(toDay(item.start_date).slice(0,4)),item.type]);
   }
   await tx.query("UPDATE leaves SET status=$1,manager_by=CASE WHEN $4='manager' THEN $5 ELSE manager_by END,hr_by=CASE WHEN $4 IN ('hr','admin') THEN $5 ELSE hr_by END WHERE tenant_id=$2 AND id=$3",[status,t,item.id,q.user.role,q.user.id]);
   await tx.query('INSERT INTO outbox(tenant_id,id,event_type,payload) VALUES ($1,$2,$3,$4)',[t,id(),'leave.status',JSON.stringify({leaveId:item.id,status})]);await audit(tx,q,'leave.'+status,item.id);return {status};
  });s.json({data});
 });
 r.post('/leaves/:id/cancel',async(q,s)=>{await db.transaction(async tx=>{const item=await one(tx,'SELECT * FROM leaves WHERE tenant_id=$1 AND id=$2 FOR UPDATE',[q.user.tenantId,q.params.id]);if(!item)fail(404,'Leave not found');if(item.employee_id!==q.user.employeeId)fail(403,'Not your leave');if(!['pending','manager_approved'].includes(item.status))fail(409,'Only pending requests can be cancelled');await tx.query("UPDATE leaves SET status='cancelled' WHERE tenant_id=$1 AND id=$2",[q.user.tenantId,item.id]);await audit(tx,q,'leave.cancelled',item.id)});s.json({data:{status:'cancelled'}});});
}
