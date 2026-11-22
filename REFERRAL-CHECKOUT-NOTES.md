# Referral checkout integration (review build)
- Guest access link added to seller login, pointing to /demo (still a simulated demo, not the actual seller panel).
- Growth checkout accepts a marketer code and validates it server-side before receipt submission.
- A valid campaign or marketer referral code locks attribution to the store and stores discount/commission in the purchase request.
- Commissions are created by the existing admin approval transaction, not when a receipt is uploaded.
- Marketer share actions copy both the referral link and discount code.
- Restrictions: existing store attribution cannot be changed to a different marketer; discount is fixed for a previously attributed store.
- Remaining: build, migration/integration tests, concurrency/security review, and replacing /demo with the real seller panel in read-only mode.
- Not approved for production deployment.
