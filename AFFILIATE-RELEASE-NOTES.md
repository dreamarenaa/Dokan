# Chooneh affiliate integration — review build (2026-10-09)

Implemented in source:
- Public landing with revenue calculator and links to marketer sign-in and demo.
- Independent marketer registration/login and session hashing; no store account required.
- One-page marketer portal with referral link, 0–50% discount allocation, expiry selection, IBAN, earnings, sales and manual withdrawal.
- One-time attribution at store signup from `promo` query parameter; discount split frozen per referred store.
- Growth subscription price 4,980,000 toman; discounted payable shown in seller UI and captured on subscription request.
- Marketer earnings posted only when admin approves subscription receipt, uniquely by purchase request.
- Marketer payout review and tracking code in admin panel.
- Public read-only synthetic demo feature tour (NOT a fully functioning seller account).
- Migration 040 for independent marketer accounts, sessions, referrals, earnings and payouts.

NOT verified / limitations:
- `npm ci` timed out; full build and live PostgreSQL migration/integration tests NOT performed.
- The demo is a static read-only feature tour, not the complete existing seller panel in a demo environment.
- Marketer has one active global referral code, not multiple per-recipient campaign codes.
- No automatic bank transfers (admin manually records transfer).
- Existing store-to-store affiliate functionality remains for backward compatibility.
- Production deployment is NOT recommended until tests and security review are completed.

Important: create database backup and run migration in staging first. Do not deploy directly to production.

2026-10-09 follow-up: Removed the legacy store-affiliate payout-cycle selector and the requirement to submit it. Manual withdrawal requests remain subject to minimum balance. Database payout_cycle column remains for backwards compatibility. This does NOT resolve the demo/full panel, multi-code, or test limitations above.
