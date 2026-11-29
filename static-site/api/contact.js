// The contact form's endpoint (site-config.js formEndpoint '/api/contact'). It takes the form's JSON
// { name, email, phone, found, message, interests: [...], website }, drops a message whose hidden `website` field
// is filled in (only bots fill it), checks the fields, and passes the message to the same Formspree form the
// previous site used, which emails it to the studio. It answers { ok: true } when Formspree accepts the message;
// any other answer makes the page fall back to the visitor's own email app, so an enquiry is never lost.
const FORMSPREE = "https://formspree.io/f/xeeloran";
const SITE = "https://smallgiantsstudio.co.uk";
// The live site, this project's own preview deployments (they end in the team's slug) and local development.
const ALLOWED_ORIGIN = /^https:\/\/((www\.)?smallgiantsstudio\.co\.uk|small-giants-studio-[a-z0-9]+-ibraheem-mustafas-projects\.vercel\.app)$|^http:\/\/localhost(:\d+)?$/;

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }
  const origin = req.headers.origin;
  // Browsers always send Origin on a POST, so a request without one is not from the form.
  if (!origin || !ALLOWED_ORIGIN.test(origin)) return res.status(403).json({ ok: false });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || typeof body !== "object") return res.status(400).json({ ok: false });

  // The hidden field: answer as if sent, so a bot learns nothing, and send nothing.
  if (text(body.website, 500)) return res.status(200).json({ ok: true });

  const name = text(body.name, 200);
  const email = text(body.email, 254);
  const message = text(body.message, 5000);
  const phone = text(body.phone, 50);
  const found = text(body.found, 200);
  const interests = Array.isArray(body.interests)
    ? body.interests.filter((x) => typeof x === "string").slice(0, 12).map((x) => x.trim().slice(0, 100))
    : [];
  if (!name || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false });

  try {
    const r = await fetch(FORMSPREE, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Referer: SITE + "/contact" },
      body: JSON.stringify({
        name,
        email,
        phone,
        source: found,
        interests: interests.join(", ") || "Not specified",
        message,
        _subject: "Website enquiry from " + name,
        _replyto: email,
      }),
    });
    if (!r.ok) {
      console.error("formspree refused", r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ ok: false });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("formspree unreachable", err && err.message);
    return res.status(502).json({ ok: false });
  }
};
