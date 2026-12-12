# چک‌لیست سرور جدید، آفلاین، backup و تست

این دستورات برای محیط آزمایشی جدا با دادهٔ مصنوعی‌اند. از `.env` و دیتابیس عملیاتی استفاده نکنید. هیچ دستور این فایل به‌تنهایی production را تغییر نمی‌دهد.

## ۱. آماده‌سازی قبل از outage

1. روی سرور فعلی، Git bundle و npm cache ساخته‌شده توسط workflow را بررسی کنید:
   ```bash
   git bundle verify "$HOME/dokan/offline/source.bundle"
   du -sh "$HOME/dokan/offline/source.bundle" "$HOME/dokan/offline/npm-cache"
   ```
2. از نسخهٔ دقیق Node/npm و بسته‌های OS فهرست [SYSTEM-DEPENDENCIES.fa.md](SYSTEM-DEPENDENCIES.fa.md) تهیه کنید؛ debها، Node tarball و checksum را روی دو رسانهٔ محلی جدا نگه دارید.
3. PostgreSQL محلی را فقط روی loopback bind کنید. secretها را در GitHub، command history یا log قرار ندهید. برای pg tools از `~/.pgpass` با `chmod 600 ~/.pgpass` استفاده کنید.
4. روی سرور آزمایشی، مسیرهای دائمی را از Release جدا کنید:
   ```bash
   sudo install -d -o dokan -g dokan -m 0750 /var/lib/dokan/product-images /var/lib/dokan/store-media
   sudo install -d -o dokan -g dokan -m 0750 /home/dokan-runner/dokan/releases
   ```
5. build آفلاین بدون فعال‌سازی:
   ```bash
   bash ops/offline/build-release.sh
   ```
6. صفحهٔ تعمیرات: ابتدا روی VM، دستورهای نصب و includeهای Nginx از [status runbook](../status/README.fa.md) را اجرا و `nginx -t` کنید؛ Nginx/vhost مقصد در این PR تنظیم نشده‌اند.

## ۲. Backup و restore محلی آزمایشی

در shell امن، PGHOST را loopback و PGDATABASE را روی DB منبع آزمایشی تنظیم کنید؛ credential از `.pgpass` بیاید:

```bash
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=dokan_backup PGDATABASE=dokan_test
export BACKUP_DIR=/mnt/backup/dokan
export MEDIA_ROOT=/var/lib/dokan
bash ops/offline/backup-local.sh
```

برای بازیابی، اول یک DB کاملاً خالی و یک media directory تازه بسازید؛ سپس:

```bash
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=dokan_restore PGDATABASE=dokan_restore_test
export RESTORE_CONFIRM=EMPTY_LOCAL_DATABASE
export BACKUP_PATH=/mnt/backup/dokan/dokan-YYYYMMDDTHHMMSSZ
export RESTORE_MEDIA_ROOT=/var/tmp/dokan-media-restore
bash ops/offline/restore-local.sh
```

Restore روی DB دارای جدول یا media directory غیرخالی را رد می‌کند؛ فایل backup و DB مبدأ را تغییر نمی‌دهد. این اسکریپت‌ها نیازمند تست روی VM هستند و در این workspace اجرا نشده‌اند.

## ۳. EXPLAIN و تست فشار

روی clone محلی با دادهٔ مصنوعی و نام دیتابیس شامل `test`:

```bash
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=dokan_test PGDATABASE=dokan_loadtest
bash ops/offline/explain-catalog.sh
```

برای تست k6، فرمان‌ها و guardها در [perf/README.fa.md](../../perf/README.fa.md) هستند. اجرا باید روی VM محدودشده انجام شود. برای پله‌های ۱۰، ۲۵، ۵۰، ۱۰۰، ۲۵۰ و ۵۰۰ VU، خروجی JSON، P50/P95/P99، RPS، خطاها، CPU/RAM، دیسک و آمار PostgreSQL را ذخیره کنید. توقف در آستانه‌های script از قبل تنظیم شده است.

## ۴. تست بازیابی

روی VM یک release را عمداً ناقص بسازید و `activate-release.sh` را اجرا کنید؛ سپس سلامت release قبلی و symlink `current` را بررسی کنید. systemd و Nginx واقعی را با `systemctl status dokan nginx postgresql`، `curl -i http://127.0.0.1:3000/api/health` و `sudo nginx -t` بررسی کنید. اجرای این دستورات روی production نیازمند پنجره و تأیید جداگانه است.

## ۵. مواردی که فقط روی سرور واقعی بسته می‌شوند

- دسترسی/بکاپ/restore آزمایشی از DB مبدأ و PostgreSQL محلی؛ شمارش رکوردها و smoke test login/store/order
- نسخه و checksum Node/OS packages و اجرای یک boot بدون WAN
- Nginx vhost، TLS و تمدید گواهی، DNS، صفحهٔ backup/error سمت Arvan CDN
- S3 adapter/آزمون round-trip؛ فعلاً ذخیره‌سازی محلی است و S3 تنظیم/خریداری نشده
- اجرای matrix منابع و تعیین ظرفیت پایدار واقعی؛ هیچ RPS یا مشخصات سخت‌افزاری از پیش فرض نشده است
