/**
 * The text of a PDF, read here with no PDF library (a brand guide sent as a PDF is read for what it says, its colours
 * and faces named in words). Clean-room, from the PDF 1.7 file format: the file's objects (the last definition of one wins;
 * those packed in object streams too), Flate, ASCII85 and ASCIIHex streams with their PNG predictors, each page's content in
 * the tree's order, each font's widths and ToUnicode map (composite and Type3 fonts too) or its Differences, the text matrix
 * (so a new line is where the pen moves down and a space where it jumps past a word's gap), form XObjects, soft-mask forms
 * (gradient text) and annotation appearances (a stamp, a signature, a filled field). It reads no image and runs no script.
 *
 *   pdfText(buffer, { maxChars, maxPages }) -> { text, pages }; throws "a protected PDF" for an encrypted one. A scan has no
 *   text layer: its text is "".
 *
 * Proven against `pdftotext -raw` on 270 real PDFs (guides, books, forms, signed court orders, Chrome and Word exports):
 * the share of each side's 8-letter runs found on the other (spacing aside: pdftotext glues kerned words) was 0.95 or more
 * both ways on 188 of the 194 with a text layer (four more hold 0.87 or more, two are 10-18 characters of page numbers in
 * another order; tests/pdfText.test.js keeps real ones).
 *
 * shortcut: no LZW or CCITT streams, no embedded font program's own cmap, an unnamed Differences glyph reads as "",
 * the order is the content stream's, not a reading-order sort of a columned scan; upgrade if a guide needs it.
 */
const zlib = require("zlib");

// (a stream that inflates past this is a bomb, not a brand guide)
const LIMIT = { maxOutputLength: 1 << 27 };
const WS = /[\0\t\n\f\r ]/;
const DELIM = /[()<>[\]{}/%]/;

// ---- the PDF syntax -------------------------------------------------------------------------------------------------

/** A tokenizer/parser over a latin1 string: value(i) -> [value, next]. Names are {name}, references {ref}, a string {str: bytes}. */
function parser(s) {
  const skip = (i) => {
    for (;;) {
      while (i < s.length && WS.test(s[i])) i++;
      if (s[i] === "%") { while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++; } else return i;
    }
  };
  const literal = (i) => {
    let depth = 1, out = "";
    i++;
    while (i < s.length && depth) {
      const c = s[i++];
      if (c === "\\") {
        const d = s[i++];
        if (d === "n") out += "\n"; else if (d === "r") out += "\r"; else if (d === "t") out += "\t"; else if (d === "b") out += "\b"; else if (d === "f") out += "\f";
        else if (/[0-7]/.test(d)) { let o = d; while (o.length < 3 && /[0-7]/.test(s[i])) o += s[i++]; out += String.fromCharCode(parseInt(o, 8) & 255); }
        else if (d === "\r") { if (s[i] === "\n") i++; } else if (d !== "\n") out += d;
      } else if (c === "(") { depth++; out += c; } else if (c === ")") { if (--depth) out += c; } else out += c;
    }
    return [{ str: out }, i];
  };
  const hex = (i) => {
    const e = s.indexOf(">", i);
    let h = s.slice(i + 1, e < 0 ? s.length : e).replace(/\s/g, "");
    if (h.length % 2) h += "0";
    let out = "";
    for (let k = 0; k < h.length; k += 2) out += String.fromCharCode(parseInt(h.slice(k, k + 2), 16) || 0);
    return [{ str: out }, e < 0 ? s.length : e + 1];
  };
  const value = (i) => {
    i = skip(i);
    const c = s[i];
    if (c === "<" && s[i + 1] === "<") {
      const d = {};
      i += 2;
      for (;;) {
        i = skip(i);
        if (i >= s.length) return [d, i];
        if (s[i] === ">" && s[i + 1] === ">") return [d, i + 2];
        if (s[i] !== "/") { i++; continue; }
        const [k, a] = value(i);
        const [v, b] = value(a);
        d[k.name] = v;
        i = b;
      }
    }
    if (c === "[") {
      const arr = [];
      i++;
      for (;;) {
        i = skip(i);
        if (i >= s.length) return [arr, i];
        if (s[i] === "]") return [arr, i + 1];
        const [v, a] = value(i);
        arr.push(v);
        i = a;
      }
    }
    if (c === "(") return literal(i);
    if (c === "<") return hex(i);
    if (c === "/") {
      let j = i + 1;
      while (j < s.length && !WS.test(s[j]) && !DELIM.test(s[j])) j++;
      return [{ name: s.slice(i + 1, j).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) }, j];
    }
    let j = i;
    while (j < s.length && !WS.test(s[j]) && !DELIM.test(s[j])) j++;
    if (j === i) return [null, i + 1];
    const tok = s.slice(i, j);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
      const n = parseFloat(tok);
      if (/^\d+$/.test(tok)) {
        const m = /^\s+(\d+)\s+R(?![\w])/.exec(s.slice(j, j + 24));
        if (m) return [{ ref: n }, j + m[0].length];
      }
      return [n, j];
    }
    if (tok === "true") return [true, j];
    if (tok === "false") return [false, j];
    if (tok === "null") return [null, j];
    return [{ op: tok }, j];
  };
  return { value, skip };
}

