// Unsigned artifacts only: owner uses their separate Testnet wallet.
import {Address,beginCell,storeStateInit} from '@ton/core';
if(process.env.TON_NETWORK!=='testnet')throw Error('Explicit Testnet required');
const [ownerText,operatorText]=process.argv.slice(2);
const owner=Address.parseFriendly(ownerText),operator=Address.parseFriendly(operatorText);
if(!owner.isTestOnly||!operator.isTestOnly||owner.address.equals(operator.address))throw Error('Separate test-only friendly addresses required');
const {DreamTreasury}=await import('../build/DreamTreasury_DreamTreasury.ts');
const treasury=await DreamTreasury.fromInit(owner.address,operator.address);
console.log(JSON.stringify({network:'testnet',address:treasury.address.toString({testOnly:true}),codeHash:treasury.init.code.hash().toString('hex'),stateInit:beginCell().store(storeStateInit(treasury.init)).endCell().toBoc().toString('base64'),initiallyPaused:true},null,2));
