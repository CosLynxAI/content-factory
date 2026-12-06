/**
 * channel.json: the channel kept beside config.js, so an update of the factory never touches it and the studio can
 * edit it. It holds any part of config.js's `channel` (section 1) and `topics` (the sources, 4b); config.js reads it
 * over its own values: an object key by key, a list or a value whole. The doctor checks the result with every other
 * setting (lib/doctor.js configProblems); a file that is not a JSON object of those two parts is a FAIL that stops
 * every run, never a quiet fall back to config.js's own channel.
 *
 * The studio's setup and the research's accepted proposals write here too (docs/STUDIO.md): each audience's profile
 * and awarenessStage (checked by the doctor, audienceProblems), the subject words, feeds and subreddits, the brief and
 * the persona. The market evidence the research finds is state, never kept here (lib/research.js, state/market.json).
 *
 * The file carries its schema's `version` (none: 1). A copy's update brings code that reads only the newest shape, so
 * read() runs MIGRATIONS in order on an older file, in memory: reading never writes the file. The next real save (the
 * studio's Channel page, setup, a research proposal accepted) keeps the old file beside it as channel.json.v<n>-<date>
 * and writes the newest shape with its version. A schema change adds its step here and a test that the previous
 * release's channel.json migrates and passes the doctor.
 *
 * The product's app address is kept without a "#token=" fragment, on read and on write: the studio's key in a saved
 * file is a key to start paid runs. A capture of the local studio adds its current key (lib/appCapture.js).
 */
const fs = require("fs");
const path = require("path");
const { writeJsonAtomic } = require("./util/json");

const PARTS = ["channel", "topics"];
// The schema's steps, in order: MIGRATIONS[i] takes a file of version i + 1 to i + 2 (it gets and returns { channel,
// topics }). Data, never a code path: the code reads only the newest shape, VERSION.
const MIGRATIONS = [
  // 1 to 2: the contact address is gone (every fetch names the product and our site: lib/util/paths.js userAgent)
  (d) => { delete d.channel?.contactUrl; return d; },
  // 2 to 3: the subject's music mood words are gone (the board segment picks the track by ear, for the sound plan's lead)
  (d) => { delete d.channel?.subject?.moodWords; return d; },
  // 3 to 4: the length is each form's (lib/forms.js seconds), or the make's own: no channel-wide reelSeconds
  (d) => { delete d.channel?.reelSeconds; return d; },
  // 4 to 5: the channel's one accent colour is the brand kit's accent (lib/brandKit.js)
  (d) => {
    const accent = d.channel?.accent;
    if (d.channel) delete d.channel.accent;
    if (typeof accent === "string" && /^#[0-9a-f]{6}$/i.test(accent) && !d.channel.brand?.palette?.some((p) => p?.role === "accent")) {
      d.channel.brand = { ...d.channel.brand, palette: [{ hex: accent.toUpperCase(), role: "accent" }, ...(d.channel.brand?.palette || [])] };
    }
    return d;
  },
  // 5 to 6: product.demo is true/false (a test account at app); 1.1.0's demo workspace address moves to app, as one
  (d) => {
    const p = d.channel?.product;
    if (p && typeof p.demo === "string") {
      const at = p.demo.trim();
      if (at) p.app = at;
      p.demo = Boolean(at);
    }
    return d;
  },
  // 6 to 7: the audiences' mix window is gone (no run picks an audience by the reels made)
  (d) => { delete d.channel?.mixWindow; return d; },
  // 7 to 8: the topic lanes and the subject's word lists are gone (nothing picks a topic from feeds since the idea step)
  (d) => {
    for (const k of ["lanes", "trendsGeos", "bankFile"]) delete d.topics?.[k];
    for (const k of ["offLimits", "insider", "insiderScope", "insiderHosts", "insiderWords", "jargon", "plainWords", "everyday", "words", "pegSpared", "cliches", "reframeExamples"]) delete d.channel?.subject?.[k];
    return d;
  },
];
const VERSION = MIGRATIONS.length + 1;
// FACTORY_CHANNEL_FILE: another file, or "none" to read none (the tests: config.js's own channel, whatever is on disk).
// Without it, a workspace-rooted command recovers the make's channel from its job brief instead of silently
// running as the factory's channel (a manual resume sets only FACTORY_WORKSPACE).
const fileOf = (env = process.env) => {
  if (env.FACTORY_CHANNEL_FILE === "none") return null;
  if (env.FACTORY_CHANNEL_FILE) return env.FACTORY_CHANNEL_FILE;
  try {
    const ws = env.FACTORY_WORKSPACE ? path.resolve(env.FACTORY_WORKSPACE) : "";
    const job = ws && path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : "";
    if (job) {
      const brief = JSON.parse(fs.readFileSync(path.join(job, "brief.json"), "utf8"));
      if (typeof brief?.channel === "string" && brief.channel && fs.existsSync(brief.channel)) return brief.channel;
    }
  } catch { /* the factory's channel stands */ }
  return path.join(__dirname, "..", "channel.json");
};

