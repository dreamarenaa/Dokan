# صفحهٔ مستقل وضعیت و تعمیرات

صفحهٔ این پوشه Static است. هنگام نمایش به Node، PostgreSQL، React، CDN، GitHub یا سرویس خارجی مراجعه نمی‌کند؛ فقط فایل محلی status.json و منابع محلی می‌خواند. manager روی SSH و به‌صورت root اجرا می‌شود و تنظیمات را با rename اتمیک در /var/lib/dokan/status نگه می‌دارد.

## نصب یک‌باره روی سرور Nginx

از checkout محلی پروژه، پس از بررسی مسیرها:

    sudo bash ops/status/install-status-page.sh

نصب‌کننده فایل‌ها را در /var/lib/dokan/status و دو snippet را در /etc/nginx/snippets می‌گذارد؛ پیکربندی فعال Nginx را تغییر نمی‌دهد و reload هم نمی‌کند. در server block فعلی HTTPS این را اضافه کنید:

    include /etc/nginx/snippets/dokan-maintenance.conf;

در location فعلی‌ای که به Node proxy می‌کند، این را اضافه کنید:

    include /etc/nginx/snippets/dokan-maintenance-gate.conf;

فقط یک location مربوط به proxy در vhost نگه دارید. سپس sudo nginx -t و بعد از موفقیت reload کنید. صحت مسیر cert، دامنه و proxy باید روی vhost واقعی بررسی شود؛ این repo در حال حاضر تنظیمات Nginx محیط مقصد را ندارد.

## مدیریت دستی

فایل status مستقل از دیتابیس است. دستورها باید روی همان سرور و با root اجرا شوند:

    sudo node /var/lib/dokan/status/manage-status.mjs on \
      --title 'دکان در حال به‌روزرسانی است' \
      --reason 'در حال آماده‌سازی نسخهٔ جدید هستیم.' \
      --message 'اطلاعات شما محفوظ است؛ لطفاً کمی بعد دوباره تلاش کنید.' \
      --eta '2026-12-12T16:30:00+03:30'

برای نامشخص بودن زمان بازگشت، گزینهٔ eta را حذف کنید؛ Retry-After هم در آن حالت ارسال نمی‌شود. پس از پایان کار:

    sudo node /var/lib/dokan/status/manage-status.mjs off

حالت دستی با marker محلی فعال می‌شود. برای 502/503/504 هم Nginx همان صفحه را با status 503 و Cache-Control no-store می‌دهد. خطای اتصال/دسترس‌پذیری دیتابیس در برنامه به 503 تبدیل می‌شود و /api/health با SELECT 1 آمادگی دیتابیس را می‌سنجد. پس از برگشت سرویس، پاسخ‌ها عادی می‌شوند؛ marker تعمیرات دستی تا اجرای دستور off باقی می‌ماند.

این صفحه نمی‌تواند خرابی خود Nginx، سرور خاموش یا خرابی TLS/DNS را از همان سرور پوشش دهد. برای این حالت باید یک صفحهٔ Static مستقل را در قابلیت backup/error page ابر آروان بارگذاری و از پنل آن تنظیم کرد. دسترسی پنل ابر آروان در این محیط وجود نداشت، بنابراین آن بخش فعال نشده است.

## Offline و امنیت داده

Service Worker فعلی APIها را در Cache Storage ذخیره نمی‌کند، اما نسخهٔ آفلاین آن فقط HTML ریشه، لوگو و manifest را نگه می‌دارد و ممکن است JavaScript build را نداشته باشد. نسخهٔ بعدی باید فقط صفحهٔ Static بدون اطلاعات حساب را cache کند و /api، سفارش، پرداخت، حساب و رسید را همیشه از cache خارج نگه دارد. آن تغییر در این مرحله نیازمند مرور/آزمون مرورگری است تا session موجود و مسیر logout صدمه نبیند.
