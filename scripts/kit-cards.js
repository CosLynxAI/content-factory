#!/usr/bin/env node
/**
 * Writes the kit cards (engine/kits/<plate id>.md): one short card a kit, the few KB a film session reads for the kits its
 * lines plan, built from what is written once elsewhere and never typed twice:
 *   the plate manifest (bench/plates/plates.json: what the plate shows, its strip's frames, the gold techniques it answers),
 *   the example scene's header (src/scenes/example-<x>.ts: its typed `// params:`, its `// also:`, `// with:`, `// options:` and `// layouts:` blocks and the rules its author states),
 *   a HyperFrames move's own doc comment (lib/util/hf-kit/hfkit.js) on the card of the plate whose `what` opens with it,
 *   the owner's selection (bench/plates/marks.json: each card's kit among the selected and its mark: keep, merge or upgrade),
 *   lookprint's kit names (what a scene built in the kit calls), the looks' own `fails` (looks.ts), the craft menu's `avoid`
 *   lines and techniques.json's gold moments. The cards are committed: a bought copy has no manifest.
 *
 *   node scripts/kit-cards.js            writes every card, deletes any card no plate has
 *   node scripts/kit-cards.js --check    exits 1 when a card on disk differs from what would be written
 */
const fs = require("fs");
const path = require("path");
const P = require("../lib/bench/plates");
const kits = require("../lib/kits");
const { alphaOf } = require("../lib/kitClip");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "engine", "kits");
const SCENES = path.join(ROOT, "engine", "src", "scenes");
const MARKS = path.join(ROOT, "bench", "plates", "marks.json");
/** The owner's mark, as its card says it (a card with none is no selected kit: node run.js kits leaves it out). */
const MARK = { keep: "keep, as it is", merge: "merge, with its group", upgrade: "upgrade" };
const craft = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "library", "craft", f), "utf8"));

const flat = (s) => String(s).replace(/\s+/g, " ").trim();
const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, s.lastIndexOf(" ", n - 1) > n * 0.6 ? s.lastIndexOf(" ", n - 1) : n - 1)} ...`);

/**
 * An example's header: its prose, its `// also:` block (the exports no plate draws), its `// with:` block (what it combines
 * with elsewhere in the engine: a path, a tracked point, a matte, a seam, the brand) and its typed `// params:` block, each as
 * one line of text. A block runs to the next block's marker.
 */
function header(example) {
  const lines = fs.readFileSync(path.join(SCENES, `${example}.ts`), "utf8").split(/\r?\n/);
  const top = lines.slice(0, lines.findIndex((l) => !l.startsWith("//")));
  const marks = ["also", "with", "options", "layouts", "params"].map((k) => [k, top.findIndex((l) => new RegExp(`^// ${k}:`).test(l))]).filter(([, i]) => i >= 0);
  const text = (a) => flat(a.map((l) => l.replace(/^\/\/\s?/, "")).join(" "));
  const block = (k) => {
    const i = marks.find(([m]) => m === k)?.[1];
    if (i === undefined) return "";
    const end = Math.min(top.length, ...marks.map(([, j]) => j).filter((j) => j > i));
    return text(top.slice(i, end)).replace(new RegExp(`^${k}:\\s*`), "");
  };
  const prose = text(top.slice(0, Math.min(top.length, ...marks.map(([, i]) => i)))).replace(/^EXAMPLE \([^)]*\):\s*/, "");
  return { prose, params: block("params"), also: block("also"), with: block("with"), options: block("options"), layouts: block("layouts") };
}

