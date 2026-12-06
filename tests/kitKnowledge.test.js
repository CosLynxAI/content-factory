// The kit-knowledge guard: the film agent only plans what its cards, ENGINE.md and the medium/look/design prints name, so a
// capability written into the engine and told to nobody is a capability no film uses (the sticker kit could ride tracking and
// cover cuts while its card showed only a wall at rest). Three rules, every export read from engine/src/engine/**/*.ts (not
// vendor/, not .d.ts):
//   1. every exported function, const and class is a word in engine/kits/*.md, engine/ENGINE.md, lib/mediums.js, lib/lookprint.js or
//      lib/chromeTools.js, unless its JSDoc says `@internal`;
//   2. every option of an exported `*Opts` / `*Options` interface is a word in a card of the kit that draws it (the cards whose
//      example scene is named for the module: example-sticker.ts -> sticker.ts; shortcut: a module with no such scene is only
//      checked by rule 1, upgrade by reading the scene's imports);
//   3. every graphics/*.ts module has a kit card or a row in ENGINE.md.
// A fourth test reaches past the words: every option an example's OPTIONS line names is settable from a shot.json (a param its
// header names, or an option of a call whose every site takes the shot's own: Scene.opts, params.opts.<call>), and every member
// of a union a header param is typed as is on the kit's DIALS.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const ENG = path.join(ROOT, "engine", "src", "engine");
const FIX = "add it to the kit card as outcome + call, or mark it @internal";
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const words = (s) => new Set(s.match(/[\w$]+/g) || []);
const stem = (s) => s.replace(/^capability-/, "").replace(/[^a-z0-9]/gi, "").toLowerCase();

function tsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "vendor" ? [] : tsFiles(f);
    return e.name.endsWith(".ts") && !e.name.endsWith(".d.ts") ? [f] : [];
  });
}

const DECL = "export\\s+(?:declare\\s+)?(?:async\\s+)?(?:abstract\\s+)?";
// shortcut: // comments are cut only after whitespace (a URL's // stays) and strings holding braces are not handled; fine for these files
const uncomment = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");

