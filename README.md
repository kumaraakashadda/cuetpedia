# CUETPedia — Zero-Cost Deployment Guide

India's complete CUET encyclopedia. Static site + Gemini AI chatbot + daily NTA scraper. Total monthly cost: **₹0.**

---

## What's in this repo

```
cuetpedia-deploy/
├── public/
│   └── index.html              ← the full website (replace with latest from Claude artifact)
├── api/
│   └── chat.js                 ← Vercel serverless function → Gemini API
├── data/
│   └── notifications.json      ← auto-updated daily by GitHub Actions
├── scripts/
│   └── scrape-nta.js           ← scrapes NTA site for notices
├── .github/workflows/
│   └── scrape-nta.yml          ← cron: runs scraper at 08:00 IST daily
├── vercel.json                 ← Vercel config
├── package.json
└── README.md                   ← you are here
```

---

## Prerequisites (all free)

1. **GitHub account** — https://github.com (free)
2. **Vercel account** — https://vercel.com, sign in with GitHub (free)
3. **Google AI Studio Gemini API key** — https://aistudio.google.com/apikey (free: 1,500 req/day, 1M tokens/min)

> ⚠️ **Note on Claude API:** Your Claude Pro ₹2,300/month subscription does NOT include API credits. The Claude API bills separately at console.anthropic.com. We use Gemini instead — free tier is generous enough for a side project.

---

## Deploy in 7 steps (~20 min)

### 1. Create the GitHub repo
- Go to github.com → **New repository** → name it `cuetpedia` → **Public** → create.
- On your computer, download this folder and push it:
  ```bash
  cd cuetpedia-deploy
  git init
  git add .
  git commit -m "initial cuetpedia"
  git branch -M main
  git remote add origin https://github.com/YOUR-USERNAME/cuetpedia.git
  git push -u origin main
  ```

### 2. Replace public/index.html with the latest artifact
- Open the Claude artifact → **Download / Copy** the HTML
- Save as `public/index.html` in your repo
- Push the update

### 3. Get your Gemini API key (free)
- Go to https://aistudio.google.com/apikey
- Sign in with any Google account
- Click **Create API key** → copy the key (starts with `AIza...`)
- Keep it safe — anyone with this key can call Gemini on your quota

### 4. Deploy to Vercel
- Go to https://vercel.com/new
- Click **Import** next to your `cuetpedia` GitHub repo
- Framework preset: **Other**
- Build command: *(leave empty)*
- Output directory: `public`
- Click **Deploy**

### 5. Add the Gemini key as a Vercel env var
- In Vercel project → **Settings** → **Environment Variables**
- Name: `GEMINI_API_KEY`
- Value: *paste your AIza... key*
- Apply to: **Production, Preview, Development** (all three)
- Save → go to **Deployments** → latest → **... menu** → **Redeploy**

### 6. Enable the GitHub Actions scraper
- The workflow file is already in `.github/workflows/scrape-nta.yml`
- Go to your GitHub repo → **Actions** tab → enable workflows
- The scraper runs automatically at 08:00 IST every day
- You can also click **Run workflow** to test manually
- It commits updated `data/notifications.json` → Vercel auto-redeploys

### 7. Update your WhatsApp number
In `public/index.html`, find and replace `919999999999` with your real WhatsApp number (3 places: header link, floating button, CONFIG object).

---

## That's it — you now have

- 🌐 Live site at `https://cuetpedia.vercel.app` (or your custom domain)
- 💬 Gemini-powered chatbot (free, 1500 req/day)
- 🔄 Daily auto-sync from NTA (free, via GitHub Actions)
- 📱 WhatsApp subscribe deep-link
- 🎯 Full cutoff predictor, 4-way compare, bilingual FAQs, blog

---

## Optional next steps

### Custom domain
Vercel → Project → Settings → Domains → add `cuetpedia.in` (buy on GoDaddy/Namecheap for ~₹700/year — only paid thing).

### Better SEO
- Submit sitemap to Google Search Console (free)
- Add Google Analytics (free)
- Each blog article auto-generates a hash URL — share them individually

### Scale the chatbot
When Gemini free tier isn't enough:
- Switch to Gemini Pro (paid, ~₹0.05 per query)
- Or add simple rate-limiting in `api/chat.js`
- Or route common questions to KB only (already done — KB answers first, Gemini only for misses)

