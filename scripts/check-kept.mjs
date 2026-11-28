// Refuses a site that breaks what must survive a redesign: the printed QR paths, the MIC stall page and every
// address search engines and old links know.
//   node scripts/check-kept.mjs <base url>              e.g. http://localhost:3000 or a Vercel preview URL
//   node scripts/check-kept.mjs --write-manifest        records public/mic's files after the stall page is re-synced
// Checks, each PASS or FAIL, exit 1 on any FAIL:
// - /hello answers 302 to /mic (a temporary forward, so it can be repointed per event);
// - /mic and every file under it are served byte-identical to scripts/kept-manifest.json, /mic with its own
//   Content-Security-Policy that allows the Cal.com calendar;
// - every address in the manifest's knownUrls answers 200, or a 301/308 that ends on a 200;
// - every address in sitemap.xml answers 200 directly, and robots.txt answers 200.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const manifestPath = path.join(root, "scripts", "kept-manifest.json");
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

function micFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? micFiles(p, base) : [path.relative(base, p).split(path.sep).join("/")];
  });
}

if (process.argv[2] === "--write-manifest") {
  const micDir = path.join(root, "public", "mic");
  const prev = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};
  const mic = Object.fromEntries(micFiles(micDir).sort().map((f) => [f, sha(fs.readFileSync(path.join(micDir, f)))]));
  fs.writeFileSync(manifestPath, JSON.stringify({ knownUrls: prev.knownUrls || [], mic }, null, 2) + "\n");
  console.log(`wrote ${manifestPath}: ${Object.keys(mic).length} MIC files`);
  process.exit(0);
}

const base = (process.argv[2] || "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("usage: node scripts/check-kept.mjs <base url> | --write-manifest");
  process.exit(2);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const results = [];
const record = (ok, what, detail = "") => results.push({ ok, what, detail });
const get = (p) => fetch(base + p, { redirect: "manual", headers: { "user-agent": "sgs-kept-check" } });

async function resolves(p) {
  let url = p;
  for (let hop = 0; hop < 4; hop++) {
    const res = await get(url);
    if (res.status === 200) return { ok: true, detail: hop ? `-> ${url}` : "200" };
    if ([301, 308].includes(res.status)) {
      const loc = new URL(res.headers.get("location"), base + url);
      url = loc.pathname + loc.search;
      continue;
    }
    return { ok: false, detail: `${res.status}${hop ? ` at ${url}` : ""}` };
  }
  return { ok: false, detail: "too many redirects" };
}

const hello = await get("/hello");
const helloTo = hello.headers.get("location") || "";
record(hello.status === 302 && /\/mic\/?$/.test(new URL(helloTo || "/", base).pathname), "/hello forwards 302 to /mic", `${hello.status} ${helloTo}`);

const mic = await get("/mic");
const micCsp = mic.headers.get("content-security-policy") || "";
const micBody = Buffer.from(await mic.arrayBuffer());
record(mic.status === 200 && sha(micBody) === manifest.mic["index.html"], "/mic serves the stall page unchanged", `${mic.status}`);
record(micCsp.includes("frame-src https://app.cal.com"), "/mic keeps its own Content-Security-Policy", micCsp.slice(0, 60));
for (const [file, hash] of Object.entries(manifest.mic)) {
  if (file === "index.html") continue;
  const res = await get(`/mic/${file.split("/").map(encodeURIComponent).join("/")}`);
  const body = Buffer.from(await res.arrayBuffer());
  record(res.status === 200 && sha(body) === hash, `/mic/${file} unchanged`, `${res.status}`);
}

for (const p of manifest.knownUrls) {
  const r = await resolves(p);
  record(r.ok, `${p} still answers`, r.detail);
}

const sitemap = await get("/sitemap.xml");
const locs = sitemap.status === 200 ? [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname) : [];
record(sitemap.status === 200 && locs.length > 0, "sitemap.xml lists pages", `${sitemap.status}, ${locs.length} pages`);
for (const p of locs) {
  const res = await get(p);
  record(res.status === 200, `sitemap ${p} answers 200`, `${res.status}`);
}
const robots = await get("/robots.txt");
record(robots.status === 200, "robots.txt answers", `${robots.status}`);

const failed = results.filter((r) => !r.ok);
const shown = process.argv.includes("--verbose") ? results : failed;
for (const r of shown) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.what}  (${r.detail})`);
console.log(`${results.length - failed.length} of ${results.length} checks pass on ${base}`);
process.exit(failed.length ? 1 : 0);
