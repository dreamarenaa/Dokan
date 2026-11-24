/** Inserts one test-only floral dress with ten local example images. Node 20+. */
import 'dotenv/config';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const storeId=Number(process.argv[2]);
if(!Number.isSafeInteger(storeId)||storeId<1||process.argv[3]!=='--confirm-demo'){
 console.error('Usage: npm run demo:floral -- STORE_ID --confirm-demo');process.exit(1);
}
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is missing');
const images=await Promise.all(Array.from({length:10},(_,i)=>readFile(new URL(`./demo-assets/floral-dress/${String(i+1).padStart(2,'0')}.jpg`,import.meta.url))));
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL.includes('localhost')?false:{rejectUnauthorized:false}});
const client=await pool.connect();let started=false;
try{
 const store=await client.query('SELECT id FROM stores WHERE id=$1',[storeId]);if(!store.rowCount)throw new Error('Store not found');
 const name='[تست گالری] پیراهن گل‌گلی قرمز';
 const exists=await client.query('SELECT id FROM products WHERE store_id=$1 AND name=$2',[storeId,name]);if(exists.rowCount)throw new Error('Test product already exists; no changes made');
 await client.query('BEGIN');started=true;
 const result=await client.query(`INSERT INTO products(store_id,public_id,name,tag,purchase_price,sale_price,description,stock,shipping_mode,is_active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'ALL_ACTIVE',true) RETURNING id`,[storeId,randomUUID(),name,'آزمایشی',150000,250000,'محصول آزمایشی با ۱۰ نمای مختلف از یک پیراهن گل‌گلی؛ تصاویر از ماکاپ طراحی استخراج شده‌اند.',10]);
 for(let i=0;i<images.length;i++)await client.query(`INSERT INTO product_images(product_id,telegram_file_id,telegram_file_unique_id,sort_order,image_data,mime) VALUES($1,$2,$3,$4,$5,'image/jpeg')`,[result.rows[0].id,`floral-demo-${randomUUID()}`,`floral-demo-${randomUUID()}`,i,images[i]]);
 await client.query('COMMIT');started=false;console.log(`Created test product ${result.rows[0].id} with 10 images.`);
}catch(err){if(started)await client.query('ROLLBACK');console.error(err.message);process.exitCode=1}finally{client.release();await pool.end()}