/** The params a scene's header takes the beat's own material in (`'media/<...>'`: a capture, a photo, a clip, a model, a page; a clip's own matte or track file is no material). */
const takes = (params) => kits.segments(params).filter((s) => s.text.replace(/'media\/<clip>[^']*'/g, "").includes("media/")).map((s) => s.key);

/**
 * What kit `id` does for any subject, its card's first line: the material it takes first, then its HF move's first
 * sentence, else its scene's title sentence and what its id sets (a scene's only card, a merged kit, sets none: its
 * variants are its params); a scene's later card that sets nothing (`what`: its plate's) adds its plate's opening clause.
 */
function does(id, prose, move, what = "", params = "", alone = false) {
  const lead = move ? move.doc.split(/(?<=\.)\s/)[0] : prose.split(/(?<=[.!?])\s+(?=[A-Z`'("])/)[0];
  const sets = alone ? "" : Object.entries(kits.variantOf(id)).map(([k, v]) => `${k} ${v}`).join(", ");
  const own = !move && !sets && what ? ` Its plate: ${clip(flat(what).split(/[:;]\s/)[0], 160)}.` : "";
  const t = takes(params);
  return `[${t.length ? `takes ${t.join(", ")}` : "takes no media"}] ${clip(flat(lead), 240)}${sets ? ` (its id sets ${sets})` : ""}${own}`;
}

/** The header's own sentences that say what to keep off the kit (never, not, no, without, only). */
const holds = (prose) => prose.split(/(?<=[.!?])\s+(?=[A-Z`'(])/).map(flat).filter((s) => /^(never|not|no|without|only)\b|\b(never|must not|not a|not an)\b/i.test(s) && s.length < 260).slice(0, 2);

const SRC = (id) => fs.readFileSync(path.join(SCENES, `${id}.ts`), "utf8");
/** A scene's code under its `//` header. */
const body = (id) => SRC(id).replace(/\r\n/g, "\n").replace(/^(?:\/\/.*\n)+/, "");

// ------------------------------------------------------------------------------------------------- the dials

const ENG = path.join(ROOT, "engine", "src", "engine");
const tsFiles = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "vendor" ? [] : tsFiles(path.join(d, e.name))) : /\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name) ? [path.join(d, e.name)] : []));
/** The text inside the bracket that opens at `i`, to its match. */
function inside(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if ("{([".includes(s[j])) d++;
    else if ("})]".includes(s[j]) && --d === 0) return s.slice(i + 1, j);
  }
  return s.slice(i + 1);
}
// (a literal as a dial prints it: a number, true, false or a quoted string's text)
const LIT = String.raw`-?\d*\.?\d+|'[^'\n]*'|true|false`;
const lit = (s) => (s === undefined ? undefined : s.replace(/^'(.*)'$/, "$1"));

/** An interface body's props, each with the doc comment over its line: [{ name, type, doc, at: its place on that line, of: the props on that line }]. */
function propsOf(text) {
  const out = [];
  let depth = 0, seg = "", doc = "", line = [];
  const flush = () => {
    const m = /^\s*(?:readonly\s+)?([\w$]+)\??\s*:\s*([\s\S]*)$/.exec(seg);
    if (m) { const p = { name: m[1], type: flat(m[2]), doc }; out.push(p); line.push(p); }
    seg = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (depth === 0 && text.startsWith("/**", i)) { const e = text.indexOf("*/", i); if (e < 0) break; doc =flat(text.slice(i + 3, e).replace(/^\s*\*\s?/gm, " ")); i = e + 1; continue; }
    if (text.startsWith("//", i)) { i = text.indexOf("\n", i) - 1; if (i < 0) break; continue; }
    if ("{([".includes(c)) depth++;
    else if ("})]".includes(c)) depth--;
    if (depth === 0 && (c === ";" || c === "\n")) {
      flush();
      if (c === "\n" && line.length) { line.forEach((p, k) => Object.assign(p, { at: k, of: line.length })); line = []; doc = ""; }
    } else seg += c;
  }
  flush();
  line.forEach((p, k) => Object.assign(p, { at: k, of: line.length }));
  return out;
}

let engineMemo = null;
/**
 * What the engine's code says of its options: its string unions { name: [members] }, its exported interfaces { name: { props,
 * parents, file } } and the interface each exported function or class takes its options in { call: interface }.
 */