/** A body's property names: the names at depth 0 of the text between an interface's braces. */
function propsOf(body) {
  const out = [];
  let depth = 0, seg = "";
  const flush = () => { const m = /^\s*(?:readonly\s+)?([\w$]+)\??\s*[:(]/.exec(seg); if (m) out.push(m[1]); seg = ""; };
  for (const c of body) {
    if (c === "{" || c === "(" || c === "[") depth++;
    else if (c === "}" || c === ")" || c === "]") depth--;
    if (depth === 0 && (c === ";" || c === "," || c === "\n")) flush(); else seg += c;
  }
  flush();
  return out;
}

/** Every module's exports: symbols (function, const, class), options interfaces with their option names, all minus the @internal ones. */
function scan() {
  const symbols = [], opts = [];
  for (const f of tsFiles(ENG)) {
    const raw = read(f), text = uncomment(raw), file = rel(f);
    const internal = new Set();
    for (const m of raw.matchAll(new RegExp(`/\\*\\*((?:(?!\\*/)[\\s\\S])*)\\*/\\s*${DECL}(?:function\\*?|const|class|interface)\\s+([\\w$]+)`, "g"))) if (m[1].includes("@internal")) internal.add(m[2]);
    for (const m of text.matchAll(new RegExp(`^${DECL}(?:function\\*?|const|class)\\s+([\\w$]+)`, "gm"))) if (!internal.has(m[1])) symbols.push({ file, name: m[1] });
    for (const m of text.matchAll(new RegExp(`^${DECL}interface\\s+(\\w+(?:Opts|Options))\\b[^{]*\\{`, "gm"))) {
      if (internal.has(m[1])) continue;
      let i = m.index + m[0].length, depth = 1;
      const from = i;
      for (; i < text.length && depth > 0; i++) depth += text[i] === "{" ? 1 : text[i] === "}" ? -1 : 0;
      opts.push({ file, name: m[1], props: propsOf(text.slice(from, i - 1)) });
    }
  }
  return { symbols, opts };
}

/** Every failure, as `kind:where:what` keys with the sentence a fixer reads. */
function violations() {
  const { symbols, opts } = scan();
  const kits = path.join(ROOT, "engine", "kits");
  const cards = fs.readdirSync(kits).filter((f) => f.endsWith(".md")).map((f) => {
    const text = read(path.join(kits, f));
    return { file: `engine/kits/${f}`, text, words: words(text), stem: stem((/scene src\/scenes\/example-([\w-]+)\.ts/.exec(text) || [])[1] || "") };
  });
  const engineMd = read(path.join(ROOT, "engine", "ENGINE.md"));
  const known = words(cards.map((c) => c.text).join("\n") + engineMd + ["mediums", "lookprint", "chromeTools"].map((n) => read(path.join(ROOT, "lib", `${n}.js`))).join("\n"));
  const out = new Map();
  for (const s of symbols) if (!known.has(s.name)) out.set(`symbol:${s.file}:${s.name}`, `${s.file}: symbol ${s.name} is named in no card, ENGINE.md or print; ${FIX}`);
  for (const o of opts) {
    const base = stem(path.basename(o.file, ".ts"));
    const mine = cards.filter((k) => k.stem === base);
    if (mine.length) for (const p of o.props) if (!mine.some((c) => c.words.has(p))) out.set(`option:${o.file}:${o.name}.${p}`, `${o.file}: option ${o.name}.${p} never appears in ${mine[0].file}${mine.length > 1 ? ` and ${mine.length - 1} more` : ""}; ${FIX}`);
  }
  for (const f of tsFiles(path.join(ENG, "graphics"))) {
    const b = path.basename(f, ".ts");
    if (b === "index") continue;
    const row = new RegExp(`graphics/${b}\\b|\\b${b}\\.ts\\b`).test(engineMd);
    if (!row && !cards.some((c) => c.stem === stem(b))) out.set(`module:${rel(f)}`, `${rel(f)}: a graphics module with no kit card and no ENGINE.md row; add a card (an example scene named for it) or a row, as outcome + call`);
  }
  return out;
}

test("kit knowledge: every engine capability and every option of a kit is told to the film agent", () => {
  const fresh = [...violations().values()];
  assert.equal(fresh.length, 0, `${fresh.length} engine capabilities the film agent is never told of:\n${fresh.join("\n")}`);
});

test("kit knowledge: every option a kit's card advertises is settable from its shot.json, every member of a param's union on its card", () => {
  const kc = require("../scripts/kit-cards"), kits = require("../lib/kits");
  const SCENES = path.join(ROOT, "engine", "src", "scenes"), out = [];
  for (const f of fs.readdirSync(SCENES).filter((x) => /^example-[\w-]+\.ts$/.test(x))) {
    const scene = f.slice(0, -3), h = kc.header(scene), src = uncomment(read(path.join(SCENES, f)));
    const keys = kits.segments(h.params).map((s) => s.key);
    if (h.options) {
      const calls = kc.callsOf(scene), adv = kc.advertised(scene);
      const sites = (c) => (src.match(new RegExp(`(?:\\bnew\\s+|[^\\w.$])${c}\\s*(?:<[^(]*>)?\\(`, "g")) || []).length;
      const wrapped = Object.keys(adv).filter((c) => sites(c) > 0 && (src.match(new RegExp(`(?:this\\.|[^\\w.$])opts\\('${c}'`, "g")) || []).length >= sites(c));
      // (an option's own options too: StickerOpts.layers is StickerLayer[], each of its options set inside it)
      const deep = (i, n = 0) => kc.allProps(i).flatMap((p) => [p.name, ...[...p.type.matchAll(/([A-Za-z_$][\w$]*)\??\s*:/g)].map((m) => m[1]), ...(n < 2 ? (p.type.match(/\b[A-Z]\w*\b/g) || []).filter((t) => kc.engine().ifaces[t] && t !== i).flatMap((t) => deep(t, n + 1)) : [])]);
      const reach = new Set([...keys, ...wrapped.flatMap((c) => deep(adv[c]))]);
      // (an option the line names, with the call it is named under: in backticks, or an item of a `call {...}` list, its notes
      // in parentheses left out; a call the scene never makes is the module's, for a scene of one's own)
      const named = [], o = h.options;
      for (let i = 0, d = 0, p = 0, next = false, under = null; i < o.length; i++) {
        const c = o[i];
        if (c === "`") {
          const e = o.indexOf("`", i + 1), w = o.slice(i + 1, e);
          // (a module's own export named at the top, `Phone` (...: `width`), labels the options after it)
          if (/^[A-Za-z_$][\w$]*$/.test(w)) { if (!p && !d && kc.engine().exports.has(w)) under = w; else named.push([under, w]); }
          i = e < 0 ? o.length : e; continue;
        }
        if (c === "(" || c === ")") { p += c === "(" ? 1 : -1; continue; }
        if (p > 0) continue;
        if (c === "{" || c === "}") { d = Math.max(0, d + (c === "{" ? 1 : -1)); next = c === "{"; continue; }
        if (!d && c === ";") under = null;
        const word = /^[A-Za-z_$][\w$]*/.exec(o.slice(i))?.[0];
        if (word && !/[\w$]/.test(o[i - 1] || "")) {
          // (a method's options, `morph.draw {...}`, are passed where it is called: no call of the scene's)
          const rest = o.slice(i + word.length), owner = /^(?:\s*[{:]|'s\s)/.test(rest) || (o[i - 1] !== "'" && /s$/.test(word) && /^'\s/.test(rest));
          if (!d && owner) under = o[i - 1] === "." ? `.${word}` : word;
          else if (d && next) named.push([under, word]);
        }
        if (d && c === ",") { next = true; continue; }
        if (!/\s/.test(c)) next = false;
      }
      for (const [under, w] of named) {
        if (under && (under.startsWith(".") || (kc.engine().exports.has(under) && !calls[under]))) continue;
        const of = (under && calls[under] ? [under] : Object.keys(calls)).filter((c) => deep(calls[c]).includes(w));
        if (of.length && !reach.has(w)) out.push(`${scene}: its OPTIONS name ${of[0]}'s \`${w}\`, which no shot.json can set: name ${of[0]} on the OPTIONS line and pass each call its options through this.opts('${of[0]}', ...)`);
      }
    }
    const home = kits.catalog("9:16").find((k) => k.example === scene)?.id, card = home ? kits.dialsOf(home) : [];
    for (const d of card.filter((x) => x.values)) {
      const typed = kits.segments(h.params).find((s) => s.key === d.name)?.text || "";
      const alias = (typed.replace(/\([^)]*\)|\{[^}]*\}/g, "").match(/\b[A-Z]\w*\b/g) || []).map((n) => kc.engine().unions[n]).find((u) => u?.length === 1)?.[0].members;
      for (const m of alias || []) if (!d.values.includes(m)) out.push(`${scene}: ${d.name}'s ${m} is missing from its card's DIALS`);
    }
  }
  assert.deepEqual(out, []);
});
