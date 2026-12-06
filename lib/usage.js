/**
 * What a reel reached of the factory (CAPABILITY-REACH telemetry B): <job>/usage.json, read from the job's own files
 * (the director's stream and its subagents', the toolbox's calls.jsonl, the plan, the render's journey, the
 * sound, the material: what was planned and what was built; the kits as kitLedger reads them from the pages), and the rollup
 * over the last ROLLUP_REELS reels, state/usage-rollup.json, with each category's "never used" list against the live
 * inventory (the verbs, the kits and their parts, the mediums, the shelf, the music, the sound kinds, the type library).
 * lib/audit.js writes both at every job's end and prints the never-used lists in audit.md; the studio's library page
 * shows them. The next round of fixes is read from the rollup, not guessed.
 */
const fs = require("fs");
const path = require("path");
const { STATE_DIR } = require("./util/paths");

const FILE = "usage.json";
const ROLLUP = "usage-rollup.json";
// How many of the newest reels the rollup counts.
const ROLLUP_REELS = 10;
// The factory's commands under their older direct-script names, as the verbs they are now.
const SCRIPTS = { "grab.js": "grab", "liftguard.js": "lift", "vaultTool.js": "vault", "watch.js": "watch", "captions.js": "captions", "models3d.js": "models3d", "openMedia.js": "media", "hfguard.js": "hf", "render.ts": "render" };

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const readLines = (f) => { try { return fs.readFileSync(f, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; } };
const uniq = (xs) => [...new Set(xs.filter(Boolean))].sort();
const count = (xs) => xs.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {});
const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return null; } };

/** The verb a Bash command runs (run.js <verb>, or an older script name), or null. */
function verbOf(command) {
  const m = /\brun\.js\s+([a-z0-9]+)\b/.exec(command);
  if (m) return m[1];
  const s = /\b(grab|liftguard|vaultTool|watch|captions|models3d|openMedia|hfguard)\.js\b|scripts\/render\.ts/.exec(command);
  return s ? SCRIPTS[s[1] ? `${s[1]}.js` : "render.ts"] : null;
}

/** The key a Read file counts under: an engine kit card is "kits/*.md", a library film's file "videos/*\/<name>". */
function readKey(file) {
  const f = String(file).split(path.sep).join("/");
  if (/\/kits\/[^/]+\.md$/.test(f)) return "kits/*.md";
  const craft = /\/craft\/(.+\.(md|json))$/.exec(f);
  if (craft) return `craft/${craft[1]}`;
  const film = /\/videos\/[^/]+\/([^/]+)$/.exec(f);
  if (film) return `videos/*/${film[1]}`;
  return /\.md$/.test(f) ? path.posix.basename(f) : null;
}

// (a factory job's workspace is its agent-pdoom folder; a chat's film is made in the job folder itself)
const wsOf = (dir) => (fs.existsSync(path.join(dir, "agent-pdoom")) ? path.join(dir, "agent-pdoom") : dir);

