export function normalizeShippingPostalCode(value:unknown){
  return String(value??'').trim().replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632));
}
export function validShippingPostalCode(value:unknown,required:boolean){
  const code=normalizeShippingPostalCode(value);
  return (!required&&!code)||/^\d{10}$/.test(code);
}
