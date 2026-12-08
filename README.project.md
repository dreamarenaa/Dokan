# Dokan / دکان — Social Commerce Platform

نسخه Bot-first فروش: مدیریت فروشنده روی وب، فروش داخل Telegram/Bale، PostgreSQL مشترک و Multi-tenant.

## قابلیت‌های v1

- PostgreSQL migrations 001–011
- Seller Web RTL: محصولات، تصاویر، Optionها و Sellable Pathهای واقعی، سفارش‌ها، ارسال، پرداخت و اتصال Bot
- مبالغ در UI و DB تجاری: تومان
- نوپا: حداکثر ۱۰ محصول Published؛ Draft آزاد
- رشد: بدون سقف محصول در Backend
- Telegram عمومی موجود پروژه با Cart/Address/Shipping/Card-to-card/COD/Receipt/Orders
- Bot اختصاصی فروشگاه با Token برای Telegram و Bale روی Runtime مشترک
- Bot token validation + AES-256-GCM encryption at rest
- Variant-aware cart/order/stock با transaction و snapshot سفارش
- رسید کارت‌به‌کارت قابل مشاهده و تأیید/رد در Seller Web
- Minimal Admin UI در `/admin`
- Admin API برای dashboard/store/subscription

## اجرای محلی

```bash
cp .env.example .env
# مقادیر .env را پر کنید

docker compose up -d
npm install
npm run dev
```

پنل فروشنده: `http://localhost:3000/`

پنل ادمین: `http://localhost:3000/admin`

## متغیرهای ضروری

- `DATABASE_URL`
- `TELEGRAM_BOT_TOKEN` — ربات فروشنده/ورود Seller Web
- `TELEGRAM_ORDER_BOT_TOKEN` — ربات عمومی فروش
- `TELEGRAM_BOT_USERNAME`
- `TELEGRAM_ORDER_BOT_USERNAME`
- `APP_ENCRYPTION_KEY` — secret طولانی و تصادفی؛ در Production اجباری
- `ADMIN_API_KEY` — کلید ورود Admin
- `APP_URL` — آدرس عمومی HTTPS؛ برای ارسال تصویر در Botهای اختصاصی لازم است
- `BALE_API_BASE_URL` — پیش‌فرض `https://tapi.bale.ai`

## Build production

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```

در Production پشت HTTPS/reverse proxy اجرا شود. `APP_URL` باید همان URL عمومی HTTPS باشد.

## معماری

- `server.ts`: رفتار Telegram موجود + HTTP runtime
- `src/core/catalog.ts`: Catalog / Options / Variants
- `src/core/orders.ts`: Seller order operations
- `src/core/bot-integrations.ts`: validation/encryption integration tokens
- `src/channels-runtime.ts`: Runtime مشترک Telegram/Bale برای Bot اختصاصی Store
- `src/api/seller.ts`: Seller API + auth/ownership enforcement
- `src/api/admin.ts`: Minimal Admin API
- `src/db/db.ts`: PostgreSQL migrations
- `src/App.tsx`: Seller Web + Minimal Admin

## قانون Options

سیستم Matrix اجباری تولید نمی‌کند. Seller Option/Value تعریف می‌کند و فقط Sellable Pathهایی را که واقعاً وجود دارند می‌سازد. هر Path قیمت خرید، قیمت فروش و موجودی مستقل دارد. محصول بدون Option یک Variant پیش‌فرض مخفی دارد.

## نکته تست زنده

کد برای Build/Run محلی آماده شده است، اما Tokenهای واقعی Telegram/Bale و شبکه خارجی داخل بسته وجود ندارند. قبل از دادن به اولین فروشگاه، مسیر واقعی `/start → محصول → Variant → Cart → Shipping → Payment → Receipt → Seller approval` را با Tokenهای محیط مقصد یک بار smoke-test کنید.

## ورود حساب مشتری وب

برای ارسال کد ورود، `MELIPAYAMAK_API_KEY` (کلید کنسول ملی پیامک) و
`MELIPAYAMAK_OTP_BODY_ID` (شناسهٔ الگوی تأییدشده با یک جای‌نگهدار برای کد)
را در محیط سرور تنظیم کنید. کلید را در فایل‌های ریپو قرار ندهید. پس از تنظیم، دریافت
پیامک را با شمارهٔ آزمایشی خودتان از صفحهٔ ورود بررسی کنید.

کد آزمایشی قبلی فقط در محیط `development` یا `test` و فقط برای شماره‌ای که به‌صراحت
در `CUSTOMER_LOGIN_TEST_PHONE` تعیین شده فعال است. این مسیر پیامک ارسال نمی‌کند.

ارسال پیامک واقعی پیش‌فرض خاموش است. پس از تأیید تنظیمات پنل،
`MELIPAYAMAK_ENABLED=true` را در محیط سرور فعال کنید.