function engine() {
  if (engineMemo) return engineMemo;
  const unions = {}, ifaces = {}, takes = {}, code = {};
  // (a signature's options interface: its param named o, opts or options, else its last param typed as an interface)
  const params = (s, at) => {
    const ps = [], text = inside(s, at);
    let d = 0, seg = "";
    for (const c of `${text},`) {
      if ("{([<".includes(c)) d++;
      else if ("})]>".includes(c)) d--;
      if (c === "," && d === 0) { const m = /^\s*(?:private\s+|readonly\s+|public\s+)*(\w+)\??\s*:\s*(?:Partial<|Omit<|Readonly<)?([A-Z]\w*)/.exec(seg); if (m) ps.push([m[1], m[2]]); seg = ""; } else seg += c;
    }
    return ps;
  };
  const files = tsFiles(ENG).map((f) => [f, fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n")]);
  // (a name two modules export is keyed name@module; a module reads its own, else the one it imports)
  const decls = files.flatMap(([f, s]) => [...s.matchAll(/^export interface (\w+)/gm)].map((m) => `${m[1]}@${path.basename(f, ".ts")}`));
  const twice = new Set(decls.map((d) => d.split("@")[0]).filter((n, i, a) => a.indexOf(n) !== i));
  const keyAt = (name, f) => (twice.has(name) ? `${name}@${path.basename(f, ".ts")}` : name);
  const keyOf = (name, f) => {
    if (!twice.has(name)) return ifaces[name] ? name : null;
    if (ifaces[keyAt(name, f)]) return keyAt(name, f);
    const from = [...(code[f] || "").matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'(\.[^']+)'/g)].find((m) => m[1].split(",").some((x) => x.trim().replace(/^type\s+/, "") === name))?.[2];
    return from && ifaces[`${name}@${path.basename(from)}`] ? `${name}@${path.basename(from)}` : null;
  };
  const optsOf = (ps, f) => { const ks = ps.map(([n, t]) => [n, keyOf(t, f)]); return (ks.find(([n, k]) => /^(o|opts|options)$/.test(n) && k) || ks.filter(([, k]) => k).pop())?.[1]; };
  for (const [f, s] of files) {
    code[f] = s;
    for (const m of s.matchAll(/^export type (\w+)\s*=\s*\|?\s*('[^'\n]*'(?:\s*\|\s*'[^'\n]*')*)\s*;/gm)) (unions[m[1]] ||= []).push({ file: f, members: [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]) });
    // (a const list of them, or a record keyed by a union: INK_LOOKS, PROPS)
    for (const m of s.matchAll(/^export const ([A-Z][A-Z0-9_]*)\s*(?::\s*(?:readonly\s+\w+\[\]|Record<(\w+),[^=]*>))?\s*=\s*(\[\s*'[^\]]*\])?/gm)) {
      const members = m[3] ? [...m[3].matchAll(/'([^']*)'/g)].map((x) => x[1]) : null;
      if (members || m[2]) (unions[m[1]] ||= []).push({ file: f, members, of: m[2] });
    }
    for (const m of s.matchAll(/^export interface (\w+)(?:<[^>{]*>)?(?:\s+extends\s+([^{]+))?\s*\{/gm)) {
      ifaces[keyAt(m[1], f)] = { props: propsOf(inside(s, m.index + m[0].length - 1)), parents: (m[2] || "").split(",").map((x) => x.trim().replace(/<.*$/, "")).filter(Boolean), file: f };
    }
  }
  for (const i of Object.values(ifaces)) i.parents = i.parents.map((p) => keyOf(p, i.file)).filter(Boolean);
  for (const [f, s] of files) {
    for (const m of s.matchAll(/^export (?:async )?function\*? (\w+)\s*(?:<[^(]*>)?\(/gm)) { const t = optsOf(params(s, m.index + m[0].length - 1), f); if (t) takes[m[1]] = t; }
    for (const m of s.matchAll(/^export (?:abstract )?class (\w+)[^{]*\{/gm)) {
      const c = inside(s, m.index + m[0].length - 1), k = c.indexOf("constructor(");
      const t = k >= 0 ? optsOf(params(c, k + 11), f) : null;
      if (t) takes[m[1]] = t;
    }
  }
  const exports = new Set(files.flatMap(([, s]) => [...s.matchAll(/^export (?:async |abstract )?(?:function\*?|class|const) (\w+)/gm)].map((m) => m[1])));
  engineMemo = { unions, ifaces, takes, code, exports };
  return engineMemo;
}

/** An interface's props with its parents', its own first. */
const allProps = (name, seen = new Set()) => {
  const i = engine().ifaces[name];
  if (!i || seen.has(name)) return [];
  seen.add(name);
  return [...i.props, ...i.parents.flatMap((p) => allProps(p, seen))];
};

/**
 * What a text says a value takes: { values (a union's members), range [lo, hi], def, bool, num }. `doc` is a prop's doc
 * comment (its n-th default, when its line declares n props), `own` the module code that reads `o.<name>`.
 */
function factsOf(name, text, { at = 0, of = 1, own = "", file = "" } = {}) {
  const { unions, ifaces } = engine();
  // (a type name's union: the one in the interface's own module, else the only one of that name that is no interface's too)
  const pick = (n) => unions[n]?.find((u) => u.file === file) ?? (unions[n]?.length === 1 && !ifaces[n] ? unions[n][0] : null);
  const union = (n) => { const u = pick(n); return u ? u.members ?? (u.of && union(u.of)) : null; };
  const f = {};
  // (its own type: the text outside nested objects and outside its parenthesised notes; the notes still give range and default)
  const strip = (s, open, close) => { let d = 0, o = ""; for (const c of s) { if (open.includes(c)) d++; else if (close.includes(c)) d = Math.max(0, d - 1); else if (!d) o += c; } return o; };
  text = strip(text, "{", "}");
  const type = strip(text, "([", ")]");
  const quoted = /'[^'\n]*'(?:\s*\|\s*'[^'\n]*')+/.exec(type);
  if (quoted) f.values = [...quoted[0].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  else { const u = (type.match(/\b[A-Z]\w*\b/g) || []).map(union).find(Boolean); if (u) f.values = u; }
  f.bool = /\bboolean\b/.test(type) || /^\s*(?:true|false)\b/.test(type);
  f.num = /\bnumber\b/.test(type);
  const r = new RegExp(`(${LIT.split("|")[0]})\\s*\\.\\.\\s*(${LIT.split("|")[0]})`).exec(text);
  if (r && f.num) f.range = [[Number(r[1]), Number(r[2])]];
  const defs = [...text.matchAll(new RegExp(`\\bdefault:?\\s+(${LIT})(?![\\w'])`, "g"))].map((m) => m[1]);
  f.def = lit(defs.length === of ? defs[at] : of === 1 ? defs[0] : undefined);
  if (own) {
    const chk = new RegExp(`range\\('[^']*',\\s*o\\.${name}\\s*\\?\\?\\s*(${LIT}),\\s*(${LIT}),\\s*(${LIT})\\)`).exec(own);
    if (chk) { f.def ??= lit(chk[1]); f.range ??= [[Number(chk[2]), Number(chk[3])]]; }
    f.def ??= lit(new RegExp(`\\bo\\.${name}\\s*\\?\\?\\s*(${LIT})(?![\\w'])`).exec(own)?.[1]);
  }
  return f;
}

/** A prop's facts, from its type, its doc and the module that declares it (its `o.<prop> ??` when no other interface there has that prop). */
function propFacts(iface, p) {
  const { ifaces, code } = engine(), file = Object.values(ifaces).find((i) => i.props.includes(p))?.file || ifaces[iface]?.file;
  const alone = Object.values(ifaces).filter((i) => i.file === file && i.props.some((x) => x.name === p.name)).length === 1;
  const f = factsOf(p.name, `${p.type} ${p.doc}`, { at: p.at, of: p.of, own: alone ? code[file] || "" : "", file });
  // (an object, a list or a function takes no one default or range: the numbers its doc gives are its fields')
  const isIface = (n) => ifaces[n] && !new RegExp(`^export type ${n}\\b`, "m").test(code[file] || "");
  if (/\[\]|Array<|^\s*\[/.test(p.type) || (!(f.values || f.num || f.bool) && (/[{[]|=>/.test(p.type) || (p.type.match(/\b[A-Z]\w*\b/g) || []).some(isIface)))) { delete f.def; delete f.range; }
  return f;
}

/** The engine calls a scene makes and imports: { name: its options interface } (only the calls that take one). */
function callsOf(scene) {
  const src = body(scene), { takes } = engine(), out = {};
  for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]\.\.\/engine[^'"]*['"]/g)) {
    for (const n of m[1].split(",").map((x) => x.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop().trim()).filter(Boolean)) {
      if (takes[n] && new RegExp(`(?:\\bnew\\s+|[^\\w.$])${n}\\s*[(<]`).test(src)) out[n] = takes[n];
    }
  }
  return out;
}

/** The calls a scene's `// options:` block names (its OPTIONS line), of those it makes: { name: interface }. */
const advertised = (scene) => { const o = header(scene).options.replace(/`[^`]*`/g, ""), c = callsOf(scene); return Object.fromEntries(Object.entries(c).filter(([n]) => new RegExp(`(?<![\\w$])${n}(?![\\w$])`).test(o))); };

const { segments } = kits;

/**
 * A scene's dials, from its own code: each param of its header that takes a choice (its values, its range, its default) and
 * each option of the calls its OPTIONS line names (`opts.<call>.<option>`, set through params.opts). Its plates' values of a
 * param join that param's values. [{ name, values?, range?: [[lo, hi], ...], def?, bool?, num? }]
 */
function dials(scene, plates = []) {
  const src = body(scene), calls = callsOf(scene), said = Object.values(header(scene)).join(" ");
  // (the strings its code branches on: a value a plate sets is a choice, never sample content, when the code tests for it or the header names it)
  const tested = new Set([...src.matchAll(/(?:[!=]==?\s*|case\s+)'([^'\n]+)'|'([^'\n]+)'\s*[!=]==?/g)].map((m) => m[1] ?? m[2]));
  const choice = (v) => typeof v === "string" && /^[a-z][a-z0-9-]*$/.test(v) && (tested.has(v) || said.includes(`'${v}'`));
  const out = [];
  for (const { key, text } of segments(header(scene).params).filter((s) => /^[a-z]/.test(s.key))) {
    const f = factsOf(key, text.replace(new RegExp(`^${key}\\??\\s*:?`), ""));
    const en = new RegExp(`enumOf\\([^,]+,\\s*'${key}'\\s*,[^\\[]*\\[([^\\]]*)\\][^,]*,\\s*'([^']*)'\\)`).exec(src);
    if (en) { f.values ??= [...en[1].matchAll(/'([^']*)'/g)].map((x) => x[1]); f.def ??= en[2]; }
    if (new RegExp(`boolParam\\([^,]+,\\s*'${key}'`).test(src)) f.bool = true;
    const bounds = [...src.matchAll(new RegExp(`numParam\\([^,]+,\\s*'${key}'\\s*,[^{)]*\\{([^}]*)\\}`, "g"))].map((m) => [Number(/min:\s*(-?[\d.]+)/.exec(m[1])?.[1] ?? NaN), Number(/max:\s*(-?[\d.]+)/.exec(m[1])?.[1] ?? NaN)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
    if (bounds.length) { f.num = true; f.range ??= bounds.filter((b, i, a) => a.findIndex((x) => x[0] === b[0] && x[1] === b[1]) === i); }
    const own = new RegExp(`(?:\\bP|\\bparams|this\\.P|this\\.ctx\\.params)\\.${key}\\s*\\?\\?\\s*(${LIT})(?![\\w'])`).exec(src)?.[1] ?? new RegExp(`numParam\\([^,]+,\\s*'${key}'[^)]*\\)\\s*\\?\\?\\s*(${LIT})(?![\\w'])`).exec(src)?.[1];
    // (a string the code falls back to is sample content unless the param is a choice)
    if (own && (!own.startsWith("'") || f.values || choice(lit(own)))) f.def ??= lit(own);
    // (a param named as an option of a call the scene makes: that option's doc fills what the header leaves out)
    if (f.num || f.def !== undefined) for (const [, i] of Object.entries(calls)) {
      const p = allProps(i).find((x) => x.name === key);
      if (!p) continue;
      const g = propFacts(i, p);
      if (g.num && f.num) { f.range ??= g.range; f.def ??= g.def; }
    }
    const seen = plates.map((p) => p.params?.[key]).filter((v) => f.values?.includes(v) || choice(v));
    if (seen.length && !f.num && !f.bool) f.values = [...new Set([...(f.values || []), ...seen])];
    if (f.values || f.range || f.bool || (f.def !== undefined && f.num)) out.push({ name: key, ...f });
    // (a field inside it typed by one of the engine's unions, `model: {parts: [{finish?: ModelFinish}]}`: its members)
    for (const m of text.matchAll(/(?<![\w$])([a-z][\w$]*)\??:\s*([A-Z]\w*)\b/g)) {
      const u = engine().unions[m[2]];
      if (m[1] === key || u?.length !== 1 || !u[0].members || engine().ifaces[m[2]]) continue;
      // (its path: the field names each open brace or bracket before it sits under)
      const path = [];
      for (const b of text.slice(0, m.index).matchAll(/([a-z][\w$]*)\??:[^{[\]},]*?[{[]|([{[])|[\]}]/g)) b[1] || b[2] ? path.push(b[1]) : path.pop();
      out.push({ name: [...path.filter(Boolean), m[1]].join("."), values: u[0].members });
    }
  }
  // (an option its scene already takes as a param of the same name is that param's dial)
  const taken = new Set(segments(header(scene).params).map((s) => s.key)), told = new Set();
  for (const [call, i] of Object.entries(advertised(scene))) {
    for (const p of allProps(i).filter((x, n, a) => a.findIndex((y) => y.name === x.name) === n && !taken.has(x.name))) {
      const f = propFacts(i, p), said = dialText({ name: p.name, ...f });
      // (a shared option, the same on each call of one family, is told on its first call)
      if ((f.values || f.range || f.bool || f.def !== undefined) && !told.has(said)) { told.add(said); out.push({ name: `opts.${call}.${p.name}`, ...f }); }
    }
  }
  return out;
}

/** A dial as its card prints it: `name: a|b|c (default a)`, `name: 0..1 (default 0.5)`, `name: true|false`. */
const dialText = (d) => `${d.name}${d.values ? `: ${d.values.join("|")}` : d.range ? `: ${d.range.map(([a, b]) => `${a}..${b}`).join("/")}` : d.bool ? ": true|false" : ""}${d.def !== undefined ? ` (default ${d.def})` : ""}`;

// (a recipe value longer than this is the plate's own drawing or page, never a setting: named, left out)
const RECIPE_CHARS = 300;
/** A plate's recipe: its params at 9:16, each value of RECIPE_CHARS or fewer, and the keys left out. */
function recipe(p) {
  const params = {}, left = [];
  for (const [k, v] of Object.entries(P.atFrame(p, "9:16").params || {})) (JSON.stringify(v).length <= RECIPE_CHARS ? (params[k] = v) : left.push(k));
  return { params, left };
}

/** The HyperFrames moves (HF.<name>(...)) a page calls, the clock's own left out. */
function pageCalls(html) {
  const out = [];
  for (const m of String(html || "").matchAll(/HF\.(\w+)\(/g)) {
    if (["timeline", "done", "rand", "every"].includes(m[1])) continue;
    out.push(flat(`HF.${m[1]}(${inside(html, m.index + m[0].length - 1)})`));
  }
  return out;
}

const HFKIT = fs.readFileSync(path.join(ROOT, "lib", "util", "hf-kit", "hfkit.js"), "utf8");
/** The HF move a plate's `what` opens with ("HF.slice: ...") and its doc comment in hfkit.js, flattened; null for any other plate. */
function moveDoc(what) {
  const name = /^HF\.(\w+)\b/.exec(what || "")?.[1];
  const at = name ? HFKIT.indexOf(`\n  HF.${name} = `) : -1;
  if (at < 0) return null;
  const open = HFKIT.lastIndexOf("/**", at), close = HFKIT.indexOf("*/", open);
  if (open < 0 || close > at) return null;
  return { name: `HF.${name}`, doc: flat(HFKIT.slice(open + 3, close).replace(/^\s*\*\s?/gm, " ")) };
}

/** The HF moves of hfkit.js that `said` (the HF example's header and its plates' cards) never names, each with its doc's first sentence. */
function otherMoves(said) {
  return [...HFKIT.matchAll(/\n {2}HF\.(\w+) = /g)].map((m) => m[1]).filter((n, i, a) => a.indexOf(n) === i && !new RegExp(`HF\\.${n}\\b`).test(said))
    .map((n) => `HF.${n}: ${clip(moveDoc(`HF.${n}`)?.doc.split(/(?<=[.;:])\s/)[0] || "(no doc)", 220)}`);
}

function cards() {
  const plates = P.loadPlates();
  const menu = craft("menu.json"), techniques = new Map(craft("techniques.json").map((t) => [t.id, t]));
  const cat = new Map(kits.catalog("9:16").map((k) => [k.id, k]));
  const marks = JSON.parse(fs.readFileSync(MARKS, "utf8"));
  const out = new Map(), first = new Map();
  const byScene = new Map();
  for (const p of plates) byScene.set(p.scene, [...(byScene.get(p.scene) || []), p]);
  const hfSaid = [Object.values(header("example-hyperframes")).join(" "), ...(byScene.get("example-hyperframes") || []).map((p) => `${p.what} ${moveDoc(p.what)?.doc || ""}`)].join(" ");
  for (const p of plates) {
    for (const id of Object.keys(P.publishes(p))) {
      const k = cat.get(id);
      if (!k) throw new Error(`kit card ${id}: engine/plates/${id}.jpg is missing (node scripts/plates.js ${id})`);
      const { prose, params, also, with: combos, options, layouts } = header(p.scene);
      // (an example's params, options and layouts are written whole on its first card only, never clipped; its other cards
      // point there, so they stay a few KB)
      if (!first.has(p.scene)) first.set(p.scene, id);
      const own = first.get(p.scene) === id, home = `kits/${first.get(p.scene)}.md`;
      const move = moveDoc(p.what);
      const src = SRC(p.scene);
      const strip = p.strips?.[id];
      const fails = [...(p.fails || []), kits.lookFails(id), ...holds(prose), ...menu.filter((m) => (m.source || []).some((s) => s.endsWith(`scenes/${p.scene}.ts`))).slice(0, 2).map((m) => m.avoid)].filter(Boolean).slice(0, 4);
      const ink = /\b(drawInk|inkReveal|inkRect|inkLine|inkPath|inkCircle|inkEllipse|inkPart|inkParts|InkShape)\b/.test(src);
      const gold = (p.answers || []).flatMap((a) => {
        const t = techniques.get(a);
        if (!t) throw new Error(`kit card ${id}: answers ${a} is no technique (library/craft/techniques.json)`);
        return t.films.slice(0, 2).map((f) => `${t.name}: ${f.slug} at ${f.at}${f.move ? ` (${clip(flat(f.move), 150)})` : ""}`);
      });
      const r = recipe(p), d = own ? dials(p.scene, byScene.get(p.scene)) : [];
      const moves = own && p.scene === "example-hyperframes" ? otherMoves(hfSaid) : [];
      const text = [
        `# ${id}`,
        `${k.medium} kit | scene src/scenes/${p.scene}.ts | plate plates/${id}.jpg${strip ? ` | motion strip plates/strips/${id}.jpg (frames at ${strip.map((t) => (t - strip[0]).toFixed(2)).join(", ")} s, left to right)` : ""}`,
        marks[id] ? `MARK (the owner's selection): ${MARK[marks[id].mark]}, into the kit ${marks[id].kit}` : "",
        `DOES: ${does(id, prose, move, own ? "" : p.what, params, byScene.get(p.scene).flatMap((q) => Object.keys(P.publishes(q))).length === 1)}`,
        `PLATE (a demo on made-up material: a beat draws its own subject): ${flat(p.what || prose)}`,
        `CALLS: ${kits.keysOf(id).join(", ") || "(the scene's own)"}`,
        `PARAMS: ${!params ? "(none typed in the example's header)" : own ? params : `every param its scene takes is on ${home}`}`,
        own ? (d.length ? `DIALS (each choice its code takes, its range and default; opts.<call>.<option> is set as params.opts.<call>.<option>, an option its calls share told on the first, set on each): ${d.map(dialText).join("; ")}` : "") : `DIALS: on ${home}`,
        `RECIPE (the plate's own setting: node run.js kits recipe ${id} [--max]): ${JSON.stringify(k.example === p.scene ? { kit: id, params: r.params } : { scene: p.scene, params: r.params })}${r.left.length ? ` (left out, the plate's own drawing: ${r.left.join(", ")})` : ""}${p.params?.html ? `; its page calls ${pageCalls(p.params.html).join("; ")}` : ""}${p.layers ? `; its layers, each a shot of its own with "layer" and "len": ${p.layers.map((l) => JSON.stringify(l)).join("; ")}` : ""}`,
        also ? `ALSO IN THIS MODULE (no plate draws these; each is one call): ${also}` : "",
        options ? (own ? `OPTIONS (every choice a call takes): ${options}` : `OPTIONS: every choice its calls take is on ${home}`) : "",
        layouts && own ? `LAYOUTS (where the type sits and how it ranks, each with its cause; a menu, never a mandate): ${layouts}` : "",
        move ? `MOVE (${move.name}, lib/util/hf-kit/hfkit.js: every option, with what it suits): ${move.doc}` : "",
        moves.length ? `MORE MOVES (lib/util/hf-kit/hfkit.js, no plate draws these): ${moves.join("; ")}` : "",
        combos ? `WITH (a menu, never a mandate; each is a few lines of glue): ${combos}` : "",
        kits.costText(id) ? `COST: ${kits.costText(id)}` : "",
        alphaOf(p.scene) ? `CLIP (node run.js kit ${id}): ${alphaOf(p.scene) === "alpha" ? "--alpha draws it on a transparent ground, to lay over other pictures" : "opaque-only: it draws its own ground, so never --alpha"}` : "",
        p.read ? `JUDGED (${p.read.on}, the plate beside ${p.read.against}): ${flat(p.read.says)}` : "",
        fails.length ? `FAILS / KEEP OFF:\n${fails.map((f) => `- ${clip(flat(f), 240)}`).join("\n")}` : "",
        ink ? "PEN: the line is exact by default (`hand` 0, pressure taper, the light side heavier). Wobble is a pen you choose, on its reason: `hand` 0.6 a careful hand, 1 a sketch, 1.6 a hurried one; pencil, charcoal, fineliner, burin and freehand wander by design, rough is rough.js at 1. A film whose unchosen wobble averages over 1.5 px is flagged." : "",
        gold.length ? `GOLD it answers:\n${gold.map((g) => `- ${g}`).join("\n")}` : "",
      ].filter(Boolean).join("\n") + "\n";
      out.set(`${id}.md`, text);
    }
  }
  return out;
}

function main(args = process.argv.slice(2)) {
  const want = cards();
  const have = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((f) => f.endsWith(".md")) : [];
  const stale = [...want].filter(([f, t]) => !have.includes(f) || fs.readFileSync(path.join(OUT, f), "utf8").replace(/\r\n/g, "\n") !== t).map(([f]) => f).concat(have.filter((f) => !want.has(f)));
  if (args.includes("--check")) {
    if (stale.length) { console.error(`kit cards out of date: ${stale.join(", ")} (node scripts/kit-cards.js)`); process.exit(1); }
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, t] of want) fs.writeFileSync(path.join(OUT, f), t);
  for (const f of have) if (!want.has(f)) fs.rmSync(path.join(OUT, f));
  console.log(`${want.size} kit cards in engine/kits/ (${stale.length} changed)`);
}

if (require.main === module) main();
module.exports = { cards, header, holds, dials, dialText, segments, recipe, engine, callsOf, advertised, allProps, propFacts };
