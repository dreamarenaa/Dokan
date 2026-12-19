import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';

const root=await mkdtemp(path.join(os.tmpdir(),'dokan-media-test-'));
process.env.PRODUCT_IMAGE_DIR=root;
try{
  const {createLocalMediaStorage}=await import('../src/core/media-storage.ts');
  const storage=createLocalMediaStorage('product-images','/media/products');
  const key=storage.createKey('image/jpeg');
  const source=path.join(root,crypto.randomUUID()+'.upload');
  const payload=Buffer.from('local media adapter round-trip');
  await writeFile(source,payload);
  await storage.putFile(key,source);
  assert.deepEqual(await readFile(storage.pathFor(key)),payload);
  assert.equal(storage.publicUrl(key),'/media/products/'+encodeURIComponent(key));
  assert.throws(()=>storage.pathFor('../outside.jpg'),/INVALID_MEDIA_KEY/);
  await storage.remove(key);
  await assert.rejects(readFile(storage.pathFor(key)));
}finally{
  await rm(root,{recursive:true,force:true});
}
console.log('Local media storage checks passed.');