/** <job>'s usage, from its own files (`item`: its ledger entry, for the measured journey). */
function usageOf(dir, item = null) {
  const audit = require("./audit");
  const ws = wsOf(dir);
  const ss = audit.sessions(dir), calls = ss.flatMap((s) => s.calls);
  const bash = calls.filter((c) => c.name === "Bash").map((c) => String(c.input.command || ""));
  const reads = calls.filter((c) => c.name === "Read").map((c) => String(c.input.file_path || ""));
  // (a verb's ledger row and its Bash call are the same call: the larger count of the two)
  const logged = count(bash.map(verbOf).filter(Boolean)), ledger = count(readLines(path.join(ws, "calls.jsonl")).map((c) => c.verb).filter(Boolean));
  const verbs = Object.fromEntries(uniq([...Object.keys(logged), ...Object.keys(ledger)]).map((v) => [v, Math.max(logged[v] || 0, ledger[v] || 0)]));
  const sb = readJson(path.join(dir, "storyboard.json")) || {};
  const script = Array.isArray(sb.treatment?.script) ? sb.treatment.script : [];
  const journey = item?.craft?.final?.journey || {};
  const stealJson = readJson(path.join(dir, "steal.json")) || {};
  const slugs = (() => { try { return require("./shelf").load().films.map((f) => f.slug); } catch { return []; } })();
  const named = (xs) => slugs.filter((s) => xs.some((x) => String(x).includes(s)));
  const sound = readJson(path.join(dir, "sound.json")) || {};
  const look = readJson(path.join(dir, "look.json")) || readJson(path.join(ws, "out", "look.json")) || {};
  const faces = faceNames();
  const assets = readJson(path.join(dir, "assets", "assets.json")) || [];
  return {
    verbs,
    kits: kitLedger(dir, ws, ss),
    mediums: { planned: uniq(script.map((l) => l?.medium).filter((m) => typeof m === "string")), built: uniq(Array.isArray(journey.used) ? journey.used : []) },
    shelf: { handed: named(stealJson.handed || []), opened: uniq([...named(stealJson.opened || []), ...named([...reads, ...bash])]) },
    music: readJson(path.join(dir, "music.json"))?.id || null,
    sfx: { files: uniq((sound.sfx || []).map((e) => String(e.played || e.sound || "").split("@")[0])), kinds: uniq((sound.sfx || []).map((e) => e.kind)) },
    // (the look's font keys, "LeagueGothic" or "CourierPrime-700", as the library's faces: never free text)
    fonts: faces.filter((f) => (Array.isArray(look.fonts) ? look.fonts : []).some((x) => squash(x).startsWith(squash(f)))),
    hosts: count([...assets.map((a) => hostOf(a?.page || a?.url)), ...readLines(path.join(ws, "grabbed.jsonl")).map((g) => hostOf(g?.page || g?.url))].filter(Boolean)),
    readFiles: count(reads.map(readKey).filter(Boolean)),
  };
}

// (a dotted name ending in a file's extension is a file, never a kit's part)
const FILE_EXT = /^(jpe?g|png|webp|gif|mp4|mov|webm|wav|mp3|css|m?js|html?|md|json|svg|txt)$/i;
const dirsIn = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
const textOf = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
/** The demos (a plate, a board, a recipe) commands open: `run.js plates <ids>`, `kits boards|motion`, `kits recipe <id>`. */
function demosOf(commands) {
  return commands.flatMap((c) => {
    const p = /\brun\.js\s+plates\s+([\w\s-]+)/.exec(c), k = /\brun\.js\s+kits\s+(boards|motion|recipe\s+[\w-]+)/.exec(c);
    return p ? p[1].trim().split(/\s+/).filter((x) => !x.startsWith("-")) : k ? [k[1].replace(/^recipe\s+/, "")] : [];
  });
}

/**
 * A job's kit-use ledger (`ws` its workspace, `ss` its sessions, lib/audit.js): per beat, its part lookups (`kits parts`),
 * the demos it opened (a plate, a board, a recipe), the parts its page uses (lib/kits.js partsIn) and those its notes.md
 * claims; the kit clips rendered, those in no page, and those of a kit the owner did not select. A beat's builder is the subagent whose Agent call's description starts with its beat id (the build skill's
 * rule); with none but the look builder's (`shared`) in the stream, the demos opened are the film's, from calls.jsonl, under "(film)".
 */
