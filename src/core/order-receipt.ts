export function orderReceiptMime(bytes:Buffer):string|null {
  if(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png';
  if(bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex')))return 'image/jpeg';
  if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
  return null;
}
export function decodeOrderReceipt(value:unknown) {
  const maxBytes=5*1024*1024;
  if(typeof value==='string' && value.length<=4*Math.ceil(maxBytes/3)+32){
    const receipt=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if(receipt){
      const bytes=Buffer.from(receipt[2],'base64');
      if(bytes.length<=maxBytes && orderReceiptMime(bytes)===receipt[1])return bytes;
    }
  }
  throw new Error('رسید باید تصویر JPG، PNG یا WEBP و حداکثر ۵ مگابایت باشد.');
}
