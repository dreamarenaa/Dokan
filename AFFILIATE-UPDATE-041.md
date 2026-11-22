# Chooneh affiliate campaign and demo update

- Migration 041 creates platform_marketer_codes and attaches immutable campaign references to new store referrals.
- Marketers can create multiple independent codes with distinct discounts and expiration dates, and enable/disable each code.
- Registration resolves a valid campaign code or legacy marketer referral code, capturing discount at registration.
- The /demo page now provides a synthetic, read-only preview of 17 seller areas, with 8 sample products. It is NOT the actual seller panel and does not expose live data or support seller operations.
- Requires PostgreSQL migration at application startup. npm dependency install/build and end-to-end PostgreSQL tests were not completed in this environment.
- DO NOT deploy to production before running full build, migration and payment/referral regression tests.