function kitLedger(dir, ws = wsOf(dir), ss = require("./audit").sessions(dir)) {
  const K = require("./kits"), index = K.moveIndex(), clips = K.clipsOf(ws);
  const beats = uniq([...dirsIn(path.join(ws, "hf")), ...dirsIn(path.join(ws, "out", "beats")).filter((b) => b !== "shared")]);
  const beatOf = (name) => { const b = /^([\w-]+)/.exec(name)?.[1]; return b && (beats.includes(b) || b === "shared") ? b : null; };
  const looked = {}, demoSeen = {}, used = {}, claimed = {};
  for (const s of ss) {
    const b = beatOf(s.name);
    if (!b) continue;
    const bash = s.calls.filter((c) => c.name === "Bash").map((c) => String(c.input.command || ""));
    const reads = s.calls.filter((c) => c.name === "Read").map((c) => String(c.input.file_path || "").split("\\").join("/"));
    // shortcut: the parts a lookup printed, derived again from its arguments now; a function card studied again since can differ
    looked[b] = uniq([...(looked[b] || []), ...bash.flatMap((c) => { const m = /\brun\.js\s+kits\s+parts\s+([\w\s-]+)/.exec(c); return m ? K.partsFor(m[1].trim().split(/\s+/)) : []; })]);
    demoSeen[b] = uniq([...(demoSeen[b] || []), ...demosOf(bash), ...reads.flatMap((f) => { const m = /\/plates(?:-wide)?\/(?:strips\/|range\/)?([a-z0-9-]+)\.jpg$/.exec(f); return m ? [m[1]] : /\/kit-boards\//.test(f) ? ["boards"] : []; })]);
  }
  // (no beat builder tied to its beat, the look builder aside: the film's demos, the look's among them)
  if (!Object.keys(demoSeen).some((b) => b !== "shared")) {
    const film = demosOf(readLines(path.join(ws, "calls.jsonl")).filter((r) => ["plates", "kits"].includes(r?.verb)).map((r) => `run.js ${r.verb} ${(r.args || []).join(" ")}`));
    if (film.length) demoSeen["(film)"] = uniq(film);
  }
  for (const b of beats) {
    used[b] = K.partsIn(ws, b, { index, clips }).used;
    claimed[b] = uniq([...textOf(path.join(ws, "out", "beats", b, "notes.md")).matchAll(/\b([a-z0-9-]+)\.([a-z][\w-]*)\b/g)].filter((m) => index.kits.has(m[1]) && !FILE_EXT.test(m[2])).map((m) => `${m[1]}.${m[2]}`));
  }
  const rendered = count(clips.map((c) => c.card)), placed = new Set(Object.values(used).flat().map((u) => u.file).filter(Boolean));
  return {
    beats, looked, demoSeen, used, claimed, rendered,
    unplaced: uniq(clips.map((c) => String(c.out).split(/[\\/]/).pop()).filter((f) => f && !placed.has(f))),
    removed: Object.keys(rendered).filter((c) => !K.choiceOf(c)).sort(),
  };
}

/** The ledger as `film join` prints it, report only (kitLedger's object; [] for none): what a beat used, and what is wrong; kits are optional, so none used is no line. */
function kitLines(k) {
  if (!k?.beats) return [];
  const notIn = (b) => (k.claimed[b] || []).filter((c) => !(k.used[b] || []).some((u) => u.part === c || (u.how === "clip" && u.part.split(".")[0] === c.split(".")[0])));
  const total = Object.values(k.rendered).reduce((a, x) => a + x, 0);
  return [
    ...k.beats.filter((b) => k.used[b]?.length).map((b) => `KITS ${b}: ${k.used[b].map((u) => `${u.part} (${u.how}${u.unknown ? ", no such part" : ""})`).join(", ")}`),
    ...k.beats.flatMap((b) => notIn(b).map((c) => `KITS claimed, not in the page: ${b}: ${c}`)),
    ...k.removed.map((c) => `KITS removed: ${c} (${k.rendered[c]} render(s))`),
    ...(k.unplaced.length ? [`KITS clips in no page: ${k.unplaced.length} file(s) of ${total} kit render(s): ${k.unplaced.join(", ")}`] : []),
  ];
}

// How many of the newest other reels a repeat is counted over, and how many of them must keep the fields before one is said.
const REPEAT_REELS = 5;
/**
 * What this film repeats of the newest REPEAT_REELS other reels (looks.recent's jobs), report only, at film join:
 * FACE-REPEAT, the film's display face (its record's first face) as the display face of 2 of them; a display face the brand
 * kit sets is spared. Said unmeasured until REPEAT_REELS reels keep the field.
 * `faces`: the film's cast faces, display first; `recent`: [{ id, looks }] in place of looks.recent.
 */
function repeatLines(job, faces = [], { recent = require("./looks").recent(job, REPEAT_REELS), display = require("./brand").kit().faces.display?.family || "" } = {}) {
  const out = [], n = REPEAT_REELS;
  const kept = recent.filter((r) => Array.isArray(r.looks?.faces));
  if (kept.length < n) out.push(`FACE-REPEAT unmeasured (${kept.length} reels kept)`);
  else if (faces[0] && squash(faces[0]) !== squash(display)) {
    const c = kept.filter((r) => squash(r.looks.faces[0] || "") === squash(faces[0])).length;
    if (c >= 2) out.push(`FACE-REPEAT: display ${faces[0]} in ${c} of the last ${n} reels`);
  }
  return out;
}

/** The type library's faces by name (engine/fonts/fonts.json). */
function faceNames() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "engine", "fonts", "fonts.json"), "utf8")).faces.map((f) => f.face); } catch { return []; }
}