// ---- streams --------------------------------------------------------------------------------------------------------

function ascii85(str) {
  const t = str.replace(/\s/g, "").replace(/^<~/, "").replace(/~>.*$/s, "");
  const out = [];
  let group = [];
  for (const ch of t) {
    if (ch === "z" && !group.length) { out.push(0, 0, 0, 0); continue; }
    group.push(ch.charCodeAt(0) - 33);
    if (group.length === 5) {
      let n = 0;
      for (const g of group) n = n * 85 + g;
      out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
      group = [];
    }
  }
  if (group.length > 1) {
    const k = group.length;
    while (group.length < 5) group.push(84);
    let n = 0;
    for (const g of group) n = n * 85 + g;
    out.push(...[(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].slice(0, k - 1));
  }
  return Buffer.from(out);
}

/** The PNG predictors (10-15) of a Flate stream's DecodeParms; a TIFF predictor or none leaves the bytes. */
function unpredict(data, parms) {
  const predictor = Number(parms?.Predictor) || 1;
  if (predictor < 10) return data;
  const cols = Number(parms.Columns) || 1, colors = Number(parms.Colors) || 1, bits = Number(parms.BitsPerComponent) || 8;
  const bpp = Math.max(1, (colors * bits) >> 3), row = Math.ceil((cols * colors * bits) / 8);
  const out = Buffer.alloc(Math.floor(data.length / (row + 1)) * row);
  for (let r = 0, p = 0; r < out.length / row; r++) {
    const type = data[p++], at = r * row;
    for (let c = 0; c < row; c++, p++) {
      const a = c >= bpp ? out[at + c - bpp] : 0, b = r ? out[at - row + c] : 0, d = c >= bpp && r ? out[at - row + c - bpp] : 0;
      let v = data[p];
      if (type === 1) v += a; else if (type === 2) v += b; else if (type === 3) v += (a + b) >> 1;
      else if (type === 4) { const pa = Math.abs(b - d), pb = Math.abs(a - d), pc = Math.abs(a + b - 2 * d); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : d; }
      out[at + c] = v & 255;
    }
  }
  return out;
}

// ---- the file -------------------------------------------------------------------------------------------------------

function readFile(buf) {
  const s = buf.toString("latin1");
  if (!/%PDF-/.test(s.slice(0, 1024))) throw new Error("not a PDF");
  if (/\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(s.slice(Math.max(0, s.length - 4096))) || /\/Filter\s*\/Standard/.test(s)) throw new Error("a protected PDF: send it unlocked");
  const p = parser(s);
  const objects = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) {
    const [v, after] = p.value(m.index + m[0].length);
    const o = { value: v };
    const at = p.skip(after);
    if (v && typeof v === "object" && !Array.isArray(v) && s.startsWith("stream", at)) {
      let st = at + 6;
      if (s[st] === "\r") st++;
      if (s[st] === "\n") st++;
      let end = -1;
      if (typeof v.Length === "number" && /^\s*endstream/.test(s.slice(st + v.Length, st + v.Length + 12))) end = st + v.Length;
      if (end < 0) { end = s.indexOf("endstream", st); if (end < 0) end = s.length; while (end > st && (s[end - 1] === "\n" || s[end - 1] === "\r") && end - 1 > st) { end--; break; } }
      o.stream = buf.subarray(st, end);
      re.lastIndex = end;
    }
    objects.set(Number(m[1]), o); // (an incremental update, a signature or an edit, redefines an object further on: the last one is current)
  }
  const get = (v) => { for (let k = 0; k < 8 && v && v.ref !== undefined; k++) v = objects.get(v.ref)?.value; return v; };
  const unsupported = new Set();
  const decode = (o) => {
    if (!o?.stream) return Buffer.alloc(0);
    const dict = o.value;
    let filters = get(dict.Filter), parms = get(dict.DecodeParms);
    filters = (Array.isArray(filters) ? filters : filters ? [filters] : []).map((f) => get(f)?.name);
    parms = Array.isArray(parms) ? parms.map(get) : [get(parms)];
    let data = o.stream;
    for (let k = 0; k < filters.length; k++) {
      const f = filters[k];
      try {
        if (f === "FlateDecode" || f === "Fl") { try { data = zlib.inflateSync(data, LIMIT); } catch { data = zlib.inflateSync(data, { ...LIMIT, finishFlush: zlib.constants.Z_SYNC_FLUSH }); } data = unpredict(data, get(parms[k]) || {}); }
        else if (f === "ASCII85Decode" || f === "A85") data = ascii85(data.toString("latin1"));
        else if (f === "ASCIIHexDecode" || f === "AHx") data = Buffer.from(data.toString("latin1").replace(/[^0-9a-f]/gi, "").replace(/>.*/, ""), "hex");
        else { unsupported.add(String(f || "unknown")); return Buffer.alloc(0); }
      } catch { return Buffer.alloc(0); }
    }
    return data;
  };
  // objects packed in object streams
  const top = new Set(objects.keys());
  for (const [, o] of [...objects]) {
    if (get(o.value?.Type)?.name !== "ObjStm" || !o.stream) continue;
    const text = decode(o).toString("latin1"), n = Number(o.value.N) || 0, first = Number(o.value.First) || 0;
    const q = parser(text);
    let i = 0;
    const heads = [];
    for (let k = 0; k < n; k++) { const [a, x] = q.value(i); const [b, y] = q.value(x); heads.push([a, b]); i = y; }
    for (const [num, off] of heads) if (!top.has(num)) objects.set(num, { value: q.value(first + off)[0] });
  }
  return { s, objects, get, decode, p, unsupported };
}

