require("./_env"); // isolated even when run on its own
// The HyperFrames gate's libraries and the hosted registry: what a beat may load, a block installed
// through the gate with its licence read, and the beats the film plays rendered before it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const hf = require("../lib/util/hfguard");

const page = (body, head = "") => `<!doctype html><html><head><script src="vendor/gsap.min.js"></script>${head}</head><body>${body}</body></html>`;
const beat = (ws, name, html, extra = {}) => {
  const d = path.join(ws, "hf", name);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, "index.html"), html);
  for (const [f, body] of Object.entries(extra)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), body); }
};

test("a staged beat carries three.js (module and global), lottie-web and Rive's runtime with its wasm, and the page's policy lets wasm compile and nothing fetch", () => {
  const ws = tmp("hf-libs");
  beat(ws, "libs", page("<canvas></canvas>"));
  const to = hf.stage(ws, "libs");
  try {
    const have = new Set(fs.readdirSync(path.join(to, "vendor")));
    for (const f of ["gsap.min.js", "three.module.js", "three.core.js", "three.min.js", "lottie.min.js", "canvas_advanced.mjs", "rive-wasm.js", "rive-load.js", "hfkit.js", "hfkit.css"]) assert.ok(have.has(f), `vendor/${f}`);
    assert.match(fs.readFileSync(path.join(to, "vendor/three.min.js"), "utf8").slice(0, 400000), /THREE/, "the global build names THREE");
    assert.match(fs.readFileSync(path.join(to, "vendor/rive-wasm.js"), "utf8").slice(0, 60), /^window\.__riveWasm = "AGFzbQ/, "the wasm's bytes (\\0asm) ride in a script: a beat may not fetch");
    assert.match(fs.readFileSync(path.join(to, "index.html"), "utf8"), /Content-Security-Policy[^>]*wasm-unsafe-eval/);
  } finally { require("../lib/cleanup").removeTree(to); }
  assert.match(hf.CSP, /script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:/);
  assert.doesNotMatch(hf.CSP, /'unsafe-eval'/, "wasm only: no eval");
  assert.match(hf.CSP, /connect-src 'none'/);
});

test("a data file of a beat (a Lottie's json, a Rive file) is written beside itself as a script; a ledger or a map is not", () => {
  const ws = tmp("hf-twin");
  beat(ws, "twin", page(""), { "anim.json": '{"v":"5.7.0","layers":[]}', "art.riv": "RIVEDATA", "blocks.json": "[]" });
  const to = hf.stage(ws, "twin");
  try {
    assert.equal(fs.readFileSync(path.join(to, "anim.json.js"), "utf8"), 'window.__hfData = window.__hfData || {};\nwindow.__hfData["anim.json"] = {"v":"5.7.0","layers":[]};\n');
    assert.ok(fs.readFileSync(path.join(to, "art.riv.js"), "utf8").trim().endsWith(`window.__hfData["art.riv"] = "${Buffer.from("RIVEDATA").toString("base64")}";`));
    assert.equal(fs.existsSync(path.join(to, "blocks.json.js")), false);
  } finally { require("../lib/cleanup").removeTree(to); }
});

test("a captured page's snapshot folder (public/dom/<id>/) is staged with a beat that names it, only that one, and never a link out", () => {
  const ws = tmp("hf-dom");
  for (const [id, files] of [["app", { "style.css": ".c1{color:red}", "form.html": "<div class=c1>x</div>", "fonts/a.woff2": "f" }], ["other", { "style.css": "" }]]) {
    for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(ws, "public/dom", id, f)), { recursive: true }); fs.writeFileSync(path.join(ws, "public/dom", id, f), body); }
  }
  beat(ws, "ui", page('<link rel="stylesheet" href="dom/app/style.css"><div id="root"></div>'));
  const to = hf.stage(ws, "ui");
  try {
    assert.deepEqual(fs.readdirSync(path.join(to, "dom")), ["app"]);
    assert.deepEqual(fs.readdirSync(path.join(to, "dom/app")).sort(), ["fonts", "form.html", "style.css"]);
  } finally { require("../lib/cleanup").removeTree(to); }
  beat(ws, "dom", page(""), { "dom/x.html": "no" });
  assert.throws(() => hf.checkBeat(ws, "dom"), /the gate's own/, "a beat's own dom/ folder would be overwritten");
});

