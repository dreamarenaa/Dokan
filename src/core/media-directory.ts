import { existsSync } from 'node:fs';

export function mediaDirectory(kind: 'product-images' | 'store-media') {
  const configured = kind === 'product-images'
    ? process.env.PRODUCT_IMAGE_DIR
    : process.env.STORE_MEDIA_DIR;
  if (configured) return configured;
  const current = `/var/lib/dokan/${kind}`;
  const previous = `/var/lib/bazzar/${kind}`;
  return !existsSync(current) && existsSync(previous) ? previous : current;
}
