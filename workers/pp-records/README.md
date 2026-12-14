# osu! Malaysia PP Records Tracker (Cloudflare Worker)

A lightweight, free-tier Cloudflare Worker that automatically tracks the **all-time highest osu!standard PP plays by Malaysian players** via osu! API v2 and exposes them as a fast, CORS-enabled JSON endpoint for the frontend.

## What You Need

1. A free **Cloudflare** account (ideal since `chiyuu.me` can also map a custom route like `pp.chiyuu.me` or use `*.workers.dev`).
2. Your **osu! OAuth Application** credentials (from [osu! Account Settings → OAuth](https://osu.ppy.sh/home/account/edit#oauth)):
   - `OSU_CLIENT_ID`
   - `OSU_CLIENT_SECRET`
   *(No callback URL is needed for `client_credentials`—you can reuse the same app you used for `fetch:results`.)*

## Setup & Deploy (4 Steps)

From the `workers/pp-records` directory:

```bash
cd workers/pp-records
```

### 1. Log in to Cloudflare Wrangler
```bash
npx wrangler login
```

### 2. (Recommended) Create a KV Namespace for Instant Cached Reads
```bash
npx wrangler kv namespace create PP_RECORDS_KV
```
Copy the returned `id`, uncomment the `[[kv_namespaces]]` block in `wrangler.toml`, and paste the `id`.

*(If you skip KV, the worker still works using Cloudflare's Edge Cache API + in-memory cache.)*

### 3. Add Your osu! API Secrets
```bash
npx wrangler secret put OSU_CLIENT_ID
npx wrangler secret put OSU_CLIENT_SECRET
```
Optional — protect manual `/?refresh=1` calls with a secret:
```bash
npx wrangler secret put REFRESH_SECRET
```

### 4. Deploy the Worker
```bash
npx wrangler deploy
```

Wrangler will output your Worker URL (e.g. `https://osumy-pp-records.<your-subdomain>.workers.dev`). You can also attach a custom domain like `pp.chiyuu.me` in Cloudflare Dashboard → Workers → Settings → Domains & Routes.

## Connect the Frontend

Choose either option:

**Option A (Environment variable at build time):**
Add `VUE_APP_PP_RECORDS_URL` to `apps/frontend/.env.production` (or your CI build environment):
```env
VUE_APP_PP_RECORDS_URL=https://osumy-pp-records.<your-subdomain>.workers.dev
```

**Option B (Runtime config — no env setup needed):**
Set `"apiUrl"` inside `apps/frontend/public/data/pp-records.json`:
```json
{
  "apiUrl": "https://osumy-pp-records.<your-subdomain>.workers.dev",
  "country": "MY",
  "updatedAt": null,
  "scannedPlayers": 0,
  "records": []
}
```

Then rebuild the frontend (`npm run build:frontend`).

## Endpoints

- `GET /` — Returns top 50 Malaysian PP plays (`{ country, updatedAt, scannedPlayers, records: [...] }`)
- `GET /daily` — Returns the completed previous day's (UTC+8 MYT) daily performance for Malaysian top 50 players who gained PP or dropped in country rank, published automatically every **12:00 AM MYT** (falls back to today's live gains on Day 1 before the first midnight rollover)
- `GET /views` & `POST /views` — Tracks total page views and visitor country breakdown via Cloudflare GeoIP (`request.cf.country`)
- `GET /health` — Health check (`{ ok: true, country: "MY", hasKv: true, dateMyt: "YYYY-MM-DD" }`)
- `GET /?refresh=1` or `GET /daily?refresh=1` — Forces an immediate refresh from osu! API v2 (add `&secret=<REFRESH_SECRET>` if `REFRESH_SECRET` is set)

> **Note:** Make sure `[[kv_namespaces]]` (`PP_RECORDS_KV`) is enabled in `wrangler.toml` so daily midnight baselines, published summaries, and page views persist reliably across Worker restarts.