test("a registry block's library addresses point at the vendored copies; a web-font link goes; any other address stays and refuses", () => {
  const out = hf.localise([
    '<link rel="preconnect" href="https://fonts.googleapis.com">', '<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">',
    '<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>', '<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/CustomEase.min.js"></script>',
    '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', 'import * as T from "https://cdn.jsdelivr.net/npm/three@0.160.0/+esm";',
    "/* licence https://gsap.com/standard-license */", "<!-- https://github.com/x/y/issues -->", "// see https://example.com/notes", "const u = 'https://cdn.example.com/lib.js';",
  ].join("\n"));
  assert.match(out, /<script src="\.\/vendor\/gsap\.min\.js">/);
  assert.match(out, /<script src="\.\/vendor\/CustomEase\.min\.js">/);
  assert.match(out, /<script src="\.\/vendor\/three\.min\.js">/);
  assert.match(out, /from "\.\/vendor\/three\.module\.js"/);
  assert.doesNotMatch(out, /fonts\.googleapis|gsap\.com|github\.com|example\.com\/notes/, "web fonts and the addresses only in comments are gone");
  assert.match(out, /https:\/\/cdn\.example\.com\/lib\.js/, "a live address is kept, for the gate to refuse");
  assert.match(hf.bannedIn(out).what, /URL/);
});

test("a licence is read as SPDX: every AND term or one OR side must be permissive; none given is the registry's own", () => {
  for (const ok of ["MIT", "Apache-2.0", "Apache-2.0 AND MIT", "MIT AND OFL-1.1", "GPL-3.0 OR MIT", "(MIT)"]) assert.equal(hf.permissive(ok), true, ok);
  for (const no of ["GPL-3.0", "AGPL-3.0-only", "CC-BY-NC-4.0", "MIT AND GPL-3.0", "SEE LICENSE IN LICENSE.md", "", undefined, null]) assert.equal(hf.permissive(no), false, String(no));
});

// What HyperFrames' own `add --json` prints, and the scratch folder it wrote into: a fake spawn, so no network is reached here.
const fakeAdd = (type, files) => (bin, args) => {
  const dir = args[args.indexOf("--dir") + 1];
  const written = Object.keys(files).map((f) => { const at = path.join(dir, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, files[f]); return at; });
  return { status: 0, stdout: `banner\n${JSON.stringify({ ok: true, name: "x", type, written })}`, stderr: "" };
};
// The registry's source as the gate reads it: the manifest, the repository's LICENSE, the item's folder listed (`listing`,
// by subfolder) and its licence files (`files`, by path under registry/). No network here either.
const APACHE = "                                 Apache License\n                           Version 2.0, January 2004\n";
const MIT = "MIT License\n\nCopyright (c) 2025 A Maker\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n";
const source = (item, { listing = {}, files = {}, root = APACHE } = {}) => async (url) => {
  const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => body });
  if (url.endsWith("/registry-item.json")) return ok(item);
  if (url.endsWith("/main/LICENSE")) return root === null ? { ok: false, status: 404 } : ok(root);
  const dir = /\/contents\/registry\/(?:blocks|components)\/[^/]+(\/.*)?$/.exec(url);
  if (dir) return ok(listing[dir[1] || ""] || []);
  const p = Object.keys(files).find((x) => url.endsWith(`/registry/${x}`));
  return p ? ok(files[p]) : { ok: false, status: 404 };
};
const manifest = (item) => source(item);
const third = (name, text) => ({ listing: { "": [{ type: "dir", name: "lib" }], "/lib": [{ type: "file", name: "x.THIRD-PARTY-LICENSES.txt", path: `registry/blocks/${name}/lib/x.THIRD-PARTY-LICENSES.txt` }] }, files: { [`blocks/${name}/lib/x.THIRD-PARTY-LICENSES.txt`]: text } });

