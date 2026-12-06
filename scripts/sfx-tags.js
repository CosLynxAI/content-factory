#!/usr/bin/env node
/**
 * What each sound effect is and sounds like, for the cue plan (lib/sfx.js plan) and the judges' cue sheet: the owner runs
 * it once, and again after the library or the vault's sounds change. Free (local models only).
 *  - Every library/sfx/catalog.json row gains `tonal` (its loudest onset is a held pitch: lib/breakdown.js soundOf's
 *    pure-tone test, a beep or a bell), `label` (what CLAP hears it as, the best of LABELS) and the taxonomy's tags
 *    (lib/hearing.js tagsOf: its family, UCS category, measured attack, length, tail, envelope, pitch movement,
 *    flatness, brightness, low end, crest, weight, and its texture as CLAP hears it).
 *  - With --vault: every sound of the asset vault (the owner's key sees every pack) is fetched into the vault's cache,
 *    cut at its silences into single sounds (a file of several blips becomes several; a loop or a bed longer than
 *    MAX_S is no cue and is left out: a bed (room tone, a drone, air) may run hearing.BED_S), each measured as the
 *    catalogue measures its files (sfx.study: its hit, length and loudness), given its cue kind (hearing.kindOf, CLAP with
 *    the file's own name as a second witness) and kept only when CLAP gives that kind hearing.KEEP_SCORE or the name
 *    agrees, and when its length is one that kind plays (hearing.fits: a drum roll is no impact); music, speech or a beep,
 *    or a kind CLAP gives under its MIN_SCORE, is left out; a kind set by hand, taggedBy.hand, is kept) and
 *    tagged as the catalogue is, into {"<id>@<at>": {id, at, seconds, hit, loudness, kind, label, tonal, ...tags, pack,
 *    buyers}}. A file whose sounds were all heard by this hearing (taggedBy.hearing is hearing.HEARING) is passed over;
 *    one heard by an older hearing is heard again. Every run, heard or not, takes each row's pack and licence flag
 *    from the host's row again (reconcile): a file the host no longer has, or whose pack is kept from copies, loses its rows. The packs a copy may have,
 *    go into library/sfx/vault.json, which every copy reads; a pack kept from copies is left out, so no copy,
 *    the maintainer's included, cues a sound a copy cannot have. Its ids and seconds are ours; the sounds stay in the vault,
 *    which serves each key what its licence lets it have.
 *
 *   node scripts/sfx-tags.js [--vault]
 */
const fs = require("fs");
const path = require("path");
const { decodePcm } = require("../lib/util/media");
const { study } = require("../lib/sfx");
const { noteOf } = require("../lib/key");
const { kindOf, namedKinds, tagsOf, tonalOf, stereoOf, fits, FAMILY, KEEP_SCORE, BED_S, HEARING } = require("../lib/hearing");

const SFX = path.join(__dirname, "..", "library", "sfx");
// a sound is cut where it falls GAP_DB under its file's peak for GAP_S; one longer than MAX_S, or shorter than MIN_S, is none
const GAP_DB = 40, GAP_S = 0.15, MIN_S = 0.06, SR = 48000;
// a file of many takes (75 heartbeats, a sheet of clicks) keeps PER_FILE of them, spread across it: one take is not a kind's pool
const PER_FILE = 3;
// a sound quieter than QUIET_DB at its hit is a tail or a room, and the mix would raise its noise floor with it
const QUIET_DB = -40;

/** Whether a vault file's sounds (`rows`, its rows already written) were all heard by this hearing (HEARING): an older one's are heard again. */
const heard = (rows) => rows.length > 0 && rows.every((s) => s.taggedBy?.hearing === HEARING);
/** At most PER_FILE of `list`, spread evenly across it. */
const spread = (list) => list.filter((_, i) => i % Math.ceil(list.length / PER_FILE) === 0);
const fail = () => { throw new Error("the CLAP model did not load (above): no sound is labelled"); };

