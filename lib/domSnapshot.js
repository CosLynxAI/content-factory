/**
 * The product's own interface as DOM: beside each capture, `<name>.dom/` holds the page's components as the
 * browser laid them out, so a HyperFrames beat can rebuild one live, at any size and state, with the story's content
 * (the text typed into a field, the items of a list), in the product's own faces and tokens, rather than a still of an
 * empty screen. The folder is what hfguard stages as `dom/<id>/` for a beat that names it (public/dom/<id>/ in a
 * workspace: lib/agentWorkspace.js placeAssets):
 *   components.json   the page, its viewport, its fonts and each component: { id, file, tag, role, text, box (the capture's px),
 *                     size ([w, h] in CSS px as laid out) }
 *   style.css         one rule a distinct look, `.c<n>` (computed styles: layout, box, type, colour, shadow, radius), the
 *                     @font-face of each face the components set text in (fonts/), and the placeholders' colour
 *   tokens.css        the page's own custom properties (:root --*) as it resolves them
 *   <id>.html         each component's markup: classes and text only, no script, handler, address or id; images as data
 *   fonts/            the font files the components' text is set in (woff2, woff, ttf or otf), as fetched in the page
 * Nothing in it reaches off the page: an address is never kept (a link is "#", an image a data: picture or a plain box).
 * shortcut: shadow roots and iframes are not walked (a component inside one is not found); :hover and :focus states are
 * not captured (a beat animates its own); pseudo-elements keep their text and look but not their animation.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const { removeTree } = require("./cleanup");

/** Where a capture's DOM snapshot sits: `<name>.dom/` beside its image. */
const domFolder = (file) => String(file).replace(/\.[^./\\]+$/, "") + ".dom";

const MAX_COMPONENTS = 12;
const MAX_HTML = 600 * 1024;
const MAX_FONT = 700 * 1024;
const MAX_FONTS = 8;

/**
 * Runs IN THE PAGE (serialized by domSnapshot: it uses nothing from outside itself). Returns { page, tokens, rules, fonts,
 * components } for the visible page: `clip` [x, y, w, h] in page CSS px (null: the viewport), `dpr` the capture's pixel ratio,
 * `max` the most components kept, `maxHtml` the most bytes of markup one may be. The components are the biggest self-contained blocks (a panel, a form, a nav, a table, a list,
 * a card) that hold something, and each field with its row; their subtrees are written as markup with their computed styles
 * gathered into shared classes.
 */
