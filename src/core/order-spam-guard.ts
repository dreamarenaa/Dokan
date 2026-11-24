/** Server-side card-transfer order abuse guard. Must run inside the order transaction. */
export async function assertOrderSubmissionAllowed(client: {query:(sql:string, params?:unknown[])=>Promise<{rows:any[]}>}, userId:number, storeId:number, paymentMethod:string):Promise<void> {
  if (paymentMethod !== 'CARD') return;
  // Serialize competing checkouts by the same customer/store across workers.
  await client.query('SELECT pg_advisory_xact_lock($1::integer,$2::integer)', [userId, storeId]);
  const result = await client.query(`
    SELECT
      COUNT(*) FILTER (WHERE status NOT IN ('CANCELLED','REJECTED')
        AND payment_status IN ('PENDING','RECEIPT_SUBMITTED'))::int AS pending,
      COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')::int AS recent
    FROM orders WHERE user_id=$1 AND store_id=$2 AND payment_method='CARD'
  `,[userId,storeId]);
  const pending=Number(result.rows[0]?.pending||0);
  const recent=Number(result.rows[0]?.recent||0);
  if(pending>=10) throw new Error('CARD_RECEIPT_PENDING_LIMIT');
  if(recent>=15) throw new Error('CARD_ORDER_RATE_LIMIT');
}
