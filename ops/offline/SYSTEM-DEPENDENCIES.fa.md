# فهرست وابستگی‌های سیستم‌عامل و Node.js

این فهرست از workflow، اسکریپت‌های release، PostgreSQL و Nginx موردنیاز پروژه استخراج شده است. نسخهٔ نهایی باید روی image همان سرور جدید قفل و checksumها پیش از قطع اینترنت ثبت شوند.

## زمان اجرا

- Ubuntu Server 24.04 LTS یا توزیع هم‌نسخهٔ تأییدشده
- Node.js 24.x و npm همراه آن؛ نسخهٔ runtime و checksum فایل tarball را در manifest انتشار ثبت کنید
- PostgreSQL 15 یا نسخه‌ای که restore آزمایشی سازگاری آن را تأیید کند
- Nginx
- Git (برای Git bundle، بررسی commit و rollback)
- curl (برای health check)، ca-certificates، openssl
- coreutils، bash، tar/gzip، findutils، util-linux، procps، util-linux/df، systemd
- pg_dump، pg_restore، psql و pg_isready از بستهٔ client همان نسخهٔ PostgreSQL
- کاربر سیستم بدون sudo برای Runner و کاربر جداگانهٔ سرویس Dokan

## Build و بازیابی

- Git bundle کامل در `$HOME/dokan/offline/source.bundle`
- cache npm در `$HOME/dokan/offline/npm-cache`
- tarball محلی Node.js/npm و فایل checksum تأییدشده
- بسته‌های deb و وابستگی‌هایشان برای نصب آفلاین روی image دقیق مقصد
- فایل‌های Nginx، systemd، CA certificateهای لازم، و نسخهٔ قابل بازیابی `.env` در مسیر امن خارج از Git
- فضای کافی برای dump رمزگذاری‌شده، فایل‌های رسانه و حداقل یک release قبلی

## فقط برای تست

- k6 روی ماشین بارساز جداگانه یا cache بستهٔ قابل نصب آفلاین
- vmstat، df، free، docker stats (فقط اگر تست در container انجام می‌شود)
- دسترسی به PostgreSQL آزمایشی با role و داده‌های مصنوعی

نسخه‌های دقیق Node، npm، PostgreSQL و بسته‌های Ubuntu تا زمان ساخت و ثبت image واقعی سرور تعیین/اعتبارسنجی نشده‌اند. برای نصب نسخهٔ تازه از مخزن اینترنتی در زمان outage برنامه‌ریزی نکنید؛ artifact و checksum باید از قبل در backup محلی قرار گیرد.
