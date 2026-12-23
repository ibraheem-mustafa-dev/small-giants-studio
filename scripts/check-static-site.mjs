// Browser check of the static site (static-site/) on any base URL: a local `vercel dev`, a preview or the live domain.
//   node scripts/check-static-site.mjs <base url> [--shots <folder>]
// First the HTML as served, the way a crawler that runs no JavaScript reads it: no page holds a template code (two
// opening curly brackets), and its structured data parses and lists the company LinkedIn page. Then in the browser, six at a time:
// for every page at 375 and 1440 wide, in the dark and the light theme: the page answers 200 and draws, no console
// errors or failed requests, nothing is fetched from a host outside the allowed list (Cal.com and Evertreen are the
// only outside hosts), the display font loads and nothing overflows sideways. Then the behaviours DEPLOY.md lists:
// the phone menu, the theme switch and that it is remembered, the Cal.com calendar on /contact in both themes,
// the Evertreen forest, /services#seo-geo, the 404 page, the Home film, a Services video, on /mic the Copy
// button, the PDF, the contact card and the MIC draft link, and the cookie banner: nothing reaches Google before
// Accept, Reject is remembered, Cookie settings reopens it, Accept loads GTM and a form send pushes generate_lead. Prints PASS or FAIL per check; exit 1 on any FAIL.
import { chromium } from "playwright";
import { instantHovers } from "./instant-hovers.mjs";
import fs from "node:fs";
import path from "node:path";

