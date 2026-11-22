# Customer profile development status

This is a development snapshot, not a production-certified release.

Added store-scoped customer profile data: purchased products, customer questions, notification history, recipient-linked SMS history, discount history, club settings, return status, profile join date. Refined responsive grouped cards in the customer profile. Existing address, note, orders, points ledger and reviews sections retained.

Important limitations: birthday reward redemption/expiry is not modeled as a per-customer event in this version; the UI intentionally does not claim it has been granted or redeemed. SMS logs are linked by recipient number and may include messages for another recipient sharing the number. Identity editing remains through the verified customer account rather than an unsafe seller-side overwrite. Financial totals preserve the existing non-cancelled-order semantics, not verified settled payments. Backend database and browser integration tests have NOT run. Do not deploy without running npm ci, npm run lint, npm run build and testing against a migrated PostgreSQL database.