async function domInPage(clip, dpr, max, maxHtml) {
  const vv = visualViewport;
  const [cx, cy, cw, ch] = clip || [vv.pageLeft, vv.pageTop, vv.width, vv.height];
  const zoom = dpr * (clip ? 1 : vv.scale);
  const area = cw * ch;
  const css = (e) => getComputedStyle(e);
  const rectOf = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; };
  const hidden = (e) => { const s = getComputedStyle(e); return s.display === "none" || s.visibility === "hidden" || +s.opacity === 0; };
  const inside = (r) => r.x < cx + cw && r.x + r.w > cx && r.y < cy + ch && r.y + r.h > cy;
  const SKIP = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE", "BASE"]);
  const HOLE = new Set(["IFRAME", "VIDEO", "CANVAS", "OBJECT", "EMBED", "AUDIO", "PORTAL"]);

  // ---- the components: maximal visible blocks of a usable size that hold text or controls
  const BLOCK = "nav, header, footer, aside, main, form, section, article, table, ul, ol, dialog, fieldset, [role=dialog], [role=menu], [role=navigation], [role=search], [role=tablist], [role=tabpanel], [role=form], [role=region], [role=listbox], [role=toolbar], div, li";
  const holds = (e) => {
    let text = 0, controls = 0;
    for (const n of e.querySelectorAll("input, textarea, select, button, a, img, svg, h1, h2, h3, h4, p, span, label, td, th, li")) {
      if (hidden(n)) continue;
      if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A|IMG|SVG)$/i.test(n.tagName)) controls++; else if ((n.textContent || "").trim()) text++;
    }
    return { text, controls };
  };
  const boxy = (e) => { const s = css(e), a = (v) => parseFloat(v) > 0; return s.boxShadow !== "none" || ["Top", "Right", "Bottom", "Left"].some((k) => s[`border${k}Style`] !== "none" && a(s[`border${k}Width`])) || !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.backgroundColor) || s.backgroundImage !== "none"; };
  const picked = [];
  const candidates = [...document.querySelectorAll(BLOCK)].filter((e) => !hidden(e)).map((e) => ({ e, r: rectOf(e) }))
    .filter(({ e, r }) => r.w >= 140 && r.h >= 48 && r.w * r.h >= area * 0.025 && r.w * r.h <= area * 0.8 && inside(r) && e !== document.body && e !== document.documentElement)
    .map((c) => ({ ...c, ...holds(c.e) })).filter((c) => c.text + c.controls >= 2);
  // (the semantic ones first, then the ones set off by a border, a shadow or their own ground, then the biggest)
  const rank = (c) => (/^(NAV|HEADER|FORM|ASIDE|TABLE|DIALOG|FIELDSET|UL|OL|SECTION|ARTICLE|MAIN|FOOTER)$/.test(c.e.tagName) ? 3 : 0) + (boxy(c.e) ? 2 : 0) + (c.controls > 0 ? 1 : 0);
  candidates.sort((a, b) => rank(b) - rank(a) || b.r.w * b.r.h - a.r.w * a.r.h);
  let more = false;
  for (const c of candidates) {
    if (picked.length >= max - 4) { more = true; break; }
    // (never a block inside one chosen, and never one that holds a chosen: the page's own wrapper is no component)
    if (picked.some((p) => p.e.contains(c.e) || c.e.contains(p.e))) continue;
    picked.push(c);
  }
  // each field with its row: what a typed line and a click happen on
  const fields = [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, [contenteditable=true], select")].filter((e) => !hidden(e));
  for (const f of fields) {
    if (picked.length >= max) break;
    let row = f;
    for (let i = 0; i < 3 && row.parentElement && rectOf(row).h < 40; i++) row = row.parentElement;
    const r = rectOf(row);
    if (!inside(r) || r.w < 120 || picked.some((p) => p.e === row)) continue;
    picked.push({ e: row, r, ...holds(row), field: true });
  }

  // ---- serialising: classes for distinct computed looks
  const classes = new Map(), rules = [];
  const used = new Set();
  const INHERIT = ["color", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "text-transform", "text-align", "white-space", "text-shadow", "list-style-type"];
  const OWN = ["display", "position", "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right", "padding-bottom", "padding-left",
    "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "background-color", "background-image", "background-size", "background-position", "background-repeat",
    "box-shadow", "opacity", "overflow-x", "overflow-y", "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "justify-content", "align-items", "align-self", "align-content", "row-gap", "column-gap",
    "grid-template-columns", "grid-template-rows", "grid-column-start", "grid-column-end", "grid-row-start", "grid-row-end", "z-index", "transform", "filter", "backdrop-filter", "object-fit", "vertical-align", "text-decoration-line", "text-overflow", "visibility", "mix-blend-mode"];
  const DEFAULT = new Set(["none", "normal", "auto", "0px", "static", "visible", "rgba(0, 0, 0, 0)", "start", "stretch", "0", "1", "baseline", "repeat", "0% 0%", "0px 0px", "border-box 0 1 auto", "row", "nowrap", "clip", "initial", "fill", "disc"]);
  const side = ["top", "right", "bottom", "left"];
  const dataUrl = async (url, cap) => {
    if (/^data:/.test(url)) return url.length <= cap * 1.4 ? url : "";
    try {
      const res = await fetch(url, { credentials: "omit" });
      const blob = await res.blob();
      if (!res.ok || blob.size > cap || !/^image\//.test(blob.type)) return "";
      return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => ok(""); fr.readAsDataURL(blob); });
    } catch { return ""; }
  };
  // (a margin the page left auto is used as a fixed number of pixels otherwise, and one pixel of difference in a font wraps the line)
  const autoMargin = (e, k) => {
    const a = e.getBoundingClientRect(), old = e.style.getPropertyValue(k), pr = e.style.getPropertyPriority(k);
    e.style.setProperty(k, "auto", "important");
    const b = e.getBoundingClientRect();
    e.style.setProperty(k, old, pr);
    return Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5;
  };
  let imageBytes = 0;
  const declsOf = async (e, parent, root, rect) => {
    const s = getComputedStyle(e), p = parent ? getComputedStyle(parent) : null, out = [];
    // (a form control does not inherit its font: the browser's own sheet sets one, so its look is always written out)
    const control = /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.tagName);
    for (const k of INHERIT) { const v = s.getPropertyValue(k); if (v && (!p || control || p.getPropertyValue(k) !== v || (root && !DEFAULT.has(v)))) out.push(`${k}:${v}`); }
    for (const k of OWN) {
      let v = s.getPropertyValue(k);
      if (!v || DEFAULT.has(v)) continue;
      if (k === "position" && (v === "fixed" || v === "sticky")) v = v === "fixed" ? "absolute" : "relative";
      if (k === "position" && root) continue;
      if (/^margin-/.test(k) && p && /flex|grid/.test(p.display) && parseFloat(v) > 0 && autoMargin(e, k)) v = "auto";
      if (k === "background-image" && /url\(/.test(v)) {
        const urls = [...v.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);
        let at = v;
        for (const u of urls) {
          const d = imageBytes < 1.2e6 ? await dataUrl(new URL(u, location.href).href, 200 * 1024) : "";
          imageBytes += d.length;
          at = at.replace(new RegExp(`url\\(["']?${u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']?\\)`), d ? `url("${d}")` : "none");
        }
        if (/^(none,?\s*)+$/.test(at)) continue;
        v = at;
      }
      if (/^(flex-grow|flex-shrink|flex-basis|justify-content|align-items|align-self|align-content|flex-direction|flex-wrap|row-gap|column-gap)$/.test(k) && !/flex|grid/.test(s.display) && !(parent && /flex|grid/.test(getComputedStyle(parent).display))) continue;
      out.push(`${k}:${v}`);
    }
    if (control) out.push("border:0 none");
    for (const k of side) {
      const w = s.getPropertyValue(`border-${k}-width`), st = s.getPropertyValue(`border-${k}-style`);
      if (st !== "none" && parseFloat(w) > 0) out.push(`border-${k}:${w} ${st} ${s.getPropertyValue(`border-${k}-color`)}`);
    }
    // (the box a block was laid out in: its width keeps the lines where they broke; its height only where nothing inside sets it)
    const inline = s.display === "inline" || s.display === "contents";
    if (!inline && rect) {
      // (the measured box is the border box: its width and height count the padding and the border)
      out.push("box-sizing:border-box");
      out.push(`width:${Math.round(rect.w * 100) / 100}px`);
      const leafText = !e.children.length && (e.textContent || "").trim();
      if (!leafText && (!e.children.length || s.position === "absolute" || s.position === "fixed" || s.overflowY !== "visible")) out.push(`height:${Math.round(rect.h * 100) / 100}px`);
      else out.push(`min-height:${Math.round(rect.h * 100) / 100}px`);
      if (s.position === "absolute" || s.position === "fixed") {
        const pr = (e.offsetParent || document.body).getBoundingClientRect();
        out.push(`left:${Math.round((e.getBoundingClientRect().left - pr.left) * 100) / 100}px`, `top:${Math.round((e.getBoundingClientRect().top - pr.top) * 100) / 100}px`);
      }
    }
    if (root) out.push("position:relative", "margin:0");
    return out;
  };
  const klass = (decls) => {
    const key = decls.join(";");
    let c = classes.get(key);
    if (!c) { c = `c${classes.size + 1}`; classes.set(key, c); rules.push(`.${c}{${key}}`); }
    return c;
  };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const attr = (t) => esc(t).replace(/"/g, "&quot;");
  const svgOf = (e) => {
    const c = e.cloneNode(true), color = getComputedStyle(e).color, r = e.getBoundingClientRect();
    for (const u of [...c.querySelectorAll("use")]) {
      const id = (u.getAttribute("href") || u.getAttribute("xlink:href") || "").replace(/^#/, "");
      const src = id && document.getElementById(id);
      if (src) { const g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.innerHTML = src.innerHTML; if (!c.getAttribute("viewBox") && src.getAttribute("viewBox")) c.setAttribute("viewBox", src.getAttribute("viewBox")); u.replaceWith(g); } else u.remove();
    }
    for (const n of [c, ...c.querySelectorAll("*")]) {
      for (const a of [...n.attributes]) if (/^(on|class$|style$|id$|xlink:href$|href$|data-)/i.test(a.name)) n.removeAttribute(a.name);
    }
    for (const n of c.querySelectorAll("script, foreignObject, image, a")) n.remove();
    c.setAttribute("width", String(Math.round(r.width * 100) / 100)); c.setAttribute("height", String(Math.round(r.height * 100) / 100));
    c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    // (a stroke or fill that is currentColor, or set by the page's CSS, is written as the colour it resolved to)
    for (const [orig, n] of [...e.querySelectorAll("*")].map((o, i) => [o, c.querySelectorAll("*")[i]]).concat([[e, c]])) {
      if (!n) continue;
      const s = getComputedStyle(orig);
      for (const k of ["fill", "stroke"]) {
        const had = n.getAttribute(k), v = s.getPropertyValue(k);
        if (!had || had === "currentColor" || /^var\(/.test(had)) { if (v && v !== "none") n.setAttribute(k, v === "currentcolor" ? color : v); else if (had) n.removeAttribute(k); }
      }
      const sw = s.getPropertyValue("stroke-width"); if (sw && s.stroke !== "none") n.setAttribute("stroke-width", sw.replace("px", ""));
    }
    return c.outerHTML.replace(/currentColor/gi, color);
  };
  let gaps = new Set();
  const walk = async (e, parent, root) => {
    if (SKIP.has(e.tagName) || hidden(e)) return "";
    const tag = e.tagName.toLowerCase();
    const rect = e.getBoundingClientRect();
    // (what the walk cannot see into stays out of the markup: the component says so, components.json `gaps`)
    if (e.shadowRoot) gaps.add("shadow-root");
    if (HOLE.has(e.tagName) || tag === "picture") {
      if (e.tagName === "IFRAME") gaps.add("iframe");
      return `<div class="${klass(await declsOf(e, parent, false, { w: rect.width, h: rect.height }))}"></div>`;
    }
    if (tag === "svg") return svgOf(e);
    let html = "";
    const cls = klass(await declsOf(e, parent, root, { w: rect.width, h: rect.height }));
    const keep = {};
    if (tag === "img") {
      const src = e.currentSrc || e.src;
      let d = "";
      try {
        const cv = document.createElement("canvas"), k = Math.min(1, 640 / Math.max(e.naturalWidth || 1, e.naturalHeight || 1));
        cv.width = Math.max(1, Math.round((e.naturalWidth || rect.width) * k)); cv.height = Math.max(1, Math.round((e.naturalHeight || rect.height) * k));
        cv.getContext("2d").drawImage(e, 0, 0, cv.width, cv.height);
        d = cv.toDataURL("image/webp", 0.85);
      } catch { d = src ? await dataUrl(src, 300 * 1024) : ""; }
      imageBytes += d.length;
      if (!d || imageBytes > 1.6e6) return `<div class="${cls}" role="img" aria-label="${attr(e.alt || "")}"></div>`;
      return `<img class="${cls}" src="${d}" alt="${attr(e.alt || "")}">`;
    }
    for (const a of ["type", "placeholder", "value", "alt", "title", "aria-label", "role", "checked", "disabled", "rows", "cols"]) if (e.hasAttribute(a)) keep[a] = e.getAttribute(a);
    if (/^(input|textarea|select)$/.test(tag)) {
      if (tag !== "select" && e.value !== undefined && !keep.value && tag === "input") keep.value = e.value;
      const ph = getComputedStyle(e, "::placeholder").color;
      if (ph && keep.placeholder) rules.push(`.${cls}::placeholder{color:${ph};opacity:1}`);
    }
    const attrs = Object.entries(keep).map(([k, v]) => ` ${k}="${attr(v)}"`).join("");
    const before = getComputedStyle(e, "::before"), after = getComputedStyle(e, "::after");
    const pseudo = async (cs, where) => {
      const content = cs.content;
      if (!content || content === "none" || content === "normal") return "";
      const text = content.replace(/^["']|["']$/g, "");
      const own = [];
      for (const k of ["color", "font-family", "font-size", "font-weight", "background-color", "border-radius", "width", "height", "display", "margin-right", "margin-left"]) { const v = cs.getPropertyValue(k); if (v && !DEFAULT.has(v)) own.push(`${k}:${v}`); }
      return `<span class="${klass(own)}" data-pseudo="${where}">${esc(/^(attr|counter|url)\(/.test(text) ? "" : text)}</span>`;
    };
    html += await pseudo(before, "before");
    for (const n of e.childNodes) {
      if (n.nodeType === 3) { const t = n.nodeValue; if (t && t.trim()) html += esc(/pre/.test(getComputedStyle(e).whiteSpace) ? t : t.replace(/\s+/g, " ")); else if (t && /^\s+$/.test(t) && html) html += " "; }
      else if (n.nodeType === 1) html += await walk(n, e, false);
    }
    html += await pseudo(after, "after");
    const open = `<${tag}${tag === "a" ? ' href="#"' : ""} class="${cls}"${attrs}>`;
    return /^(input|br|hr)$/.test(tag) ? open : `${open}${html}</${tag}>`;
  };

  const components = [], tooBig = [];
  for (const c of picked.slice(0, max)) {
    gaps = new Set();
    const html = await walk(c.e, c.e.parentElement, true);
    if (html.length > maxHtml) { tooBig.push(c.e.tagName.toLowerCase()); continue; }
    components.push({
      tag: c.e.tagName.toLowerCase(),
      role: c.field ? "field" : c.e.querySelector("input, textarea, select") && c.e.querySelector("button, [type=submit]") ? "form" : /^(nav|header|footer|aside)$/i.test(c.e.tagName) ? c.e.tagName.toLowerCase() : c.e.tagName === "TABLE" || c.e.querySelector("table") ? "table" : /^(UL|OL)$/.test(c.e.tagName) || c.e.querySelectorAll("li").length > 2 ? "list" : boxy(c.e) ? "card" : "block",
      text: (c.e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 80),
      box: [Math.round((c.r.x - (clip ? 0 : vv.pageLeft)) * zoom), Math.round((c.r.y - (clip ? 0 : vv.pageTop)) * zoom), Math.round(c.r.w * zoom), Math.round(c.r.h * zoom)],
      size: [Math.round(c.r.w * 100) / 100, Math.round(c.r.h * 100) / 100],
      html, gaps: [...gaps],
      families: [...new Set([...c.e.querySelectorAll("*"), c.e].filter((n) => !hidden(n)).map((n) => getComputedStyle(n).fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "")))],
    });
  }
  for (const c of components) c.families.forEach((f) => used.add(f));

  // ---- the page's tokens (its :root custom properties as resolved) and the @font-face of the faces the components use
  const tokens = {};
  const root = getComputedStyle(document.documentElement);
  const faces = [];
  const seen = new Set();
  const read = (rs) => {
    for (const r of rs) {
      try {
        if (r.type === CSSRule.STYLE_RULE) {
          if (/^(:root|html|body|\[data-theme[^\]]*\]|\.(dark|light)|:host)$/.test(r.selectorText || "")) for (const k of r.style) if (k.startsWith("--")) tokens[k] = root.getPropertyValue(k).trim();
        } else if (r.type === CSSRule.FONT_FACE_RULE) {
          const fam = r.style.getPropertyValue("font-family").replace(/^["']|["']$/g, "").trim();
          if (!used.has(fam)) continue;
          const src = r.style.getPropertyValue("src"), m = [...src.matchAll(/url\(["']?([^"')]+)["']?\)\s*(?:format\(["']?([\w-]+)["']?\))?/g)];
          const pick = m.find((x) => /woff2|woff|truetype|opentype/i.test(x[2] || x[1])) || m[0];
          if (!pick) continue;
          const key = `${fam}|${r.style.getPropertyValue("font-weight")}|${r.style.getPropertyValue("font-style")}`;
          if (seen.has(key)) continue;
          seen.add(key);
          faces.push({ family: fam, weight: r.style.getPropertyValue("font-weight") || "400", style: r.style.getPropertyValue("font-style") || "normal", url: new URL(pick[1], r.parentStyleSheet?.href || location.href).href, range: r.style.getPropertyValue("unicode-range") || "" });
        } else if (r.cssRules) read(r.cssRules);
      } catch { /* a rule the page does not let us read */ }
    }
  };
  for (const sh of document.styleSheets) { try { read(sh.cssRules); } catch { /* a sheet from another origin */ } }
  return {
    page: { url: "", title: document.title.slice(0, 120), viewport: [Math.round(cw), Math.round(ch)], dpr, dark: matchMedia("(prefers-color-scheme: dark)").matches, bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color, font: getComputedStyle(document.body).fontFamily.slice(0, 160) },
    tokens, rules, faces, components, capped: { more, tooBig },
  };
}

/** Runs IN THE PAGE: the font files at `urls` as base64 (at most `cap` bytes each), "" for one it could not read. */
async function fontsInPage(urls, cap) {
  const out = [];
  for (const u of urls) {
    try {
      const res = u.startsWith("data:") ? await fetch(u) : await fetch(u, { credentials: "omit" });
      const blob = await res.blob();
      if (!res.ok && !u.startsWith("data:")) { out.push(""); continue; }
      if (blob.size > cap) { out.push(""); continue; }
      out.push(await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1] || ""); fr.onerror = () => ok(""); fr.readAsDataURL(blob); }));
    } catch { out.push(""); }
  }
  return out;
}

const EXT = /\.(woff2|woff|ttf|otf)(?:[?#]|$)/i;
const extOf = (url, bytes) => (url.startsWith("data:") ? /font\/(woff2|woff|ttf|otf)|application\/(font-woff2?)/.exec(url)?.[1]?.replace("font-", "") || (bytes.slice(0, 4).toString() === "wOF2" ? "woff2" : bytes.slice(0, 4).toString() === "wOFF" ? "woff" : "ttf") : EXT.exec(url)?.[1]?.toLowerCase() || "woff2");

/**
 * Writes the snapshot of the page the tab shows into `dir` (domFolder(<capture>)): see the file's header. `clip` [x, y, w, h]
 * (page CSS px; null the viewport) and `dpr` are the capture's, as measureBoxes takes them. Returns { components, fonts } counts,
 * or null: a snapshot never fails a capture (the page will not say, nothing usable on it, a page script that throws).
 */
async function domSnapshot(tab, clip, dpr, dir, { url = "" } = {}) {
  try {
    const expr = `(${domInPage})(${JSON.stringify(clip)}, ${Number(dpr) || 1}, ${MAX_COMPONENTS}, ${MAX_HTML})`;
    const { result, exceptionDetails } = await tab.s("Runtime.evaluate", { returnByValue: true, awaitPromise: true, expression: expr }, 60000);
    if (exceptionDetails || !result?.value) {
      logger.info(`Factory: a capture's DOM was not saved (${exceptionDetails?.exception?.description?.split("\n")[0] || "no answer"}).`);
      return null;
    }
    const got = result.value;
    if (!got.components.length) return null;
    removeTree(dir);
    fs.mkdirSync(path.join(dir, "fonts"), { recursive: true });
    // the faces: each file fetched in the page (its own origin's rules), named by its family, weight and style
    const faces = got.faces.slice(0, MAX_FONTS);
    const bytes = faces.length ? (await tab.s("Runtime.evaluate", { returnByValue: true, awaitPromise: true, expression: `(${fontsInPage})(${JSON.stringify(faces.map((f) => f.url))}, ${MAX_FONT})` }, 60000)).result?.value || [] : [];
    const fonts = [];
    const faceRules = [];
    faces.forEach((f, i) => {
      if (!bytes[i]) return;
      const buf = Buffer.from(bytes[i], "base64");
      const file = `${f.family.replace(/[^\w-]+/g, "-").slice(0, 40)}-${String(f.weight).replace(/\s+/g, "-")}${f.style === "italic" ? "i" : ""}.${extOf(f.url, buf)}`.toLowerCase();
      fs.writeFileSync(path.join(dir, "fonts", file), buf);
      fonts.push({ family: f.family, file, weight: f.weight, style: f.style });
      faceRules.push(`@font-face{font-family:"${f.family}";src:url(fonts/${file});font-weight:${f.weight};font-style:${f.style}${f.range ? `;unicode-range:${f.range}` : ""}}`);
    });
    const comps = got.components.map((c, i) => ({ id: `${c.role}-${i + 1}`, file: `${c.role}-${i + 1}.html`, ...c }));
    for (const c of comps) fs.writeFileSync(path.join(dir, c.file), c.html);
    fs.writeFileSync(path.join(dir, "style.css"), `${faceRules.join("\n")}\n${got.rules.join("\n")}\n`);
    const tokens = Object.entries(got.tokens).slice(0, 300);
    fs.writeFileSync(path.join(dir, "tokens.css"), `:root{\n${tokens.map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}\n`);
    fs.writeFileSync(path.join(dir, "components.json"), JSON.stringify({
      page: { ...got.page, url }, fonts, tokens: tokens.length,
      // (what the caps left out: a scene that rebuilds a part the snapshot lacks falls back to the screenshot)
      ...(got.capped.more || got.capped.tooBig.length || got.faces.length > faces.length ? { capped: { ...(got.capped.more ? { components: MAX_COMPONENTS } : {}), ...(got.capped.tooBig.length ? { tooBig: got.capped.tooBig } : {}), ...(got.faces.length > faces.length ? { fonts: got.faces.length - faces.length } : {}) } } : {}),
      components: comps.map(({ id, file, tag, role, text, box, size, gaps }) => ({ id, file, tag, role, text, box, size, ...(gaps?.length ? { gaps } : {}) })),
    }, null, 1));
    return { components: comps.length, fonts: fonts.length };
  } catch (e) {
    logger.info(`Factory: a capture's DOM was not saved (${String(e.message).slice(0, 160)}).`);
    return null;
  }
}

module.exports = { domFolder, domSnapshot };
