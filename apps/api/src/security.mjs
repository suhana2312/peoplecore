import jwt from 'jsonwebtoken';import bcrypt from 'bcryptjs';
import {randomBytes,createHash} from 'node:crypto';
import {z} from 'zod';import {id,one} from './db.mjs';
export class HttpError extends Error{constructor(status,message,code='REQUEST_FAILED'){super(message);this.status=status;this.code=code;}}
export const fail=(status,msg,code)=>{throw new HttpError(status,msg,code)};
export const parse=(schema,value)=>schema.parse(value);
const hash=s=>createHash('sha256').update(s).digest('hex');
const cookieName='pc_refresh';
const refreshFrom=req=>req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
function publicUser(u){return {id:u.id,employeeId:u.employee_id,tenantId:u.tenant_id,role:u.role,name:u.name,email:u.email};}
export function authRoutes(app,db,secret){
 const makeAccess=(u,sid)=>jwt.sign({sub:u.id,sid},secret,{expiresIn:'15m',issuer:'peoplecore',audience:'peoplecore-api'});
 const cookies={httpOnly:true,sameSite:'strict',secure:process.env.COOKIE_SECURE==='true',path:'/api/v1/auth',maxAge:7*86400000};
 async function issue(tx,u,res){
  const token=randomBytes(32).toString('hex'),sid=id();
  await tx.query("INSERT INTO sessions VALUES ($1,$2,$3,now()+interval '7 days',NULL)",[sid,u.id,hash(token)]);
  res.cookie(cookieName,token,cookies);return {accessToken:makeAccess(u,sid),user:publicUser(u)};
 }
 app.post('/api/v1/auth/login',async(req,res)=>{
  const {email,password}=parse(z.object({email:z.string().email(),password:z.string().min(8).max(100)}),req.body);
  const u=await one(db,'SELECT u.*,e.name FROM users u JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id WHERE u.email=$1 AND u.enabled',[email.toLowerCase()]);
  if(!u||!await bcrypt.compare(password,u.password_hash))fail(401,'Invalid email or password','INVALID_CREDENTIALS');
  res.json({data:await db.transaction(tx=>issue(tx,u,res))});
 });
 app.post('/api/v1/auth/refresh',async(req,res)=>{
  const token=refreshFrom(req);if(!token)fail(401,'Sign in required');
  const data=await db.transaction(async tx=>{
   const u=await one(tx,"SELECT u.*,e.name,s.id AS session_id FROM sessions s JOIN users u ON u.id=s.user_id JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.enabled FOR UPDATE OF s",[hash(token)]);
   if(!u)fail(401,'Session expired');
   await tx.query('UPDATE sessions SET revoked_at=now() WHERE id=$1',[u.session_id]);return issue(tx,u,res);
  });res.json({data});
 });
 app.post('/api/v1/auth/logout',async(req,res)=>{
  const token=refreshFrom(req);if(token)await db.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1',[hash(token)]);
  res.clearCookie(cookieName,{...cookies,maxAge:undefined});res.json({data:{signedOut:true}});
 });
}
export function authenticate(db,secret){return async(req,res,next)=>{
 const token=req.headers.authorization?.split('Bearer ')[1];if(!token)fail(401,'Sign in required');
 let claims;try{claims=jwt.verify(token,secret,{issuer:'peoplecore',audience:'peoplecore-api',algorithms:['HS256']});}catch{fail(401,'Session expired');}
 const u=await one(db,"SELECT u.*,e.name FROM users u JOIN sessions s ON s.user_id=u.id JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id WHERE u.id=$1 AND s.id=$2 AND u.enabled AND s.revoked_at IS NULL AND s.expires_at>now()",[claims.sub,claims.sid]);
 if(!u)fail(401,'Session revoked');req.user=publicUser(u);next();
};}
export const role=(...roles)=>(req,res,next)=>{if(!roles.includes(req.user.role))fail(403,'You are not authorized for this action');next();};
export const hr=u=>['admin','hr'].includes(u.role);
export const payroll=u=>['admin','payroll'].includes(u.role);
export async function employeeAccess(db,u,eid,{self=true,manager=true,hrRole=true,pay=false}={}){
 const e=await one(db,'SELECT * FROM employees WHERE tenant_id=$1 AND id=$2',[u.tenantId,eid]);
 if(!e)fail(404,'Employee not found');
 if(!((self&&u.employeeId===eid)||(manager&&u.role==='manager'&&e.manager_id===u.employeeId)||(hrRole&&hr(u))||(pay&&payroll(u))))fail(403,'Access denied');
 return e;
}
export async function audit(db,req,action,resource){await db.query('INSERT INTO audit_logs(id,tenant_id,actor_id,action,resource,request_id) VALUES ($1,$2,$3,$4,$5,$6)',[id(),req.user.tenantId,req.user.id,action,resource,req.requestId]);}