/** Each category's live inventory: what a reel could have used. A part this copy lacks is an empty list. */
function inventory() {
  const safe = (fn) => { try { return fn(); } catch { return []; } };
  return {
    verbs: Object.keys(require("./tools/verbs").VERBS),
    kits: safe(() => [...require("./kits").moveIndex().kits].sort()),
    parts: safe(() => require("./kits").moveIndex().parts),
    mediums: [...require("./mediums").MEDIUM_KEYS],
    shelf: safe(() => require("./shelf").load().films.map((f) => f.slug)),
    music: safe(() => require("./music").catalog().map((t) => t.id)),
    sfx: [...require("./sfx").KINDS],
    fonts: faceNames(),
  };
}

/** What one usage.json counts as used, by inventory category. */
const usedIn = (u) => ({
  verbs: Object.keys(u.verbs || {}),
  kits: Object.values(u.kits?.used || {}).flat().map((x) => String(x?.part).split(".")[0]),
  parts: Object.values(u.kits?.used || {}).flat().map((x) => String(x?.part)),
  mediums: [...(u.mediums?.planned || []), ...(u.mediums?.built || [])],
  shelf: [...(u.shelf?.opened || [])],
  music: u.music ? [u.music] : [],
  sfx: [...(u.sfx?.kinds || [])],
  fonts: [...(u.fonts || [])],
});

/**
 * The rollup over the newest `n` reels of `jobs` (each job folder's usage.json; the folders sort by date): { at, reels,
 * used: {category: {name: reels}}, never: {category: [names]}, of: {category: inventory size} }, written to
 * <state>/usage-rollup.json.
 */
function rollup(jobs = path.join(STATE_DIR, "jobs"), { n = ROLLUP_REELS, inv = inventory(), out = path.join(STATE_DIR, ROLLUP) } = {}) {
  let names = [];
  // (folder names share a UTC date and a random tail: newest means latest usage write, not last name)
  try {
    names = fs.readdirSync(jobs).filter((d) => fs.existsSync(path.join(jobs, d, FILE)))
      .map((d) => { try { return { d, at: fs.statSync(path.join(jobs, d, FILE)).mtimeMs }; } catch { return { d, at: 0 }; } })
      .sort((a, b) => a.at - b.at || (a.d < b.d ? -1 : 1)).map((x) => x.d).slice(-n);
  } catch { /* no jobs yet */ }
  const used = Object.fromEntries(Object.keys(inv).map((k) => [k, {}]));
  for (const d of names) {
    const u = usedIn(readJson(path.join(jobs, d, FILE)) || {});
    for (const [k, xs] of Object.entries(u)) if (used[k]) for (const x of new Set(xs)) used[k][x] = (used[k][x] || 0) + 1;
  }
  const r = { at: new Date().toISOString(), reels: names.length, used, never: Object.fromEntries(Object.entries(inv).map(([k, xs]) => [k, xs.filter((x) => !used[k][x])])), of: Object.fromEntries(Object.entries(inv).map(([k, xs]) => [k, xs.length])) };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(r, null, 2));
  return r;
}

/** The rollup's never-used lists as audit.md lines (each list cut to `max` names, the rest in the file). */
function neverLines(r, max = 40) {
  if (!r?.reels) return [];
  return Object.entries(r.never).map(([k, xs]) => `- ${k}: ${xs.length} of ${r.of[k]} never used in the last ${r.reels} reel(s)${xs.length ? `: ${xs.slice(0, max).join(", ")}${xs.length > max ? `, and ${xs.length - max} more (state/${ROLLUP})` : ""}` : ""}`);
}

/** The last rollup written, or null. */
const lastRollup = () => readJson(path.join(STATE_DIR, ROLLUP));

module.exports = { usageOf, kitLedger, kitLines, repeatLines, REPEAT_REELS, FILE_EXT, rollup, neverLines, lastRollup, inventory, verbOf, readKey, FILE };
