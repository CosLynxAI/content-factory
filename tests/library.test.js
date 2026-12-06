// The library (library/, its films, music, sound effects and repositories from the library store): every film has
// something to learn from, every path a craft card, a story device, a film or LIBRARY.md points at is there after the
// repositories' trims, every call a card names is a film-engine export, every track the music catalog lists is stored,
// and every shelf film's sheet is committed. The tests read inside the repositories and play the sound effects, which a
// fresh clone downloads with node run.js --sync-library. Offline: nothing is fetched, run or rendered.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const library = require("../lib/library");
const shelf = require("../lib/shelf");
const store = require("../lib/store");
const fx = require("./_fixtures");
const { FORMS } = require("../lib/forms");

const ROOT = path.join(__dirname, "..");
const LIB = library.LIB;
const VIDEOS = path.join(LIB, "videos");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const MENU = readJson(path.join(LIB, "craft/menu.json"));
const DEVICES = readJson(path.join(LIB, "craft/devices.json"));
const folders = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
// (the repositories as the store lists them, and whether they are on this machine yet)
const STORED_REPOS = Object.keys(store.manifest()).map((k) => /^repos\/([^/]+)\.json\.gz$/.exec(k)?.[1]).filter(Boolean);

test("the library store's repositories and sound effects are on disk: the tests read them (node run.js --sync-library downloads them)", { skip: !fx.hasSfx && fx.NO_SFX }, () => {
  const away = Object.keys(store.manifest()).filter((k) => /^(repos|sfx)\//.test(k) && !fs.existsSync(path.join(LIB, k.replace(/\.json\.gz$/, ""))));
  assert.deepEqual(away, [], "run node run.js --sync-library");
});

test("library/: the folders the factory reads, and neither visuals/ nor patterns.json", () => {
  for (const p of ["videos", "repos", "craft", "music", "sfx", "shelf.json"]) assert.ok(fs.existsSync(path.join(LIB, p)), `library/${p}`);
  for (const p of ["visuals", "patterns.json"]) assert.ok(!fs.existsSync(path.join(LIB, p)), `library/${p} is not part of the library`);
});

test("every film has something to learn from: its prompt, and a video or its code (src/ or a vendored repository), or in a bought copy the original's address", () => {
  // (a film is a folder with its meta.json, as library.videos() reads them: a folder holding only what this machine made from
  // a recipe (contact.jpg of a film since pruned from git) is no film, and never what the test reads)
  const slugs = folders(VIDEOS).filter((slug) => fs.existsSync(path.join(VIDEOS, slug, "meta.json")));
  assert.ok(slugs.length > 0);
  for (const slug of slugs) {
    const f = library.film(slug);
    assert.ok(f, `videos/${slug} has a readable meta.json`);
    assert.ok(typeof f.title === "string" && f.title.trim() && typeof f.why === "string" && f.why.trim(), `videos/${slug}: its title and why (LIBRARY.md prints them)`);
    // (a gold reel is read through our own study.md; the open films through their prompt.md; any other film's notes are
    // the owner's alone, in owner/, which no copy's run reads)
    if (slug.startsWith("gold-")) assert.equal(path.basename(f.promptFile || ""), "study.md", slug);
    else if (f.promptFile) assert.ok(store.shippable(`videos/${slug}/prompt.md`), `videos/${slug}: a prompt every copy has`);
    const repo = library.parseRepo(f.repo);
    // (a gold reel's video is its creator's: a bought copy has its study and the original's address)
    const original = !store.shippable(`videos/${slug}/video.mp4`) && /^https:\/\//.test(String(f.url));
    assert.ok(store.has(`videos/${slug}/video.mp4`) || f.srcDir || f.repoDir || (repo && store.has(`repos/${repo.name}/`)) || original, `videos/${slug} has a video.mp4, code or its original's address`);
  }
});

test("every repo a film's meta.json names in library/repos/ resolves to its folder after the trims", () => {
  const vendored = new Set(folders(library.REPOS));
  const named = library.videos().filter((v) => v.repo);
  assert.ok(named.length > 0, "films with their code in a repository");
  for (const v of named) {
    const r = library.parseRepo(v.repo);
    assert.ok(r, `${v.slug}: its repo is a GitHub URL (${v.repo})`);
    if (vendored.has(r.name)) assert.ok(v.repoDir, `${v.slug}: ${v.repo} is library/repos/${r.name}${r.sub ? `/${r.sub}` : ""}`);
  }
});

test("every source a craft card or a story device cites is on disk, and each #term is in its file (a device may cite none)", () => {
  for (const e of [...MENU, ...DEVICES]) {
    assert.ok(Array.isArray(e.source), `${e.id}: source`);
    if (MENU.includes(e)) assert.ok(e.source.length, `${e.id}: a card cites where its technique comes from`);
    for (const s of e.source) {
      const [file, term] = s.split("#");
      const full = path.join(ROOT, file);
      // (inside a repository not downloaded yet: the store holds it)
      const repo = /^library\/repos\/([^/]+)\//.exec(file)?.[1];
      if (repo && !fs.existsSync(path.join(library.REPOS, repo))) { assert.ok(store.has(file.slice("library/".length)), `${e.id}: ${file} is in a stored repository`); continue; }
      assert.ok(fs.existsSync(full), `${e.id}: ${file} exists`);
      if (term) assert.ok(fs.readFileSync(full, "utf8").toLowerCase().includes(term.toLowerCase()), `${e.id}: "${term}" is in ${file}`);
    }
  }
});

// Every name the film engine exports (engine/src/engine, every file).
function engineExports() {
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith(".ts")) files.push(p); } };
  walk(path.join(ROOT, "engine/src/engine"));
  const exported = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/export (?:async )?(?:function|const|class|let) (\w+)/g)) exported.add(m[1]);
    for (const m of src.matchAll(/export \{([^}]*)\}/g)) for (const n of m[1].split(",")) exported.add(n.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop());
  }
  return exported;
}