const base = (process.argv[2] || "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) { console.error("usage: node scripts/check-static-site.mjs <base url> [--shots <folder>]"); process.exit(2); }
const shotsAt = process.argv.indexOf("--shots");
const shots = shotsAt > 0 ? process.argv[shotsAt + 1] : "E:/sgs-tmp/sgs-golive/shots";
fs.mkdirSync(shots, { recursive: true });
const own = new URL(base).host;
const ALLOWED = [own, "app.cal.com", "cal.com", "www.evertreen.com", "evertreen.com"];
const allowedHost = (h) => ALLOWED.some((a) => h === a || h.endsWith("." + a));
const PAGES = ["/", "/services", "/work", "/mamas-munches-case-study", "/about", "/contact", "/sustainability", "/privacy-policy", "/terms-of-service", "/mic"];
const results = [];
const record = (ok, what, detail = "") => { results.push({ ok, what, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${what}${detail ? "  (" + detail + ")" : ""}`); };

const browser = await chromium.launch();
async function open(url, { width, theme }) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 812 : 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  // The page sweep answers the cookie banner (Reject) so it covers nothing; the consent checks below start fresh.
  await ctx.addInitScript((t) => { try { if (!sessionStorage.getItem("sgs-check")) { localStorage.setItem("sgs-theme", t); localStorage.setItem("sg_consent_v1", JSON.stringify({ analytics: "denied", ts: 1 })); sessionStorage.setItem("sgs-check", "1"); } } catch (e) {} }, theme);
  const page = await ctx.newPage();
  const errors = [], outside = [], failed = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  // Only the page's own requests: what an embedded frame (Evertreen, Cal.com) loads inside itself is the provider's.
  page.on("request", (r) => { const h = new URL(r.url()).host; if (h && !allowedHost(h) && r.frame() === page.mainFrame()) outside.push(h); });
  page.on("requestfailed", (r) => { if (allowedHost(new URL(r.url()).host) && new URL(r.url()).host === own) failed.push(r.url().replace(base, "")); });
  const res = await page.goto(base + url, { waitUntil: "load", timeout: 90000 });
  await page.waitForFunction(() => document.querySelector("#dc-root") && document.querySelector("#dc-root").innerText.length > 100, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  return { ctx, page, res, errors, outside, failed };
}

// The HTML as served, before any script runs.
for (const url of [...PAGES, "/anything-else"]) {
  const html = await (await fetch(base + url)).text();
  const codes = html.match(/\{\{[^}]*\}\}/g) || [];
  const bad = codes.length || html.includes("{{") ? [`${codes.length} template codes, first ${codes[0]}`] : [];
  try {
    const org = JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1]);
    if (!(org.sameAs || []).includes("https://www.linkedin.com/company/small-giants-studio/")) bad.push("structured data lacks the company LinkedIn page");
  } catch (e) { bad.push(`structured data does not parse: ${e.message}`); }
  record(!bad.length, `${url} as served: no template codes, structured data reads`, bad.join("; "));
}

// The site asks about cookies itself, so the Tag Manager container must not carry CookieYes, which would ask again after Accept.
try {
  const id = (fs.readFileSync(new URL("../static-site/site-config.js", import.meta.url), "utf8").match(/GTM-[A-Z0-9]+/) || [])[0];
  const gtm = await (await fetch(`https://www.googletagmanager.com/gtm.js?id=${id}`)).text();
  record(gtm.length > 10000 && !gtm.includes("cdn-cookieyes"), "one cookie banner: CookieYes is paused in Tag Manager", id);
} catch (e) { record(false, "one cookie banner: CookieYes is paused in Tag Manager", e.message); }

// The browser checks are independent of each other, each in its own context, so they queue here and run six at a time.
const tasks = [];
const task = (fn) => tasks.push(fn);

for (const url of PAGES) {
  for (const width of [375, 1440]) {
    for (const theme of ["dark", "light"]) task(async () => {
      const { ctx, page, res, errors, outside, failed } = await open(url, { width, theme });
      const info = await page.evaluate(() => {
        const h = document.querySelector("#dc-root h1, #dc-root h2");
        return {
          text: (document.querySelector("#dc-root") || {}).innerText?.length || 0,
          font: h ? getComputedStyle(h).fontFamily : "-",
          theme: document.documentElement.getAttribute("data-theme"),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      const bad = [];
      if (res.status() !== 200) bad.push(`status ${res.status()}`);
      if (info.text < 200) bad.push(`drew ${info.text} characters`);
      if (!/Fraunces/i.test(info.font)) bad.push(`heading font ${info.font}`);
      if (info.theme !== theme) bad.push(`theme ${info.theme}`);
      if (info.overflow > 1) bad.push(`overflows sideways by ${info.overflow}px`);
      if (errors.length) bad.push(`console: ${[...new Set(errors)].join(" | ")}`);
      if (outside.length) bad.push(`outside hosts: ${[...new Set(outside)].join(", ")}`);
      if (failed.length) bad.push(`failed: ${[...new Set(failed)].join(", ")}`);
      record(!bad.length, `${url} at ${width} in ${theme}`, bad.join("; "));
      if (url === "/" || url === "/mic") await page.screenshot({ path: path.join(shots, `${url === "/" ? "home" : "mic"}-${width}-${theme}.png`) });
      await ctx.close();
    });
  }
}

// The Cal.com calendar on /contact, both themes, both widths.
for (const width of [375, 1440]) {
  for (const theme of ["dark", "light"]) task(async () => {
    const { ctx, page } = await open("/contact", { width, theme });
    const card = page.locator("#book").first();
    await card.scrollIntoViewIfNeeded();
    const ok = await page.waitForFunction(() => {
      const f = document.querySelector("#book [data-part=cal-inline] iframe");
      return f && f.getBoundingClientRect().height > 250;
    }, null, { timeout: 30000 }).then(() => true).catch(() => false);
    const height = await page.evaluate(() => Math.round(document.querySelector("#book [data-part=cal-inline] iframe")?.getBoundingClientRect().height || 0));
    const frame = page.frameLocator("#book [data-part=cal-inline] iframe").first();
    // The frame reaches its height before Cal.com draws the month, so wait for the day buttons themselves.
    if (ok) await frame.locator('[data-testid="day"]').first().waitFor({ timeout: 30000 }).catch(() => {});
    const days = ok ? await frame.locator('[data-testid="day"]').count().catch(() => 0) : 0;
    record(ok && days > 0, `Cal.com calendar on /contact at ${width} in ${theme}`, `height ${height}px, ${days} day buttons`);
    await page.waitForTimeout(1500);
    await card.screenshot({ path: path.join(shots, `book-${width}-${theme}.png`) });
    await ctx.close();
  });
}

// The calendar is laid out at the full width of its box, not only tall enough (a squashed one passed the check above).
for (const width of [375, 390, 1440]) task(async () => {
  const { ctx, page } = await open("/contact", { width, theme: "dark" });
  await page.locator("#book").first().scrollIntoViewIfNeeded();
  await page.frameLocator("#book [data-part=cal-inline] iframe").first().locator('[data-testid="day"]').first().waitFor({ timeout: 30000 }).catch(() => {});
  const box = await page.evaluate(() => Math.round(document.querySelector("#book [data-part=cal-inline]").getBoundingClientRect().width));
  const frame = page.frames().find((f) => /cal\.com/.test(f.url()));
  const inside = frame ? await frame.evaluate(() => innerWidth).catch(() => 0) : 0;
  const fix = await page.evaluate(() => document.documentElement.classList.contains("sgs-frames-broken"));
  record(Math.abs(box - inside) <= 2 && !fix, `the calendar fills its box at ${width}, with no preview stand-in`, `box ${box}px, laid out at ${inside}px`);
  await ctx.close();
});

// Chrome's own phone preview (Inspect) breaks embedded pages: the calendar is either whole or replaced by its button, never
// squashed, and it comes back when the preview closes. It needs the installed Chrome: the test browser lacks the fault.
task(async () => {
  let chrome;
  try { chrome = await chromium.launch({ channel: "chrome", args: ["--site-per-process", "--force-device-scale-factor=1.5", "--window-size=1500,950"] }); }
  catch (e) { record(false, "the calendar in Chrome's phone preview", "Google Chrome is not installed here"); return; }
  const page = await (await chrome.newContext({ viewport: null })).newPage();
  const cdp = await page.context().newCDPSession(page);
  await page.goto(base + "/contact", { waitUntil: "commit" });
  await page.frameLocator("#book [data-part=cal-inline] iframe").first().locator('[data-testid="day"]').first().waitFor({ timeout: 45000 }).catch(() => {});
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await page.waitForTimeout(2500);
  const look = () => page.evaluate(() => ({ box: Math.round(document.querySelector("#book [data-part=cal-inline]").getBoundingClientRect().width), button: document.querySelector("#book [data-part=frame-alt]").getBoundingClientRect().height > 60 }));
  const inside = async () => { const f = page.frames().find((x) => /cal\.com/.test(x.url())); return f ? f.evaluate(() => innerWidth).catch(() => 0) : 0; };
  const seen = await look(), laid = await inside();
  record(seen.button ? seen.box === 0 : seen.box > 0 && Math.abs(seen.box - laid) <= 2, "Chrome's phone preview shows a whole calendar or its button", seen.button ? "button" : `box ${seen.box}px, laid out at ${laid}px`);
  await cdp.send("Emulation.clearDeviceMetricsOverride"); await page.waitForTimeout(1500);
  const back = await look(), backLaid = await inside();
  record(!back.button && back.box > 0 && Math.abs(back.box - backLaid) <= 2, "the calendar comes back when the preview closes", `box ${back.box}px, laid out at ${backLaid}px`);
  // Going from a wide window to a phone must drop the desktop header; three goes, because the fault it guards was a race.
  const widths = [];
  for (let i = 0; i < 3; i++) {
    await cdp.send("Emulation.clearDeviceMetricsOverride"); await page.waitForTimeout(700);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }); await page.waitForTimeout(1200);
    widths.push(await page.evaluate(() => innerWidth));
  }
  record(widths.every((w) => w === 390), "a wide window turned phone gets the phone layout", `page widths ${widths.join(", ")}`);
  await chrome.close();
});

// Every hover eases: no link, button, fold-out or card switches instantly.
for (const url of [...PAGES, "/anything-else"]) task(async () => {
  const { ctx, page } = await open(url, { width: 1440, theme: "dark" });
  await page.waitForFunction(() => !document.querySelector(".sc-placeholder"), null, { timeout: 20000 }).catch(() => {});
  const { controls, found } = await instantHovers(page);
  record(controls > 20 && !found.length, `every hover on ${url} eases`, `${controls} controls${found.length ? "; instant: " + found.slice(0, 5).join(" | ") : ""}`);
  await ctx.close();
});

// Theme switch and memory, the phone menu.
task(async () => {
  const { ctx, page } = await open("/", { width: 375, theme: "dark" });
  const toggle = page.locator('button[aria-label*="theme" i], button[aria-label*="light" i], button[aria-label*="dark" i]').first();
  const menu = page.locator('button[aria-expanded][aria-label*="menu" i], button[aria-controls][aria-expanded]').first();
  // The header is built after load, so wait for its menu button rather than counting at once.
  if (await menu.waitFor({ timeout: 15000 }).then(() => true).catch(() => false)) {
    await menu.click();
    await page.waitForTimeout(800);
    record((await menu.getAttribute("aria-expanded")) === "true", "phone menu opens");
    await page.screenshot({ path: path.join(shots, "menu-375.png") });
    await menu.click().catch(() => {});
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  } else record(false, "phone menu opens", "no menu button found");
  const t = page.locator('button[aria-label*="theme" i], button[aria-label*="light" i], button[aria-label*="dark" i]');
  let switched = false;
  for (let i = 0; i < await t.count(); i++) {
    if (await t.nth(i).isVisible()) { await t.nth(i).click(); switched = true; break; }
  }
  if (!switched) {
    await menu.click().catch(() => {});
    await page.waitForTimeout(600);
    for (let i = 0; i < await t.count(); i++) if (await t.nth(i).isVisible()) { await t.nth(i).click(); switched = true; break; }
  }
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(800);
  const kept = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  record(switched && after === "light" && kept === "light", "theme switch works and is remembered", `after click ${after}, after reload ${kept}`);
  await ctx.close();
});

// Evertreen forest.
task(async () => {
  const { ctx, page } = await open("/sustainability", { width: 1440, theme: "dark" });
  const f = page.locator('[data-part="evertreen-embed"] iframe');
  await f.scrollIntoViewIfNeeded().catch(() => {});
  // Evertreen's own page takes 4 to 11 seconds to fill, so wait for its words, up to 25 seconds.
  let words = 0;
  for (let i = 0; i < 25 && words <= 20; i++) {
    await page.waitForTimeout(1000);
    const frame = page.frames().find((x) => x.url().includes("evertreen.com/forest"));
    words = frame ? (await frame.evaluate(() => document.body.innerText.length).catch(() => 0)) : 0;
  }
  const box = await f.boundingBox().catch(() => null);
  record(!!box && box.height > 300 && words > 20, "Evertreen forest shows on /sustainability", `frame ${box ? Math.round(box.width) + "x" + Math.round(box.height) : "missing"}, ${words} characters inside`);
  await f.screenshot({ path: path.join(shots, "evertreen-1440.png") }).catch(() => {});
  await ctx.close();
  const m = await open("/sustainability", { width: 375, theme: "light" });
  const f2 = m.page.locator('[data-part="evertreen-embed"] iframe');
  await f2.scrollIntoViewIfNeeded().catch(() => {});
  await m.page.waitForTimeout(4000);
  await f2.screenshot({ path: path.join(shots, "evertreen-375-light.png") }).catch(() => {});
  await m.ctx.close();
});

// /services#seo-geo lands on that service; the old name lands too.
for (const hash of ["seo-geo", "seo-marketing"]) task(async () => {
  const { ctx, page } = await open("/services#" + hash, { width: 1440, theme: "dark" });
  await page.waitForTimeout(1500);
  const top = await page.evaluate(() => { const el = document.getElementById("seo-geo"); return el ? Math.round(el.getBoundingClientRect().top) : null; });
  record(top !== null && top > -200 && top < 400, `/services#${hash} lands on the SEO and GEO service`, `its top at ${top}px`);
  await ctx.close();
});

// The 404 page, at the top level and at a deeper address (its components must still load from the site root).
for (const lost of ["/anything-else", "/anything/else"]) task(async () => {
  const { ctx, page, res } = await open(lost, { width: 1440, theme: "dark" });
  await page.waitForFunction(() => /Birmingham/.test(document.querySelector("#dc-root").innerText), null, { timeout: 30000 }).catch(() => {});
  const txt = await page.evaluate(() => document.querySelector("#dc-root").innerText);
  record(res.status() === 404 && /Birmingham/.test(txt) && /giants get lost/i.test(txt), `${lost} shows the 404 page with a 404 status`, `status ${res.status()}`);
  await ctx.close();
});

// Weak signal: with the parts inside each page, its header and its footer (logo, buttons, calendar) and /mic's own stylesheet held back, each page as first drawn
// on a 320px phone has its styles and is no wider than the screen, so no loading placeholder pushes it sideways.
for (const url of PAGES) task(async () => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 812 } });
  const page = await ctx.newPage();
  let held = 0, release;
  const later = new Promise((ok) => { release = ok; });
  await page.route(/\/(?!\w*Page\.dc|SiteHeader|SiteFooter|CtaBand)\w+\.dc(\.html)?$/, async (r) => { held++; await later; await r.continue().catch(() => {}); });
  await page.route("**/mic.css", async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue().catch(() => {}); });
  await page.goto(base + url, { waitUntil: "commit", timeout: 90000 });
  await page.waitForFunction(() => document.querySelector("#dc-root h1, #dc-root h2"), null, { timeout: 60000 });
  await page.waitForTimeout(300);
  const seen = await page.evaluate(() => {
    const hero = document.querySelector("#dc-root .mic-hero");
    return { px: document.documentElement.scrollWidth - document.documentElement.clientWidth, waiting: document.querySelectorAll("#dc-root .sc-placeholder").length, bare: !!hero && getComputedStyle(hero).overflow !== "hidden" };
  });
  record(held > 0 && seen.waiting > 0 && seen.px <= 1 && !seen.bare, `${url} fits a phone while its parts load`, seen.bare ? "drew without its styles" : `overflows by ${seen.px}px, ${seen.waiting} parts waiting`);
  release();
  await ctx.close();
});

