// Finds hover changes that switch instantly. Each control is really put into :hover (DevTools' own force-state), once with
// animation off to read what the hover changes, and each changed property must be covered by a transition with a duration.
export async function instantHovers(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  await page.evaluate(() => {
    const PROPS = ["color", "background-color", "background-image", "border-top-color", "border-bottom-color", "border-left-color", "border-right-color", "opacity", "transform", "translate", "scale", "rotate", "box-shadow", "filter", "column-gap", "row-gap", "padding-left", "padding-right", "padding-top", "text-decoration-line", "text-decoration-color", "fill", "stroke"];
    const INHERITED = new Set(["color", "fill", "stroke"]);
    window.__hv = {
      style: Object.assign(document.createElement("style"), { textContent: "*,*::before,*::after{transition:none!important;animation-play-state:paused!important}" }),
      parts(el) { return [[el, null], [el, "::before"], [el, "::after"], ...[...el.querySelectorAll("*")].slice(0, 60).map((d) => [d, null])]; },
      read(el) { return this.parts(el).map(([n, ps]) => { const c = getComputedStyle(n, ps); return PROPS.map((p) => c.getPropertyValue(p)); }); },
      transitions(el) { return this.parts(el).map(([n, ps]) => { const c = getComputedStyle(n, ps); return [c.transitionProperty.split(", "), c.transitionDuration.split(", ").map(parseFloat)]; }); },
      compare(el, tr, a, b) {
        // The same but for a hair's breadth: an entrance or the logo's own movement still settling, not a hover change.
        const nums = (v) => (v.match(/-?[\d.]+(e-?\d+)?/g) || []).map(Number), words = (v) => v.replace(/-?[\d.]+(e-?\d+)?/g, "#");
        const near = (x, y) => { const m = nums(x), n = nums(y); return m.length > 0 && m.length === n.length && words(x) === words(y) && m.every((v, q) => Math.abs(v - n[q]) < 0.02); };
        const short = { "column-gap": "gap", "row-gap": "gap", "text-decoration-line": "-", "text-decoration-color": "text-decoration-color" }, out = [];
        this.parts(el).forEach(([n, ps], i) => PROPS.forEach((p, j) => {
          if (a[i][j] === b[i][j] || near(a[i][j], b[i][j]) || (i > 0 && !ps && INHERITED.has(p))) return;
          const col = PROPS.indexOf("color"); if (/color$/.test(p) && p !== "color" && a[i][j] === a[i][col] && b[i][j] === b[i][col]) return; // follows the text colour
          if (/^(::before|::after)$/.test(ps || "") && getComputedStyle(n, ps).content === "none") return;
          const [tp, td] = tr[i]; if (p === 'background-image' && tp.some((t, q) => /^--/.test(t) && td[q % td.length] > 0)) return; // painted by an animated custom property
          const k = tp.findIndex((t) => t === "all" || t === p || t === short[p] || p.startsWith(t + "-") || (t === "border-color" && /^border-.*-color$/.test(p)));
          if (p !== "text-decoration-line" && k > -1 && td[k % td.length] > 0) return;
          out.push(`${p} ${a[i][j]} -> ${b[i][j]}${i && !ps ? " on its " + n.tagName.toLowerCase() : ps || ""}`);
        }));
        return out;
      },
    };
    let i = 0; for (const e of document.querySelectorAll("a,button,summary,input,textarea,[data-tilt],[class*=scp],.mic-prompt,.mic-portfolio-card")) if (!e.closest("#sgs-static") && e.getClientRects().length) e.setAttribute("data-hv", i++);
  });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "[data-hv]" });
  const found = new Set();
  for (const nodeId of nodeIds) {
    const { object } = await cdp.send("DOM.resolveNode", { nodeId });
    const call = (fn, ...args) => cdp.send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: fn, arguments: args.map((value) => ({ value })), returnByValue: true }).then((r) => r.result.value);
    // A hit counts only if it happens again a moment later: something else that was finishing just then (the logo's entrance) will not.
    let out = null;
    for (let go = 0; go < 2; go++) {
      if (go) { if (!out) break; await page.waitForTimeout(1500); }
      await call("function(){const h=window.__hv;this.__t=h.transitions(this);document.head.appendChild(h.style);this.__a=h.read(this)}");
      await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["hover"] });
      out = await call("function(){const h=window.__hv;const o=h.compare(this,this.__t,this.__a,h.read(this));return o.length?{o,who:this.tagName.toLowerCase()+' \"'+(this.innerText||this.getAttribute('aria-label')||this.getAttribute('data-part')||'').trim().replace(/\\s+/g,' ').slice(0,34)+'\" in '+(this.closest('[data-sc-name]')?.getAttribute('data-sc-name')||'page')}:null}");
      await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
      await call("function(){window.__hv.style.remove()}");
    }
    if (out) for (const x of out.o) found.add(`${out.who}: ${x}`);
  }
  return { controls: nodeIds.length, found: [...found] };
}
