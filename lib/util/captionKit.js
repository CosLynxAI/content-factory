// The caption kit: runs inside the captions' HyperFrames page (lib/captions.js stages it) and sets every page of
// window.CAP over the film, word by word on its spoken time. Every move is a pure function of the film's time, drawn
// from the master timeline's own onUpdate, so any frame renders the same however HyperFrames seeks to it.
//
// Its moves are registries the plan's js may add to (or replace), by name:
//   cap.entry.<name>  = (w, t, c) => {}   how a word arrives (w.el, w.inner, w.t its text, w.s/w.e its spoken times)
//   cap.mark.<name>   = (w, t, c) => {}   how a lifted word is stressed (it runs for the lifted words only)
//   cap.active.<name> = (w, t, c) => {}   the word being said
// c: { page, style, ease, clamp, rng, k, fam, words } (style: the page's resolved caption style: ink, accent, size...).
// A little word on a page with style.quiet is set at that share of its ink (its inner span), whatever its entry does.
// What the glyphs are made of (style.fill, .outline, .layers) and a lifted word's change as it is said (style.change)
// are the kit's own, drawn after the moves: the page and word classes in captionKit.css, the light and the contour here.
(function () {
  const D = window.CAP;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const ease = { out: gsap.parseEase("power2.out"), expo: gsap.parseEase("expo.out"), in: gsap.parseEase("power2.in"), inOut: gsap.parseEase("power2.inOut") };
  const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const fam = (f) => `"${f}", ${D.fallback.join(", ")}`;
  const cap = (window.cap = { entry: {}, mark: {}, active: {}, ease, clamp, rng, fam, D });

  // ---- entries
  cap.entry.cut = (w, t) => { w.el.style.opacity = t >= w.s ? 1 : 0; };
  cap.entry.fade = (w, t) => { w.el.style.opacity = ease.out(clamp((t - w.s) / 0.14)); };
  cap.entry.reveal = (w, t) => { w.el.style.opacity = 0.36 + 0.64 * ease.out(clamp((t - w.s) / 0.16)); };
  cap.entry.blur = (w, t, c) => {
    if (t < w.s) { w.el.style.opacity = 0; return; }
    const k = ease.out(clamp((t - w.s) / 0.1));
    w.el.style.opacity = 0.4 + 0.6 * k;
    w.el.style.filter = k < 1 ? `blur(${((1 - k) * 8 * c.k).toFixed(2)}px)` : "none";
  };
  cap.entry.rise = (w, t) => {
    w.el.classList.add("mask");
    const k = ease.expo(clamp((t - w.s) / 0.34));
    w.el.style.opacity = t >= w.s ? 1 : 0;
    w.inner.style.transform = k < 1 ? `translateY(${((1 - k) * 108).toFixed(2)}%)` : "none";
  };
  cap.entry.wipe = (w, t) => {
    const k = ease.expo(clamp((t - w.s) / 0.22));
    w.el.style.opacity = t >= w.s ? 1 : 0;
    w.el.style.clipPath = k < 1 ? `inset(-30% ${((1 - k) * 100).toFixed(2)}% -30% -10%)` : "none";
  };
  const LOWER = "abcdefghijklmnopqrstuvwxyz", UPPER = LOWER.toUpperCase();
  cap.entry.scramble = (w, t) => {
    if (t < w.s) { w.el.style.opacity = 0; return; }
    w.el.style.opacity = 1;
    const n = w.t.length, dur = Math.min(0.36, Math.max(0.14, n * 0.03)), r = rng(w.i * 7919 + Math.floor(t * 30) * 104729);
    let s = "";
    for (let i = 0; i < n; i++) {
      const ch = w.t[i], settle = w.s + (dur * (i + 1)) / n, show = w.s + (dur * i) / n - 0.06;
      const pool = ch === ch.toUpperCase() && ch !== ch.toLowerCase() ? UPPER : LOWER;
      // (the pools are ASCII: other scripts' letters stand as written while the word animates, never as Latin noise)
      s += t >= settle || !/\p{L}/u.test(ch) ? ch : t >= show ? (/[a-zA-Z]/.test(ch) ? pool[Math.floor(r() * pool.length)] : ch) : "";
    }
    w.inner.textContent = s;
  };
  cap.entry.caret = (w, t) => {
    const n = w.t.length, dur = Math.min(0.45, Math.max(0.12, n * 0.035));
    w.el.style.opacity = t >= w.s ? 1 : 0;
    w.inner.textContent = w.t.slice(0, Math.max(1, Math.ceil(n * clamp((t - w.s) / dur))));
    w.el.classList.toggle("caret", t >= w.s && t < w.s + dur + 0.2 && w.last);
  };
  // (one face: a 4-frame flash in it, heavy and wide; a list: each worn 2 frames, from a seeded start a word, then the word's own)
  cap.entry.roulette = (w, t, c) => {
    if (t < w.s) { w.el.style.opacity = 0; return; }
    const list = Array.isArray(c.style.roulette) ? c.style.roulette : null, k = Math.floor((t - w.s) * 15);
    const on = list ? k < list.length : t < w.s + 4 / 30;
    w.el.style.opacity = on && !list ? 0.75 : 1;
    w.el.style.fontFamily = on ? fam(list ? list[(k + w.i) % list.length] : c.style.roulette || c.style.face) : w.base.fontFamily;
    w.el.style.fontWeight = on && !list ? 880 : w.base.fontWeight;
    w.el.style.fontStretch = on && !list ? "125%" : w.base.fontStretch;
    w.el.style.filter = on && !list ? `blur(${(1.2 * c.k).toFixed(2)}px)` : "none";
  };

  // ---- marks (the lifted words)
  for (const k of ["weight", "size", "colour", "face", "lockup", "behind"]) cap.mark[k] = () => {}; // (set once, at build)
  cap.mark.bar = (w, t) => { w.part("cap-bar").style.transform = `scaleX(${ease.expo(clamp((t - w.s + 0.08) / 0.12)).toFixed(4)})`; };
  // (struck as it is said: the old way crossed out by the voice naming it)
  cap.mark.strike = (w, t) => { w.part("cap-strike").style.transform = `scaleX(${ease.expo(clamp((t - w.s) / 0.2)).toFixed(4)})`; w.inner.style.opacity = t >= w.s + 0.2 ? 0.55 : ""; };
  cap.mark.underline = (w, t) => { w.part("cap-ul").style.transform = `scaleX(${ease.out(clamp((t - w.s) / 0.3)).toFixed(4)})`; };
  cap.mark.plate = (w, t) => {
    const p = w.part("cap-plate"), a = clamp((t - w.s + 0.1) / 0.08), b = clamp((t - w.s - 0.04) / 0.1);
    p.style.transformOrigin = b > 0 ? "right center" : "left center";
    p.style.transform = `scaleX(${(b > 0 ? 1 - ease.in(b) : ease.expo(a)).toFixed(4)})`;
  };
  // (the other words of its page step back once the lifted word is said)
  cap.mark.opacity = (w, t, c) => { if (t < w.s || c.stepped) return; c.stepped = true; for (const o of c.words) if (!o.emph) o.el.style.opacity = String(Number(o.el.style.opacity || 1) * 0.42); };

  // ---- the word being said
  cap.active.none = () => {};
  cap.active.colour = (w, t, c) => { w.el.style.color = t >= w.s && t < w.e + 0.08 ? c.style.accent : w.base.color; };
  cap.active.weight = (w, t) => { w.el.style.fontWeight = t >= w.s && t < w.e + 0.08 ? Math.min(1000, Number(w.base.fontWeight || 500) + 220) : w.base.fontWeight; };

  // ---- build
  const pages = [];
  function setFont(el, { face, weight, width }) {
    el.style.fontFamily = fam(face);
    if (weight) el.style.fontWeight = weight;
    if (width) el.style.fontStretch = `${width}%`;
  }
  function pageEl(p, back) {
    const st = p.style, el = document.createElement("div");
    el.className = `cap-page leg-${st.legibility} al-${p.box.align} fill-${st.fill || "flat"} line-${st.outline || "none"}${back ? " back" : ""}`;
    Object.assign(el.style, { left: `${p.box.x}px`, width: `${p.box.w}px`, textAlign: p.box.align, visibility: "hidden", fontSize: `${st.size * D.k}px`, letterSpacing: `${st.tracking}em`, lineHeight: st.leading, color: st.ink });
    el.style[p.box.anchor === "bottom" ? "bottom" : "top"] = `${p.box.anchor === "bottom" ? D.h - p.box.y : p.box.y}px`;
    for (const [k, v] of Object.entries({ "--ink": st.ink, "--halo": st.halo, "--accent": st.accent, "--scrim": st.scrim, "--dim": st.dim, "--boxc": st.boxc, "--stroke": st.ink })) el.style.setProperty(k, v);
    setFont(el, st);
    return el;
  }
  // The grain a textured fill is printed with: noise multiplied into the ink inside the glyphs, its seed stepped every
  // fourth frame (a print's grain lives; a static one reads as a pattern).
  let grainNoise = null;
  function grain() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.style.position = "absolute";
    svg.innerHTML = '<filter id="cap-grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="1" result="n"/><feColorMatrix in="n" type="saturate" values="0" result="g"/><feComponentTransfer in="g" result="t"><feFuncR type="linear" slope="0.55" intercept="0.62"/><feFuncG type="linear" slope="0.55" intercept="0.62"/><feFuncB type="linear" slope="0.55" intercept="0.62"/></feComponentTransfer><feBlend in="SourceGraphic" in2="t" mode="multiply" result="m"/><feComposite in="m" in2="SourceAlpha" operator="in"/></filter>';
    document.getElementById("root").appendChild(svg);
    grainNoise = svg.querySelector("feTurbulence");
  }
  function build() {
    const caps = document.getElementById("caps"), under = document.getElementById("under");
    if (D.pages.some((p) => p.style.fill === "texture" || p.style.change?.fill === "texture")) grain();
    // (a face a roulette first wears mid-film is worn from the start by an unseen word, so it has loaded before any frame)
    const worn = new Set(D.pages.filter((p) => p.style.entry === "roulette").flatMap((p) => [p.style.roulette].flat()).filter((f) => typeof f === "string"));
    for (const f of worn) {
      const twin = document.createElement("span");
      twin.textContent = D.pages.find((p) => [p.style.roulette].flat().includes(f)).lines.flatMap((l) => l.words.map((x) => x.t)).join(" ");
      Object.assign(twin.style, { position: "absolute", left: "0", top: "0", opacity: "0", fontFamily: fam(f) });
      caps.appendChild(twin);
    }
    D.pages.forEach((p) => {
      const st = p.style, em = st.emphasis || { by: [] }, by = em.by || [];
      const behind = !!p.matte && (st.behind || by.includes("behind"));
      const views = [pageEl(p, false), ...(behind ? [pageEl(p, true)] : [])];
      const words = [], firsts = [];
      let gi = 0;
      views.forEach((page, vi) => {
        p.lines.forEach((line, li) => {
          const ln = document.createElement("div");
          ln.className = `cap-line${line.key ? " key" : ""}`;
          if (line.key) { ln.style.fontSize = `${em.scale || 1.9}em`; setFont(ln, { face: em.face || st.face, weight: em.weight || st.weight, width: em.width || st.width }); ln.style.letterSpacing = "-0.02em"; ln.style.lineHeight = 0.95; }
          line.words.forEach((x, wi) => {
            const el = document.createElement("span"), inner = document.createElement("span");
            el.className = st.entry === "rise" ? "cap-w mask" : "cap-w"; inner.className = "cap-in"; inner.textContent = x.t;
            el.appendChild(inner);
            // (its echoes: copies of the word in the accent, stepped back and fading, behind it)
            const layers = Array.from({ length: st.layers || 0 }, (_, i) => {
              const l = document.createElement("span");
              l.className = "cap-layer"; l.textContent = x.t; l.dataset.off = `translate(${(0.045 * (i + 1)).toFixed(3)}em, ${(0.045 * (i + 1)).toFixed(3)}em)`;
              l.style.color = `color-mix(in oklab, var(--accent) ${100 - 22 * i}%, transparent)`;
              el.insertBefore(l, inner);
              return l;
            });
            // (the space after a word is its own: it arrives with it, and a word's box runs on under it; x.sp is false
            // between two words of a script written without spaces)
            if (x.sp) el.appendChild(document.createTextNode(" "));
            ln.appendChild(el);
            if (x.emph) {
              if (by.includes("weight")) el.style.fontWeight = em.weight || Math.min(900, Number(st.weight || 500) + 260);
              if (by.includes("size")) el.style.fontSize = `${em.scale || 1.4}em`;
              if (by.includes("colour")) { el.style.color = st.accent; el.style.setProperty("--stroke", st.accent); }
              if (by.includes("face")) setFont(el, { face: em.face || st.face, weight: em.weight, width: em.width });
            }
            // (front and back: a word behind the subject shows only on the back page, the rest only on the front)
            const back = st.behind || x.emph;
            if (behind) el.style.visibility = (back ? vi === 1 : vi === 0) ? "inherit" : "hidden";
            // (the page's scrim or dim is drawn from the first word this view shows: none under a page with no word up)
            if (!behind || (back ? vi === 1 : vi === 0)) firsts[vi] = Math.min(firsts[vi] ?? Infinity, x.s);
            const cs = el.style;
            if (x.q) inner.style.opacity = String(st.quiet);
            const w = { el, inner, layers, t: x.t, s: x.s, e: x.e, emph: x.emph, i: gi++, last: wi === line.words.length - 1, base: {}, change: x.emph ? st.change : null };
            w.part = (cls) => { let q = el.querySelector(":scope > ." + cls); if (!q) { q = document.createElement("span"); q.className = cls; el.insertBefore(q, cls === "cap-plate" ? null : inner); } return q; };
            w.baseOf = () => { const c = getComputedStyle(el); w.base = { fontFamily: cs.fontFamily || c.fontFamily, fontWeight: c.fontWeight, fontStretch: c.fontStretch, color: cs.color || c.color }; };
            words.push(w);
          });
          page.appendChild(ln);
        });
        (vi === 0 ? caps : under).appendChild(page);
      });
      pages.push({ p, views, words, firsts, entry: cap.entry[st.entry] || cap.entry.fade, active: cap.active[st.active] || cap.active.none, marks: by.map((b) => cap.mark[b]).filter(Boolean) });
    });
  }
  // a line wider than its place is set smaller, the whole page at once (the estimate in lib/captions.js is rough)
  function fit() {
    for (const { p, views } of pages) {
      const page = views[0];
      page.style.visibility = "hidden";
      let s = 1;
      for (const ln of page.querySelectorAll(".cap-line")) s = Math.min(s, p.box.w / Math.max(1, ln.scrollWidth));
      if (s < 1) for (const v of views) v.style.fontSize = `${(p.style.size * D.k * s * 0.98).toFixed(2)}px`;
      lockLines(views);
    }
    for (const pg of pages) for (const w of pg.words) {
      w.baseOf();
      dress(w, pg.p.style);
      // (a roulette word keeps its own box while it wears other faces, so the words beside it never move)
      if (pg.p.style.entry === "roulette") w.el.style.width = getComputedStyle(w.el).width;
    }
  }
  // A word's echoes laid on its glyphs; its dashed contour (an SVG copy of the word in its own face, stroked in dashes,
  // over the fill); a changing word's box locked at the wider of its two states, so the line never reflows as it changes.
  const NS = "http://www.w3.org/2000/svg";
  function dress(w, st) {
    const inner = w.inner, at = { left: `${inner.offsetLeft}px`, top: `${inner.offsetTop}px` };
    for (const l of w.layers) Object.assign(l.style, at);
    if (st.outline === "dash" || w.change?.outline === "dash") {
      const cs = getComputedStyle(inner), px = parseFloat(cs.fontSize), probe = document.createElement("span");
      probe.style.cssText = "display:inline-block;width:0;height:0";
      inner.appendChild(probe);
      const base = probe.getBoundingClientRect().top - inner.getBoundingClientRect().top;
      probe.remove();
      const svg = document.createElementNS(NS, "svg"), text = document.createElementNS(NS, "text");
      svg.setAttribute("class", "cap-dash");
      Object.assign(svg.style, at, { width: `${inner.offsetWidth}px`, height: `${inner.offsetHeight}px` });
      text.setAttribute("x", "0"); text.setAttribute("y", base.toFixed(2)); text.textContent = w.t;
      // (dash, gap and width as shares of the size, floored at what survives a phone and an encode: 6, 4 and 2 px)
      text.style.cssText = `font:${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily};font-stretch:${cs.fontStretch};letter-spacing:${cs.letterSpacing};stroke-width:${Math.max(2, 0.022 * px).toFixed(2)}px;stroke-dasharray:${Math.max(6, 0.075 * px).toFixed(1)} ${Math.max(4, 0.045 * px).toFixed(1)}`;
      svg.appendChild(text);
      w.el.insertBefore(svg, inner.nextSibling);
      w.dash = { svg, page: st.outline === "dash" };
    }
    if (w.change && (w.change.weight || w.change.tracking !== undefined)) {
      const before = w.el.getBoundingClientRect().width;
      setChange(w, 1);
      w.el.style.minWidth = `${Math.max(before, w.el.getBoundingClientRect().width).toFixed(1)}px`;
      setChange(w, 0);
    }
  }
  // A lifted word between its page's state (k 0) and its change (k 1): weight and tracking eased, fill and contour cut half-way.
  function setChange(w, k) {
    const ch = w.change, base = parseFloat(getComputedStyle(w.el).fontWeight) || 400, tr = parseFloat(w.el.closest(".cap-page").style.letterSpacing) || 0;
    // (the contour and the echoes are the same glyphs: they change with the word)
    for (const g of [w.inner, ...w.layers, ...(w.dash ? [w.dash.svg.firstChild] : [])]) {
      if (ch.weight) g.style.fontWeight = (base + (ch.weight - base) * k).toFixed(0);
      if (ch.tracking !== undefined) g.style.letterSpacing = `${(tr + (ch.tracking - tr) * k).toFixed(4)}em`;
    }
    if (ch.fill) w.el.dataset.fill = k >= 0.5 ? ch.fill : "";
    if (ch.outline) w.el.dataset.line = k >= 0.5 ? ch.outline : "";
  }
  // The lines' real ink, each word's glyphs measured in its own face and size from its own baseline: a key line sits
  // exactly D.gap of the line above's size under it (a lockup locks tight and never touches), any other line no closer,
  // and the page's box grows to hold the ink, so a scrim, a dim or a box is centred on the words.
  const ctx = document.createElement("canvas").getContext("2d");
  function inkOf(ln) {
    let top = Infinity, bottom = -Infinity;
    for (const inner of ln.querySelectorAll(".cap-in")) {
      const probe = document.createElement("span");
      probe.style.cssText = "display:inline-block;width:0;height:0";
      inner.appendChild(probe);
      const base = probe.getBoundingClientRect().top;
      probe.remove();
      const cs = getComputedStyle(inner);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const m = ctx.measureText(inner.textContent);
      top = Math.min(top, base - m.actualBoundingBoxAscent);
      bottom = Math.max(bottom, base + m.actualBoundingBoxDescent);
    }
    return { top, bottom, size: parseFloat(getComputedStyle(ln).fontSize) };
  }
  function lockLines(views) {
    const lines = [...views[0].querySelectorAll(":scope > .cap-line")];
    const move = (i, px) => { for (const v of views) { const l = v.querySelectorAll(":scope > .cap-line")[i]; l.style.marginTop = `${(parseFloat(l.style.marginTop) || 0) + px}px`; } };
    for (let i = 1; i < lines.length; i++) {
      const a = inkOf(lines[i - 1]), b = inkOf(lines[i]), want = D.gap * a.size, gap = b.top - a.bottom;
      if (lines[i].classList.contains("key") ? Math.abs(gap - want) > 0.5 : gap < want) move(i, want - gap);
    }
    if (!lines.length) return;
    const box = views[0].getBoundingClientRect(), top = inkOf(lines[0]).top, bottom = inkOf(lines[lines.length - 1]).bottom;
    for (const v of views) {
      if (top < box.top) v.style.paddingTop = `${box.top - top}px`;
      if (bottom > box.bottom) v.style.paddingBottom = `${bottom - box.bottom}px`;
    }
    // (the ink's own rect inside the page, where a scrim or a dim is laid)
    const at = views[0].getBoundingClientRect(), ink = [...views[0].querySelectorAll(".cap-in")].map((x) => x.getBoundingClientRect());
    const t = inkOf(lines[0]).top, b = inkOf(lines[lines.length - 1]).bottom, l = Math.min(...ink.map((r) => r.left)), r = Math.max(...ink.map((r) => r.right));
    for (const v of views) for (const [k, px] of [["--il", l - at.left], ["--it", t - at.top], ["--iw", r - l], ["--ih", b - t]]) v.style.setProperty(k, `${px.toFixed(1)}px`);
  }
  // What the glyphs are made of, at `t`: the light sliding through a gradient fill once over the word's saying (linear: it
  // reads as light, not a moving thing), the dashes crawling, the echoes and the contour riding the entry's move, the change.
  function glyphs(w, t) {
    w.inner.style.backgroundPosition = `${(100 - 100 * clamp((t - w.s) / (Math.max(0.4, w.e - w.s) + 0.4))).toFixed(2)}% 0`;
    const moved = w.inner.style.transform && w.inner.style.transform !== "none" ? `${w.inner.style.transform} ` : "";
    for (const l of w.layers) l.style.transform = moved + l.dataset.off;
    if (w.dash) {
      w.dash.svg.style.transform = moved || "none";
      w.dash.svg.style.strokeDashoffset = (-Math.max(0, t - w.s) * 0.6 * parseFloat(getComputedStyle(w.inner).fontSize)).toFixed(1);
      w.dash.svg.style.opacity = w.dash.page || w.el.dataset.line === "dash" ? 1 : 0;
    }
    if (w.change) setChange(w, ease.out(clamp((t - w.s) / Math.max(0.25, w.e - w.s))));
  }
  let shown = new Set();
  function frame(t) {
    const now = new Set();
    if (grainNoise) grainNoise.setAttribute("seed", String(1 + (Math.floor(t * 7.5) % 97)));
    for (const pg of pages) if (t >= pg.p.from && t < pg.p.to) now.add(pg);
    for (const pg of shown) if (!now.has(pg)) for (const v of pg.views) v.style.visibility = "hidden";
    for (const pg of now) {
      // (--lg: a scrim or a dim fades in over 80 ms to full as its first word arrives, so it never sits under no word)
      pg.views.forEach((v, vi) => { v.style.visibility = "visible"; v.style.setProperty("--lg", Math.min(1, Math.max(0, (t - (pg.firsts[vi] ?? Infinity) + 0.08) / 0.08)).toFixed(3)); });
      const c = { page: pg.p, style: pg.p.style, ease, clamp, rng, k: D.k, fam, words: pg.words };
      for (const w of pg.words) pg.entry(w, t, c);
      for (const w of pg.words) if (w.emph) for (const m of pg.marks) m(w, t, c);
      for (const w of pg.words) pg.active(w, t, c);
      for (const w of pg.words) glyphs(w, t);
    }
    shown = now;
  }
  // (built first, so every face the pages and the roulettes wear is asked for; laid out, so their loads start; measured
  // once every face has loaded)
  cap.start = () => {
    build();
    void document.body.offsetHeight;
    return document.fonts.ready.then(() => {
      fit();
      const tl = gsap.timeline({ paused: true });
      tl.to({}, { duration: D.duration, ease: "none" }, 0);
      // (D.offset: a chunk of the layer starts that far into the film: lib/captions.js renderLayer)
      tl.eventCallback("onUpdate", () => frame(tl.time() + D.offset));
      frame(D.offset);
      window.__timelines = window.__timelines || {};
      window.__timelines.main = tl;
    });
  };
})();
