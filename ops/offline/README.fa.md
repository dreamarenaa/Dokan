# بازیابی و build بدون GitHub یا npm

Workflow انتشار هنوز برای توسعه و آزمایش حفظ شده است. در هر انتشار موفق روی main، روی runner یک Git bundle دارای تاریخچهٔ کامل در HOME/dokan/offline/source.bundle و cache اختصاصی بسته‌های npm در HOME/dokan/offline/npm-cache ذخیره می‌شود. هیچ credential از GitHub یا .env در bundle قرار نمی‌گیرد. Releaseهای قبلی همچنان شامل dist و node_modules هستند، پس restart/rollback به نصب اینترنتی نیاز ندارد.

## Build آفلاین

روی همان سروری که bundle، cache و نسخهٔ Node/npm آماده دارد:

    bash ops/offline/build-release.sh

این کار سورس main و تاریخچه را از bundle می‌خواند، npm ci را با --offline اجرا می‌کند، lint/build می‌گیرد و release جدید را زیر releases با SHA کامل می‌سازد. شاخه فعال را تغییر نمی‌دهد. اگر package جدیدی در cache نباشد، build متوقف می‌شود و release فعال دست‌نخورده می‌ماند.

## فعال‌سازی اتمیک و rollback

پس از بررسی دستی release ساخته‌شده:

    bash ops/offline/activate-release.sh /home/dokan-runner/dokan/releases/COMMIT_SHA

اسکریپت فقط symlink current را اتمیک عوض می‌کند، سرویس را restart می‌کند و health check دیتابیس‌دار را می‌سنجد. در شکست، symlink را به نسخهٔ قبلی برمی‌گرداند و آن را restart می‌کند. هیچ Release یا دادهٔ دائمی پاک نمی‌شود. دسترسی systemd باید طبق sudoers محدود سرور موجود باشد.

## محدودیت آماده‌سازی

این اسکریپت‌ها در این workspace روی سرور اجرا نشدند. به Node/npm/Git از پیش نصب‌شده و سازگار، PostgreSQL موجود و دسترسی محلی systemd نیاز دارند. برای بازیابی یک OS کاملاً خالی و بدون اینترنت، binaryهای Node/npm، بسته‌های OS و پیکربندی Nginx/cert باید جداگانه در backup محلی ذخیره شوند؛ در حال حاضر artifact تأییدشده‌ای از آن‌ها در ریپو یا سرور در دسترس نبود. قبل از خاموش کردن GitHub، یک dry-run کامل روی VM ایزوله لازم است.
