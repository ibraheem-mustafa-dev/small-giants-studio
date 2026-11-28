/* Small Giants Studio: theme start-up and page motion.
   SGSScenes.setTheme('light' | 'dark') sets the theme on <html>, remembers it and tells the page (the 'sgs-theme' event).
   SGSMotion.attach(root, options) starts the scroll and pointer effects a page declares in its markup (see "page motion" below). */
(function () {
  'use strict';

  var root = document.documentElement;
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
      var rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var all = function (sel) { return Array.prototype.slice.call(rootEl.querySelectorAll(sel)); };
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
      var io = null;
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
            Array.prototype.forEach.call(el.querySelectorAll('[data-count]'), count);
            if (el.hasAttribute('data-count')) count(el);
          });
        }, { threshold: 0.12 });
        all('[data-reveal]').forEach(function (el) { io.observe(el); });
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
          if (raf) cancelAnimationFrame(raf);
          tilts.forEach(function (el) { el.removeEventListener('pointermove', tiltMove); el.removeEventListener('pointerleave', tiltOut); });
        }
      };
    }
  };
  window.SGSMotion = Motion;

  window.SGSScenes = {
    setTheme: setTheme,
    theme: function () { return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; },
    isStill: isStill
  };
})();