test("add: a permissive block installs into hf/<beat>/ with its licence in the ledger, its CDN script pointed at the vendored copy and a host page at the film's frame", async () => {
  const ws = tmp("hf-add");
  fs.mkdirSync(path.join(ws, "src"), { recursive: true });
  fs.writeFileSync(path.join(ws, "src/format.ts"), "export const W = 1920;\nexport const H = 1080;\n");
  const files = { "compositions/pulse.html": '<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script><div id="a">hi</div>', "assets/mark.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>', "TEMPLATE.md": "notes" };
  const said = await hf.add("pulse", "ui", { workspace: ws, spawn: fakeAdd("hyperframes:block", files), get: source({ license: "Apache-2.0 AND MIT", author: "A. Author", dimensions: { width: 1080, height: 1920 }, duration: 6 }, third("pulse", MIT)) });
  assert.match(said, /installed pulse \(Apache-2\.0 AND MIT\) into hf\/ui\//);
  const dir = path.join(ws, "hf/ui");
  assert.match(fs.readFileSync(path.join(dir, "compositions/pulse.html"), "utf8"), /src="\.\/vendor\/gsap\.min\.js"/);
  assert.equal(fs.existsSync(path.join(dir, "TEMPLATE.md")), false);
  const ledger = JSON.parse(fs.readFileSync(path.join(dir, "blocks.json"), "utf8"));
  assert.deepEqual(ledger.map((x) => [x.name, x.type, x.license, x.licenseFrom, x.author]), [["pulse", "block", "Apache-2.0 AND MIT", ["LICENSE (the repository)", "blocks/pulse/lib/x.THIRD-PARTY-LICENSES.txt"], "A. Author"]], "the licence as its source files show it");
  const host = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(host, /data-composition-id="main"[^>]*data-width="1920" data-height="1080"/, "the host is the film's frame");
  assert.match(host, /data-composition-id="pulse" data-composition-src="compositions\/pulse\.html"[^>]*data-width="1080" data-height="1920"/);
  assert.doesNotThrow(() => hf.checkBeat(ws, "ui"), "what the gate installed, the gate renders");
  // no `license` in its manifest: the repository's LICENSE, read
  await hf.add("plain", "ui2", { workspace: ws, spawn: fakeAdd("hyperframes:block", { "compositions/plain.html": "<div></div>" }), get: manifest({}) });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "hf/ui2/blocks.json"), "utf8")).map((x) => [x.license, x.licenseFrom]), [["Apache-2.0", ["LICENSE (the repository)"]]]);
});

test("add: a non-permissive licence, an address the gate has no copy of, a whole example and a missing manifest are each refused with their reason, and nothing is written", async () => {
  const ws = tmp("hf-add-refuse");
  const ok = { "compositions/b.html": "<div></div>" };
  const refuse = async (name, spawn, get, re) => { await assert.rejects(hf.add(name, "r", { workspace: ws, spawn, get }), (e) => e.refused && re.test(e.message), name); assert.equal(fs.existsSync(path.join(ws, "hf/r")), false, `${name} left nothing`); };
  await refuse("gpl-block", fakeAdd("hyperframes:block", ok), manifest({ license: "GPL-3.0" }), /GPL-3\.0: not a permissive licence/);
  await refuse("nc-block", fakeAdd("hyperframes:block", ok), manifest({ license: "CC-BY-NC-4.0" }), /CC-BY-NC-4\.0/);
  await refuse("map-block", fakeAdd("hyperframes:block", { "compositions/m.html": '<script src="https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"></script>' }), manifest({}), /d3\.min\.js\): not installed/);
  await refuse("whole-example", fakeAdd("hyperframes:example", ok), manifest({}), /only a block or a component installs/);
  await refuse("no-manifest", fakeAdd("hyperframes:block", ok), async () => ({ ok: false, status: 404 }), /no no-manifest manifest to read its licence from \(HTTP 404\)/);
  // the manifest's word is never enough: what the source files show decides (PR #416's risk)
  await refuse("claims-mit", fakeAdd("hyperframes:block", ok), source({ license: "Apache-2.0 AND MIT" }), /manifest names MIT, which none of its files shows \(LICENSE \(the repository\): Apache-2\.0\)/);
  await refuse("gpl-inside", fakeAdd("hyperframes:block", ok), source({ license: "MIT" }, third("gpl-inside", "This program is free software: the GNU General Public License, version 3")), /carries a licence a film may not \(GNU General Public License\)/);
  await refuse("odd-licence", fakeAdd("hyperframes:block", ok), source({}, third("odd-licence", "You may look at this but ask us first.")), /states no licence the gate knows/);
  await refuse("spdx-gpl", fakeAdd("hyperframes:block", { "compositions/b.html": "<!-- SPDX-License-Identifier: GPL-3.0-only --><div></div>" }), source({}), /licensed GPL-3\.0-only in its files/);
  await refuse("bare-font", fakeAdd("hyperframes:block", { ...ok, "assets/face.woff2": "wOF2" }), source({}), /ships a font with no licence file of its own/);
  await refuse("no-root", fakeAdd("hyperframes:block", ok), source({}, { root: null }), /repository LICENSE could not be read to verify its licence \(HTTP 404\)/);
  await refuse("odd-root", fakeAdd("hyperframes:block", ok), source({}, { root: "All rights reserved." }), /repository LICENSE states no licence the gate knows/);
  await assert.rejects(hf.add("Bad Name", "r", { workspace: ws }), /a-z, 0-9 and dashes/);
  await assert.rejects(hf.add("fine", "../x", { workspace: ws }), /a beat is named/);
});

