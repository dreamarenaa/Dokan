# فعال‌سازی dapp.dreamarena.one

این انتشار فقط برای TON testnet است. پول واقعی ارسال نکنید. دسترسی root برای Nginx، گواهی و systemd لازم است.

۱. رکورد DNS نوع A برای dapp را به IPv4 عمومی سرور تنظیم کنید. در صورت استفاده از Cloudflare ابتدا DNS only و پس از صدور گواهی Full (strict) را بررسی کنید.

۲. روی سرور Node.js نسخه ۲۴ یا بالاتر را در /usr/bin/node بررسی کنید. اگر مسیر متفاوت است، ExecStart سرویس را اصلاح کنید. پورت‌های ۸۰ و ۴۴۳ باید قابل دسترسی باشند.

۳. کاربر و مسیرهای سرویس را ایجاد کنید.

```bash
sudo useradd --system --home /var/lib/dreamarena --shell /usr/sbin/nologin dreamarena
sudo install -d -o dreamarena -g dreamarena -m 750 /var/lib/dreamarena
sudo install -d -m 700 /etc/dreamarena
sudoedit /etc/dreamarena/dapp.env
```

فایل محیط را با مقادیر واقعی testnet پر کنید. کلیدها را در GitHub یا گفتگو قرار ندهید.

```dotenv
TON_NETWORK=testnet
PAYMENT_WORKER_ENABLED=true
ARENA_ORIGIN=https://dapp.dreamarena.one
PAYMENT_LEDGER_PATH=/var/lib/dreamarena/ledger.sqlite
PAYMENT_TREASURY_ADDRESS=TESTNET_ONLY_ADDRESS
TONCENTER_API_KEY=TESTNET_API_KEY
```

۴. سرویس را از نسخه آماده نصب کنید.

```bash
sudo ln -s /var/www/dreamarena/staged/2451a6fa1c290c5cb44ee78ad8dced2199844dfe /var/www/dreamarena/dapp-current
sudo install -m 644 /var/www/dreamarena/dapp-config/dreamarena-dapp.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dreamarena-dapp
curl -fsS http://127.0.0.1:3102/api/health
```

۵. پس از آماده شدن DNS، گواهی معتبر برای dapp.dreamarena.one با ابزار صدور گواهی سرور بگیرید. تنظیمات نمونه مسیر گواهی را در /etc/letsencrypt/live/dapp.dreamarena.one فرض می‌کند. مسیرها را قبل از نصب بررسی کنید.

```bash
sudo install -m 644 /var/www/dreamarena/dapp-config/dapp.dreamarena.one.nginx.conf /etc/nginx/sites-available/dapp.dreamarena.one
sudo ln -s /etc/nginx/sites-available/dapp.dreamarena.one /etc/nginx/sites-enabled/dapp.dreamarena.one
sudo nginx -t && sudo systemctl reload nginx
curl -fsS https://dapp.dreamarena.one/api/health
curl -fsS https://dapp.dreamarena.one/api/arena-v1/tournaments
```

برداشت به‌صورت پیش‌فرض غیرفعال است و به پردازشگر خصوصی جداگانه نیاز دارد. تست اتصال کیف پول و تسویه هنوز باید انجام شود. برای بررسی سرویس از systemctl status dreamarena-dapp و journalctl -u dreamarena-dapp استفاده کنید.
