import {readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
if(readdirSync(".").some(name=>name.startsWith(".env")&&name!==".env.example"))
 throw Error("Use a checkout without .env files.");
const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!/(KEY|SECRET|TOKEN|PASSWORD|SUPABASE|PAYMENT|ECPAY|RESEND|MUX|GROQ|OPENAI|^NEXT_PUBLIC_)/i.test(name)));
const tools=env.RAPID_TOOLS_PREVIEW==="1";
Object.assign(env,{
 RAPID_SIMPLE_PREVIEW:"1", RAPID_ENV:"local", NEXT_PUBLIC_SUPABASE_URL:tools?(process.env.RAPID_QA_SLOT==="2"?"http://127.0.0.1:54999":"http://127.0.0.1:54998"):"http://127.0.0.1:54992",
 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"local-test", SUPABASE_SECRET_KEY:"local-service",
 NEXT_PUBLIC_SITE_URL:tools?(process.env.RAPID_QA_SLOT==="2"?"http://127.0.0.1:34999":"http://127.0.0.1:34998"):"http://127.0.0.1:34992", STUDY_REMINDERS:"disabled",
 COURSE_CHECKOUT_MODE:"disabled", NEXT_TELEMETRY_DISABLED:"1"
});
function run(args){
 const result=spawnSync(process.execPath,args,{stdio:"inherit",env,windowsHide:true});
 if(result.status!==0) process.exit(result.status??1);
}
run(["node_modules/next/dist/bin/next","build","--turbopack"]);
run(["--import","tsx","tests/local-browser.ts",process.argv.includes("--verify")?"--verify":"--preview"]);
