// Screen recordings for the stall portfolio loop (02-marketing/mic-gala-2026/notes/portfolio-loop in small-giants-business).
// Each page is opened in Google Chrome at 1440x900, its cookie banner answered, then scrolled smoothly from top to bottom
// while the screen is captured, so motion, animations and films show as a visitor sees them. On /services the scroll
// stops at each service until its film has played. Frames are written to <outdir>/<name>-frames and encoded to
// <outdir>/<name>.mp4 (H.264) with ffmpeg, keeping the real timing between frames.
// Usage: node scripts/portfolio-loop-record.mjs <outdir> [names...]
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const out = process.argv[2];
const only = process.argv.slice(3);
const W = 1440, H = 900, SPEED = 320; // scroll speed in pixels per second

const pages = [
  { name: "sgs-home", url: "https://smallgiantsstudio.co.uk/", stopAt: "[data-part='founder']" },
  { name: "sgs-services", url: "https://smallgiantsstudio.co.uk/services", films: true },
  { name: "mamas", url: "https://mamasmunches.com/" },
  { name: "mic", url: "https://palegreen-goose-450620.hostingersite.com/" },
  { name: "eyecare", url: "https://darkcyan-grouse-898606.hostingersite.com/" },
  { name: "indus", url: "https://lavender-dinosaur-183533.hostingersite.com/" },
];

// Runs inside the page: scroll smoothly from the current position to y at SPEED pixels per second.
const smoothTo = (args) => new Promise((done) => {
  const [y, speed] = args;
  // A site's own smooth scrolling would lag behind each step, so step instantly.
  document.documentElement.style.scrollBehavior = 'auto';
  document.body.style.scrollBehavior = 'auto';
  const from = window.scrollY, dist = y - from;
  if (Math.abs(dist) < 2) return done();
  const ms = Math.abs(dist) / speed * 1000, t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    window.scrollTo({ top: from + dist * k, behavior: 'instant' });
    if (k < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
});

const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required", "--hide-scrollbars"] });
for (const pg of pages.filter((p) => !only.length || only.includes(p.name))) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto(pg.url, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => console.log(pg.name, "goto", e.message.split("\n")[0]));
  for (const label of [/^reject( all)?$/i, /^accept( all)?$/i]) {
    const b = page.getByRole("button", { name: label }).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(800); break; }
  }
  // Warm up: walk the page once so lazy images load, then return to the top and let the hero settle.
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < full; y += 700) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(120); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.reload({ waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(1500);

  const dir = path.join(out, `${pg.name}-frames`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", async (f) => {
    const file = path.join(dir, `${String(frames.length).padStart(5, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, "base64"));
    frames.push({ file, t: f.metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });

  await page.waitForTimeout(3500); // the hero, still at the top
  if (pg.films) {
    const slugs = await page.evaluate(() => [...document.querySelectorAll("article[data-part='service']")].map((a) => a.id));
    for (const slug of slugs) {
      const y = await page.evaluate((s) => document.getElementById(s).getBoundingClientRect().top + window.scrollY, slug);
      await page.evaluate(smoothTo, [y, SPEED]);
      // Wait for this service's film to start and play to its end (up to 16 seconds).
      await page.waitForFunction((s) => { const v = document.querySelector(`video[data-film='${s}']`); return v && v.currentTime > 0.3; }, slug, { timeout: 6000 }).catch(() => {});
      await page.waitForFunction((s) => { const v = document.querySelector(`video[data-film='${s}']`); return !v || v.ended || v.currentTime >= v.duration - 0.1; }, slug, { timeout: 16000 }).catch(() => console.log(pg.name, slug, "film did not finish"));
      await page.waitForTimeout(1200);
    }
  } else {
    let end = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    if (pg.stopAt) { // end with this section centred on screen
      const y = await page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.top + window.scrollY + r.height / 2 - window.innerHeight / 2; }, pg.stopAt);
      if (y) end = Math.min(end, y);
    }
    await page.evaluate(smoothTo, [end, SPEED]);
    await page.waitForTimeout(2500);
  }
  await cdp.send("Page.stopScreencast");
  await page.waitForTimeout(300);

  // Encode with each frame held until the next one arrived, so the video keeps real time.
  const list = frames.map((f, k) => {
    const next = frames[k + 1] ? frames[k + 1].t : f.t + 1 / 30;
    return `file '${f.file.replace(/\\/g, "/")}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}`;
  }).join("\n") + `\nfile '${frames[frames.length - 1].file.replace(/\\/g, "/")}'\n`;
  const listFile = path.join(out, `${pg.name}-frames.txt`);
  fs.writeFileSync(listFile, list);
  const mp4 = path.join(out, `${pg.name}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile,
    "-vf", `fps=30,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=white`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", mp4]);
  const secs = frames.length ? frames[frames.length - 1].t - frames[0].t : 0;
  console.log(pg.name, `${frames.length} frames, ${secs.toFixed(1)}s, ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
  await ctx.close();
}
await browser.close();