/** The single sounds of mono `x`: [[from, to]] sample spans, cut where it falls GAP_DB under its peak for GAP_S (none over BED_S: no cue). */
function soundsIn(x) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const floor = peak * 10 ** (-GAP_DB / 20), w = Math.round(0.01 * SR), gap = Math.round(GAP_S / 0.01);
  const out = [];
  let from = -1, quiet = 0;
  for (let a = 0; a < x.length; a += w) {
    let m = 0;
    for (let i = a; i < Math.min(x.length, a + w); i++) m = Math.max(m, Math.abs(x[i]));
    if (m > floor) { if (from < 0) from = Math.max(0, a - Math.round(0.025 * SR)); quiet = 0; } else if (from >= 0 && ++quiet >= gap) { out.push([from, a - (gap - 1) * w]); from = -1; }
  }
  if (from >= 0) out.push([from, x.length]);
  return out.filter(([a, b]) => (b - a) / SR >= MIN_S && (b - a) / SR <= BED_S);
}

async function library() {
  const file = path.join(SFX, "catalog.json");
  const cat = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [name, row] of Object.entries(cat)) {
    // (a file this machine does not have yet is fetched from the library store)
    const f = await require("../lib/store").ensure(`sfx/${name}`).catch(() => null);
    if (!f || !fs.existsSync(f)) { console.log(`${name}: not on this machine (node run.js --sync-library), left as it is`); continue; }
    const x = decodePcm(f, { sr: SR });
    const { label, also } = (await kindOf(x)) || fail();
    const pitch = noteOf(x, SR, row.hit);
    Object.assign(row, { tonal: tonalOf(x), label, note: pitch?.note, cents: pitch?.cents }, await tagsOf(x, row.kind, { also: also.filter((k) => k !== row.kind), stereo: stereoOf(f) }));
    console.log(`${name} (${row.kind}): ${label}, ${row.ucs}, ${row.envelope} ${row.pitchMove}, weight ${row.weight}, ${row.texture.join("+")}${row.tonal ? ", tonal" : ""}${row.note ? `, ${row.note}` : ""}`);
  }
  writeRows(file, cat);
}

/** `obj` as JSON into `file`, one row a line, as the catalogue is kept. */
function writeRows(file, obj) {
  fs.writeFileSync(file, `{\n${Object.entries(obj).map(([k, row]) => `  ${JSON.stringify(k)}: ${JSON.stringify(row, null, 1).replace(/\n\s*/g, " ")}`).join(",\n")}\n}\n`);
}

/**
 * `out` (the vault's rows written so far, {"<id>@<at>": row}) with each row's pack and licence flag taken from the host's
 * row again (`host`: its sfx rows): a row of a file the host no longer has, or of one whose pack is kept from copies, goes
 * (a flag written once is never trusted; no copy cues a sound a copy cannot have). Returns
 * { rows, dropped }, `dropped` the keys that went.
 */
function reconcile(out, host) {
  const byId = new Map(host.map((r) => [r.id, r]));
  const rows = {}, dropped = [];
  for (const [k, row] of Object.entries(out)) {
    const h = byId.get(row.id);
    if (!h || h.buyers !== true) dropped.push(k);
    else rows[k] = { ...row, pack: h.pack, buyers: true };
  }
  return { rows, dropped };
}

/**
 * The single sounds of one vault file as rows, [[key, row]]: each sound of `x` (mono 48 kHz, `name` the file's name, `id`
 * and `pack` the host's) heard (`heardAs`: kindOf's answer, `hand` a row the owner set), kept only when CLAP gives its kind
 * KEEP_SCORE or the name agrees (a name that says a kind of another family is a contradiction: dropped) and its length is one the kind plays (hearing.fits), then tagged. `file` is the cached
 * file (its stereo image is read from it).
 */
