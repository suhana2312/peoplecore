import {z} from 'zod';import bcrypt from 'bcryptjs';
import {rows,one,id} from './db.mjs';import {role,parse,fail,audit,hr,payroll,employeeAccess} from './security.mjs';import {date,str,note,empId,listArgs} from './domain.mjs';
export function peopleRoutes(r,db){
 r.get('/me',(q,s)=>s.json({data:q.user}));
 r.get('/employees',async(q,s)=>{
  const {page,limit,q:search}=parse(listArgs,q.query),u=q.user;
  const args=[u.tenantId,search?'%'+search+'%':'%',limit,(page-1)*limit,u.employeeId,u.role];
  const data=await rows(db,"SELECT e.id,e.name,e.email,e.title,e.status,e.joined,e.departed,e.manager_id,e.shift_id,e.department_id,d.name AS department,m.name AS manager FROM employees e LEFT JOIN departments d ON d.tenant_id=e.tenant_id AND d.id=e.department_id LEFT JOIN employees m ON m.tenant_id=e.tenant_id AND m.id=e.manager_id WHERE e.tenant_id=$1 AND (e.name ILIKE $2 OR e.email ILIKE $2 OR e.title ILIKE $2) AND ($6 IN ('admin','hr','payroll') OR e.id=$5 OR ($6='manager' AND e.manager_id=$5)) ORDER BY e.name LIMIT $3 OFFSET $4",args);
  s.json({data,meta:{page,limit}});
 });
 r.post('/employees',role('hr','admin'),async(q,s)=>{
  const b=parse(z.object({name:str,email:z.string().email(),title:str,departmentId:empId,managerId:empId.nullish(),shiftId:empId,joined:date,password:z.string().min(12).max(100),role:z.enum(['employee','manager','hr','payroll','admin']).default('employee')}),q.body);
  if(q.user.role==='hr'&&b.role!=='employee')fail(403,'Only administrators grant privileged roles');
  const eid=id(),uid=id(),t=q.user.tenantId,pw=await bcrypt.hash(b.password,10);
  await db.transaction(async tx=>{
   await tx.query("INSERT INTO employees(tenant_id,id,name,email,title,department_id,manager_id,shift_id,joined,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'onboarding')",[t,eid,b.name,b.email.toLowerCase(),b.title,b.departmentId,b.managerId||null,b.shiftId,b.joined]);
   await tx.query('INSERT INTO users(id,tenant_id,employee_id,email,password_hash,role) VALUES ($1,$2,$3,$4,$5,$6)',[uid,t,eid,b.email.toLowerCase(),pw,b.role]);
   for(const task of ['Complete profile','Review employee handbook','Confirm equipment receipt','Meet your manager'])await tx.query('INSERT INTO onboarding_tasks(tenant_id,id,employee_id,task) VALUES ($1,$2,$3,$4)',[t,id(),eid,task]);
   for(const [type,n] of [['annual',18],['sick',10],['unpaid',0]])await tx.query('INSERT INTO leave_balances VALUES ($1,$2,$3,$4,$5)',[t,eid,new Date().getUTCFullYear(),type,n]);
   await audit(tx,q,'employee.created',eid);
  });s.status(201).json({data:{id:eid}});
 });
 r.patch('/employees/:id/role',role('admin'),async(q,s)=>{
  const {role:nextRole}=parse(z.object({role:z.enum(['employee','manager','hr','payroll','admin'])}),q.body);await employeeAccess(db,q.user,q.params.id);
  if(q.params.id===q.user.employeeId)fail(400,'Cannot modify your own administrator role');
  await db.transaction(async tx=>{await tx.query('UPDATE users SET role=$1 WHERE tenant_id=$2 AND employee_id=$3',[nextRole,q.user.tenantId,q.params.id]);await audit(tx,q,'role.updated',q.params.id);});s.json({data:{role:nextRole}});
 });
 r.patch('/employees/:id/status',role('hr','admin'),async(q,s)=>{
  const {status}=parse(z.object({status:z.enum(['active','offboarded'])}),q.body);if(q.params.id===q.user.employeeId)fail(400,'Cannot offboard your own account');const e=await employeeAccess(db,q.user,q.params.id);
  const account=await one(db,'SELECT role FROM users WHERE tenant_id=$1 AND employee_id=$2',[q.user.tenantId,e.id]);if(q.user.role==='hr'&&account?.role!=='employee')fail(403,'Only administrators can change privileged account status');
  await db.transaction(async tx=>{
   if(e.status==='offboarded')fail(409,'Employee already offboarded');
   if(status==='active'){const open=await one(tx,'SELECT count(*)::int AS n FROM onboarding_tasks WHERE tenant_id=$1 AND employee_id=$2 AND NOT done',[q.user.tenantId,e.id]);if(open.n)fail(409,'Complete onboarding tasks first');}
   await tx.query('UPDATE employees SET status=$1,departed=CASE WHEN $1=\'offboarded\' THEN CURRENT_DATE ELSE NULL END WHERE tenant_id=$2 AND id=$3',[status,q.user.tenantId,e.id]);
   if(status==='offboarded'){await tx.query('UPDATE users SET enabled=false WHERE tenant_id=$1 AND employee_id=$2',[q.user.tenantId,e.id]);await tx.query('UPDATE sessions SET revoked_at=now() WHERE user_id IN (SELECT id FROM users WHERE tenant_id=$1 AND employee_id=$2)',[q.user.tenantId,e.id]);}
   await audit(tx,q,'employee.'+status,e.id);
  });s.json({data:{status}});
 });
 r.get('/departments',async(q,s)=>s.json({data:await rows(db,'SELECT * FROM departments WHERE tenant_id=$1 ORDER BY name',[q.user.tenantId])}));
 r.post('/departments',role('hr','admin'),async(q,s)=>{const {name}=parse(z.object({name:str}),q.body),key=id();await db.transaction(async tx=>{await tx.query('INSERT INTO departments VALUES ($1,$2,$3)',[q.user.tenantId,key,name]);await audit(tx,q,'department.created',key)});s.status(201).json({data:{id:key,name}});});
 r.get('/shifts',async(q,s)=>s.json({data:await rows(db,'SELECT * FROM shifts WHERE tenant_id=$1 ORDER BY name',[q.user.tenantId])}));
 r.post('/shifts',role('hr','admin'),async(q,s)=>{const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);const b=parse(z.object({name:str,start:clock,end:clock,timezone:str}),q.body);try{new Intl.DateTimeFormat('en',{timeZone:b.timezone})}catch{fail(400,'Invalid timezone')};if(b.start===b.end)fail(400,'Shift cannot have zero duration');const key=id();await db.transaction(async tx=>{await tx.query('INSERT INTO shifts VALUES ($1,$2,$3,$4,$5,$6)',[q.user.tenantId,key,b.name,b.start,b.end,b.timezone]);await audit(tx,q,'shift.created',key)});s.status(201).json({data:{id:key}});});
 r.patch('/employees/:id/shift',role('hr','admin'),async(q,s)=>{const {shiftId}=parse(z.object({shiftId:empId}),q.body);await employeeAccess(db,q.user,q.params.id);await db.transaction(async tx=>{await tx.query('UPDATE employees SET shift_id=$1 WHERE tenant_id=$2 AND id=$3',[shiftId,q.user.tenantId,q.params.id]);await audit(tx,q,'shift.assigned',q.params.id)});s.json({data:{shiftId}});});
 r.get('/onboarding',async(q,s)=>s.json({data:await rows(db,"SELECT o.*,e.name FROM onboarding_tasks o JOIN employees e ON e.tenant_id=o.tenant_id AND e.id=o.employee_id WHERE o.tenant_id=$1 AND ($3 IN ('admin','hr') OR o.employee_id=$2 OR ($3='manager' AND e.manager_id=$2)) ORDER BY e.name,o.task",[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.patch('/onboarding/:id',async(q,s)=>{const item=await one(db,'SELECT * FROM onboarding_tasks WHERE tenant_id=$1 AND id=$2',[q.user.tenantId,q.params.id]);if(!item)fail(404,'Task not found');await employeeAccess(db,q.user,item.employee_id);const {done}=parse(z.object({done:z.boolean()}),q.body);await db.transaction(async tx=>{await tx.query('UPDATE onboarding_tasks SET done=$1 WHERE tenant_id=$2 AND id=$3',[done,q.user.tenantId,item.id]);await audit(tx,q,'onboarding.updated',item.id)});s.json({data:{done}});});
 r.get('/reviews',async(q,s)=>s.json({data:await rows(db,"SELECT r.*,e.name FROM reviews r JOIN employees e ON e.tenant_id=r.tenant_id AND e.id=r.employee_id WHERE r.tenant_id=$1 AND ($3 IN ('admin','hr') OR r.employee_id=$2 OR ($3='manager' AND e.manager_id=$2)) ORDER BY r.created_at DESC LIMIT 100",[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.post('/reviews',role('hr','admin','manager'),async(q,s)=>{const b=parse(z.object({employeeId:empId,period:str,rating:z.number().int().min(1).max(5),notes:note}),q.body);await employeeAccess(db,q.user,b.employeeId,{self:false});const key=id();await db.transaction(async tx=>{await tx.query('INSERT INTO reviews(tenant_id,id,employee_id,reviewer_id,period,rating,notes) VALUES ($1,$2,$3,$4,$5,$6,$7)',[q.user.tenantId,key,b.employeeId,q.user.employeeId,b.period,b.rating,b.notes]);await audit(tx,q,'review.created',key)});s.status(201).json({data:{id:key}});});
 r.get('/documents',async(q,s)=>s.json({data:await rows(db,"SELECT id,title,visibility,employee_id,updated_at FROM documents WHERE tenant_id=$1 AND revoked_at IS NULL AND (visibility='all' OR (visibility='employee' AND employee_id=$2) OR $3 IN ('admin','hr')) ORDER BY title",[q.user.tenantId,q.user.employeeId,q.user.role])}));
 r.get('/documents/:id',async(q,s)=>{const item=await one(db,"SELECT id,title,body,visibility FROM documents WHERE tenant_id=$1 AND id=$2 AND revoked_at IS NULL AND (visibility='all' OR (visibility='employee' AND employee_id=$3) OR $4 IN ('admin','hr'))",[q.user.tenantId,q.params.id,q.user.employeeId,q.user.role]);if(!item)fail(404,'Document not found');s.json({data:item});});
 r.post('/documents',role('hr','admin'),async(q,s)=>{const b=parse(z.object({title:str,body:z.string().trim().min(1).max(20000),visibility:z.enum(['all','employee','hr']),employeeId:empId.nullish()}),q.body);if(b.visibility==='employee'&&!b.employeeId)fail(400,'Choose an employee');const key=id();await db.transaction(async tx=>{await tx.query('INSERT INTO documents(tenant_id,id,title,body,visibility,employee_id) VALUES ($1,$2,$3,$4,$5,$6)',[q.user.tenantId,key,b.title,b.body,b.visibility,b.employeeId||null]);await audit(tx,q,'document.created',key)});s.status(201).json({data:{id:key}});});
 r.delete('/documents/:id',role('hr','admin'),async(q,s)=>{await db.transaction(async tx=>{await tx.query('UPDATE documents SET revoked_at=now() WHERE tenant_id=$1 AND id=$2',[q.user.tenantId,q.params.id]);await tx.query('DELETE FROM document_chunks WHERE tenant_id=$1 AND document_id=$2',[q.user.tenantId,q.params.id]);await audit(tx,q,'document.revoked',q.params.id)});s.json({data:{revoked:true}});});
 r.get('/audit',role('admin','hr'),async(q,s)=>{const {page,limit}=parse(listArgs,q.query);s.json({data:await rows(db,'SELECT action,resource,actor_id,request_id,created_at FROM audit_logs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',[q.user.tenantId,limit,(page-1)*limit]),meta:{page,limit}});});
}