// ---- fonts ----------------------------------------------------------------------------------------------------------

const hexChars = (h) => { let out = ""; for (let k = 0; k + 4 <= h.length || k + 2 <= h.length; k += 4) { const u = parseInt(h.slice(k, k + 4), 16); if (Number.isNaN(u)) break; out += String.fromCharCode(u); } return out; };

/** A ToUnicode CMap's code -> text map and the byte length of its codes. */
function cmapOf(text) {
  const map = new Map();
  let bytes = 0;
  for (const [, body] of text.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) { const m = /<([0-9a-f]+)>/i.exec(body); if (m) bytes = Math.max(bytes, m[1].length / 2); }
  for (const [, body] of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, a, b] of body.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) map.set(parseInt(a, 16), hexChars(b));
  for (const [, body] of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, a, b, rest] of body.matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(\[[^\]]*\]|<[0-9a-f]+>)/gi)) {
      const lo = parseInt(a, 16), hi = Math.min(parseInt(b, 16), lo + 65535);
      if (rest[0] === "[") { const items = [...rest.matchAll(/<([0-9a-f]+)>/gi)]; for (let c = lo; c <= hi && c - lo < items.length; c++) map.set(c, hexChars(items[c - lo][1])); }
      else { const dst = rest.slice(1, -1); const base = parseInt(dst.slice(-4), 16); const head = hexChars(dst.slice(0, -4)); for (let c = lo; c <= hi; c++) map.set(c, head + String.fromCharCode(base + (c - lo))); }
    }
  }
  return { map, bytes };
}

