# Runbook غیرمخرب انتقال PostgreSQL به سرور اصلی

کد دکان از pg/PostgreSQL استفاده می‌کند و sessionها و احراز هویت برنامه نیز در همین دیتابیس هستند؛ Supabase Auth SDK در کد دیده نشد. مقدار DATABASE_URL و تنظیم DATABASE_SSL مسیر اتصال را تعیین می‌کنند. مهاجرت داده در این workspace اجرا نشده چون دسترسی به سرور، DATABASE_URL واقعی و dump موجود نبود.

## پیش‌نیازهای محیط ایزوله

- نسخهٔ PostgreSQL مقصد سازگار با نسخهٔ مبدأ باشد.
- دیتابیس خالی و role اختصاصی برنامه بسازید؛ پورت 5432 از اینترنت باز نشود.
- مسیر media خارج از releases بماند (پیش‌فرض /var/lib/dokan).
- یک dump رمزگذاری‌شده و یک نسخهٔ جداگانهٔ فایل‌های media تهیه شود.
- روی دیتابیس آزمایشی، DATABASE_URL و DATABASE_SSL را تنظیم کنید و login/store/catalog/order مصنوعی را تأیید کنید.

## Dump و restore بدون حذف مبدأ

روی میزبان امن و فقط با secretهای خارج از command history:

    pg_dump --format=custom --no-owner --no-acl \
      --host SOURCE_DB_HOST --username SOURCE_DB_USER --dbname SOURCE_DB_NAME \
      --file /secure-backup/dokan-pre-migration.dump

    pg_restore --exit-on-error --no-owner --no-acl \
      --host 127.0.0.1 --username DOKAN_LOCAL_USER --dbname DOKAN_LOCAL_DB \
      /secure-backup/dokan-pre-migration.dump

از .pgpass با مجوز 0600 یا prompt تعاملی استفاده کنید؛ رمز را در git، command line یا workflow log نگذارید. فایل backup را روی disk رمزگذاری‌شده نگه دارید.

پیش از تغییر اتصال، تعداد رکوردهای users, stores, products, product_images, orders, order_items, payment_receipts, web_sessions, customer_web_sessions و schema_migrations را بین مبدأ و مقصد مقایسه کنید. تعدادها به‌تنهایی کافی نیستند؛ login آزمایشی و سفارش با شمارهٔ آزمایشی در دیتابیس کپی‌شده را نیز بررسی کنید.

## برش نهایی و بازگشت

1. ابتدا در clone ایزوله restore و verify کنید؛ هرگز اولین restore را مستقیم روی مقصد عملیاتی آزمایش نکنید.
2. در بازهٔ انتقال، نوشتن برنامه را متوقف و backup نهایی بگیرید؛ این کار از دوشاخه‌شدن داده جلوگیری می‌کند.
3. dump نهایی را در دیتابیس محلی restore کنید، .env را با DATABASE_URL محلی و DATABASE_SSL=false تنظیم کنید، سرویس را راه‌اندازی و health/login را بررسی کنید.
4. Supabase، backupها و نسخهٔ قبلی .env را تا تأیید کامل و دورهٔ بازگشت نگه دارید. این runbook هیچ دستور drop یا حذف مبدأ ندارد.
5. rollback اتصال را فقط با توقف نوشتن و بازگرداندن DATABASE_URL قبلی انجام دهید. اگر پس از برش سفارش واقعی ساخته شده باشد، پیش از rollback باید آن داده‌ها reconcile شوند؛ تغییر سادهٔ URL، داده‌های جدید را با دیتابیس قدیمی همگام نمی‌کند.

بدون برش نهایی/توقف write، دو دیتابیس قابل نوشتن هم‌زمان نمی‌شوند. این انتقال عملیاتی باید بعداً روی مقصد واقعی با backup و runbook تأییدشده انجام شود.
