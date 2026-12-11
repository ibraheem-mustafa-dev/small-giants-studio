// Full-page screenshots for the stall portfolio loop (02-marketing/mic-gala-2026/notes/portfolio-loop in small-giants-business). Usage: node scripts/portfolio-loop-shots.mjs <outdir> [sgs mamas eyecare indus mic]
import { chromium } from "playwright";
const out = process.argv[2];
const only = process.argv.slice(3);
const sites = [
  ["sgs", "https://smallgiantsstudio.co.uk/"],
  ["mamas", "https://mamasmunches.com/"],
  ["eyecare", "https://darkcyan-grouse-898606.hostingersite.com/"],
  ["indus", "https://lavender-dinosaur-183533.hostingersite.com/"],
  ["mic", "https://palegreen-goose-450620.hostingersite.com/"],
];
const browser = await chromium.launch();
for (const [name, url] of sites.filter(([n]) => !only.length || only.includes(n))) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", colorScheme: "light" });
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  } catch (e) { console.log(name, "goto", e.message.split("\n")[0]); }
  // Answer any cookie banner (Reject where offered) so it does not cover the page.
  for (const label of [/^reject( all)?$/i, /^accept( all)?$/i]) {
    const b = page.getByRole("button", { name: label }).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(800); break; }
  }
  // Walk down the page so lazy images load, then return to the top.
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 600) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(150); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log(name, h);
  await ctx.close();
}
await browser.close();