test("catalog: the matches as lines (the whole list is an array, a search an object of results); a registry that does not answer is said", () => {
  const items = [{ name: "a-block", type: "block", description: "does a", tags: ["x"], dimensions: { width: 1080, height: 1920 }, duration: 6 }, { name: "an-example", type: "example", description: "whole project" }, { name: "a-part", type: "component", description: "part", tags: [] }];
  const stdout = (j) => ({ status: 0, stdout: `[banner]\n${JSON.stringify(j)}`, stderr: "" });
  const all = hf.catalog("", { spawn: () => stdout(items) });
  assert.match(all, /^2 matches:\na-block \(block, 1080x1920, 6 s\) \[x\]: does a\na-part \(component\)/);
  assert.doesNotMatch(all, /an-example/, "an example is no install");
  assert.match(hf.catalog("chat", { spawn: () => stdout({ query: "chat", results: items }) }), /^2 matches/);
  assert.match(hf.catalog("zzz", { spawn: () => stdout({ results: [] }) }), /^0 matches\. Try other words/);
  assert.throws(() => hf.catalog("x", { spawn: () => ({ status: 1, stdout: "", stderr: "offline" }) }), (e) => e.refused && /did not answer for the catalog \(offline\)/.test(e.message));
});

// HyperFrames as the gate runs it, faked: a render writes `n` frames into its -o folder; anything else (the tweens' Chrome) fails
const fakeHf = (n = 3, bytes = 3) => (bin, a) => {
  const o = a.indexOf("-o");
  if (a[1] !== "render" || o < 0) return { status: 1, stdout: "", stderr: "" };
  fs.mkdirSync(a[o + 1], { recursive: true });
  for (let i = 1; i <= n; i++) fs.writeFileSync(path.join(a[o + 1], `frame_${String(i).padStart(6, "0")}.png`), Buffer.alloc(bytes));
  return { status: 0, stdout: "", stderr: "" };
};

