# Robits public promotion launch checklist

Note: legal drafts are not lawyer-reviewed. Get attorney review before public promotion / charging at scale.

## Legal
- [ ] TODO Jonathan: legal entity/operator name, postal address if required, governing law/jurisdiction
- [ ] TODO Jonathan: refund change-of-mind window decision
- [ ] Terms / Privacy / Refund pages live, footer + register + unlock links, effective date set
- [ ] Support email sirrineprogramming@gmail.com monitored; response-time expectation set
- [ ] 13+ rule in Terms and registration; child-data deletion process
- [ ] Attorney review of TOS/privacy/refund; tax advice (sales tax/VAT via Stripe Tax decision)
- [ ] Trademark/name search for Robits; domain/social handles secured

## Trust and safety
- [ ] Report/block user flow; moderation queue and ban process
- [ ] Username/chat/profanity filtering and impersonation rules enforced
- [ ] Rate limits: signup, login, redeem invite, chat, API; CAPTCHA if abuse appears
- [ ] Password reset + email change working (Resend SPF/DKIM verified)
- [ ] Self-service account deletion verified on dev and production
- [ ] Admin-only free unlock links; audit log of issued/redeemed codes

## Payments
- [ ] Stripe live $2.99 one-time price (replace the live $1.99 price id in Netlify production), live restricted key (Checkout Sessions Write) in Netlify production only; branch/preview price ids updated to the $2.99 test price
- [ ] Live webhook endpoint + secret, events: checkout completed, refund, dispute; test refund revokes, dispute revokes
- [ ] ACCOUNT_UNLOCK_ENABLED production only after migration + grandfather check (existing accounts unlocked)
- [ ] Receipts, statement descriptor, support email in Stripe settings
- [ ] Chargeback alert process; refund SOP

## Ops / security
- [ ] Git history purge completed and caches purged; keys rotated; no secrets in repo (scan)
- [ ] Backups: Neon PITR/branch restore tested; rollback plan for bad release
- [ ] Error monitoring + uptime alerts via an external monitor (no GitHub Actions; workflows removed 2026-12-26, billing-blocked)
- [ ] Netlify credit budget for launch traffic; bandwidth/function limits understood
- [ ] Load test lobby/match creation; database connection limits
- [ ] Dependency/security updates; admin account MFA (GitHub, Netlify, Neon, Stripe)

## Product
- [ ] Accessibility: keyboard full turn, screen reader, axe zero critical/serious, reduced motion
- [ ] Landing page: screenshots/video, clear free arcade vs $2.99 unlock, no subscription confusion
- [ ] SEO/social cards (OG image), llms.txt current, developers page current
- [ ] Analytics decision: PostHog on/off; if on, privacy policy updated, funnel events defined
- [ ] Onboarding tutorial completion measured; first-match success path tested with new users
- [ ] Push notifications opt-in copy and per-device test

## Business / promotion
- [ ] Entity/tax/bookkeeping for income; separate account for payouts
- [ ] Press/tester admin links prepared; launch posts drafted
- [ ] Support macros: unlock not applied, refund, delete account, report user
- [ ] Launch day monitoring rota and rollback decision maker (Jonathan)