// The narrowest phones (320px): the shared header fits, so no page slides sideways.
for (const url of ["/", "/contact", "/mic"]) task(async () => {
  const { ctx, page } = await open(url, { width: 320, theme: "dark" });
  await page.waitForSelector("#dc-root [data-part=menu-button]", { timeout: 30000 });
  const px = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  record(px <= 0, `${url} fits a 320px phone`, `overflows by ${px}px`);
  await ctx.close();
});

// The safety net: when the drawn page is late or never comes, the plain copy shows; when it arrives, it takes over.
for (const [what, late] of [["never arrives", null], ["arrives after 7 seconds", 7000]]) task(async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await ctx.newPage();
  await page.route(/\/WorkPage\.dc/, async (r) => { if (late === null) return r.abort(); await new Promise((ok) => setTimeout(ok, late)); await r.continue().catch(() => {}); });
  await page.goto(base + "/work", { waitUntil: "commit" });
  const plain = await page.locator("#sgs-static h1").waitFor({ state: "visible", timeout: 15000 }).then(() => true).catch(() => false);
  let ok = plain;
  if (late !== null) {
    await page.locator("#dc-root h1").first().waitFor({ state: "visible", timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(500);
    ok = plain && await page.locator("#dc-root h1").first().isVisible() && !(await page.locator("#sgs-static").isVisible());
  }
  record(ok, `the plain copy covers a drawn page that ${what}`);
  await ctx.close();
});

// Home film: frames load and change as the page scrolls.
task(async () => {
  const { ctx, page } = await open("/", { width: 1440, theme: "dark" });
  const frames = new Set();
  page.on("request", (r) => { const m = r.url().match(/film-(hero|roots)-\d+\.webp/); if (m) frames.add(m[0]); });
  for (let y = 0; y < 6000; y += 300) { await page.mouse.wheel(0, 300); await page.waitForTimeout(120); }
  await page.waitForTimeout(1000);
  record(frames.size >= 10, "Home film loads its frames as it scrolls", `${frames.size} frames fetched`);
  await ctx.close();
});

// A Services video plays when reached.
task(async () => {
  const { ctx, page } = await open("/services", { width: 1440, theme: "dark" });
  let playing = false;
  for (let y = 0; y < 9000 && !playing; y += 400) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(250);
    playing = await page.evaluate(() => [...document.querySelectorAll("video")].some((v) => v.currentTime > 0 && !v.paused));
  }
  record(playing, "a Services video plays when it is reached");
  await ctx.close();
});

