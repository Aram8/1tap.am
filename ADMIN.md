# 1tap backend + admin (ready to add to the Vercel project)

## What's here
- `app/api/` – server functions (Vercel Functions, no npm packages):
  - `content` (public read, admin save; keeps last 10 versions → `history`)
  - `contact` (public: the site's contact form; honeypot + 5 per 10 min per IP)
  - `messages` (admin: list, mark read, delete)
  - `media` (admin upload of images, public serving)
  - `login` (password sign-in, 14-day signed cookie)
- `app/admin/index.html` – the admin page (1tap.am/1995565164058128): Messages, Texts (EN/HY/RU), Sections (add/edit/remove/hide/reorder), Images, Social links, History, live Preview.
- `app/tap-site.js` – small script the site loads; applies saved edits and sends the form. Uses only the page hooks `window.oneTap`, section ids, `data-i` keys, `data-soc`, `onetap:contact`.
- `build.sh` – assembles a deployable folder from `site/index.html` + `site/assets` + `app/` (adds the overlay block before `</body>`).
- `server.mjs` + `t.mjs` – local test server (fake storage) and browser test.

## One-time setup in Vercel (Karen)
1. Vercel project → Storage → Create / Marketplace → **Upstash Redis** (free) → Connect to this project.
2. Settings → Environment Variables → add `ADMIN_PASSWORD` (a long password only you know). Optional: `SESSION_SECRET` (any long random text).
3. Redeploy. Open 1tap.am/1995565164058128 and sign in.

## Fitting into the existing repo
If the repo is a plain static site: copy `app/*` to the repo root. If it is Next.js (app router), each `api/x.js` becomes `app/api/x/route.js` (same `GET/POST/...` exports) and `admin/index.html` + `tap-site.js` go in `public/`.
