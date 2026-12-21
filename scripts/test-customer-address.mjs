import assert from 'node:assert/strict';
import {splitCustomerAddress,formatCustomerAddress,withAddressSchemaFallback} from '../src/core/customer-address.ts';

const dirty='Example Street, Sample City، پلاک 8، واحد 5، پلاک 8، واحد 5، پلاک 8، واحد 1، پلاک ۸، واحد ۵، پلاک 8، واحد 5';
const parts=splitCustomerAddress(dirty);
assert.deepEqual(parts,{address:'Example Street, Sample City',buildingNumber:'8',unit:'5'});
const formatted=formatCustomerAddress(parts);
assert.equal(formatted,'Example Street, Sample City، پلاک 8، واحد 5');
assert.deepEqual(splitCustomerAddress(formatted),parts);
assert.equal(formatCustomerAddress({...parts,address:dirty}),formatted);
assert.deepEqual(splitCustomerAddress('خیابان بهار، پلاک ۱۲، واحد ٣'),{address:'خیابان بهار',buildingNumber:'12',unit:'3'});
assert.deepEqual(splitCustomerAddress('خیابان بهار، پلاک ۱۲، واحد ٣','۹','۷'),{address:'خیابان بهار',buildingNumber:'9',unit:'7'});
assert.deepEqual(splitCustomerAddress('خیابان بهار، پلاک ۱۲، واحد ٣','',''),{address:'خیابان بهار',buildingNumber:'',unit:''});
assert.deepEqual(splitCustomerAddress('خیابان بهار، پلاک ۱۲، کوچه دوم'),{address:'خیابان بهار، پلاک ۱۲، کوچه دوم',buildingNumber:'',unit:''});
assert.deepEqual(splitCustomerAddress('خیابان بهار، واحد ۵'),{address:'خیابان بهار',buildingNumber:'',unit:'5'});
const fresh={address:'خیابان بهار',buildingNumber:'001',unit:'2'};
assert.deepEqual(splitCustomerAddress(formatCustomerAddress(fresh)),fresh);
console.log('Customer address normalization and round-trip tests passed.');

let fallbackCalls=0;
const fallback=()=>{fallbackCalls++;return Promise.resolve('legacy saved')};
assert.equal(await withAddressSchemaFallback(()=>Promise.resolve('structured saved'),fallback),'structured saved');
assert.equal(fallbackCalls,0);
assert.equal(await withAddressSchemaFallback(()=>Promise.reject(Object.assign(new Error('missing column'),{code:'42703'})),fallback),'legacy saved');
assert.equal(fallbackCalls,1);
await assert.rejects(withAddressSchemaFallback(()=>Promise.reject(Object.assign(new Error('database unavailable'),{code:'08006'})),fallback),/database unavailable/);
assert.equal(fallbackCalls,1);
console.log('Schema compatibility tests passed.');
