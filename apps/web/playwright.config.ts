import {defineConfig} from "@playwright/test";
export default defineConfig({testDir:"./e2e",workers:1,timeout:45000,use:{baseURL:process.env.E2E_URL||"http://127.0.0.1:3000",headless:true,launchOptions:{executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}},reporter:"list"});