const NAMES = { space: " ", period: ".", comma: ",", hyphen: "-", endash: "–", emdash: "—", quoteright: "’", quoteleft: "‘", quotedblleft: "“", quotedblright: "”", bullet: "•", colon: ":", semicolon: ";", slash: "/", parenleft: "(", parenright: ")", underscore: "_", ampersand: "&", percent: "%", plus: "+", equal: "=", at: "@", numbersign: "#", dollar: "$", asterisk: "*", question: "?", exclam: "!", fi: "fi", fl: "fl", quotesingle: "'", quotedbl: '"', ellipsis: "…", copyright: "©", registered: "®", trademark: "™" };
const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const glyph = (n) => NAMES[n] ?? (/^[A-Za-z]$/.test(n) ? n : DIGITS.includes(n) ? String(DIGITS.indexOf(n)) : /^uni([0-9A-F]{4})$/.test(n) ? String.fromCharCode(parseInt(n.slice(3), 16)) : /^g\d+$|^glyph\d+$|^cid\d+$/i.test(n) ? "" : n.length === 1 ? n : "");
// WinAnsi's 0x80-0x9f block, which Latin-1 leaves as controls
const CP1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

/** A glyph-width reader of a font in thousandths of an em: a simple font's /Widths, a composite font's /W and /DW. */
function widthsOf(file, font, type0) {
  if (type0) {
    const d = file.get(file.get(font.DescendantFonts)?.[0]) || {};
    const dw = typeof file.get(d.DW) === "number" ? file.get(d.DW) : 1000;
    const w = new Map();
    const arr = file.get(d.W) || [];
    for (let i = 0; i < arr.length;) {
      const first = file.get(arr[i]), second = file.get(arr[i + 1]);
      if (Array.isArray(second)) { second.forEach((x, k) => w.set(first + k, Number(file.get(x)) || 0)); i += 2; }
      else { const last = second, wv = Number(file.get(arr[i + 2])) || 0; for (let c = first; c <= last && c - first < 65536; c++) w.set(c, wv); i += 3; }
    }
    return (code) => w.get(code) ?? dw;
  }
  const first = Number(file.get(font.FirstChar)) || 0;
  const list = file.get(font.Widths);
  const missing = Number(file.get(file.get(font.FontDescriptor)?.MissingWidth)) || 500;
  // (a Type3 font's widths are in its glyph space: the font matrix, not 1/1000, takes them to text space)
  const unit = file.get(font.Subtype)?.name === "Type3" ? (Number(file.get(file.get(font.FontMatrix)?.[0])) || 0.001) * 1000 : 1;
  return (code) => (Array.isArray(list) && code >= first && code - first < list.length ? (Number(file.get(list[code - first])) || 0) * unit : missing);
}

/** A font as the text operators use it: show(str) -> { text, adv } (adv: the string's width in thousandths of an em, with its glyph count). */
function fontOf(file, f) {
  const font = file.get(f);
  if (!font) return null;
  const to = file.objects.get(font.ToUnicode?.ref);
  const type0 = file.get(font.Subtype)?.name === "Type0";
  const cm = to ? cmapOf(file.decode(to).toString("latin1")) : null;
  const enc = file.get(font.Encoding);
  const diff = new Map();
  if (enc && !Array.isArray(enc) && typeof enc === "object" && Array.isArray(file.get(enc.Differences))) {
    let code = 0;
    for (const d of file.get(enc.Differences)) { if (typeof d === "number") code = d; else if (d?.name) diff.set(code++, glyph(d.name)); }
  }
  // (a simple font's codes are one byte, whatever width its ToUnicode map declares)
  const bytes = type0 ? cm?.bytes || 2 : 1;
  const width = widthsOf(file, font, type0);
  const one = (code) => {
    if (cm?.map.has(code)) return cm.map.get(code);
    if (diff.has(code)) return diff.get(code);
    if (type0) return "";
    return code >= 0x80 && code <= 0x9f ? CP1252[code - 0x80] : String.fromCharCode(code);
  };
  return {
    show: (str) => {
      let text = "", adv = 0, glyphs = 0, spaces = 0;
      for (let i = 0; i + bytes <= str.length; i += bytes) {
        let code = 0;
        for (let k = 0; k < bytes; k++) code = code * 256 + str.charCodeAt(i + k);
        text += one(code); adv += width(code); glyphs++;
        if (bytes === 1 && code === 32) spaces++;
      }
      return { text, adv, glyphs, spaces };
    },
  };
}

// ---- the pages ------------------------------------------------------------------------------------------------------