test("a render through any path makes the beat's still, and the page read gets the film's safe area", () => {
  const ws = tmp("hf-still");
  beat(ws, "a", page(""));
  fs.mkdirSync(path.join(ws, "src/scenes"), { recursive: true });
  fs.writeFileSync(path.join(ws, "src/scenes/a.ts"), "const f = await Footage.load('media/hf-a');");
  // (HyperFrames renders; the still's child fails, as it does on fake frames: said, never a failed render)
  const calls = [];
  const r = hf.run(["render", "a"], { workspace: ws, spawn: (bin, a) => { calls.push(a); return a[0] === "-e" ? { status: 1, stdout: "", stderr: "no depth model" } : fakeHf()(bin, a); } });
  assert.equal(r.status, 0);
  const still = calls.find((a) => a[0] === "-e");
  assert.ok(still && /liftguard\.js"\)\.clipStill\(process\.argv\[1\]\)/.test(still[1]) && still[2] === path.join(fs.realpathSync(ws), "public/media/hf-a"), "liftguard's clipStill on the beat's frames");
  assert.match(r.out, /^hfguard: a NO-STILL: no still of hf-a \(no depth model\)$/m);
  // (the page read is handed the film's safe area: SAFE above the captions band, its foot the safe area's (1340 on 9:16: the band sits under it))
  const args = [];
  hf.readPage(ws, [1080, 1920], { safe: hf.safeOf(ws), spawn: (bin, a) => { args.push(a); return a[1] === "browser" ? { stdout: process.execPath } : { stdout: '{"tweens":[],"warnings":[]}' }; } });
  assert.equal(args[1][4], "90,250,930,1340");
});

test("motion: a draft of the beat moving, an mp4 at the film's rate into out/watch/ (its stills left as they are), watched whole in the workspace; a long beat its first window", () => {
  const ws = tmp("hf-motion"), real = () => fs.realpathSync(ws);
  beat(ws, "a", page('<div data-composition-id="main" data-start="0" data-duration="12" data-width="1080" data-height="1920"></div>'));
  fs.mkdirSync(path.join(ws, "out/hf/a"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out/hf/a/contact-sheet.jpg"), "a still's sheet");
  const calls = [];
  const spawn = (bin, a, o) => {
    calls.push([a, o]);
    if (/hyperframes\.mjs$/.test(a[0]) && a[1] === "render") { fs.mkdirSync(path.dirname(a[a.indexOf("-o") + 1]), { recursive: true }); fs.writeFileSync(a[a.indexOf("-o") + 1], "mp4"); return { status: 0, stdout: "", stderr: "" }; }
    if (/watch\.js$/.test(a[0])) return { status: 0, stdout: "out/watch/hf-a-0-8.jpg: 48 frames of hf-a\nMEASURED NOW in 0-8.2 s", stderr: "" };
    return { status: 1, stdout: "", stderr: "" };
  };
  const r = hf.run(["motion", "a"], { workspace: ws, spawn, slot: { dir: tmp("slots-motion"), slots: 1 } });
  assert.equal(r.status, 0, r.out);
  const render = calls.find(([a]) => a[1] === "render")[0], watch = calls.find(([a]) => /watch\.js$/.test(a[0]));
  assert.deepEqual([render.slice(render.indexOf("--start")), render[render.indexOf("-o") + 1]], [["--start", "0", "--end", "8"], path.join(real(), "out/watch", "hf-a.mp4")], "a 12 s beat: its first 8 s");
  assert.deepEqual([watch[0].slice(1), watch[1].cwd, watch[1].env.FACTORY_WORKSPACE], [["out/watch/hf-a.mp4", "--at", "0-8"], real(), real()]);
  assert.match(r.out, /^hfguard: motion of a, 0-8 s of the beat, a draft at 30 fps in out\/watch\/hf-a\.mp4 \(its second 0 is the beat's 0 s\):\nout\/watch\/hf-a-0-8\.jpg: 48 frames/);
  assert.equal(fs.readFileSync(path.join(ws, "out/hf/a/contact-sheet.jpg"), "utf8"), "a still's sheet", "the stills stay");
  calls.length = 0;
  assert.equal(hf.run(["motion", "a", "--at", "9-11.5"], { workspace: ws, spawn, slot: { dir: tmp("slots-motion2"), slots: 1 } }).status, 0);
  assert.deepEqual(calls.find(([a]) => /watch\.js$/.test(a[0]))[0].slice(-1), ["0-2.5"], "a window: watched from the draft's own zero");
});

test("a render writes the page's CUES beside its frames, where the engine logs them on the film's clock; a page with none is told", () => {
  const ws = tmp("hf-cues");
  beat(ws, "a", page(""));
  // (HyperFrames' Chrome found, the page read as hf-tweens.js reads it)
  const read = (cues) => (bin, a) => (a[1] === "browser" ? { status: 0, stdout: process.execPath } : /hf-tweens\.js$/.test(a[0]) ? { status: 0, stdout: JSON.stringify({ tweens: [], cues, warnings: [] }) } : a[0] === "-e" ? { status: 0 } : fakeHf()(bin, a));
  assert.equal(hf.run(["render", "a"], { workspace: ws, spawn: read({ land: 0.8, cut: 2 }) }).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "public/media/hf-a/cues.json"), "utf8")), { land: 0.8, cut: 2 });
  const r = hf.run(["render", "a"], { workspace: ws, spawn: read(null) });
  assert.match(r.out, /^hfguard: a NO-CUES: the page has no CUES/m);
  assert.ok(!fs.existsSync(path.join(ws, "public/media/hf-a/cues.json")), "the last render's cues go with its frames");
});

test("a still sweeps the page as a render does, so the page's warnings (NO-CUES, DWELL, FAST-MOVE...) come before any render; its stills hold frame 0 and the last frame", () => {
  const ws = tmp("hf-still-read");
  beat(ws, "a", page(""));
  const calls = [];
  const spawn = (bin, a) => {
    calls.push(a);
    if (a[1] === "browser") return { status: 0, stdout: process.execPath };
    if (/hf-tweens\.js$/.test(a[0])) return { status: 0, stdout: JSON.stringify({ tweens: [], cues: null, warnings: ['DWELL 0.30-0.50 s: #brief "gone too soon" is readable 0.2 s'] }) };
    if (a[1] !== "snapshot") return { status: 1, stdout: "", stderr: "" };
    const o = a[a.indexOf("-o") + 1];
    fs.mkdirSync(o, { recursive: true });
    fs.writeFileSync(path.join(o, "frame-00-at-0s.png"), "");
    return { status: 0, stdout: "", stderr: "" };
  };
  const r = hf.run(["still", "a", "--at", "0.5"], { workspace: ws, spawn });
  assert.equal(r.status, 0, r.out);
  const snap = calls.find((a) => a[1] === "snapshot"), read = calls.find((a) => /hf-tweens\.js$/.test(a[0]));
  assert.deepEqual([snap[snap.indexOf("--at") + 1], snap.includes("--no-end")], ["0,0.5", false], "frame 0 and HyperFrames' end frame beside the asked times");
  assert.equal(read.length, 5, "the page read is a sweep: no times handed to it");
  assert.match(r.out, /^hfguard: a DWELL 0\.30-0\.50 s: #brief "gone too soon"/m);
  assert.match(r.out, /^hfguard: a NO-CUES: the page has no CUES/m, "moved from render to still");
  assert.match(fs.readFileSync(path.join(ws, "out/hf/a", hf.WARNINGS), "utf8"), /^DWELL 0\.30-0\.50 s[^\n]*\nNO-CUES/m, "its warnings beside its stills, for the look test's tells read");
  assert.ok(!fs.existsSync(path.join(ws, "public/media/hf-a")), "a still renders nothing");
});

test("a render's page read gets the beat's spoken words, keeps its readable texts as texts.json, and says its still holds", () => {
  const ws = tmp("hf-texts");
  beat(ws, "a", page(""));
  fs.mkdirSync(path.join(ws, "out"), { recursive: true });
  fs.writeFileSync(path.join(ws, "out/beats.json"), JSON.stringify([{ id: "a", from: 1, to: 2 }]));
  fs.writeFileSync(path.join(ws, "voice.json"), JSON.stringify({ words: [{ w: "early", start: 0.2, end: 0.5 }, { w: "Screenshot", start: 1.1, end: 1.5 }, { w: "late", start: 2.2, end: 2.5 }] }));
  const texts = [{ text: "Screenshot", from: 0.1, to: 1 }];
  let words = null;
  const spawn = (bin, a) => {
    if (a[1] === "browser") return { status: 0, stdout: process.execPath };
    if (/hf-tweens\.js$/.test(a[0])) { words = a.find((x) => x.startsWith("--words=")); return { status: 0, stdout: JSON.stringify({ tweens: [], cues: { land: 1 }, texts, warnings: [] }) }; }
    return a[0] === "-e" ? { status: 0 } : fakeHf(30)(bin, a);
  };
  const r = hf.run(["render", "a"], { workspace: ws, spawn });
  assert.equal(words, "--words=Screenshot", "only the words said while the beat plays");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "public/media/hf-a/texts.json"), "utf8")), texts);
  // (these frames are no pictures: the hold scan says it could not read them, and the render stands)
  assert.equal(r.status, 0);
  assert.match(r.out, /^hfguard: a EMPTY-HOLD unmeasured: /m);
});