// The About film plays when it is reached, and nothing on /about pins the scroll.
task(async () => {
  const { ctx, page } = await open("/about", { width: 1440, theme: "dark" });
  const pins = await page.evaluate(() => document.querySelectorAll("#dc-root [data-pin]").length);
  const vid = page.locator('[data-part="bfg-film"] video');
  await vid.scrollIntoViewIfNeeded();
  let t = 0;
  for (let i = 0; i < 20 && t === 0; i++) { await page.waitForTimeout(300); t = await vid.evaluate((v) => v.currentTime).catch(() => 0); }
  record(pins === 0 && t > 0, "the About film plays when reached, with no pinned scroll", `pinned sections ${pins}, played to ${t.toFixed(2)}s`);
  await ctx.close();
});

// /mic: Copy button, PDF, contact card, MIC draft link.
task(async () => {
  const { ctx, page } = await open("/mic", { width: 375, theme: "dark" });
  const copy = page.locator("#dc-root button", { hasText: /^\s*Copy/ }).first();
  let copied = "";
  if (await copy.count()) {
    await copy.scrollIntoViewIfNeeded();
    await copy.click();
    await page.waitForTimeout(500);
    copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  }
  record(copied.length > 40, "/mic Copy button copies its prompt", copied.slice(0, 60));
  const links = await page.evaluate(() => [...document.querySelectorAll("#dc-root a")].map((a) => ({ href: a.getAttribute("href"), text: a.innerText.trim().slice(0, 60), download: a.hasAttribute("download") })));
  const pdf = links.find((l) => /ai-cheat-sheet-mic-gala-2026\.pdf$/.test(l.href || ""));
  const vcf = links.find((l) => /ibraheem-mustafa\.vcf$/.test(l.href || ""));
  const draft = links.find((l) => /palegreen-goose-450620\.hostingersite\.com/.test(l.href || ""));
  for (const [what, l, type] of [["PDF", pdf, /pdf/], ["contact card", vcf, /vcard/]]) {
    if (!l) { record(false, `/mic links its ${what}`, "no link"); continue; }
    const r = await page.request.get(new URL(l.href, base + "/mic").href);
    record(r.status() === 200 && type.test(r.headers()["content-type"] || ""), `/mic ${what} downloads`, `${l.href} ${r.status()} ${r.headers()["content-type"]}`);
  }
  record(!!draft, "/mic links the MIC draft site", draft ? draft.href : "no link");
  await ctx.close();
});


