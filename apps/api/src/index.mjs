import {connectDb,migrate} from './db.mjs';import {seed,seedPublicDemo} from './fixtures.mjs';import {createApp} from './app.mjs';
const db=await connectDb();await migrate(db);if(process.env.DEMO_SEED==='true'&&(process.env.NODE_ENV!=='production'||process.env.ALLOW_SYNTHETIC_SEED==='true')){await seed(db,process.env.DEMO_PASSWORD);if(process.env.PUBLIC_DEMO_LOGIN==='true')await seedPublicDemo(db);}
const server=createApp(db).listen(Number(process.env.PORT||4000),'0.0.0.0',()=>console.log('PeopleCore API listening'));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(async()=>{await db.close();process.exit(0);}));
