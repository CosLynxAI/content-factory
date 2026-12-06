// Every export of the film engine's graphics kit is seen by a planner: some example scene (engine/src/scenes/example-*.ts) calls
// it, or calls a function that does (so a plate draws it), or it runs in every film (the engine's own timeline, the cover), or the
// example's `// also:` header block names it in backticks (the kit card of that example says it, scripts/kit-cards.js). An export
// none of the four reaches is invisible, which is dead code or a capability nobody can use.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ENGINE = path.join(__dirname, "..", "engine", "src");
const E = path.join(ENGINE, "engine"), SCENES = path.join(ENGINE, "scenes");
const walk = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts")).map((f) => path.join(d, f));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ").replace(/\s\/\/ .*$/gm, " ");
const ids = (s) => new Set(strip(s).match(/[A-Za-z_$][\w$]*/g) || []);

/** Top-level declarations by name: { name -> [{ file, body, exported }] }, one body per declaration, comments stripped when read. */
function declarations() {
  const decls = new Map();
  for (const f of walk(E)) {
    let cur = null;
    const flush = () => { if (cur) decls.set(cur.name, [...(decls.get(cur.name) || []), cur]); };
    for (const l of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      const m = /^(export )?(?:declare )?(?:async )?(?:function\*?|class|const|let|enum|interface|type)\s+([A-Za-z_$][\w$]*)/.exec(l);
      if (m) { flush(); cur = { name: m[2], file: path.relative(E, f).split(path.sep).join("/"), body: `${l}\n`, exported: !!m[1], value: !/\b(interface|type)\s/.test(l.slice(0, 40)) }; } else if (cur) cur.body += `${l}\n`;
    }
    flush();
  }
  return decls;
}

/** The names the examples' `// also:` blocks put in backticks. */
function carded() {
  const out = new Set();
  for (const f of fs.readdirSync(SCENES).filter((f) => /^example-.*\.ts$/.test(f))) {
    const top = fs.readFileSync(path.join(SCENES, f), "utf8").split(/\r?\n/);
    const head = top.slice(0, top.findIndex((l) => !l.startsWith("//")));
    const at = head.findIndex((l) => /^\/\/ also:/.test(l));
    if (at < 0) continue;
    const end = head.findIndex((l, i) => i > at && /^\/\/ (with|options|params):/.test(l));
    for (const m of head.slice(at, end < 0 ? head.length : end).join(" ").matchAll(/`([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  }
  return out;
}

test("every graphics export is drawn by a plate, runs in every film, or is named on a kit card", () => {
  const decls = declarations(), seeds = new Set();
  const read = (f) => fs.readFileSync(f, "utf8");
  for (const f of [...fs.readdirSync(SCENES).filter((f) => /^example-.*\.ts$/.test(f)).map((f) => path.join(SCENES, f)), path.join(ENGINE, "main.ts"), path.join(E, "engine.ts")]) for (const i of ids(read(f))) seeds.add(i);
  const reached = new Set(seeds), queue = [...seeds];
  while (queue.length) for (const d of decls.get(queue.pop()) || []) for (const i of ids(d.body)) if (!reached.has(i)) { reached.add(i); queue.push(i); }
  const named = carded();
  const unseen = [...decls].filter(([n, ds]) => ds.some((d) => d.exported && d.value && d.file.startsWith("graphics/")) && !reached.has(n) && !named.has(n)).map(([n]) => n);
  assert.deepEqual(unseen, [], `no example, no kit card shows these: give each a plate, a line in an example's \`// also:\` block, or delete it`);
  // (a name on a card that the engine no longer declares is a stale card)
  assert.deepEqual([...named].filter((n) => !decls.has(n)), [], "an `// also:` block names an export the graphics kit no longer has");
});

test("the 3D match cut and the phone's lock screen each have an example and a plate in both frames", () => {
  const plates = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "bench", "plates", "plates.json"), "utf8"));
  for (const [scene, call] of [["example-matchcut", "matchShot"], ["example-device", "lockScreen"]]) {
    assert.match(read(path.join(SCENES, `${scene}.ts`)), new RegExp(`\\b${call}\\(`), `${scene} calls ${call}`);
    const p = plates.find((x) => x.scene === scene);
    assert.ok(p, `${scene} has a plate in bench/plates/plates.json`);
    for (const dir of ["plates", "plates-wide"]) for (const id of Object.keys(p.plates || {})) assert.ok(fs.existsSync(path.join(__dirname, "..", "engine", dir, `${id}.jpg`)), `${dir}/${id}.jpg is drawn`);
  }
  function read(f) { return fs.readFileSync(f, "utf8"); }
});