// (a channel is a few kilobytes: a bigger file is not one, and is never read whole into every prompt)
const MAX_BYTES = 2e6;
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// (keys that would reach an object's prototype: neither the file nor the studio's body is trusted)
const UNSAFE = ["__proto__", "constructor", "prototype"];

/** `u` with no "#token=" (or "&token=") fragment: the studio's key never lives in a saved address. */
const noToken = (u) => (typeof u === "string" ? u.replace(/[#&]token=[^&#\s]*/gi, "").replace(/#$/, "") : u);
const stripToken = (data) => {
  for (const k of ["app"]) if (typeof data?.channel?.product?.[k] === "string") data.channel.product[k] = noToken(data.channel.product[k]);
  return data;
};

// (the files an older release could have saved a studio address in: makes, saved prompts, logs, records)
const SAVED = /\.(json|jsonl|md|txt|log)$/i;
const SWEPT = ".token-sweep";
/**
 * Every saved text file under `stateDir` with a studio key ("#token=...") gets it stripped, once a copy (the marker
 * SWEPT): a copy updated from a release that wrote the key into state/makes/<id>/make.json and the saved prompts loses
 * it at its first run, before anything reads them. Returns the files it changed.
 */
function sweepTokens(stateDir = require("./util/paths").STATE_DIR) {
  const mark = path.join(stateDir, SWEPT);
  if (!fs.existsSync(stateDir) || fs.existsSync(mark)) return [];
  const changed = [];
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && SAVED.test(e.name)) {
        try {
          if (fs.statSync(p).size > 20e6) continue;
          const s = fs.readFileSync(p, "utf8");
          if (!s.includes("#token=")) continue;
          fs.writeFileSync(p, s.replace(/#token=[^\s&"'<>)\]\\]*/gi, ""));
          changed.push(p);
        } catch { /* a file held open elsewhere: the read path strips it too (requestOf, read) */ }
      }
    }
  };
  walk(stateDir);
  try { fs.writeFileSync(mark, new Date().toISOString()); } catch { /* swept again next run */ }
  return changed;
}

/** `data` (a file of `data.version`, none: 1) brought to VERSION by `steps`, its version stamped. */
function migrate(data, steps = MIGRATIONS) {
  let out = { ...data };
  for (let v = Number(out.version) || 1; v <= steps.length; v++) out = { ...steps[v - 1](structuredClone(out)), version: v + 1 };
  return out;
}

/** `base` with `over` laid on it: plain objects merged key by key, anything else replaced. */
function merge(base, over) {
  if (!plain(base) || !plain(over)) return over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) if (!UNSAFE.includes(k)) out[k] = merge(base[k], v);
  return out;
}

/**
 * The file's parts ({ data }, migrated to the newest shape in memory, and `was`: the version it was on disk when that
 * was older, else null), none ({ data: null }), or what is wrong with it ({ problem }). Writes nothing.
 */
function read(file = fileOf(), steps = MIGRATIONS) {
  if (!file || !fs.existsSync(file)) return { data: null };
  let text;
  try {
    if (fs.statSync(file).size > MAX_BYTES) return { problem: `is over ${MAX_BYTES / 1e6} MB: a channel is a few kilobytes, so this is not one` };
    // (a BOM, as some editors save UTF-8, is no part of the JSON)
    text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  } catch (e) { return { problem: `cannot be read (${e.code || String(e.message).slice(0, 120)}): check that it is a file this user may read` }; }
  if (!text.trim()) return { problem: "is empty: it must be a JSON object, { \"channel\": {...}, \"topics\": {...} }" };
  let data;
  try { data = JSON.parse(text); } catch (e) { return { problem: `is not JSON (${String(e.message).slice(0, 120)})` }; }
  if (!plain(data)) return { problem: `must be a JSON object, { "channel": {...}, "topics": {...} } (it holds ${Array.isArray(data) ? "a list" : data === null ? "null" : `a ${typeof data}`})` };
  const extra = Object.keys(data).filter((k) => !PARTS.includes(k) && k !== "version");
  if (extra.length) return { problem: `holds ${extra.map((k) => `"${k}"`).join(", ")}: it takes only "version", "channel" and "topics"` };
  if ("version" in data && !(Number.isInteger(data.version) && data.version >= 1)) return { problem: `"version" must be a whole number from 1 (it is ${JSON.stringify(data.version)})` };
  // (a file a newer copy wrote, then this copy rolled back: the old code cannot read its shape)
  if (data.version > steps.length + 1) return { problem: `is version ${data.version}, newer than this copy's code reads (${steps.length + 1}): run npm run update` };
  const bad = PARTS.find((k) => k in data && !plain(data[k]));
  if (bad) return { problem: `"${bad}" must be an object of settings` };
  const was = Number(data.version) || 1;
  return was <= steps.length ? { data: stripToken(migrate(data, steps)), was } : { data: stripToken(data), was: null };
}

/**
 * Lays channel.json on `config` (config.js calls it once) and notes on it, out of sight of the settings check, where
 * the file is, what is wrong with it, and which settings it gives.
 */
function apply(config, file = fileOf(), steps = MIGRATIONS) {
  const { data, problem, was } = read(file, steps);
  // (config.js's own values, kept for the studio: what it saves is only what differs from them)
  const base = Object.fromEntries(PARTS.map((k) => [k, structuredClone(config[k])]));
  for (const k of PARTS) if (data?.[k]) config[k] = merge(config[k], data[k]);
  note(config, { file, problem: problem || null, data, base, was });
  return config;
}
const note = (config, { file, problem, data, base, was = null }) => Object.defineProperty(config, "channelFile", { value: { file, problem, base, data, was, stamp: stamp(file), gives: (p) => given(data, p) }, enumerable: false, configurable: true });

/** What changes when the file does ("<mtime>:<size>"), or null when there is none. */
function stamp(file) {
  try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return null; }
}