function pagesOf(file) {
  const { s, objects, get } = file;
  const root = [...s.matchAll(/\/Root\s+(\d+)\s+\d+\s+R/g)].pop();
  const out = [];
  const walk = (node, inherited, depth) => {
    const d = get(node);
    if (!d || typeof d !== "object" || depth > 24) return;
    const res = d.Resources !== undefined ? d.Resources : inherited;
    if (get(d.Type)?.name === "Pages" || Array.isArray(get(d.Kids))) for (const k of get(d.Kids) || []) walk(k, res, depth + 1);
    else out.push({ page: d, resources: res });
  };
  const catalog = root && get({ ref: Number(root[1]) });
  if (catalog?.Pages) walk(catalog.Pages, undefined, 0);
  if (!out.length) for (const [, o] of [...objects].sort((a, b) => a[0] - b[0])) if (get(o.value?.Type)?.name === "Page") out.push({ page: o.value, resources: o.value.Resources });
  return out;
}

const IDENT = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const nums = (stack, n) => stack.slice(-n).map((x) => (typeof x === "number" ? x : 0));

/**
 * The text a content stream shows, as lines. The text matrix is followed as the format says (Td, TD, Tm, T*, the advance of
 * every glyph from the font's widths), so a new line is where the pen moves down and a space where it jumps right past a word's gap.
 * `st` is shared by the forms a page draws: { lines, line, last: {x, y} of the pen after the last string, seen: the strings drawn so far, forms: the forms entered }.
 */
function showText(file, content, resources, fonts, ctm = IDENT, depth = 0, st = { lines: [], line: "", last: null, seen: [], forms: 0 }) {
  const { get } = file;
  const flush = () => { if (st.line.trim()) st.lines.push(st.line.replace(/\s+/g, " ").trim()); st.line = ""; };
  const res = get(resources) || {};
  const fontDict = get(res.Font) || {};
  const use = (name) => {
    const ref = fontDict[name];
    const key = ref?.ref ?? name;
    if (!fonts.has(key)) fonts.set(key, fontOf(file, ref));
    return fonts.get(key);
  };
  let font = null, fs = 1, tc = 0, tw = 0, th = 1, tl = 0, tlm = IDENT, tm = IDENT, cm = ctm;
  const saved = [];
  // where the pen is now, in device units, and the size of the font there
  const pen = () => { const t = mul(tm, cm), n = Math.hypot(t[0], t[1]) || 1; return { x: t[4], y: t[5], em: fs * n || 1, ux: t[0] / n, uy: t[1] / n }; };
  // the line break or the space that the move from the last string's end to here calls for
  const arrive = () => {
    const p = pen();
    if (st.last) {
      const vx = p.x - st.last.x, vy = p.y - st.last.y, dx = vx * p.ux + vy * p.uy, dy = Math.abs(vy * p.ux - vx * p.uy);
      if (dy > p.em * 0.4 || dx < -p.em * 1.5) flush();
      else if (dx > p.em * 0.15 && st.line && !/\s$/.test(st.line)) st.line += " ";
    }
  };
  const advance = (units) => { tm = mul([1, 0, 0, 1, units, 0], tm); };
  const show = (str) => {
    if (!font || str === undefined) return;
    arrive();
    const r = font.show(str);
    // (a string drawn twice at the same place, a shadow or a faux bold, is read once)
    const p = pen(), drawn = st.seen.some((d) => d.text === r.text && Math.abs(d.x - p.x) < p.em * 0.15 && Math.abs(d.y - p.y) < p.em * 0.15);
    if (!drawn) { st.line += r.text; if (r.text.trim()) st.seen.push({ text: r.text, x: p.x, y: p.y }); }
    advance(((r.adv / 1000) * fs + tc * r.glyphs + tw * r.spaces) * th);
    st.last = pen();
  };
  const nextLine = () => { tlm = mul([1, 0, 0, 1, 0, -tl], tlm); tm = tlm; };
  // a form XObject's text, in the pen's coordinates
  const form = (xo) => {
    const o = xo && file.objects.get(xo.ref);
    // (nesting and the forms drawn are bounded: a hostile file may loop through itself)
    if (!o?.stream || get(o.value.Subtype)?.name !== "Form" || depth >= 12 || ++st.forms > 3000) return;
    const matrix = get(o.value.Matrix);
    showText(file, file.decode(o).toString("latin1"), o.value.Resources || resources, fonts, Array.isArray(matrix) && matrix.length === 6 ? mul(matrix.map((x) => Number(get(x)) || 0), cm) : cm, depth + 1, st);
  };
  const q = parser(content);
  const stack = [];
  let i = 0;
  while (i < content.length) {
    const [v, next] = q.value(i);
    if (next <= i) { i++; continue; }
    i = next;
    if (!v || v.op === undefined) { stack.push(v); continue; }
    const op = v.op, top = stack[stack.length - 1];
    if (op === "q") saved.push(cm);
    else if (op === "Q") cm = saved.pop() || cm;
    else if (op === "cm") cm = mul(nums(stack, 6), cm);
    else if (op === "BT") { tlm = tm = IDENT; }
    else if (op === "Tf") { font = use(stack[stack.length - 2]?.name); fs = Number(top) || 1; }
    else if (op === "Tc") tc = Number(top) || 0;
    else if (op === "Tw") tw = Number(top) || 0;
    else if (op === "Tz") th = (Number(top) || 100) / 100;
    else if (op === "TL") tl = Number(top) || 0;
    else if (op === "Td" || op === "TD") { const [tx, ty] = nums(stack, 2); if (op === "TD") tl = -ty; tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; }
    else if (op === "Tm") { tlm = tm = nums(stack, 6); }
    else if (op === "T*") nextLine();
    else if (op === "Tj") show(top?.str);
    else if (op === "'") { nextLine(); show(top?.str); }
    else if (op === '"') { tw = Number(stack[stack.length - 3]) || 0; tc = Number(stack[stack.length - 2]) || 0; nextLine(); show(top?.str); }
    else if (op === "TJ") {
      for (const e of Array.isArray(top) ? top : []) {
        if (e?.str !== undefined) show(e.str);
        else if (typeof e === "number") { if (e < -150 && st.line && !/\s$/.test(st.line)) st.line += " "; advance((-e / 1000) * fs * th); st.last = pen(); }
      }
    } else if (op === "Do") form(get(res.XObject)?.[top?.name]);
    // (text that is a transparency mask, the shape a gradient fill takes, is text on the page too)
    else if (op === "gs") form(get(get(get(res.ExtGState)?.[top?.name])?.SMask)?.G);
    stack.length = 0;
  }
  if (depth === 0) { flush(); return st.lines; }
  return st.lines;
}

