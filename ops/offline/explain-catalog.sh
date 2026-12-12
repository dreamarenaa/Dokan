#!/usr/bin/env bash
set -euo pipefail

case "${PGHOST:-}" in
  127.0.0.1|localhost|::1) ;;
  *) echo "Refusing EXPLAIN ANALYZE: set PGHOST to the isolated local test database." >&2; exit 2 ;;
esac
: "${PGDATABASE:?Set PGDATABASE to a synthetic test database}"
case "$PGDATABASE" in
  *test*|*load*) ;;
  *) echo "Refusing EXPLAIN ANALYZE: test database name must contain test or load." >&2; exit 2 ;;
esac

psql -X -v ON_ERROR_STOP=1 <<'SQL'
EXPLAIN (ANALYZE, BUFFERS, VERBOSE)
WITH page AS MATERIALIZED (
  SELECT p.id,p.created_at
  FROM products p
  WHERE p.status='PUBLISHED' AND p.is_active=true
  ORDER BY p.created_at DESC,p.id DESC
  LIMIT 37 OFFSET 0
)
SELECT p.id,p.public_id,p.name,p.description,p.tag,p.sale_price,p.created_at,
  s.name AS store_name,s.slug AS store_slug,
  COALESCE(img.image_count,0)::int AS image_count,img.main_image_watermark_enabled,
  CASE WHEN COALESCE(v.unlimited_stock,false) THEN 1000000000
       ELSE COALESCE(v.active_stock,p.stock)::int END AS stock,
  v.min_sale_price,v.max_sale_price,r.avg_rating,r.review_count,sales.sold_count
FROM page pg JOIN products p ON p.id=pg.id JOIN stores s ON s.id=p.store_id
LEFT JOIN LATERAL (
  SELECT COUNT(*) FILTER(WHERE pi.storage_path IS NOT NULL OR pi.image_data IS NOT NULL)::int AS image_count,
    (SELECT i.watermark_enabled FROM product_images i WHERE i.product_id=p.id ORDER BY i.sort_order,i.id LIMIT 1) AS main_image_watermark_enabled
  FROM product_images pi WHERE pi.product_id=p.id
) img ON true
LEFT JOIN LATERAL (
  SELECT BOOL_OR(COALESCE(pv.unlimited_stock,false)) AS unlimited_stock,
    SUM(pv.stock) FILTER(WHERE pv.is_active) AS active_stock,
    MIN(pv.sale_price) AS min_sale_price,MAX(pv.sale_price) AS max_sale_price
  FROM product_variants pv WHERE pv.product_id=p.id
) v ON true
LEFT JOIN LATERAL (
  SELECT ROUND(AVG(pr.rating)::numeric,1)::float AS avg_rating,COUNT(*)::int AS review_count
  FROM product_reviews pr WHERE pr.product_id=p.id AND pr.is_visible=true
) r ON true
LEFT JOIN LATERAL (
  SELECT COALESCE(SUM(oi.quantity),0)::int AS sold_count
  FROM order_items oi JOIN orders o ON o.id=oi.order_id
  WHERE oi.product_id=p.id AND o.status<>'CANCELLED'
) sales ON true
ORDER BY p.created_at DESC,p.id DESC;
SQL
