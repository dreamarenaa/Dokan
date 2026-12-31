export const NANO=1_000_000_000n;
export const WITHDRAWAL_FEE=100_000_000n;
export const MAX_WITHDRAWAL=1200n*NANO;
export function parseGram(s:string):bigint {
 if(typeof s!=='string'||! /^(0|[1-9]\d{0,9})(\.\d{1,9})?$/.test(s))throw Error('Invalid GRAM amount');
 const [whole,fraction='']=s.split('.');
 return BigInt(whole)*NANO+BigInt(fraction.padEnd(9,'0'));
}
export function tournamentTerms(base:bigint,hasReferrer:boolean) {
 if(![NANO,5n*NANO,10n*NANO].includes(base))throw Error('Unsupported tournament tier');
 const fee=base/5n,referral=hasReferrer?base/10n:0n;
 return {paid:base+fee,prize:base,referral,platform:fee-referral,refund:base+fee};
}