// Cookie banner and analytics consent (the contact endpoint is stubbed, so no real message is sent).
const consentOut = [];
async function ctxFor(w) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 850 } });
  const google = [];
  ctx.on("request", (r) => { if (/googletagmanager|google-analytics/.test(r.url())) google.push(r.url().slice(0, 70)); });
  await ctx.route("**/api/contact", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  return { ctx, google };
}
// 1-2: fresh visit at 375, banner and lift, then Reject.
task(async () => {
  const { ctx, google } = await ctxFor(375); const p = await ctx.newPage();
  await p.goto(base + "/", { waitUntil: "load" }); await p.waitForTimeout(1500);
  const shown = await p.locator('[data-part="cookie-banner"]').isVisible();
  const lift = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--sgs-float-lift"));
  const wa = await p.locator('[data-part="whatsapp-float"]').boundingBox(); const bn = await p.locator('[data-part="cookie-banner"]').boundingBox();
  const overlap = wa && bn && wa.y + wa.height > bn.y;
  await p.screenshot({ path: "E:/sgs-tmp/sgs-fixes/banner-375.png" });
  await p.click('[data-part="cookie-banner"] button[data-consent="denied"]'); await p.waitForTimeout(400);
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(1200);
  const again = await p.locator('[data-part="cookie-banner"]').count();
  consentOut.push(["fresh visit shows the banner", shown], ["WhatsApp lifted above it on a phone (" + lift.trim() + ")", !overlap], ["after Reject and reload: no banner", again === 0], ["no Google request after Reject", google.length === 0]);
  // Cookie settings reopens
  await p.locator('a[href="#cookie-settings"]').first().scrollIntoViewIfNeeded(); await p.locator('a[href="#cookie-settings"]').first().click(); await p.waitForTimeout(300);
  consentOut.push(["Cookie settings reopens the banner", await p.locator('[data-part="cookie-banner"]').isVisible()]);
  await ctx.close();
});
// 3-5: Accept at 1440, GTM loads, form lead pushed.
task(async () => {
  const { ctx, google } = await ctxFor(1440); const p = await ctx.newPage();
  await p.goto(base + "/contact", { waitUntil: "load" }); await p.waitForTimeout(1500);
  const before = google.length;
  await p.screenshot({ path: "E:/sgs-tmp/sgs-fixes/banner-1440.png" });
  await p.click('[data-part="cookie-banner"] button[data-consent="granted"]'); await p.waitForTimeout(2500);
  consentOut.push(["nothing from Google before Accept", before === 0], ["GTM loads after Accept", google.some((u) => /gtm\.js\?id=GTM-TVZZV596/.test(u))]);
  const f = p.locator('form[data-part="contact-form"]');
  await f.locator('input[name="name"]').fill("Test"); await f.locator('input[name="email"]').fill("test@example.com"); await f.locator('textarea[name="message"]').fill("test");
  await f.locator('button[type="submit"]').click(); await p.waitForTimeout(1500);
  const lead = await p.evaluate(() => window.dataLayer.filter((x) => x && x.event === "generate_lead").map((x) => x.lead_source));
  consentOut.push(["form send pushes generate_lead (contact_form)", lead.includes("contact_form")]);
  await p.reload({ waitUntil: "load" }); await p.waitForTimeout(1500);
  consentOut.push(["accepted visitor: no banner, GTM loads again", (await p.locator('[data-part="cookie-banner"]').count()) === 0 && google.filter((u) => /gtm\.js/.test(u)).length >= 2]);
  await ctx.close();
});
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let fn; (fn = tasks.shift());) await fn().catch((e) => record(false, "a check stopped early", [e.message.split("\n")[0], (e.message.match(/navigating to "[^"]+"/) || [""])[0]].filter(Boolean).join(" ")));
}));
for (const [what, ok] of consentOut) record(ok, "consent: " + what);
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length} of ${results.length} checks pass on ${base}; screenshots in ${shots}`);
process.exit(failed.length ? 1 : 0);
