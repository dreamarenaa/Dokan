/** One-time storefront demo seed. Run from the Chooneh project root. Node 20+. */
import 'dotenv/config';
import pg from 'pg';
import { randomUUID } from 'node:crypto';

const storeId = Number(process.argv[2]);
if (!Number.isSafeInteger(storeId) || storeId < 1 || process.argv[3] !== '--confirm-demo') {
  console.error('Usage: node chooneh_demo_products.mjs STORE_ID --confirm-demo');
  process.exit(1);
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing');
const products = [
  { name:'[تست ویترین] پیراهن تابستانی', tag:'آزمایشی', price:780000, stock:8, width:720, height:960, seed:'chooneh-shirt-01', description:'محصول آزمایشی برای بررسی کارت با تصویر عمودی.' },
  { name:'[تست ویترین] کفش روزمره', tag:'آزمایشی', price:1250000, stock:5, width:850, height:850, seed:'chooneh-shoes-02', description:'محصول آزمایشی برای بررسی کارت با تصویر مربعی.' },
  { name:'[تست ویترین] کیف دستی', tag:'آزمایشی', price:990000, stock:0, width:960, height:720, seed:'chooneh-bag-03', description:'محصول ناموجود آزمایشی با تصویر افقی.' },
  { name:'[تست ویترین] عطر', tag:'آزمایشی', price:1650000, stock:0, width:700, height:1050, seed:'chooneh-perfume-04', description:'محصول ناموجود آزمایشی با تصویر عمودی بلند.' },
];
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL.includes('localhost')?false:{rejectUnauthorized:false}});
const client = await pool.connect();
try {
  const store = await client.query('SELECT id FROM stores WHERE id=$1',[storeId]);
  if (!store.rowCount) throw new Error('Store not found; no changes made.');
  const exists = await client.query("SELECT count(*)::int AS n FROM products WHERE store_id=$1 AND name LIKE '[تست ویترین]%'",[storeId]);
  if (exists.rows[0].n) throw new Error('Demo products already exist in this store. Remove them first; no changes made.');
  // Download before opening the transaction; all four images are required.
  const images = [];
  for (const p of products) {
    const url = `https://picsum.photos/seed/${p.seed}/${p.width}/${p.height}.jpg`;
    const res = await fetch(url, {signal:AbortSignal.timeout(20000)});
    if (!res.ok) throw new Error(`Image download failed: ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length < 2000 || !res.headers.get('content-type')?.includes('image/')) throw new Error('Unexpected image response');
    images.push(bytes);
  }
  await client.query('BEGIN');
  for (let i=0;i<products.length;i++) {
    const p=products[i];
    const result=await client.query(`INSERT INTO products (store_id,public_id,name,tag,purchase_price,sale_price,description,stock,shipping_mode,is_active)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ALL_ACTIVE',true) RETURNING id`,
      [storeId,randomUUID(),p.name,p.tag,p.price,p.price,p.description,p.stock]);
    await client.query(`INSERT INTO product_images (product_id,telegram_file_id,telegram_file_unique_id,sort_order,image_data,mime)
      VALUES ($1,$2,$3,0,$4,'image/jpeg')`,[result.rows[0].id,`demo-${randomUUID()}`,`demo-${randomUUID()}`,images[i]]);
    console.log(`${p.name}: id=${result.rows[0].id}, stock=${p.stock}, ${p.width}x${p.height}`);
  }
  await client.query('COMMIT');
  console.log('Done. Four demo products inserted.');
} catch(err) {
  await client.query('ROLLBACK').catch(()=>{});
  console.error('No partial insert:',err.message);
  process.exitCode=1;
} finally {client.release();await pool.end();}