test("a beat's contact sheet is cut to about 1.5k tokens (w x h / 750), never up; its stills stay as they are", { skip: !require("./_fixtures").hasFfmpeg && "needs ffmpeg" }, () => {
  const ws = tmp("hf-sheet");
  beat(ws, "a", page(""));
  const ff = (size, file) => require("node:child_process").spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=${size}`, "-frames:v", "1", file], { windowsHide: true });
  // (HyperFrames' snapshot: a still a time and its sheet, 3 stills a row at 600 px; 9 a page)
  const snap = (sheets) => (bin, a) => {
    if (a[1] !== "snapshot") return { status: 1, stdout: "", stderr: "" };
    const o = a[a.indexOf("-o") + 1];
    fs.mkdirSync(o, { recursive: true });
    ff("1080x1920", path.join(o, "frame-01-at-0.5s.png"));
    for (const [f, size] of Object.entries(sheets)) ff(size, path.join(o, f));
    return { status: 0, stdout: "", stderr: "" };
  };
  const dims = (f) => require("node:child_process").spawnSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim().split(",").map(Number);
  assert.equal(hf.run(["still", "a", "--at", "0.5"], { workspace: ws, spawn: snap({ "contact-sheet.jpg": "1800x2134", "contact-sheet-2.jpg": "1800x3200" }) }).status, 0);
  const out = path.join(ws, "out/hf/a");
  for (const f of ["contact-sheet.jpg", "contact-sheet-2.jpg"]) {
    const [w, h] = dims(path.join(out, f));
    assert.ok((w * h) / 750 <= 1500 && Math.max(w, h) <= 1300, `${f}: ${w}x${h}`);
  }
  assert.deepEqual(dims(path.join(out, "frame-01-at-0.5s.png")), [1080, 1920], "a still is read whole when one is opened");
  hf.run(["still", "a", "--at", "0.5"], { workspace: ws, spawn: snap({ "contact-sheet.jpg": "600x1066" }) });
  assert.deepEqual(dims(path.join(out, "contact-sheet.jpg")), [600, 1066], "a small sheet is never scaled up");
});

test("a beat's render that would take the disk under its floor clears the job's superseded renders first, then is not run, with the space it needs; its frames stay", () => {
  const ws = tmp("hf-floor");
  beat(ws, "a", page('<div data-composition-id="main" data-duration="2" data-width="1080" data-height="1920"></div>'));
  // (its last render's frames: 1.1 MB each, the measure for the next)
  assert.equal(hf.run(["render", "a"], { workspace: ws, spawn: fakeHf(3, 1.1e6) }).status, 0);
  const out = path.join(ws, "out");
  fs.mkdirSync(out, { recursive: true });
  for (const f of ["draft.mp4", "draft.mp4.json", "hero.muted.mp4", "hero.muted.mp4.json"]) fs.writeFileSync(path.join(out, f), "x");
  const statfs = fs.statfsSync, before = process.env.FACTORY_MIN_FREE_GB;
  // (25.1 GB free over a 25 GB floor: 240 frames at 1.1 MB, less the 3 they replace, do not fit)
  fs.statfsSync = () => ({ bavail: 25.1e9, bsize: 1 });
  process.env.FACTORY_MIN_FREE_GB = "25";
  let spawned = 0;
  try {
    const r = hf.run(["render", "a"], { workspace: ws, spawn: (bin, args) => { spawned++; return fakeHf()(bin, args); } });
    assert.equal(r.status, 1);
    assert.match(r.out, /hf-a was not rendered: the render needs about 0\.3 GB and the disk that holds .* has 25\.1 GB free, of which the factory keeps 25 GB free \(machine\.minFreeGB\): free 0\.2 GB more/);
  } finally {
    fs.statfsSync = statfs;
    if (before === undefined) delete process.env.FACTORY_MIN_FREE_GB; else process.env.FACTORY_MIN_FREE_GB = before;
  }
  assert.equal(spawned, 0, "HyperFrames never started");
  assert.ok(!fs.existsSync(path.join(out, "draft.mp4")) && !fs.existsSync(path.join(out, "draft.mp4.json")), "a draft is a superseded render: cleared first");
  assert.ok(fs.existsSync(path.join(out, "hero.muted.mp4")), "the current film stays");
  assert.ok(fs.existsSync(path.join(ws, "public/media/hf-a/inputs.json")), "the beat's frames stay as they were");
});

test("a beat's render waits for a render slot of this machine: past the wait it is not run, with a plain note; once one frees it renders", () => {
  const ws = tmp("hf-slot");
  beat(ws, "a", page('<div data-composition-id="main" data-duration="1" data-width="1080" data-height="1920"></div>'));
  const dir = tmp("slots");
  // (the one slot held by another render that is running)
  const other = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)"], { stdio: "ignore", windowsHide: true });
  try {
    assert.ok(require("../lib/util/disk").takeSlot({ dir, pid: other.pid, slots: 1 }).held);
    let spawned = 0;
    const r = hf.run(["render", "a"], { workspace: ws, spawn: (bin, a) => { spawned++; return fakeHf()(bin, a); }, slot: { dir, slots: 1, timeoutMs: 100, pollMs: 20, say: () => {} } });
    assert.equal(r.status, 1);
    assert.match(r.out, /^hfguard: hf-a: nothing was rendered: this machine's 1 render slot\(s\) stayed taken/);
    assert.equal(spawned, 0, "HyperFrames never started");
  } finally {
    other.kill("SIGKILL");
  }
  // (its render gone, its slot with it)
  for (const end = Date.now() + 10000; require("../lib/util/disk").alive(other.pid) && Date.now() < end;) require("../lib/util/json").sleepSync(50);
  assert.equal(hf.run(["render", "a"], { workspace: ws, spawn: fakeHf(), slot: { dir, slots: 1, timeoutMs: 5000, pollMs: 20 } }).status, 0);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => /^\d+$/.test(f)), [], "and gives its own slot back");
});

test("a captured product's own face is the product's voice: a beat that names its dom folder may set type in it even when the library bans it, and no other beat may", () => {
  const ws = tmp("hf-dom-face");
  const html = (head) => page("<h1 style=\"font-family: 'Inter'\">hi</h1>", head);
  beat(ws, "plain", html(""));
  beat(ws, "app", html('<link rel="stylesheet" href="dom/app/style.css">'));
  const warned = (b) => hf.checkBeat(ws, b).warnings.join("\n");
  assert.match(warned("plain"), /Inter/);
  assert.match(warned("app"), /Inter/, "no snapshot of that name: no face");
  fs.mkdirSync(path.join(ws, "public/dom/app/fonts"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public/dom/app/components.json"), JSON.stringify({ fonts: [{ family: "Inter", file: "inter-400.ttf" }, { family: 'Bad"; x', file: "../x.ttf" }] }));
  assert.equal(warned("app"), "");
  assert.match(warned("plain"), /Inter/, "a beat that does not name the folder gets no face from it");
});

test("HyperFrames runs with no key, no telemetry, no update check and no skills refresh", () => {
  const was = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "sk-test";
  try {
    const env = hf.hfEnv();
    assert.equal(env.ANTHROPIC_API_KEY, undefined, "never a key");
    for (const k of ["HYPERFRAMES_NO_TELEMETRY", "DO_NOT_TRACK", "NO_UPDATE_NOTIFIER", "HYPERFRAMES_NO_UPDATE_CHECK", "HYPERFRAMES_SKIP_SKILLS"]) assert.equal(env[k], "1", k);
  } finally { if (was === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = was; }
});

test("played: the timeline's beats with a page, in its order and in lower case; the whole film's page only when no beat has one", () => {
  const ws = tmp("hf-played");
  const page = (b) => { fs.mkdirSync(path.join(ws, "hf", b), { recursive: true }); fs.writeFileSync(path.join(ws, "hf", b, "index.html"), "<div></div>"); };
  assert.deepEqual(hf.played(ws), [], "no timeline: no page beat");
  fs.mkdirSync(path.join(ws, "timeline"), { recursive: true });
  fs.writeFileSync(path.join(ws, "timeline", "timeline.json"), JSON.stringify({ fps: 30, beats: [{ id: "Hook" }, { id: "proof" }, { id: "close" }] }));
  page("film");
  assert.deepEqual(hf.played(ws), ["film"]);
  page("proof");
  page("hook");
  assert.deepEqual(hf.played(ws), ["hook", "proof"], "close has no page; the film's page is not played beside the beats'");
});

test("three's glTF loader is served from three's own install, its imports pointed at vendor/; a model and a clip's track the beat names ride as twins", () => {
  const jsm = tmp("hf-jsm");
  const put = (f, body) => { fs.mkdirSync(path.dirname(path.join(jsm, f)), { recursive: true }); fs.writeFileSync(path.join(jsm, f), body); };
  put("loaders/GLTFLoader.js", "import {\n\tMesh\n} from 'three';\nimport { toTrianglesDrawMode } from '../utils/BufferGeometryUtils.js';\nimport { clone } from '../utils/SkeletonUtils.js';\n/**\n * @three_import import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';\n */\n");
  assert.equal(hf.threeAddon("loaders/GLTFLoader.js", jsm), "import {\n\tMesh\n} from './three.module.js';\nimport { toTrianglesDrawMode } from './BufferGeometryUtils.js';\nimport { clone } from './SkeletonUtils.js';\n/**\n * @three_import import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';\n */\n");
  put("utils/Other.js", "import { Mesh } from 'three';\nimport { x } from '../libs/meshopt.js';\n");
  assert.throws(() => hf.threeAddon("utils/Other.js", jsm), /imports \.\.\/libs\/meshopt\.js, which vendor\/ does not hold/);
  // (a Build film's beat: the media it names staged; a .glb and a clip's .track.json read by HF.data from their twins)
  const ws = tmp("hf-model");
  fs.mkdirSync(path.join(ws, "timeline"), { recursive: true });
  fs.writeFileSync(path.join(ws, "timeline/timeline.json"), "{}");
  fs.mkdirSync(path.join(ws, "public/media"), { recursive: true });
  fs.writeFileSync(path.join(ws, "public/media/cup.glb"), "glTF");
  fs.writeFileSync(path.join(ws, "public/media/laptop.track.json"), '{"fps":30}');
  fs.writeFileSync(path.join(ws, "public/media/unused.glb"), "glTF");
  beat(ws, "model", page("<canvas></canvas><script>const o = { model: 'media/cup.glb', clip: 'media/laptop' };</script>"));
  const to = hf.stage(ws, "model");
  try {
    assert.equal(fs.readFileSync(path.join(to, "media/cup.glb.js"), "utf8"), 'window.__hfData = window.__hfData || {};\nwindow.__hfData["media/cup.glb"] = "Z2xURg==";\n');
    assert.match(fs.readFileSync(path.join(to, "media/laptop.track.json.js"), "utf8"), /window\.__hfData\["media\/laptop\.track\.json"\] = \{"fps":30\};/);
    assert.ok(!fs.existsSync(path.join(to, "media/unused.glb.js")), "only what the beat names");
  } finally { require("../lib/cleanup").removeTree(to); }
});
