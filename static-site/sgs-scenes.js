/* Small Giants Studio: theme start-up and page motion.
   SGSScenes.setTheme('light' | 'dark') sets the theme on <html>, remembers it and tells the page (the 'sgs-theme' event).
   SGSMotion.attach(root, options) starts the scroll and pointer effects a page declares in its markup (see "page motion" below). */
(function () {
  'use strict';

  var root = document.documentElement;

  /* Entrance animations start a moment after the page first paints, so an element would show, vanish and then fade
     in. While JavaScript runs (the head script's "js" class) and motion is allowed, every [data-reveal] and
     [data-enter] stays hidden from the first paint until Motion.attach hands it to its animation (data-revealed).
     If the motion driver never starts, everything is shown after 4 seconds. */
  (function () {
    var css = '@media (prefers-reduced-motion: no-preference){html.js:not(.sgs-show-all) [data-reveal]:not([data-revealed]),html.js:not(.sgs-show-all) [data-enter]:not([data-revealed]){opacity:0!important}}';
    var st = document.createElement('style');
    st.setAttribute('data-sgs', 'reveal');
    st.textContent = css;
    document.head.appendChild(st);
    setTimeout(function () { if (!window.__sgsMotionOn) root.classList.add('sgs-show-all'); }, 4000);
  })();
  try {
    var saved = localStorage.getItem('sgs-theme');
    if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
  } catch (e) {}
  if (!root.getAttribute('data-theme')) root.setAttribute('data-theme', 'dark');

  /* "Still": reduced motion, or a frame far taller than the screen (the design canvas showing a whole page at once). */
  function tall() { return window.innerHeight > Math.max(1400, (window.screen && window.screen.height ? window.screen.height : 1000) * 1.25); }
  function isStill() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches || tall(); }

  function setTheme(mode) {
    mode = mode === 'light' ? 'light' : 'dark';
    root.setAttribute('data-theme', mode);
    try { localStorage.setItem('sgs-theme', mode); } catch (e) {}
    window.dispatchEvent(new Event('sgs-theme'));
  }

  /* ------------------------------------------------------------------ page motion
     One small driver every page shares. It reads plain attributes, so a page declares its motion in markup:
       data-pin="name"        a tall wrapper round a sticky [data-stage]; gets --p (0 to 1) as it scrolls through, and onPin(name, p)
       data-scrub             gets --p (0 to 1) from entering the bottom of the window to leaving the top
       data-hscroll           inside a pin: gets --travel, the px its row must slide to show its last item
       data-reveal="up|scale|left|right|clip|blur|flip"   plays once when it scrolls into view
       data-count="33"        counts up once when its block is revealed
       data-tilt="8"          leans towards the pointer in 3D, by up to that many degrees
     "Still" means reduced motion, or the design canvas showing the whole page at once: nothing pins and nothing scrubs. */
  var Motion = {
    still: isStill,
    attach: function (rootEl, opts) {
      opts = opts || {};
      window.__sgsMotionOn = true;
      var rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var all = function (sel) { return Array.prototype.slice.call(rootEl.querySelectorAll(sel)); };
      // A page's setup() has already started its [data-enter] animations (held at their first frame), so they can show.
      all('[data-enter]').forEach(function (el) { el.setAttribute('data-revealed', ''); });
      if (rm) all('[data-reveal]').forEach(function (el) { el.setAttribute('data-revealed', ''); });
      var clamp = function (v) { return Math.min(1, Math.max(0, v)); };
      var pins = all('[data-pin]'), scrubs = all('[data-scrub]'), rows = all('[data-hscroll]');
      var raf = 0, seen = [], gone = false;

      function measure() {
        rows.forEach(function (el) {
          var box = el.parentElement;
          el.style.setProperty('--travel', Math.max(0, el.scrollWidth - box.clientWidth).toFixed(0));
        });
      }
      function tick() {
        raf = 0;
        if (gone) return;
        var vh = window.innerHeight, still = rm || tall();
        pins.forEach(function (el, i) {
          var r = el.getBoundingClientRect();
          var stage = el.querySelector('[data-stage]');
          var len = r.height - (stage ? stage.offsetHeight : vh);
          var p = (still || len < 8) ? parseFloat(el.getAttribute('data-still') || '0') : clamp(-r.top / len);
          if (seen[i] !== p) {
            seen[i] = p;
            el.style.setProperty('--p', p.toFixed(4));
            if (opts.onPin) opts.onPin(el.getAttribute('data-pin'), p, el);
          }
        });
        scrubs.forEach(function (el) {
          var r = el.getBoundingClientRect();
          var p = still ? parseFloat(el.getAttribute('data-still') || '1') : clamp((vh - r.top) / (vh + r.height));
          el.style.setProperty('--p', p.toFixed(4));
        });
      }
      function queue() { if (!raf) raf = requestAnimationFrame(tick); }
      function onResize() { seen = []; measure(); queue(); }

      var EASE = 'cubic-bezier(.16,1,.3,1)';
      var FROM = {
        up: { opacity: 0, translate: '0 36px' },
        scale: { opacity: 0, scale: '0.9' },
        left: { opacity: 0, translate: '-48px 0' },
        right: { opacity: 0, translate: '48px 0' },
        clip: { clipPath: 'inset(0 0 100% 0)', translate: '0 24px' },
        blur: { opacity: 0, filter: 'blur(14px)', translate: '0 18px' },
        flip: { opacity: 0, transform: 'perspective(900px) rotateX(-55deg) translateY(30px)' }
      };
      var TO = {
        up: { opacity: 1, translate: '0 0' },
        scale: { opacity: 1, scale: '1' },
        left: { opacity: 1, translate: '0 0' },
        right: { opacity: 1, translate: '0 0' },
        clip: { clipPath: 'inset(-10% -10% -10% -10%)', translate: '0 0' },
        blur: { opacity: 1, filter: 'blur(0px)', translate: '0 0' },
        flip: { opacity: 1, transform: 'perspective(900px) rotateX(0deg) translateY(0px)' }
      };
      function count(n) {
        var to = parseFloat(n.getAttribute('data-count')) || 0, t0 = performance.now(), dur = 1500;
        (function step(now) {
          var k = Math.min(1, Math.max(0, (now - t0) / dur));
          n.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      }
      var io = null, mo = null;
      if (!rm) {
        io = new IntersectionObserver(function (entries) {
          entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            io.unobserve(e.target);
            var el = e.target, kind = el.getAttribute('data-reveal') || 'up';
            if (!FROM[kind]) kind = 'up';
            var sib = Array.prototype.filter.call(el.parentElement.children, function (x) { return x.hasAttribute('data-reveal'); });
            var delay = parseFloat(el.getAttribute('data-delay') || '0') + Math.min(sib.indexOf(el), 6) * 85;
            el.animate([FROM[kind], TO[kind]], { duration: kind === 'clip' ? 1000 : 850, delay: delay, easing: EASE, fill: 'backwards' });
            el.setAttribute('data-revealed', '');
            Array.prototype.forEach.call(el.querySelectorAll('[data-count]'), count);
            if (el.hasAttribute('data-count')) count(el);
          });
        }, { threshold: 0.12 });
        all('[data-reveal]').forEach(function (el) { io.observe(el); });
        // Parts drawn later (a sent message, a new tab) are hidden by the same rule, so they are watched too.
        if (window.MutationObserver) {
          mo = new MutationObserver(function (list) {
            list.forEach(function (m) {
              Array.prototype.forEach.call(m.addedNodes, function (n) {
                if (n.nodeType !== 1) return;
                var found = n.matches('[data-reveal]') ? [n] : [];
                found = found.concat(Array.prototype.slice.call(n.querySelectorAll('[data-reveal]')));
                found.forEach(function (el) { if (!el.hasAttribute('data-revealed')) io.observe(el); });
                if (n.matches('[data-enter]')) n.setAttribute('data-revealed', '');
                Array.prototype.forEach.call(n.querySelectorAll('[data-enter]'), function (el) { el.setAttribute('data-revealed', ''); });
              });
            });
          });
          mo.observe(rootEl, { childList: true, subtree: true });
        }
      }

      var tilts = all('[data-tilt]');
      function tiltMove(e) {
        if (rm || e.pointerType !== 'mouse') return;
        var el = e.currentTarget, r = el.getBoundingClientRect(), max = parseFloat(el.getAttribute('data-tilt')) || 8;
        var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transition = 'transform .12s linear';
        el.style.transform = 'perspective(1000px) rotateX(' + (-y * max).toFixed(2) + 'deg) rotateY(' + (x * max).toFixed(2) + 'deg) scale(1.02)';
        el.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(1) + '%');
        el.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(1) + '%');
        el.style.setProperty('--g', '1');
      }
      function tiltOut(e) {
        var el = e.currentTarget;
        el.style.transition = 'transform .7s ' + EASE;
        el.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale(1)';
        el.style.setProperty('--g', '0');
      }
      tilts.forEach(function (el) { el.addEventListener('pointermove', tiltMove); el.addEventListener('pointerleave', tiltOut); });

      window.addEventListener('resize', onResize);
      document.addEventListener('scroll', queue, true);
      measure(); queue();
      var late = setTimeout(onResize, 600);
      return {
        refresh: onResize,
        destroy: function () {
          gone = true; clearTimeout(late);
          window.removeEventListener('resize', onResize);
          document.removeEventListener('scroll', queue, true);
          if (io) io.disconnect();
          if (mo) mo.disconnect();
          if (raf) cancelAnimationFrame(raf);
          tilts.forEach(function (el) { el.removeEventListener('pointermove', tiltMove); el.removeEventListener('pointerleave', tiltOut); });
        }
      };
    }
  };
  window.SGSMotion = Motion;

  /* The floating WhatsApp button, as on the client sites: bottom right on every page, opening a chat with the business
     number. It sits under the header and its menu (z-index 60), and moves up by --sgs-float-lift when a bar (the
     cookie banner) takes the bottom of the screen. */
  function whatsapp() {
    if (document.querySelector('[data-part="whatsapp-float"]')) return;
    var st = document.createElement('style');
    st.setAttribute('data-sgs', 'whatsapp');
    st.textContent = '.sgs-wa{position:fixed;right:max(20px,env(safe-area-inset-right));bottom:calc(max(20px,env(safe-area-inset-bottom)) + var(--sgs-float-lift,0px));z-index:50;display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:#25D366;color:#fff;box-shadow:0 8px 24px -6px rgba(0,0,0,.45);opacity:0;transform:translateY(12px) scale(.9);transition:opacity .4s ease,transform .4s cubic-bezier(.16,1,.3,1),bottom .3s ease}' +
      '.sgs-wa.is-in{opacity:1;transform:none}.sgs-wa.is-in:hover{transform:scale(1.08)}.sgs-wa.is-in:active{transform:scale(.94)}' +
      '.sgs-wa:focus-visible{outline:3px solid var(--orange,#F59E0B);outline-offset:3px}.sgs-wa svg{width:30px;height:30px;display:block}' +
      '@media (min-width:768px){.sgs-wa{right:max(28px,env(safe-area-inset-right));bottom:calc(28px + var(--sgs-float-lift,0px))}}' +
      '@media (prefers-reduced-motion:reduce){.sgs-wa{transition:none;transform:none}}@media print{.sgs-wa{display:none}}';
    document.head.appendChild(st);
    var a = document.createElement('a');
    a.className = 'sgs-wa';
    a.setAttribute('data-part', 'whatsapp-float');
    a.href = 'https://wa.me/447424449555?text=' + encodeURIComponent('Hi Ibraheem, I found you on the Small Giants Studio website.');
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('aria-label', 'Chat on WhatsApp: 07424 449555 (opens in a new tab)');
    a.innerHTML = '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="currentColor"><path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88a9.82 9.82 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.43 9.88-9.88 9.88m8.41-18.3A11.81 11.81 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.94L.06 24l6.31-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89a11.82 11.82 0 0 0-3.48-8.41z"></path></svg>';
    document.body.appendChild(a);
    setTimeout(function () { a.classList.add('is-in'); }, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whatsapp); else whatsapp();

  window.SGSScenes = {
    setTheme: setTheme,
    theme: function () { return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; },
    isStill: isStill
  };
})();
