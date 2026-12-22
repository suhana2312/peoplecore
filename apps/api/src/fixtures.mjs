import bcrypt from 'bcryptjs';
import {one} from './db.mjs';
export const DEMO_PASSWORD='PeopleCoreDemo!26';
const employees=[
 ['E100','Avery Morgan','avery','People Director','people',null,'active','admin'],
 ['E101','Priya Sharma','priya','HR Officer','people','E100','active','hr'],
 ['E102','Daniel Kim','daniel','Engineering Manager','engineering','E100','active','manager'],
 ['E103','Maya Patel','maya','Product Designer','design','E102','active','employee'],
 ['E104','Noah Williams','noah','Frontend Engineer','engineering','E102','active','employee'],
 ['E105','Sofia Chen','sofia','Payroll Specialist','finance','E100','active','payroll'],
 ['E106','Arjun Rao','arjun','Backend Engineer','engineering','E102','onboarding','employee'],
 ['E107','Isabella Grant','isabella','UX Researcher','design','E102','active','employee'],
 ['E108','Omar Hassan','omar','Finance Analyst','finance','E105','active','employee'],
 ['E109','Leah Brooks','leah','HR Coordinator','people','E101','active','employee']
];
export async function seed(db,password=DEMO_PASSWORD){
 const hash=await bcrypt.hash(password,10);const year=new Date().getUTCFullYear();
 await db.transaction(async tx=>{
  await tx.query("INSERT INTO tenants VALUES ('demo','PeopleCore Studio'),('other','Other Synthetic Tenant') ON CONFLICT DO NOTHING");
  for(const [key,name] of [['people','People & Culture'],['engineering','Engineering'],['design','Product & Design'],['finance','Finance']]){
   await tx.query('INSERT INTO departments VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',['demo',key,name]);
  }
  await tx.query("INSERT INTO shifts VALUES ('demo','day','Day shift','09:00','17:00','Asia/Kolkata'),('demo','night','Night shift','22:00','06:00','Asia/Kolkata') ON CONFLICT DO NOTHING");
  for(const [emp,name,email,title,dep,manager,status,role] of employees){
   await tx.query("INSERT INTO employees(tenant_id,id,name,email,title,department_id,manager_id,shift_id,joined,status) VALUES ($1,$2,$3,$4,$5,$6,$7,'day','2025-09-01',$8) ON CONFLICT DO NOTHING",['demo',emp,name,email+'@example.test',title,dep,manager,status]);
   await tx.query("INSERT INTO users(id,tenant_id,employee_id,email,password_hash,role) VALUES ($1,'demo',$2,$3,$4,$5) ON CONFLICT DO NOTHING",['U'+emp,emp,email+'@example.test',hash,role]);
   for(const [type,n] of [['annual',18],['sick',10],['unpaid',0]])await tx.query("INSERT INTO leave_balances VALUES ('demo',$1,$2,$3,$4) ON CONFLICT DO NOTHING",[emp,year,type,n]);
   await tx.query("INSERT INTO salary_components VALUES ('demo',$1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",[emp,50000+Number(emp.slice(1))*100,6000,2000,400]);
  }
  await tx.query("INSERT INTO employees(tenant_id,id,name,email,title,joined,status) VALUES ('other','E900','Private Tenant Example','private@example.test','Analyst','2025-01-01','active') ON CONFLICT DO NOTHING");
  await tx.query("INSERT INTO users VALUES ('U900','other','E900','private@example.test',$1,'admin',true) ON CONFLICT DO NOTHING",[hash]);
  for(const [idx,task] of ['Complete profile','Review employee handbook','Confirm equipment receipt','Meet your manager'].entries())await tx.query("INSERT INTO onboarding_tasks VALUES ('demo',$1,'E106',$2,false) ON CONFLICT DO NOTHING",['task'+idx,task]);
  await tx.query("INSERT INTO documents(tenant_id,id,title,body,visibility) VALUES ('demo','handbook','Employee handbook','Annual leave is requested through PeopleCore. Managers review first, followed by HR. Sick leave is available up to the recorded balance. Paid leave excludes weekends and company holidays. Payroll is processed monthly. Never share personal salary details.','all'),('demo','attendance-guide','Attendance policy','Employees clock in and out once per scheduled work day. Overnight shifts belong to the day on which the shift starts. Attendance corrections require manager or HR approval.','all'),('other','private','Other tenant confidential policy','Confidential other tenant text','all') ON CONFLICT DO NOTHING");
  const future=new Date(Date.now()+86400000*7);while([0,6].includes(future.getUTCDay()))future.setUTCDate(future.getUTCDate()+1);const date=future.toISOString().slice(0,10);
  await tx.query("INSERT INTO leaves(tenant_id,id,employee_id,type,start_date,end_date,days,reason,status) VALUES ('demo','L100','E103','annual',$1,$1,1,'Personal appointment','pending') ON CONFLICT DO NOTHING",[date]);
  await tx.query("INSERT INTO reviews(tenant_id,id,employee_id,reviewer_id,period,rating,notes) VALUES ('demo','R100','E103','E102','2026-Q3',4,'Consistent collaboration and strong design delivery. Focus on cross-team documentation.') ON CONFLICT DO NOTHING");
 });
}
