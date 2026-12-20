# Astris Data site

astrisdata.com: a static single-page site plus private estimate pages.

- `public/index.html` is the page Cloudflare serves (Workers static assets, `wrangler.jsonc`). A push to `main` deploys.
- `index.html` at the root is the same page, served by GitHub Pages as the old temporary share link.
- The page carries `noindex` until launch; the application and referral forms do not submit anywhere yet.

## Private estimate pages

- `src/worker.js` runs only for `/q/*` and `/admin*`; every other path is the static site, untouched.
- `/q/<token>`: one company's estimate (`src/quote-page.html`). It needs that estimate's password, which is generated at creation and stored only as a PBKDF2 hash. Saving keeps the company's version for its next visit and sends a Telegram alert (at most one per estimate every 10 minutes).
- The password screen and the estimate show the company's name and logo. The logo is found on the company's website when the estimate is created (or taken from `logo_url` in the research), stored in KV next to the estimate and served at `/q/<token>/logo`; initials show if none is found (`src/logo.js`).
- `/admin`: create estimates from the research JSON (`docs/research-brief.md`), list them, issue a new password. It sits behind Cloudflare Access (app "Astris estimates admin"), and the Worker also checks the Access token itself.
- Company data lives only in the `QUOTES` KV namespace, never in this public repository.
- Worker secrets (`wrangler secret put`): `SESSION_KEY`, `ACCESS_AUD`, `ADMIN_EMAILS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and optionally `ADMIN_SERVICE_IDS` (Access service-token client IDs allowed to create estimates by API).
- Local test: put `SESSION_KEY=<64 hex chars>` and `LOCAL_ADMIN_BYPASS=1` in `.dev.vars` (gitignored), then run `npx wrangler dev`. The bypass works only on `localhost`.
