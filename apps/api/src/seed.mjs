import {connectDb,migrate} from './db.mjs';import {seed} from './fixtures.mjs';
if(process.env.NODE_ENV==='production' && !process.env.ALLOW_SYNTHETIC_SEED)throw Error('Synthetic seed disabled in production');
const db=await connectDb();try{await migrate(db);await seed(db,process.env.DEMO_PASSWORD);console.log('Synthetic seed complete');}finally{await db.close();}
