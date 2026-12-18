# Robits accessibility and legal compliance checklist

This is an engineering checklist, not legal advice and not a claim of
certification. Automated tools catch only part of accessibility and legal
risk. Review with qualified counsel before public promotion, especially
before charging in new jurisdictions or targeting children.

## Accessibility (WCAG 2.2 AA target)

- [x] Axe scans in the MSW regression suite cover home, login, lobby,
      unlock, profile, and arcade in all six palette themes.
- [x] Palette unit tests check text shades, ink, muted text, focus
      indicators, and danger buttons against theme panels.
- [x] Alpha/opacity text utilities are banned by unit test because they
      evade palette contrast checks.
- [x] Keyboard board navigation, skip link, focus-visible styling, and
      reduced-motion handling have regression coverage or CSS support.
- [ ] Manual screen-reader pass (NVDA/JAWS/VoiceOver/TalkBack) for a full
      multiplayer turn, tutorial, unlock, deletion, and admin invites.
- [ ] Manual 200% zoom/reflow, forced-colors, touch target, and
      color-vision-deficiency review on real devices.
- [ ] Publish an accessibility statement with a monitored contact route
      (sirrineprogramming@gmail.com) and known limitations.
- [ ] Decide whether an external WCAG audit/VPAT-style report is needed
      for partners, schools, or app-store distribution.

## Privacy, children, and consumer law

- [ ] Terms, Privacy Policy, and Refund Policy reviewed by counsel;
      operator entity, postal address, governing law, effective date, and
      refund window filled in (tracked in docs/LAUNCH_CHECKLIST.md).
- [ ] 13+ rule enforced in copy and signup flow; assess COPPA/state
      age-appropriate-design duties before marketing to minors or schools.
- [ ] GDPR/UK GDPR and CCPA/CPRA review: lawful basis, data-subject
      rights, deletion/export, retention schedule, processor list
      (Netlify, Neon, Stripe, email, analytics/ads if enabled), and
      international transfer terms.
- [ ] Cookie/consent review before enabling GTM, AdSense, or PostHog in
      production; do not load non-essential trackers before consent where
      consent is required. Keep analytics privacy defaults documented.
- [ ] CAN-SPAM/PECR review for marketing email; transactional email
      sender authentication (SPF/DKIM/DMARC) verified.
- [ ] FTC/state consumer review of pricing, one-time vs subscription
      copy, refund/dispute revocation, grandfathering, and admin-only
      free-account links.
- [ ] Stripe live-mode tax/VAT/GST, receipts, chargeback evidence, and
      business registration/tax handling confirmed.
- [ ] DMCA agent/process, trademark clearance, user-content moderation,
      report/block, and repeat-infringer policy decided.

## Security and operations

- [x] Baseline security headers in netlify.toml; CSP is report-only
      until GTM/AdSense/PostHog/fonts/speech-model/Stripe traffic is
      observed and violations are triaged.
- [ ] Enforce CSP after report-only observation; add a report endpoint
      or monitoring if violations need collection.
- [ ] Finish git-history secret purge and rotate anything exposed;
      verify no secrets in public issues/PRs.
- [ ] Backups and restore test, uptime/error monitoring, incident
      contact, dependency/security update cadence, and rate-limit/abuse
      review for auth, invite redemption, API tokens, and webhooks.
