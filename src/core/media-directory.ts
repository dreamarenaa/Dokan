import { accessSync, constants, existsSync } from 'node:fs';
import path from 'node:path';

function canWriteDirectory(directory: string) {
  let candidate = directory;
  while (!existsSync(candidate)) {
    const parent = path.dirname(candidate);
    if (parent === candidate) return false;
    candidate = parent;
  }
  try {
    accessSync(candidate, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function mediaDirectory(kind: 'product-images' | 'store-media') {
  const configured = kind === 'product-images'
    ? process.env.PRODUCT_IMAGE_DIR
    : process.env.STORE_MEDIA_DIR;
  if (configured && canWriteDirectory(configured)) return configured;

  const current = `/var/lib/dokan/${kind}`;
  const previous = `/var/lib/bazzar/${kind}`;
  const local = path.join(process.cwd(), 'var', kind);
  const existing = [current, previous].find(directory =>
    existsSync(directory) && canWriteDirectory(directory)
  );

  if (existing) return existing;
  return !existsSync(current) && canWriteDirectory(path.dirname(current)) ? current : local;
}