### Monitor
- Vercel dashboard → **Analytics** (free) shows traffic, top pages, countries
- Google AI Studio → shows Gemini usage

---

## Zero-cost math (so you can trust it)

| Component | Free tier | Expected monthly use | Cost |
|---|---|---|---|
| Vercel hosting | 100 GB bandwidth | ~5 GB | ₹0 |
| Vercel serverless | 100 GB-hours | ~10 GB-hours | ₹0 |
| GitHub Actions | 2,000 min/month | ~5 min (30 runs × 10s) | ₹0 |
| Gemini 2.0 Flash | 1,500 req/day | ~500/day | ₹0 |
| GitHub repo | Unlimited public | — | ₹0 |
| **Total** | | | **₹0** |

Only if you buy a custom domain (`cuetpedia.in`): ~₹700/year. Totally optional.

---

## Trouble?

- **Gemini returns empty** → check env var is set + redeploy
- **Actions not running** → check repo Settings → Actions → Permissions: Read + Write enabled
- **Site not updating after scraper runs** → Vercel auto-redeploys on push; wait 2 min
- **Scraper finding nothing** → NTA page structure may have changed; edit `scripts/scrape-nta.js` selectors

Built with ❤️ by Aakash + Claude.

## Subscriber capture → Google Sheet (free, no API key)

Subscribe entries append to a Google Sheet as a new row carrying IST date
and time. This runs on Google Apps Script, which is free on a normal
Google account — no API key, no billing, no quota you will hit at this
volume.

**Setup (one time, about three minutes)**

1. Open the **CUETPedia Data** sheet:
   <https://docs.google.com/spreadsheets/d/1gbrOWcyIZsc_QlFa3MYKIgPPHoqD1tLr2kRO0WDeClc/edit>
   Its ID is already pinned in `Code.gs`, so the script writes to this
   sheet and no other. The header row is already in place.
2. In that Sheet: **Extensions → Apps Script**.
3. Delete the placeholder code, paste the whole of
   `google-apps-script/Code.gs` from this repo, and save.
4. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   Google will warn you that the script is unverified. That is expected
   for your own script; continue.
5. Copy the deployment URL. It ends in `/exec`.
6. In `public/index.html`, find `SHEET_URL:''` inside `CONFIG` near the
   top of the script block, and paste the URL between the quotes. Commit
   and push; Vercel redeploys on its own.

The header row is created automatically on the first entry:

| Date (IST) | Time (IST) | Name | Email | Email status | Phone | Phone status | Topics | Language | Source | Timestamp (ISO) |

**Behaviour worth knowing**

- A repeat email updates its existing row rather than adding a duplicate.
- If `SHEET_URL` is empty, or the request fails, the entry is stored in
  the visitor's browser and queued; it is retried on their next visit.
  The confirmation screen says so plainly rather than claiming success.
- Email and phone show **Verified**, **Pending** or **Not confirmed**
  honestly. A browser cannot send mail or SMS, so the default flow is
  send-to-verify: the visitor sends a pre-filled message from their own
  account, which is what proves they control it. Nothing is marked
  verified until that arrives.
- For true automated OTP, set the `RESEND_API_KEY` environment variable
  in Vercel; `api/otp.js` then takes over and the front end switches
  automatically. Resend's free tier is 3,000 emails/month with no card.

## Build

`src/app.html` is the single file you edit. `python3 build.py` splits it
into one real page per section:

    python3 build.py                 # build + prerender
    python3 build.py --no-prerender  # faster, for a quick check

Why separate documents rather than a rewrite rule: serving one document
at fifteen addresses is duplicate content. Fifteen documents that each
contain only their own section are fifteen pages that can each rank.

The build also prerenders. Without it the FAQ page ships 488 characters
and reaches 31 answers only after the bundle runs; Google renders
JavaScript but queues it, and AI answer engines frequently do not. After
prerendering the same page ships 8,481 characters. The bundle still
loads and re-renders on top, so live data stays current.

Shared `assets/app.css` and `assets/app.js` are emitted once and cached
across pages, so each HTML file is 9-30 KB instead of 382 KB.
