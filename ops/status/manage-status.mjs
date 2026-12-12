#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const directory=process.env.DOKAN_STATUS_DIR||'/var/lib/dokan/status';
const [command,...args]=process.argv.slice(2);
if(!['on','off'].includes(command)){
  console.error('Usage: node manage-status.mjs on|off [--title value] [--reason value] [--message value] [--eta ISO-8601]');
  process.exit(2);
}
const options={};
for(let i=0;i<args.length;i++){
  const key=args[i];
  if(!['--title','--reason','--message','--eta'].includes(key)||i+1>=args.length){
    console.error('Invalid option:',key);process.exit(2);
  }
  options[key.slice(2)]=args[++i];
}
await mkdir(directory,{recursive:true,mode:0o750});
const statePath=path.join(directory,'status.json');
let previous={};
try{previous=JSON.parse(await readFile(statePath,'utf8'))}catch{}
const now=new Date().toISOString();
let eta=null;
if(options.eta){
  const parsed=Date.parse(options.eta);
  if(!Number.isFinite(parsed)||parsed<=Date.now()){console.error('--eta must be a future ISO-8601 time');process.exit(2)}
  eta=new Date(parsed).toISOString();
}
const state={
  active:command==='on',
  title:options.title||previous.title||(command==='on'?'دکان در حال به‌روزرسانی است':'دکان فعال است'),
  reason:options.reason??previous.reason??'',
  message:options.message||previous.message||(command==='on'?'در حال آماده‌سازی و بررسی سرویس‌های دکان هستیم. لطفاً کمی بعد دوباره تلاش کنید.':'سرویس دکان فعال است.'),
  startedAt:command==='on'?(previous.active?previous.startedAt:now):null,
  eta:command==='on'?(eta??previous.eta??null):null,
  updatedAt:now
};
const writeAtomic=async(file,content,mode=0o640)=>{
  const temp=path.join(directory,'.'+path.basename(file)+'.'+process.pid+'.tmp');
  await writeFile(temp,content,{encoding:'utf8',mode});
  await rename(temp,file);
};
await writeAtomic(statePath,JSON.stringify(state,null,2)+'\n');
const marker=path.join(directory,'enabled');
if(command==='on'){
  const temp=path.join(directory,'.enabled.'+process.pid+'.tmp');
  await writeFile(temp,'maintenance\n',{encoding:'utf8',mode:0o640});
  await rename(temp,marker);
}else{
  await rm(marker,{force:true});
}
const retryFile=path.join(directory,'retry-after.conf');
const retryDate=state.eta?new Date(state.eta).toUTCString():'';
await writeAtomic(retryFile,retryDate?'add_header Retry-After "'+retryDate+'" always;\n':'# Retry-After omitted because no return time is known.\n');
try {
  execFileSync('nginx',['-t'],{stdio:'inherit'});
  execFileSync('systemctl',['reload','nginx'],{stdio:'inherit'});
} catch (error) {
  console.error('Status file updated, but Nginx configuration check/reload failed.');
  process.exitCode=1;
}
console.log(command==='on'?'Maintenance mode enabled.':'Maintenance mode disabled.');
