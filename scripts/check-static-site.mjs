// Browser check of the static site (static-site/) on any base URL: a local `vercel dev`, a preview or the live domain.
//   node scripts/check-static-site.mjs <base url> [--shots <folder>]
// For every page at 375 and 1440 wide, in the dark and the light theme: the page answers 200 and draws, no console
// errors or failed requests, nothing is fetched from a host outside the allowed list (Cal.com and Evertreen are the
// only outside hosts), the display font loads and nothing overflows sideways. Then the behaviours DEPLOY.md lists:
// the phone menu, the theme switch and that it is remembered, the Cal.com calendar on /contact in both themes,
// the Evertreen forest, /services#seo-geo, the 404 page, the Home film, a Services video, and on /mic the Copy
// button, the PDF, the contact card and the MIC draft link. Prints PASS or FAIL per check; exit 1 on any FAIL.
import { chromium } from "playwright";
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
  await ctx.addInitScript((t) => { try { if (!sessionStorage.getItem("sgs-check")) { localStorage.setItem("sgs-theme", t); sessionStorage.setItem("sgs-check", "1"); } } catch (e) {} }, theme);
  const page = await ctx.newPage();
  const errors = [], outside = [], failed = [];
  // A page's raw template is parsed once before it draws, so the browser asks for image addresses that are still
  // template holes ("/{{ heroPoster }}"); those 404s come from the design runtime, are counted apart and not failed.
  const holes = new Set();
  page.on("response", (r) => { if (r.status() === 404 && r.url().includes("%7B%7B")) holes.add(decodeURIComponent(new URL(r.url()).pathname)); });
  page.on("console", (m) => { if (m.type() === "error" && !(/status of 404/.test(m.text()) && /%7B%7B/.test(m.location().url || ""))) errors.push(m.text().slice(0, 160)); });
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  // Only the page's own requests: what an embedded frame (Evertreen, Cal.com) loads inside itself is the provider's.
  page.on("request", (r) => { const h = new URL(r.url()).host; if (h && !allowedHost(h) && r.frame() === page.mainFrame()) outside.push(h); });
  page.on("requestfailed", (r) => { if (allowedHost(new URL(r.url()).host) && new URL(r.url()).host === own) failed.push(r.url().replace(base, "")); });
  const res = await page.goto(base + url, { waitUntil: "load", timeout: 90000 });
  await page.waitForFunction(() => document.querySelector("#dc-root") && document.querySelector("#dc-root").innerText.length > 100, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  return { ctx, page, res, errors, outside, failed, holes };
}

for (const url of PAGES) {
  for (const width of [375, 1440]) {
    for (const theme of ["dark", "light"]) {
      const { ctx, page, res, errors, outside, failed, holes } = await open(url, { width, theme });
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
      record(!bad.length, `${url} at ${width} in ${theme}`, bad.concat(holes.size ? [`(not failed: ${holes.size} template-hole 404s)`] : []).join("; "));
      if (url === "/" || url === "/mic") await page.screenshot({ path: path.join(shots, `${url === "/" ? "home" : "mic"}-${width}-${theme}.png`) });
      await ctx.close();
    }
  }
}

// The Cal.com calendar on /contact, both themes, both widths.
for (const width of [375, 1440]) {
  for (const theme of ["dark", "light"]) {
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
  }
}

// Theme switch and memory, the phone menu.
{
  const { ctx, page } = await open("/", { width: 375, theme: "dark" });
  const toggle = page.locator('button[aria-label*="theme" i], button[aria-label*="light" i], button[aria-label*="dark" i]').first();
  const menu = page.locator('button[aria-expanded][aria-label*="menu" i], button[aria-controls][aria-expanded]').first();
  if (await menu.count()) {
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
}

// Evertreen forest.
{
  const { ctx, page } = await open("/sustainability", { width: 1440, theme: "dark" });
  const f = page.locator('[data-part="evertreen-embed"] iframe');
  await f.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(4000);
  const box = await f.boundingBox().catch(() => null);
  const frame = page.frames().find((x) => x.url().includes("evertreen.com/forest"));
  const words = frame ? (await frame.evaluate(() => document.body.innerText.length).catch(() => 0)) : 0;
  record(!!box && box.height > 300 && words > 20, "Evertreen forest shows on /sustainability", `frame ${box ? Math.round(box.width) + "x" + Math.round(box.height) : "missing"}, ${words} characters inside`);
  await f.screenshot({ path: path.join(shots, "evertreen-1440.png") }).catch(() => {});
  await ctx.close();
  const m = await open("/sustainability", { width: 375, theme: "light" });
  const f2 = m.page.locator('[data-part="evertreen-embed"] iframe');
  await f2.scrollIntoViewIfNeeded().catch(() => {});
  await m.page.waitForTimeout(4000);
  await f2.screenshot({ path: path.join(shots, "evertreen-375-light.png") }).catch(() => {});
  await m.ctx.close();
}

// /services#seo-geo lands on that service; the old name lands too.
for (const hash of ["seo-geo", "seo-marketing"]) {
  const { ctx, page } = await open("/services#" + hash, { width: 1440, theme: "dark" });
  await page.waitForTimeout(1500);
  const top = await page.evaluate(() => { const el = document.getElementById("seo-geo"); return el ? Math.round(el.getBoundingClientRect().top) : null; });
  record(top !== null && top > -200 && top < 400, `/services#${hash} lands on the SEO and GEO service`, `its top at ${top}px`);
  await ctx.close();
}

// The 404 page.
{
  const { ctx, page, res } = await open("/anything-else", { width: 1440, theme: "dark" });
  const txt = await page.evaluate(() => document.body.innerText);
  record(res.status() === 404 && /giants get lost/i.test(txt), "/anything-else shows the 404 page with a 404 status", `status ${res.status()}`);
  await ctx.close();
}

// Home film: frames load and change as the page scrolls.
{
  const { ctx, page } = await open("/", { width: 1440, theme: "dark" });
  const frames = new Set();
  page.on("request", (r) => { const m = r.url().match(/film-(hero|roots)-\d+\.webp/); if (m) frames.add(m[0]); });
  for (let y = 0; y < 6000; y += 300) { await page.mouse.wheel(0, 300); await page.waitForTimeout(120); }
  await page.waitForTimeout(1000);
  record(frames.size >= 10, "Home film loads its frames as it scrolls", `${frames.size} frames fetched`);
  await ctx.close();
}

// A Services video plays when reached.
{
  const { ctx, page } = await open("/services", { width: 1440, theme: "dark" });
  let playing = false;
  for (let y = 0; y < 9000 && !playing; y += 400) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(250);
    playing = await page.evaluate(() => [...document.querySelectorAll("video")].some((v) => v.currentTime > 0 && !v.paused));
  }
  record(playing, "a Services video plays when it is reached");
  await ctx.close();
}

// /mic: Copy button, PDF, contact card, MIC draft link.
{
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
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length} of ${results.length} checks pass on ${base}; screenshots in ${shots}`);
process.exit(failed.length ? 1 : 0);