function pdfText(buf, { maxChars = 40000, maxPages = 80 } = {}) {
  const file = readFile(buf);
  const unsupported = file.unsupported;
  const pages = pagesOf(file);
  const fonts = new Map();
  const out = [];
  let size = 0, read = 0;
  for (const { page, resources } of pages.slice(0, maxPages)) {
    read++;
    const contents = file.get(page.Contents);
    const parts = (Array.isArray(contents) ? contents : [page.Contents]).map((r) => file.objects.get(r?.ref)).filter(Boolean);
    const lines = showText(file, parts.map((o) => file.decode(o).toString("latin1")).join("\n"), resources, fonts);
    // (a form field's or a stamp's text lives in its annotation's appearance stream, drawn where its rectangle is)
    for (const annot of Array.isArray(file.get(page.Annots)) ? file.get(page.Annots) : []) {
      const d = file.get(annot), n = d && file.get(d.AP)?.N, rect = file.get(d?.Rect);
      if (n?.ref === undefined || !file.objects.get(n.ref)?.stream) continue;
      const at = Array.isArray(rect) ? [1, 0, 0, 1, Number(file.get(rect[0])) || 0, Number(file.get(rect[1])) || 0] : IDENT;
      lines.push(...showText(file, "/AP Do", { XObject: { AP: n } }, fonts, at));
    }
    if (lines.length) { out.push(lines.join("\n")); size += out[out.length - 1].length; }
    if (size > maxChars) break;
  }
  // (NFKC: a ligature's code point, U+FB01, reads as the two letters it is)
  // (truncated: the text stops at a character cap, a page cap, or nothing left to read; unsupported lists the
  // content-stream filters this reader cannot decode, so a mixed PDF names its unread pages instead of dropping them)
  const full = out.join("\n\n").normalize("NFKC");
  const cut = full.length > maxChars || read < pages.length;
  return { text: full.slice(0, maxChars).trim(), pages: pages.length, read, truncated: cut, ...(unsupported.size ? { unsupported: [...unsupported] } : {}) };
}

module.exports = { pdfText };
