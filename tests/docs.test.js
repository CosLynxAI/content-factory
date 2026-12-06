// The docs say what the code does: agents, fixers and users read these files as the bar, so a claim
// that names no code, or names code that is gone, sells what the factory does not do.
//   1. every line of the docs that says something is "checked" or "sent back" names the code that does it (a backticked
//      file that exists, or a function or const defined in lib/, bench/, engine/ or run.js), and every function it names
//      exists;
//   2. every call, class or option ENGINE.md's section 0 (the renderer's lines above it included) names in backticks is a
//      name the engine's sources define.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

function files(dir, ext) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) return ["node_modules", "vendor", "public", "dist", "fixtures"].includes(e.name) ? [] : files(f, ext);
    return ext.some((x) => e.name.endsWith(x)) && !e.name.endsWith(".d.ts") ? [f] : [];
  });
}

/** Every name the code defines: functions, consts, classes, methods and object keys, by the code that defines them. */
function defined(sources) {
  const out = new Set();
  for (const f of sources) {
    const s = read(f);
    for (const m of s.matchAll(/\b(?:function\*?|const|let|var|class|interface|type|enum)\s+([\w$]+)/g)) out.add(m[1]);
    for (const m of s.matchAll(/^\s*(?:static\s+|async\s+|get\s+|set\s+|readonly\s+|private\s+|public\s+)*([\w$]+)\s*[?]?\s*(?:\(|:|=)/gm)) out.add(m[1]);
    for (const m of s.matchAll(/[{,]\s*([\w$]+)\s*(?=[,}:(])/g)) out.add(m[1]); // destructured, shorthand keys, exports lists
    for (const m of s.matchAll(/["']([\w$-]+)["']/g)) out.add(m[1]); // string keys and kinds (`night`, `matte`)
    out.add(path.basename(f).replace(/\.\w+$/, "")); // a module named by its file (`drafting`)
  }
  return out;
}

const DOCS = ["AGENTS.md", "README.md", "docs/VISUAL_STANDARD.md", "docs/PIPELINE.md", "docs/CONFIGURATION.md", "docs/SETUP.md", "docs/GUIDE.md", "engine/ENGINE.md"];
const CLAIM = /\b(?:sent back|sends? (?:it |the \w+ |them )?back|(?:is|are|gets?|be) checked|checked (?:by|in code))\b/i;
const ticks = (line) => [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
const isPath = (t) => /^[\w./@<>-]+\.(?:js|ts|json|md|mjs|cjs|jpg|png)$/.test(t) || /^(?:lib|bench|engine|scripts|library|tests|src|public|out|state|kits|plates)\//.test(t);
// a code file must exist; a data file (a job's story.json, out/board.json) names no code, so it neither counts nor fails
const isCode = (t) => /\.(?:js|ts|mjs|cjs)(?:[#:§].*)?$/.test(t) && !/[<>*]/.test(t);
const exists = (t) => ["", "engine/", "engine/src/", "engine/src/engine/", "lib/"].some((p) => fs.existsSync(path.join(ROOT, p + t.replace(/[#:§].*$/, ""))));
/** A doc's claims as units: a paragraph, a list item or a table row with its wrapped lines; `i` its first line. Headings are titles. */
function units(md) {
  const out = [];
  md.split("\n").forEach((l, i) => {
    const starts = !l.trim() || /^\s*(?:#|\||[-*] |\d+\. )/.test(l) || !out.length;
    if (starts) out.push({ line: /^#/.test(l) ? "" : l, i: i + 1 });
    else out[out.length - 1].line += ` ${l.trim()}`;
  });
  return out;
}
// `fn()`, `mod.fn`, `mod.fn()`: the last name is the function claimed
const fnOf = (t) => (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\(\))?$/.test(t) ? t.replace(/\(\)$/, "").split(".").pop() : null);

test("docs: every 'checked' or 'sent back' claim names the code that does it, and that code exists", () => {
  const names = defined([...files("lib", [".js"]), ...files("bench", [".js"]), "run.js", ...files("engine/src", [".ts"]), ...files("engine/scripts", [".ts"])]);
  const out = [];
  for (const doc of DOCS) {
    units(read(doc)).forEach(({ line, i }) => {
      if (!CLAIM.test(line.replace(/\[[^\]]*\]\([^)]*\)/g, ""))) return; // a link's words ("How the bar is checked") are a title
      const t = ticks(line);
      const paths = t.filter(isCode), fns = t.filter((x) => !isPath(x)).map(fnOf).filter(Boolean);
      const gone = [...paths.filter((p) => !exists(p)), ...fns.filter((n) => !names.has(n))];
      if (gone.length) out.push(`${doc}:${i} names ${gone.map((g) => `\`${g}\``).join(", ")}, which the code does not define`);
      else if (!paths.length && !fns.length) out.push(`${doc}:${i} says something is checked or sent back but names no code that does it: ${line.slice(0, 140)}`);
    });
  }
  assert.deepEqual(out, []);
});

// three.js, Canvas 2D and the kit card's own fields: names section 0 rightly uses that the engine does not define
const PLATFORM = new Set(["THREE.ShaderMaterial", "InstancedMesh", "c.translate", "c.rotate", "c.globalAlpha", "c.filter", "Path2D", "ALSO", "COST", "DIALS", "RECIPE"]);
// the example code's own variables (`targetMedia(r, layer.texture)`): a scene's names, not the engine's
const LOCAL = new Set(["c", "f", "t", "r", "o", "x", "y", "s", "n", "m", "p", "tf", "ct", "out", "new", "await", "params", "layer", "clip", "cut", "cam", "comp", "world", "stage", "inner", "media", "view", "true", "false"]);

test("ENGINE.md section 0: every call, class and option it names is defined by the engine", () => {
  const md = read("engine/ENGINE.md");
  const s0 = md.slice(0, md.indexOf("\n## 1."));
  const names = defined([...files("engine/src", [".ts"]), ...files("engine/scripts", [".ts"]), ...files("engine/src/engine/vendor", [".ts", ".js"])]);
  const missing = new Set();
  for (const t of ticks(s0)) {
    // files, flags and prose in backticks are skipped; a call is read whole, its quoted strings aside
    if (isPath(t) || t.startsWith("@") || PLATFORM.has(t.replace(/\(.*$/, "")) || (/[\s/'<>]|^--|^\d/.test(t) && !/^[\w$.]+\(/.test(t)) || names.has(t)) continue; // `example-charts`: a scene by its name
    for (const n of t.replace(/'[^']*'/g, "").match(/[A-Za-z_$][\w$]*/g) || []) if (!names.has(n) && !LOCAL.has(n)) missing.add(n);
  }
  assert.deepEqual([...missing], [], "a name section 0 promises that the engine does not define: name the call that delivers it, or delete the claim");
});

