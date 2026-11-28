// Compares a Claude Design draft page with the built page that ports it, at each width.
//   node scripts/compare-draft.mjs --draft-dir <handoff folder> --draft "Home.dc.html" --page http://localhost:3000/ --name home
//   node scripts/compare-draft.mjs --draft-url <served draft url> --page <url> --name about --widths 375,768,1440
// For each width it opens both pages with reduced motion, scrolls through them so scroll-triggered reveals run,
// takes a full-page screenshot of each and writes <out>/<name>/<width>-pair.png (draft left, port right) and
// <width>-diff.png. It prints each width's page heights and the share of differing pixels over the shared height,
// then the words the draft shows that the port does not, and the reverse. The numbers are a diagnostic: the side by
// side and Bean's eye close a page. A draft loads React and Babel from unpkg.com, so this needs the network.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
    return acc;
  }, []),
);
if (!args.page || !(args["draft-url"] || (args["draft-dir"] && args.draft))) {
  console.error("usage: --page <url> and either --draft-url <url> or --draft-dir <folder> --draft <file.dc.html>; optional --name, --widths, --out");
  process.exit(2);
}
const widths = String(args.widths || "375,768,1440").split(",").map(Number);
const name = String(args.name || "page");
const out = path.resolve(String(args.out || "E:/sgs-tmp/sgs-port/compare"), name);
fs.mkdirSync(out, { recursive: true });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".woff2": "font/woff2", ".mp4": "video/mp4", ".webm": "video/webm" };

// Serves the handoff folder over HTTP: the draft runtime re-fetches its own file, so file:// fails.
function serveFolder(root) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = path.resolve(base, "." + rel);
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function settle(page, url, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(url, { waitUntil: "networkidle", timeout: 90000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  // Scroll in steps so every scroll-triggered reveal and lazy image runs, then return to the top.
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.6));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
}

async function words(page) {
  const text = await page.evaluate(() => document.body.innerText || "");
  const counts = new Map();
  for (const w of text.toLowerCase().replace(/[’']/g, "'").split(/[^a-z0-9£%'&@.-]+/)) {
    const t = w.replace(/^[.'-]+|[.'-]+$/g, "");
    if (t.length > 1) counts.set(t, (counts.get(t) || 0) + 1);
  }
  return counts;
}

function missing(a, b) {
  const list = [];
  for (const [w, n] of a) if ((b.get(w) || 0) < n) list.push(n - (b.get(w) || 0) > 1 ? `${w} x${n - (b.get(w) || 0)}` : w);
  return list;
}

let server;
let draftUrl = args["draft-url"];
if (!draftUrl) {
  server = await serveFolder(args["draft-dir"]);
  draftUrl = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(args.draft)}`;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ reducedMotion: "reduce", deviceScaleFactor: 1 });
const draft = await ctx.newPage();
const port = await ctx.newPage();
const rows = [];
let draftWords;
let portWords;
try {
  for (const width of widths) {
    await settle(draft, draftUrl, width);
    await settle(port, String(args.page), width);
    const a = PNG.sync.read(await draft.screenshot({ fullPage: true }));
    const b = PNG.sync.read(await port.screenshot({ fullPage: true }));
    const h = Math.min(a.height, b.height);
    const w = Math.min(a.width, b.width);
    const crop = (img) => {
      const c = new PNG({ width: w, height: h });
      PNG.bitblt(img, c, 0, 0, w, h, 0, 0);
      return c;
    };
    const [ca, cb] = [crop(a), crop(b)];
    const diff = new PNG({ width: w, height: h });
    const changed = pixelmatch(ca.data, cb.data, diff.data, w, h, { threshold: 0.1 });
    fs.writeFileSync(path.join(out, `${width}-diff.png`), PNG.sync.write(diff));
    const gap = 24;
    const pair = new PNG({ width: a.width + b.width + gap, height: Math.max(a.height, b.height) });
    for (let i = 0; i < pair.data.length; i += 4) pair.data.set([255, 0, 255, 255], i);
    PNG.bitblt(a, pair, 0, 0, a.width, a.height, 0, 0);
    PNG.bitblt(b, pair, 0, 0, b.width, b.height, a.width + gap, 0);
    fs.writeFileSync(path.join(out, `${width}-pair.png`), PNG.sync.write(pair));
    rows.push({ width, draftHeight: a.height, portHeight: b.height, differingPixels: `${((100 * changed) / (w * h)).toFixed(1)}%` });
    if (width === Math.max(...widths)) {
      draftWords = await words(draft);
      portWords = await words(port);
    }
  }
} finally {
  await browser.close();
  if (server) server.close();
}

console.table(rows);
const lost = missing(draftWords, portWords);
const added = missing(portWords, draftWords);
console.log(`Words in the draft but not the port (${lost.length}): ${lost.slice(0, 80).join(", ") || "none"}`);
console.log(`Words in the port but not the draft (${added.length}): ${added.slice(0, 80).join(", ") || "none"}`);
console.log(`Side by sides: ${out}`);
