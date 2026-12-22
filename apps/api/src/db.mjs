import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const schemaFile=new URL('../../../db/migrations/001_core.sql',import.meta.url);
export const id=()=>randomUUID();
export async function connectDb({url=process.env.DATABASE_URL, path=process.env.DEMO_DB_PATH||'memory://'}={}){
  if(url){
    const pool=new pg.Pool({connectionString:url,max:10});
    return {query:(...args)=>pool.query(...args),exec:s=>pool.query(s),close:()=>pool.end(),transaction:async fn=>{
      const c=await pool.connect();try{await c.query('BEGIN');const v=await fn(c);await c.query('COMMIT');return v;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
    }};
  }
  if(process.env.NODE_ENV==='production')throw Error('DATABASE_URL required in production');
  const db=new PGlite(path);await db.waitReady;
  // PGlite is a local educational PostgreSQL runtime; never selected in production.
  return {query:(...args)=>db.query(...args),exec:s=>db.exec(s),close:()=>db.close(),transaction:fn=>db.transaction(fn)};
}
export async function migrate(db){await db.exec(await fs.readFile(schemaFile,'utf8'));}
export async function rows(db,sql,params=[]){return (await db.query(sql,params)).rows;}
export async function one(db,sql,params=[]){return (await rows(db,sql,params))[0];}
