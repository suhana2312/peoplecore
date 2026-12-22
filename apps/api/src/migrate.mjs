import {connectDb,migrate} from './db.mjs';
const db=await connectDb();try{await migrate(db);console.log('Migration complete');}finally{await db.close();}