test("every technique names the engine call that draws it (or is a HyperFrames beat): the menu offers only what the engine draws", () => {
  const exported = engineExports();
  const named = (b) => [...b.matchAll(/(?<![.\w-])([A-Za-z_]\w*)\s*\(/g), ...b.matchAll(/\b([a-z]+[A-Z]\w*|[A-Z]\w*[a-z]\w*)\b/g)].some((m) => exported.has(m[1]));
  const techniques = JSON.parse(fs.readFileSync(path.join(LIB, "craft/techniques.json"), "utf8"));
  const bad = techniques.filter((t) => !named(t.build) && !/HyperFrames/.test(t.build)).map((t) => t.id);
  assert.deepEqual(bad, [], "a technique whose build names no engine call is words nothing draws: name its call, or delete it");
});

test("a menu card whose inEngine and build name no engine call is a gap docs/KIT_GAPS.md names (the kit that builds it), never words alone", () => {
  const exported = engineExports();
  // (src/timeline.ts's own helpers count: a cut anchored on a word is the timeline's, not an export)
  const named = (b) => [...b.matchAll(/(?<![.\w-])([A-Za-z_]\w*)\s*\(/g), ...b.matchAll(/\b([a-z]+[A-Z]\w*|[A-Z]\w*[a-z]\w*)\b/g)].some((m) => exported.has(m[1]) || ["E", "onBeat", "sceneCut"].includes(m[1]));
  const gaps = fs.readFileSync(path.join(__dirname, "..", "docs", "KIT_GAPS.md"), "utf8");
  const bad = MENU.filter((c) => !named(`${c.inEngine} ${c.build}`) && !gaps.includes(c.id)).map((c) => c.id);
  assert.deepEqual(bad, [], "words no engine call draws: build the card, name its gap in docs/KIT_GAPS.md, or delete it");
});

test("every bare call in a card's inEngine is exported by the film engine", () => {
  const exported = engineExports();
  assert.ok(exported.has("drawStatement") && exported.has("keyWordsSaid"), "the engine's exports are read");
  // the scene's own names and the timeline's helpers (src/timeline.ts: E, sceneCut, cut, word, onBeat)
  const allow = new Set(["ctx", "c", "said", "E", "sceneCut", "cut", "word", "onBeat"]);
  const bad = [];
  for (const e of [...MENU, ...DEVICES]) {
    // (a name after a dot is a method; one after a dash is part of an id)
    for (const m of e.inEngine.matchAll(/(?<![.\w-])(?:new\s+)?([A-Za-z_]\w*)\s*\(/g)) if (!exported.has(m[1]) && !allow.has(m[1])) bad.push(`${e.id}: ${m[1]}`);
    for (const m of e.inEngine.matchAll(/\bnew\s+([A-Za-z_]\w*)/g)) if (!exported.has(m[1])) bad.push(`${e.id}: new ${m[1]}`);
    // a kit name written without its call ("drawMedia {rect, crop} + drawShadow + circle"): every camelCase or
    // PascalCase name outside an options object, but a scene's members, its own values and prose
    const named = new Set([...allow, "handlesTransition", "typeOn", "tApart", "charTimes", "Canvas2D", "Sobel"]);
    for (const m of e.inEngine.replace(/\{[^{}]*\}/g, "{}").matchAll(/(?<![.\w-])([a-z]+[A-Z]\w*|[A-Z]\w*[a-z]\w*)(?![\w-])/g)) {
      if (!exported.has(m[1]) && !named.has(m[1])) bad.push(`${e.id}: ${m[1]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("the craft cards hold the fields library/craft/README.md describes, and every id they or docs/KIT_GAPS.md name is a card", () => {
  const CARD = ["id", "intent", "name", "line", "idioms", "roles", "source", "inEngine", "build", "timing", "avoid"].sort();
  const DEVICE = ["id", "kind", "intent", "name", "line", "idioms", "pairs", "source", "inEngine", "build", "timing", "avoid"].sort();
  const ids = new Set(MENU.map((e) => e.id));
  assert.equal(ids.size, MENU.length, "unique card ids");
  assert.equal(new Set(DEVICES.map((d) => d.id)).size, DEVICES.length, "unique device ids");
  for (const e of MENU) {
    assert.deepEqual(Object.keys(e).filter((k) => k !== "fallback").sort(), CARD, `${e.id}: its fields`);
    if ("fallback" in e) assert.ok(ids.has(e.fallback) && MENU.find((x) => x.id === e.fallback).inEngine, `${e.id}: its fallback ${e.fallback} is a kit card`);
    else assert.ok(e.inEngine, `${e.id}: new code names the kit card to build when it does not land`);
  }
  for (const d of DEVICES) {
    assert.ok(!ids.has(d.id), `${d.id} is a device, not a card`);
    assert.deepEqual(Object.keys(d).filter((k) => k !== "fits" && k !== "forms").sort(), DEVICE, `${d.id}: its fields`);
    // (`forms` names the reel forms the device is printed to; none means every form, STO-9)
    if ("forms" in d) assert.ok(Array.isArray(d.forms) && d.forms.length && d.forms.every((f) => Object.keys(FORMS).includes(f)), `${d.id}: its forms are reel forms`);
    // (a hook says which reel forms it fits, lib/forms.js, so the writer picks the best hook for the reel's form)
    if (d.kind === "hook") assert.ok(typeof d.fits === "string" && d.fits.trim(), `${d.id}: the forms it fits`);
    assert.ok(Array.isArray(d.pairs) && d.pairs.length && d.pairs.every((p) => ids.has(p)), `${d.id}: it pairs with cards`);
  }
  const known = new Set([...ids, ...DEVICES.map((d) => d.id)]);
  const gaps = fs.readFileSync(path.join(__dirname, "..", "docs", "KIT_GAPS.md"), "utf8");
  const prefixes = [...new Set([...known].map((id) => id.split("-")[0]))].join("|");
  for (const m of gaps.matchAll(new RegExp(`\\b(?:${prefixes})-[a-z0-9]+(?:-[a-z0-9]+)*`, "g"))) assert.ok(known.has(m[0]), `KIT_GAPS.md names ${m[0]}`);
});

test("every path LIBRARY.md sends the film agent to is in the trimmed repositories", () => {
  // (a buyer's copy lacks what library/release.json withholds: LIBRARY.md leaves those paths out there)
  const stored = (p) => p.replace(/^(repos\/[^/]+)\/.*/, "$1.json.gz").replace(/^(videos\/[^/]+)\/.*/, "$1/video.mp4");
  const withheld = (p) => !fx.hasWithheldFilms && !fs.existsSync(path.join(LIB, p)) && !store.shippable(stored(p));
  // (a repository not downloaded yet, as in a fresh clone: the store holds it, and its files are checked once it is here)
  const here = (p) => { const repo = /^repos\/([^/]+)\//.exec(p)?.[1]; return !repo || fs.existsSync(path.join(library.REPOS, repo)) || (assert.ok(store.stored(p), `library/${p} is in a stored repository`), false); };
  for (const [dir, note] of Object.entries(library.REPO_NOTES)) for (const p of note.open) if (!withheld(`repos/${dir}/${p}`) && here(`repos/${dir}/${p}`)) assert.ok(fs.existsSync(path.join(library.REPOS, dir, p)), `library/repos/${dir}/${p}`);
  for (const [, files] of [...library.NEEDS, ...library.HYPERFRAMES]) for (const [p, , optional] of files) if (!withheld(p) && here(p) && !(optional && !fs.existsSync(path.join(LIB, p)))) assert.ok(fs.existsSync(path.join(LIB, p)), `library/${p}`);
});

test("every vendored repository: its upstream in library/repos/README.md, and no .git folder or packaging", () => {
  const readme = fs.readFileSync(path.join(library.REPOS, "README.md"), "utf8");
  // GitHub's community files are upper case (CHANGELOG.md, SECURITY.md): a lower-case security.md is content (3brown1blue's domains/)
  const PACKAGING = /^(\.git|\.github|\.claude-plugin)$|^(CHANGELOG|CONTRIBUTING|CODE_OF_CONDUCT|SECURITY)(\.[a-z]+)?$/;
  // (a folder neither the store nor a recipe makes is not the library's: an owner's local copy kept for the bench only)
  const made = new Set([...STORED_REPOS, ...Object.keys(require("../lib/recipes").list().items).map((k) => /^repos\/([^/]+)\/$/.exec(k)?.[1]).filter(Boolean)]);
  for (const dir of made) {
    assert.match(readme, new RegExp(`^\\| \`${dir}\` \\| https://github\\.com/[^ |]+ \\| \`[^\`]+\` \\|`, "m"), `${dir}: its row, with its upstream and version`);
    const found = [];
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (PACKAGING.test(f.name)) found.push(path.relative(LIB, p)); else if (f.isDirectory()) walk(p); } };
    if (fs.existsSync(path.join(library.REPOS, dir))) walk(path.join(library.REPOS, dir));
    assert.deepEqual(found, [], `${dir}: a snapshot keeps only what a film agent learns from`);
  }
});

test("every recording library/music/catalog.json lists is on disk or in the library store and lets go at its end; a trending track has its beat map and its recipe", () => {
  const tracks = Object.values(readJson(path.join(LIB, "music/catalog.json")).tracks || {});
  assert.ok(tracks.length > 0, "the catalog lists the shipped tracks");
  for (const t of tracks) {
    if (t.instagram) {
      assert.ok(t.beatMap?.beats?.length && t.beatMap.bars?.length && t.title && t.artist, `${t.id}: a trending track has its beat map`);
      // (its recording is made on each machine from its public source, never stored)
      assert.ok(typeof t.rel === "string" && !store.shippable(`music/${t.rel}`), `library/music/${t.rel} (${t.id}): never shipped`);
      // (the recipes of the recordings are the owner's private file: checked where it is)
      if (fs.existsSync(path.join(__dirname, "..", "owner", "recipes.json"))) assert.ok(require("../lib/recipes").recipeOf(`music/${t.rel}`), `library/music/${t.rel} (${t.id}): its recipe`);
      continue;
    }
    assert.ok(typeof t.rel === "string" && t.rel, `${t.id}: its file`);
    assert.ok(store.has(`music/${t.rel}`) && store.shippable(`music/${t.rel}`), `library/music/${t.rel} (${t.id})`);
    // (a bed may run to the file's end: it lets go there, a fade or the music's own close, never a hard cut)
    assert.ok(t.refDb - t.energy.at(-1) >= 6, `${t.id}: its last second at ${t.energy.at(-1)} dB, its level ${t.refDb}: a hard cut`);
  }
});

test("every shelf film with a video has its 16-frame sheet and its hook strip committed beside it (node run.js --shelf-sheets)", () => {
  const films = shelf.load().films;
  assert.ok(films.length > 0);
  for (const f of films) {
    if (!fs.existsSync(path.join(VIDEOS, f.slug, "video.mp4"))) continue;
    for (const file of ["sheet16.jpg", "hook.jpg"]) assert.ok(fs.existsSync(path.join(VIDEOS, f.slug, file)), `videos/${f.slug}/${file}`);
  }
});

test("every shelf film names the forms it is the level for, its role (bar or look) is its meta.json's, and its study never says what the owner meant it for", () => {
  for (const f of shelf.load().films) {
    assert.ok(f.forms.length && f.forms.every((x) => x in FORMS), `${f.slug}: its forms`);
    const v = library.film(f.slug);
    if (!v?.promptFile || !f.slug.startsWith("gold-")) continue;
    assert.match(v.role, /^(bar|look)$/, `${f.slug}: its role`);
    assert.equal(library.roleOf(v), v.role);
    assert.doesNotMatch(fs.readFileSync(v.promptFile, "utf8"), /placed it on the gold shelf|^It is a bar to|never a bar|look to lift|(?:owner|team)[^.\n]*[ ](?:gold|demo|docs) (?:shelf|reel)/im, `${f.slug}: the level is the code's to say`);
  }
  assert.equal(library.roleOf({}), "bar");
});

test("no gold study carries rules for the factory: a study is what the film does and why it works, never a device to copy", () => {
  for (const f of shelf.load().films) {
    const study = library.film(f.slug)?.promptFile;
    if (study) assert.doesNotMatch(fs.readFileSync(study, "utf8"), /^#+ (Rebuilding it on the film engine|To match it in the factory)/m, f.slug);
  }
});

test("every gold film is fully heard (lib/hearing.js fullyHeard, the doctor's count): named here, its sound read beside it, its study's sound written from it", () => {
  const golds = folders(VIDEOS).filter((s) => s.startsWith("gold-"));
  assert.ok(golds.length >= 90, `the shelf (${golds.length} gold films)`);
  const unheard = golds.filter((s) => !require("../lib/hearing").fullyHeard(path.join(VIDEOS, s)));
  assert.deepEqual(unheard, [], "node run.js --shelf-sheets --only <slug>, then node run.js --gold-restudy <slug>");
  assert.ok(golds.every((s) => ["cli", "old"].includes(readJson(path.join(VIDEOS, s, "meta.json")).study?.by)), "every study says who made it (meta.json study.by)");
});

// ---------------------------------------------------------------- the shelf's sheets and references, the cards by job

/** Whether a film's library meta.json records it as made by hand at a motion studio. */
const handMade = (slug) => library.film(slug)?.model === "hand-made";

test("goldDigest: one line per shelf film, its story as its study tells it (else its device), cut to its length", () => {
  const films = shelf.load().films;
  const lines = shelf.goldDigest().split("\n").filter(Boolean);
  assert.equal(lines.length, films.length);
  for (const [i, l] of lines.entries()) assert.ok(l.startsWith(`- ${films[i].slug} [`) && l.length > films[i].slug.length + 20, l);
  for (const l of shelf.goldDigest({ chars: 60 }).split("\n").filter(Boolean)) assert.ok(l.split("]: ")[1].length <= 60, l);
});

test("craft/techniques.json as the intake merges it: every entry read (none dropped for a missing id or name), its id unique and in lower case, its kind known, its use, build and never said, and every film it names in library/videos", () => {
  const raw = readJson(path.join(LIB, "craft/techniques.json"));
  assert.equal(library.techniques().length, raw.length, "the reader drops an entry without a string id and name");
  const ids = raw.map((x) => x.id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "unique ids: a merge never lists one twice");
  const films = new Set(folders(VIDEOS));
  for (const x of raw) {
    assert.match(x.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${x.id}: technique() finds an id by its lower case`);
    assert.ok(["technique", "edit"].includes(x.kind), `${x.id}: kind ${x.kind} (the transitions are craft/cuts.json's cards)`);
    for (const k of ["name", "for", "build", "never"]) assert.ok(typeof x[k] === "string" && x[k].trim(), `${x.id}: ${k}`);
    assert.ok(Array.isArray(x.films), `${x.id}: films`);
    for (const f of x.films) assert.ok(films.has(f.slug), `${x.id}: ${f.slug} is in library/videos`);
  }
});

test("a technique's films come gold first, then made or directed by hand, generated last", () => {
  assert.deepEqual(["gold-camera-never-stops", "hm-power-of-one-percent-kurzgesagt", "pdoom-music-video", "pm-frame-frame-launch-video", "tessel-launch", "no-such-film"].map(library.filmTier), ["gold", "hand-made", "hand-directed", "generated", "generated", "generated"]);
  for (const x of library.techniques()) {
    const ranks = x.films.map((f) => library.TIERS.indexOf(f.tier));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), `${x.id}: gold first, generated last`);
  }
});

test("every gold reel a technique names comes with the seconds that show it, checked on its frames (what moves, and its sound where measured)", () => {
  const gold = library.techniques().flatMap((x) => x.films.filter((f) => f.tier === "gold").map((f) => ({ id: x.id, ...f })));
  assert.ok(gold.length >= 100 && library.techniques().filter((x) => x.films[0]?.tier === "gold").length >= 55, `gold leads most techniques (${gold.length} citations)`);
  for (const f of gold) {
    assert.match(String(f.at), /^\d+(\.\d+)?-\d+(\.\d+)?/, `${f.id}: ${f.slug} at seconds`);
    assert.ok(typeof f.move === "string" && f.move.length > 20, `${f.id}: ${f.slug} says what moves`);
  }
});

test("edit moves: every entry with beats says its beats, timing and sound and builds in both engines; an edit card's sources exist and the treatment never picks one", () => {
  const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
  const moves = library.edits();
  assert.ok(moves.length >= 28, `${moves.length} edit moves`);
  for (const e of moves) {
    for (const k of ["for", "timing", "sound", "never"]) assert.ok(words(e[k]) > 0, `${e.id}: ${k}`);
    assert.match(e.build, /(Kit:|New code)[\s\S]*HyperFrames:/, `${e.id}: built on the kit and as a HyperFrames beat`);
  }
  const cards = library.techniques("edit");
  assert.ok(cards.length >= 24 && cards.every((e) => e.beats), "every edit card is an edit move");
  for (const e of cards) {
    for (const [k, n] of Object.entries({ for: 35, build: 60, timing: 25, sound: 20, never: 25 })) assert.ok(words(e[k]) <= n, `${e.id}.${k}: ${words(e[k])} words, at most ${n}`);
    for (const s of e.source) {
      const [p, term] = s.split("#");
      const file = path.join(__dirname, "..", p);
      // (inside a repository not downloaded yet: the store holds it)
      const repo = /^library\/repos\/([^/]+)\//.exec(p)?.[1];
      if (repo && !fs.existsSync(path.join(library.REPOS, repo))) { assert.ok(store.has(p.slice("library/".length)), `${e.id}: ${p} is in a stored repository`); continue; }
      assert.ok(fs.existsSync(file), `${e.id}: ${p}`);
      if (term) assert.ok(fs.readFileSync(file, "utf8").toLowerCase().includes(term.toLowerCase()), `${e.id}: ${s}`);
    }
  }
  const picked = new Set(library.techniques("technique").map((x) => x.id));
  assert.ok(cards.every((e) => !picked.has(e.id)), "an edit card is no technique a treatment names");
  for (const id of ["freeze-and-mark", "callout-ring"]) assert.ok(moves.some((e) => e.id === id) && picked.has(id), `${id}: an edit move the treatment may still name`);
});

test("craft cards: every card keeps to library/craft/README.md's word limits (line 24, build 40, timing 20, avoid 15)", () => {
  const cards = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "library", "craft", "menu.json"), "utf8"));
  const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
  const over = cards.flatMap((c) => Object.entries({ line: 24, build: 40, timing: 20, avoid: 15 }).filter(([k, n]) => words(c[k]) > n).map(([k, n]) => `${c.id}.${k}: ${words(c[k])} words, at most ${n}`));
  assert.deepEqual(over, []);
});

