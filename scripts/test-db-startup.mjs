import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
const code = stripTypeScriptTypes(server.slice(server.indexOf('let shuttingDown = false;'),
  server.indexOf('// Only the database is required')));
async function simulate(errors, stop = false) {
  const timers = [], delays = [];
  let attempts = 0, starts = 0;
  const state = vm.createContext({
    databaseReady:false, console:{error(){},warn(){}},
    runMigrations:async()=>{const code=errors[attempts++];if(code) throw {code}},
    initBots:async()=>{starts++}, syncCustomBotRuntimes:async()=>{},
    setInterval:()=>({unref(){}}),
    setTimeout:(task,delay)=>{timers.push(task);delays.push(delay)}
  });
  vm.runInContext(code,state);
  await state.bootstrapRuntime();
  vm.runInContext('httpListening=true; if(databaseReady) startOptionalBots()',state);
  if(stop) vm.runInContext('shuttingDown=true',state);
  while(timers.length){
    assert.equal(state.databaseReady,false);
    assert.ok(attempts<16);
    timers.shift()();
    await new Promise(resolve=>setImmediate(resolve));
  }
  return [state.databaseReady,attempts,starts,delays];
}
assert.deepEqual(await simulate([]),[true,1,1,[]]);
assert.deepEqual(await simulate(['57P03','ECONNREFUSED','57P01']),[true,4,1,[1000,2000,4000]]);
assert.deepEqual(await simulate(Array(6).fill('57P03')),[true,7,1,[1000,2000,4000,8000,15000,15000]]);
assert.deepEqual(await simulate(['42P01']),[false,1,0,[]]);
assert.deepEqual(await simulate(['28P01']),[false,1,0,[]]);
assert.deepEqual(await simulate(['57P03'],true),[false,1,0,[1000]]);
console.log('6 database startup scenarios passed');
