# Project Progress

Last updated: 2026-03-10

## What this project is

Static HTML/CSS/JS assets for a spray foam removal lead generation campaign:

- **Ad preview** — static mockups of Google/Facebook/Instagram ads
- **Interactive demo** — device mockups with navigation between ad formats
- **Landing page** — lead capture form with progress UI and consequences block

## Completed

### 1. CTA copy alignment

Primary CTA standardized to: **"Restore My Mortgage Eligibility"**

Files changed:

- `demo/ad-preview.html`
- `demo/index.html`
- `landing/spray-foam/index.html`

### 2. Demo/ad-preview CTAs route to the real lead form

All mock ad CTA clicks navigate to `landing/spray-foam/index.html#lead` with UTM parameters per placement (`utm_content=fb_feed`, `ig_feed`, `ig_story`, `carousel`).

Files changed:

- `demo/ad-preview.html` (CTAs converted to real `<a>` links)
- `demo/index.html` (added `data-lead-href` attributes on CTA elements)
- `demo/app.js` (click handler reads `data-lead-href` and navigates after ripple)

### 3. Landing page UX improvements

Added a **consequences block** (unable to remortgage / release equity / sell) and an **in-form progress indicator** (completion %, progress bar, milestone step chips).

Files changed:

- `landing/spray-foam/index.html`
- `landing/spray-foam/app.js`
- `landing/spray-foam/styles.css`

### 4. Footer consistency

Added across all pages:

- `Developed by Saspire` (linked to https://saspire.org/)
- `© 2026 Carter Langfold. All Rights Reserved.`

Files changed:

- `demo/ad-preview.html`
- `demo/index.html`
- `landing/spray-foam/index.html`

### 5. GitHub push

Repo: https://github.com/Cloesick/scam_lead_generator (branch: `main`)

### 6. Vercel routing config

`vercel.json` added with redirects:

- `/` → `/demo/index.html`
- `/demo` → `/demo/index.html`

### 7. Local demo reference

See `DEMO-URLS.md` for local server command and browser URLs.

## Pending

### A. Connect Vercel

Import `Cloesick/scam_lead_generator` into Vercel:

- Framework preset: Other
- Build command: None
- Output directory: ./
- Deploy

### B. Theme consistency (CarterLangfold.com tokens)

Extract and apply real typography + color tokens from carterlangfold.com:

- Font family, base sizes, brand palette
- Apply to `demo/styles.css`, `landing/spray-foam/styles.css`, `demo/ad-preview.html`

Blocked: Webflow CSS fetch returned 403. Need user to provide DevTools computed styles or approve alternative extraction.

### C. Enhancements (future)

- Make entire ad card clickable (image + headline), not just CTA button
- Weighted progress model (e.g. description field counts more than property type)
- Lead capture backend: webhook endpoint, rate limiting, CRM integration
- Privacy policy page (required for GDPR + ad platform approval)

## Local preview

From repo root (`c:\Users\nicol\Projects\LeadGenerator`):

```powershell
npx --yes http-server -p 5173
```

Then open:

- `http://127.0.0.1:5173/demo/index.html` — interactive demo
- `http://127.0.0.1:5173/demo/ad-preview.html` — ad preview
- `http://127.0.0.1:5173/landing/spray-foam/index.html#lead` — landing lead form