async function rowsOf({ id, name, pack, buyers = true }, x, file, old = {}, heardAs = (seg) => kindOf(seg, name)) {
  const kept = [];
  for (const [a, b] of soundsIn(x)) {
    const seg = x.subarray(a, b), key = `${id}@${(a / SR).toFixed(3)}`;
    // (a kind the owner set by hand, taggedBy.hand, is kept: a better hearing re-measures the sound, never overrules them)
    const hand = old[key]?.taggedBy?.hand ? old[key] : null;
    const got = hand || (await heardAs(seg)) || fail();
    if (!got.kind) continue;
    if (!hand && !(got.score >= KEEP_SCORE || got.named)) continue;
    // (a name that says another kind than the one CLAP heard, outside its family, is a contradiction: the row is dropped, never guessed)
    const said = namedKinds(name, seg);
    if (!hand && !got.named && said.length && !said.some((k) => FAMILY[k] === FAMILY[got.kind])) continue;
    const s = study(seg);
    if (s.loudness < QUIET_DB || !fits(got.kind, s.seconds)) continue;
    const at = Math.round((a / SR) * 1000) / 1000;
    const tags = await tagsOf(seg, got.kind, { also: (got.also || []).filter((k) => k !== got.kind), stereo: stereoOf(file, { start: a / SR, seconds: (b - a) / SR }) });
    if (hand) tags.taggedBy.hand = true;
    kept.push([key, { id, at, seconds: s.seconds, hit: s.hit, loudness: s.loudness, kind: got.kind, label: got.label, tonal: tonalOf(seg), ...noteOf(seg, SR, s.hit), ...tags, pack, buyers: buyers === true }]);
  }
  return kept;
}

/** The host's sfx rows, a page at a time (a page the host cannot answer is asked again smaller before it is given up). */
async function hostRows(v) {
  const rows = [];
  for (let after = "", n = 500; ;) {
    let page;
    try { page = (await v.get("rows", { n, kind: "sfx", after }, { timeoutMs: 90000 })).rows || []; } catch (e) { if (n > 50) { n = Math.max(50, Math.floor(n / 2)); continue; } throw e; }
    rows.push(...page.filter((r) => r.kind === "sfx"));
    if (page.length < n) return rows;
    after = page[page.length - 1].id;
  }
}

async function vault() {
  const v = require("../lib/vault");
  const rows = await hostRows(v);
  // (the rows already written stay: a file whose sounds were all heard by this hearing is passed over, and the rows are
  // saved after each file, so a stopped run picks up where it stopped)
  const file = path.join(SFX, "vault.json");
  let out = {};
  try { Object.assign(out, JSON.parse(fs.readFileSync(file, "utf8"))); } catch { /* none yet */ }
  const r0 = reconcile(out, rows);
  out = r0.rows;
  if (r0.dropped.length) console.log(`${r0.dropped.length} row(s) of files the host no longer has, or of a pack kept from copies, dropped`);
  const save = () => writeRows(file, Object.fromEntries(Object.entries(out).filter(([, s]) => s.buyers)));
  save();
  for (const r of rows) {
    const had = Object.keys(out).filter((k) => k.startsWith(`${r.id}@`));
    if (heard(had.map((k) => out[k]))) { console.log(`${r.id}: heard by this hearing, passed over`); continue; }
    let x, f;
    try { f = await v.cachedFile(r.id); x = decodePcm(f, { sr: SR, seconds: 120 }); } catch (e) { console.log(`${r.id}: not read (${e.message})`); continue; }
    const kept = await rowsOf(r, x, f, out);
    for (const k of had) delete out[k];
    for (const [k, row] of spread(kept)) out[k] = row;
    save();
    console.log(`${r.id}: ${Object.keys(out).filter((k) => k.startsWith(`${r.id}@`)).length} sound(s)`);
  }
  save();
  const kinds = {};
  for (const s of Object.values(out)) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
  console.log(`${Object.keys(out).length} single sounds from ${rows.length} vault files: ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(", ")}`);
}

if (require.main === module) {
  (process.argv.includes("--vault") ? vault() : library()).catch((e) => { console.error(e); process.exitCode = 1; });
}

module.exports = { soundsIn, spread, heard, reconcile, rowsOf };
