# Astris Data site

Static single-page site for astrisdata.com.

- `public/index.html` is the page Cloudflare serves (Workers static assets, `wrangler.jsonc`). A push to `main` deploys once the Cloudflare project is Git-connected.
- `index.html` at the root is the same page, served by GitHub Pages as the temporary share link (tommychinn.github.io/astris-data-site) until the domain is live.
- The page carries `noindex` until launch; the application and referral forms do not submit anywhere yet.
