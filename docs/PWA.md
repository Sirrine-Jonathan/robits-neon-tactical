# PWA install and environment identity

The homepage carries a permanent install card whenever the player is
in a browser tab. It is not a dismissible banner and has no snooze:
dismissing the browser install prompt leaves the card (and its
manual install steps) in place. The card hides only when the page is
already running as the installed app.

## Environment identity

Production keeps the plain **Robits** name and icon. Every other
environment installs under a distinct name with a badged icon, so a
dev/preview/local install can never be mistaken for production:

| Environment | Host / build context | App name | Badge | Manifest |
| --- | --- | --- | --- | --- |
| Production | `robits.fun`, `www.robits.fun` / Netlify `production` | Robits | none | `/manifest.json` |
| Dev | `dev--robits.netlify.app` / `branch-deploy` of `dev` | Robits Dev | DEV | `/manifest-dev.json` |
| Preview | `*--robits.netlify.app` / `deploy-preview`, other branch deploys | Robits Preview | PREVIEW | `/manifest-preview.json` |
| Local | `localhost` / no Netlify context | Robits Local | LOCAL | `/manifest-local.json` |

Unknown hosts are treated as preview at runtime. At build time only
an explicit Netlify production context ships the production identity
(`src/pwaIdentity.ts`, baked into `index.html` by `vite.config.ts`);
a manual or local build is Local. `VITE_PWA_ENVIRONMENT=dev|preview|local|production`
overrides for verification builds.

Badged icons are generated at build time from the production
maskable icon by `scripts/pwa-icons.mjs` (sharp, wired into
`vite.config.ts` for both `dist` output and the dev server), so no
badge PNGs are committed. The badge sits inside the maskable safe
zone so it survives circular/squircle icon masks. Run
`node scripts/pwa-icons.mjs` to write local copies for inspection.

## Fullscreen display

Every environment manifest requests `display: "fullscreen"` with
`display_override: ["fullscreen", "standalone", "minimal-ui"]`, so
the installed app launches without browser/status bars where the
platform allows it and falls back to standalone, then minimal-ui,
where it does not. iOS ignores the manifest display mode and keeps
its Home Screen standalone behavior; `black-translucent` plus
`viewport-fit=cover` in `index.html` lets the app paint under the
status bar and notch there too.

Because fullscreen paints under the notch and home indicator, the
app root carries `.app-safe-area` padding (`env(safe-area-inset-*)`
on all four sides, `src/index.css`) and fixed overlays use the
`.safe-area-overlay` / `.safe-area-overlay-sm` / `.safe-area-banner`
variants, which keep their usual gutter widened past any inset.
In a browser tab every inset is 0, so tab layout is unchanged.
Already-installed copies pick the new display mode up when the
browser refreshes the manifest; some platforms only apply it after
reinstalling.

## Install state signals

`src/pwa.ts` combines the three platform signals; there is no single
API that answers every question:

1. **Running as the installed app?** `display-mode` media query
   (`standalone`, `minimal-ui`, `fullscreen`,
   `window-controls-overlay`) plus iOS `navigator.standalone`.
   When true, the card hides.
2. **Can we offer the browser prompt?** Chromium
   `beforeinstallprompt`, captured by an inline script in
   `index.html` before the bundle loads and adopted by
   `initPwaInstallCapture()`. The event is single-use; after
   `prompt()` the card falls back to manual steps until the browser
   offers it again.
3. **Already installed on this device?** Chromium
   `navigator.getInstalledRelatedApps()`, backed by the
   self-referencing `related_applications` webapp entry in each
   manifest (production lists both the apex and `www` app ids; the
   production manifest `id` stays `/` so existing installs keep
   their identity). Detection re-runs on window focus, so installing
   from another tab flips the card to **Open**.

When installed is detected, the card's primary action links to the
app start URL. Manifests set `handle_links: "preferred"` and
`launch_handler` focus-existing, so browsers that support link
handling transfer the navigation to the installed app. Browsers
that will not (including all of iOS, where a tab cannot open the
Home Screen app) get explicit fallback steps: browser-menu
"Open in app", or launch the badged icon.

## Platform limits, stated plainly

- Safari and Firefox have no `beforeinstallprompt` and no
  `getInstalledRelatedApps()`. The card cannot tell whether the app
  is installed there, so it shows install steps (iOS: Share →
  Add to Home Screen → Add, keeping Open as Web App on) and says so.
- iOS keeps the installed app's storage separate from the browser
  tab; players may need to sign in again in the installed app. The
  iOS instructions say this up front.
- Desktop Chromium only reports same-scope PWA installs through
  `getInstalledRelatedApps()` from Chrome/Edge 140; older versions
  return an empty list. The card then keeps offering install steps
  rather than claiming the app is absent.
- Preview/local manifests cannot know their absolute app id ahead of
  time (ephemeral host/port), so desktop related-apps detection is
  best-effort there. Dev and production ids are exact.

## Service worker

`public/sw.js` derives the same identity from its hostname for
precaching and push-notification name/icon/badge, and serves
manifest/icon assets network-first so an identity fix is never stuck
behind a stale cache-first copy.

## Verification

- Unit: `npm run test:unit` (`src/pwa.test.ts`,
  `src/components/PWAInstallCard.test.tsx`) covers identity mapping,
  manifest/icon consistency, display modes, prompt lifecycle, and
  related-apps detection.
- Regression: `npm run test:e2e:regression -- tests/regression/pwa-install.spec.ts`
  covers the card, prompt dismissal, installed/Open state,
  standalone hiding, iOS instructions, axe scans, and writes
  screenshots to `test-results/pwa-*.png`.
- Manual: install from the dev deploy and confirm the home-screen
  name/icon say Robits Dev / DEV; revisit dev in a browser tab and
  confirm the card offers Open; repeat on iOS Safari for the
  Share-sheet flow.
