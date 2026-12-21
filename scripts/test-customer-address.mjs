import assert from 'node:assert/strict';
import {splitCustomerAddress,formatCustomerAddress} from '../src/core/customer-address.ts';

const dirty='205 E Benson Blvd Anchorage, Alaska(AK)، پلاک 8، واحد 5، پلاک 8، واحد 5، پلاک 8، واحد 1، پلاک ۸، واحد ۵، پلاک 8، واحد 5';
const parts=splitCustomerAddress(dirty);
assert.deepEqual(parts,{address:'205 E Benson Blvd Anchorage, Alaska(AK)',buildingNumber:'8',unit:'5'});
const formatted=formatCustomerAddress(parts);
assert.equal(formatted,'205 E Benson Blvd Anchorage, Alaska(AK)، پلاک 8، واحد 5');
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
