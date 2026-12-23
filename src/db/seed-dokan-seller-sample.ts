import type { PoolClient } from 'pg';
import { DOKAN_SAMPLE_ORDER_ID } from '../core/dokan-seller-sample.ts';

// Called inside the migration transaction. Only the already-existing showcase store
// is eligible. No login account, stock movement, payment, notification or SMS is created.
export async function seedDokanSellerSample(client: Pick<PoolClient, 'query'>) {
  const store = (await client.query('SELECT id FROM stores WHERE slug=$1 FOR UPDATE', ['dokan'])).rows[0];
  if (!store) return false;
  const existing = await client.query('SELECT id FROM orders WHERE public_id=$1', [DOKAN_SAMPLE_ORDER_ID]);
  if (existing.rowCount) return false;

  const name = 'مشتری آزمایشی دکان';
  const mobile = '00000000000'; // Deliberately not a routable phone number.
  const user = (await client.query(
    'INSERT INTO users(telegram_id,first_name) VALUES($1,$2) RETURNING id',
    ['dokan-seller-sample-v1:'+store.id, name]
  )).rows[0];
  await client.query(`INSERT INTO customer_profiles(user_id,full_name,mobile,birthday)
    VALUES($1,$2,$3,DATE '1995-03-21')`, [user.id,name,mobile]);
  const order = (await client.query(`INSERT INTO orders(public_id,store_id,user_id,status,payment_method,payment_status,
    subtotal,total,recipient_name,recipient_mobile,province,city,postal_address,shipping_method_name,customer_note,internal_note)
    VALUES($1,$2,$3,'PLACED','CARD','PENDING',0,0,$4,$5,'تهران','تهران','نشانی فرضی؛ فقط برای نمایش',
    'ارسال آزمایشی','این سفارش فقط برای نمایش است.','سفارش نمونه؛ پرداخت و ارسال واقعی ندارد.') RETURNING id`,
    [DOKAN_SAMPLE_ORDER_ID,store.id,user.id,name,mobile])).rows[0];
  await client.query(`INSERT INTO order_items(order_id,product_name,sale_price,quantity,line_total)
    VALUES($1,'محصول آزمایشی',0,1,0)`, [order.id]);
  await client.query(`INSERT INTO order_activity_events(order_id,store_id,event_type,actor_type)
    VALUES($1,$2,'CREATED','SYSTEM')`, [order.id,store.id]);
  return true;
}
