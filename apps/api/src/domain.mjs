import {z} from 'zod';import {fail} from './security.mjs';
export const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T00:00:00Z');return !isNaN(+d)&&d.toISOString().slice(0,10)===v},'Invalid calendar date');
export const period=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const str=z.string().trim().min(1).max(140);
export const note=z.string().trim().min(1).max(2000);
export const empId=z.string().min(1).max(100);
export const iso=z.string().datetime({offset:true});
export const toDay=v=>typeof v==='string'?v.slice(0,10):v.toISOString().slice(0,10);
export function workDays(start,end,holidays=new Set()){
 const a=new Date(start+'T00:00:00Z'),b=new Date(end+'T00:00:00Z');if(b<a||(b-a)/86400000>366)fail(400,'Invalid leave date range');
 let n=0;for(let d=a;d<=b;d=new Date(+d+86400000)){const day=d.getUTCDay();if(day!==0&&day!==6&&!holidays.has(toDay(d)))n++;}return n;
}
export function monthRange(value){const [y,m]=value.split('-').map(Number);return [value+'-01',new Date(Date.UTC(y,m,1)).toISOString().slice(0,10)];}
export function shiftDay(timestamp,shift){
 const d=new Date(timestamp);const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:shift.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
 let day=parts.year+'-'+parts.month+'-'+parts.day;const clock=parts.hour+':'+parts.minute;
 if(shift.start_time>shift.end_time&&clock<shift.end_time.slice(0,5))day=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);return day;
}
export const listArgs=z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(25),q:z.string().max(100).optional()});