/**
 * Lays channel.json on `config` again when it changed on disk since it was read or saved (an edit by hand, or another
 * studio tab's save, while the studio is open), from config.js's own values: never over the old file's.
 */
function refresh(config) {
  const was = config.channelFile;
  if (!was || stamp(was.file) === was.stamp) return config;
  for (const k of PARTS) config[k] = structuredClone(was.base[k]);
  return apply(config, was.file);
}

/** What `edited` changes of `base`: the keys whose values differ (objects key by key), or undefined for none. */
function diff(base, edited) {
  if (plain(base) && plain(edited)) {
    const out = {};
    for (const [k, v] of Object.entries(edited)) {
      const d = k in base ? diff(base[k], v) : v;
      if (d !== undefined) out[k] = d;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return JSON.stringify(base) === JSON.stringify(edited) ? undefined : edited;
}

/**
 * Saves the channel the studio edited: `edited` ({ channel, topics }, any part of each) laid on config.js's own values,
 * checked by `problemsOf` (the doctor's configProblems) with every other setting. Returns its FAIL problems and the
 * keys it brings that config.js does not know, and writes nothing; or writes what differs from config.js (none: the
 * file goes) and lays it on `config` in place.
 */
function save(config, edited, problemsOf, file = config.channelFile?.file ?? fileOf()) {
  const base = config.channelFile?.base || Object.fromEntries(PARTS.map((k) => [k, structuredClone(config[k])]));
  const next = Object.fromEntries(PARTS.map((k) => [k, merge(base[k], plain(edited?.[k]) ? edited[k] : {})]));
  const changed = Object.fromEntries(PARTS.map((k) => [k, diff(base[k], next[k])]).filter(([, v]) => v));
  const data = Object.keys(changed).length ? changed : null;
  const problems = problemsOf({ ...structuredClone(config), ...next }).filter((p) => PARTS.some((k) => p.path.startsWith(`${k}.`)) && (p.level === "FAIL" || (p.unknown && given(data, p.path))));
  if (problems.length) return { problems };
  try {
    // (a file that could not be read is kept beside the new one, never lost to a save: the owner may want its values)
    if (config.channelFile?.problem && file && fs.existsSync(file) && fs.statSync(file).isFile()) fs.copyFileSync(file, `${file}.unreadable`);
    // (an older file's last form is kept beside it before the newest shape is written over it)
    const was = config.channelFile?.was;
    if (data && was && file && fs.existsSync(file)) {
      const backup = `${file}.v${was}-${new Date().toISOString().slice(0, 10)}`;
      if (!fs.existsSync(backup)) fs.copyFileSync(file, backup);
    }
    if (data) write(data, file);
    else if (file) fs.rmSync(file, { force: true });
  } catch (e) {
    return { problems: [{ level: "FAIL", path: "channel.json", problem: `cannot be written (${e.code || String(e.message).slice(0, 120)}): check that the factory folder is one this user may write to` }] };
  }
  Object.assign(config, next);
  note(config, { file, problem: null, data, base });
  return { problems: [] };
}

/** True when the file's data gives the setting at dotted path `p` ("channel.audiences.0.share", or "[0]" for ".0"). */
function given(data, p) {
  let at = data;
  for (const k of String(p).replace(/\[(\d+)\]/g, ".$1").split(".")) {
    if (at === null || typeof at !== "object" || !(k in at)) return false;
    at = at[k];
  }
  return true;
}

/** Writes the channel file (the studio's Channel page): only its two parts. */
function write(data, file = fileOf()) {
  if (!file) throw new Error("FACTORY_CHANNEL_FILE is none: there is no channel file to write");
  writeJsonAtomic(file, stripToken({ version: VERSION, ...Object.fromEntries(PARTS.filter((k) => plain(data?.[k])).map((k) => [k, structuredClone(data[k])])) }), { newline: true });
}

module.exports = { apply, refresh, save, read, write, fileOf, merge, migrate, noToken, sweepTokens, VERSION };
