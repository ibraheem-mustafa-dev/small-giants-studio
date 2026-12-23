# CLAUDE.md — Small Giants Studio Website

## Project Overview
Website for Small Giants Studio — a Birmingham-based digital transformation consultancy founded by Ibraheem Mustafa. Serves UK SMEs, charities, and social enterprises.

**Domain:** smallgiantsstudio.co.uk
**The live site is `static-site/` (since 2026-11-28):** the Claude Design build, a static site with no build step. Its pages fetch the `*.dc.html` components by those exact names, so never rename, minify or tidy its files; each page is two files: the drawn page is `<Name>Page.dc.html` (`WorkPage.dc.html`, `HomePage.dc.html` and so on) and the address itself is `<page>.html` (`work.html`, `index.html`), which holds the head, the structured data and the plain copy (`<div id="sgs-static">`) that crawlers without JavaScript read. Words live in both, and both want the same edit. Never put template codes (`{{ }}`) in a `<page>.html`: crawlers read them, and `check-static-site.mjs` fails on them. A new component's name also goes in the list at the end of `site-config.js`. `site-config.js` holds the form endpoint. The contact form posts to `static-site/api/contact.js` (drops hidden-field spam, passes the message to Formspree form `xeeloran`); the booking card (`BookCall.dc.html`) is Cal.com's inline calendar for `smallgiantsstudio/chat`; `/mic` is `mic.html` with its PDF and contact card in `static-site/mic/`; `/hello` is a temporary 302 in `static-site/vercel.json`, repointed per event (to `/services` since 2026-12-11, for the OEMN alumni event). Printed QR codes depend on `/hello`, `/mic` and those two files, so never remove them.

**Layout and hover rules (checked by `check-static-site.mjs`):** components read the screen width with `window.SGSWidth()`, never `window.innerWidth`, which grows on a phone when anything overflows. Links, buttons and fold-outs ease on hover by default (`static.css`); an element that sets its own `transition` must list every property its hover changes. Chrome's phone preview (Inspect) breaks every embedded page (seen in Chrome 159), so there the calendar and the forest give way to a button; to preview the real calendar, narrow the browser window or use a phone.

**Deploying:** from `static-site/` only: `cd static-site && npx vercel deploy --prod` (CLI signed in as `ibraheem-mustafa-dev`; pushing to GitHub does not deploy). The repo root is no longer linked to Vercel (its link was moved to `.vercel.old-nextjs-site/`), so a deploy from the root cannot put the old Next.js site back by accident. Then check: `node scripts/check-kept.mjs https://smallgiantsstudio.co.uk` and `node scripts/check-static-site.mjs https://smallgiantsstudio.co.uk` (both exit 0). Rollback: `npx vercel promote <earlier deployment url>` from `static-site/` (the last Next.js deployment is `https://small-giants-studio-lxa3t2501-ibraheem-mustafas-projects.vercel.app`).

**The Next.js app at the repo root** (`app/`, `components/`, `public/`) is the previous site, kept until Bean decides to remove it; it is not deployed.
**Status:** Phases 1-5 complete. Design Overhaul (March 2026) complete.

---

## Site Structure

| Page | Route | Status |
|------|-------|--------|
| Homepage | `/` | ✅ Updated with illustrations |
| About | `/about` | ✅ Layout overhauled + illustrations |
| Services | `/services` | ✅ Illustrations + pricing signals |
| Case Studies / Work | `/work` | ✅ Simplified + illustration |
| Blog / Insights | `/insights` | ✅ Updated + illustration |
| Contact | `/contact` | ✅ Overhauled + illustration |
| Privacy Policy | `/privacy` | ✅ A11Y fixes + registration number |
| Terms | `/terms` | ✅ A11Y fixes + registration number |

---

## Critical Rules

- **UK English everywhere** — colour, behaviour, analyse, organisation. Never American spellings.
- **Never use personal phone number** — work number only: 07424 449555
- **Contact email:** hello@smallgiantsstudio.co.uk
- **WCAG 2.2 AA accessible** — 44px minimum touch targets, accessible contrast ratios throughout
- **Mobile-first responsive** — test at mobile (375px), tablet (768px), desktop (1440px)
- **No corporate jargon** — never use "leverage", "synergy", "game-changer", "solutions"

---

## Reference Documents
- `docs/Small_Giants_Studio_Brand_Positioning_Guide.md` — Brand bible
- `docs/LinkedIn_Writing_Style_Guide_Ibraheem_Mustafa.md` — Voice guide
- `docs/UK_Digital_Transformation_Consultant_Positioning.md` — Positioning

---

## Generated Illustrations
- 10 high-quality SVGs in `public/images/` and `public/images/services/`
- Teal (#1F7A7A) and Amber (#D97706) brand colors
- Instrument Serif display font for all headings

---

## Completed Phases
- [x] Phase 1-5: SEO, Voice, Identity, Infrastructure (Feb 2026)
- [x] Phase 6: Design Overhaul (Typography, Colors, Layouts) (March 2026)
- [x] Phase 7: Service Illustrations (March 2026)
- [x] Phase 8: Mobile Nav A11Y (March 2026)
