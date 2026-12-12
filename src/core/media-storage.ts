import { createReadStream, type ReadStream } from 'node:fs';
import { copyFile, mkdir, rename, unlink } from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { mediaDirectory } from './media-directory.js';

export type MediaKind='product-images'|'store-media';

/** Common object operations used by local storage today and an S3 adapter later. */
export interface MediaStorageAdapter {
  readonly backend:'local'|'s3';
  readonly publicPrefix:string;
  readonly root?:string;
  createKey(mime:string):string;
  pathFor(key:string):string;
  publicUrl(key:string):string;
  putFile(key:string,sourcePath:string):Promise<void>;
  openRead(key:string):ReadStream;
  remove(key:string):Promise<void>;
}

const extensionForMime=(mime:string)=>mime==='image/png'?'.png':mime==='image/webp'?'.webp':'.jpg';

export function createLocalMediaStorage(kind:MediaKind,publicPrefix:string):MediaStorageAdapter{
  const root=mediaDirectory(kind);
  const normalizedPrefix='/'+publicPrefix.split('/').filter(Boolean).join('/');
  const pathFor=(key:string)=>{
    const safe=path.basename(String(key||''));
    if(!safe||safe==='.'||safe==='..'||safe!==key||safe.includes('\0'))throw new Error('INVALID_MEDIA_KEY');
    const resolved=path.resolve(root,safe);
    if(!resolved.startsWith(path.resolve(root)+path.sep))throw new Error('INVALID_MEDIA_KEY');
    return resolved;
  };
  return {
    backend:'local',root,publicPrefix:normalizedPrefix,
    createKey:(mime)=>crypto.randomUUID()+extensionForMime(mime),
    pathFor,
    publicUrl:(key)=>normalizedPrefix+'/'+encodeURIComponent(path.basename(pathFor(key))),
    async putFile(key,sourcePath){
      const target=pathFor(key);
      await mkdir(root,{recursive:true});
      const temporary=target+'.'+crypto.randomUUID()+'.tmp';
      try{
        await rename(sourcePath,temporary).catch(async error=>{
          if((error as NodeJS.ErrnoException).code!=='EXDEV')throw error;
          await copyFile(sourcePath,temporary);
        });
        await rename(temporary,target);
      }catch(error){await unlink(temporary).catch(()=>{});throw error}
    },
    openRead:(key)=>createReadStream(pathFor(key)),
    async remove(key){await unlink(pathFor(key))}
  };
}
