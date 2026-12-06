/**
 * The asset vault: overlays, transitions, sound, cut-outs, textures and more, encoded for a 1080x1920 reel, and the
 * Moving Image Archive's public-domain film shots (kind "footage", held at their source: the backend answers their
 * files with a redirect there), indexed on our backend: the vault, on coslynx.com (<machine.backend>/api/vault), with this
 * copy's free install token (FACTORY_STORE_KEY; FACTORY_OWNER_KEY when set, which also sees the owner-only tools).
 * The agents reach it through its command, lib/vaultTool.js (search, batch, similar, fetch; node run.js vault ...
 * runs the same). A search answers small rows; an agent looks at the thumbnails of its shortlist, then
 * fetches only what it uses, into its job folder through a local LRU cache (state/vault-cache, the one cache: config.machine.cacheGB).
 * Unreachable, refused or empty: ready() is null and reason() says why.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const config = require("../config");
const { STATE_DIR } = require("./util/paths");
const { retryBusy } = require("./util/json");

const CACHE = path.join(STATE_DIR, "vault-cache");
/**
 * The one cache for what is fetched on first use (config.machine.cacheGB): the vault's files here, and the library
 * store's files beside them (lib/store.js cachedBytes), which count toward it but are never the ones deleted.
 */
const cacheBytes = () => Math.max(0, (Number(config.machine.cacheGB) || 3) * 1024 ** 3 - require("./store").cachedBytes());
// What the vault holds is asked again after STATS_MS; no answer (down, refused, empty) after RETRY_MS.
const STATS_MS = 10 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const TOOL = path.join(__dirname, "vaultTool.js");
const CLIP = "Xenova/clip-vit-base-patch32";
const CLIP_WAIT_MS = 20000;

/** The vault's address: machine.backend + /api/vault ("" when machine.backend is unset). */
const base = () => (String(config.machine.backend || "").trim() ? `${String(config.machine.backend).trim().replace(/\/+$/, "")}/api/vault` : "");
const key = () => String(config.keys.owner || config.keys.store || "").trim();

/** GET <base>/<rel>?<params> as JSON; throws with .status on an HTTP error. */
async function get(rel, params = {}, { at = base(), timeoutMs = 15000 } = {}) {
  if (!at || !key()) throw Object.assign(new Error("no vault: machine.backend or the install token is unset (run npm run setup)"), { status: 0 });
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]));
  const res = await fetch(`${at}/${rel}${qs.size ? `?${qs}` : ""}`, { headers: { Authorization: `Bearer ${key()}` }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw Object.assign(new Error(`the vault answered HTTP ${res.status}: ${(await res.text().catch(() => "")).trim().slice(0, 200)}`), { status: res.status });
  return res.json();
}

let known = null, knownAt = 0, asking = null, why = "";
/**
 * What the vault holds for this key ({total, packs, kinds: {kind: {count, subs}}}, this copy's own shots counted in),
 * or null when it holds nothing or can't be reached (reason() says which); asked at most every 10 minutes, or every
 * minute while it gives nothing.
 */
function ready({ force = false } = {}) {
  if (!force && knownAt && Date.now() - knownAt < (known ? STATS_MS : RETRY_MS)) return Promise.resolve(known);
  asking ??= get("stats", {}, { timeoutMs: 8000 })
    .then((s) => { why = Number(s?.total) > 0 ? "" : "it holds nothing for this key"; return why ? null : withLocal(s); }, (e) => { why = e.message; return null; })
    .then((s) => { known = s; knownAt = Date.now(); asking = null; return s; });
  return asking;
}
/** Why the last ready() found no vault ("" when it found one, or before the first). */
const reason = () => why;
/** The host's counts with this copy's own shots in (none when the host counts footage of its own: the same shots, after the review). */
function withLocal(s) {
  const l = localCount() && localIndex();
  if (!l || s.kinds?.footage) return s;
  return { ...s, total: s.total + l.shots.size, packs: s.packs + 1, kinds: { ...s.kinds, footage: { count: l.shots.size, subs: l.subs } } };
}

// The CLIP text model, loaded once in the background (about 60 MB, downloaded the first time): until it is
// there, or when it can't load, a search goes by words alone.
let clip = null, clipFailed = false;
function loadClip() {
  // (FACTORY_OFFLINE=1, as the tests set it: no model is downloaded)
  if (clip || clipFailed || process.env.FACTORY_OFFLINE === "1") return clip;
  clip = (async () => {
    const tf = await import("@huggingface/transformers");
    tf.env.cacheDir = path.join(STATE_DIR, "models");
    const [tokenizer, model] = await Promise.all([tf.AutoTokenizer.from_pretrained(CLIP), tf.CLIPTextModelWithProjection.from_pretrained(CLIP, { dtype: "q8", device: "cpu" })]);
    return { tokenizer, model };
  })();
  clip.catch(() => { clipFailed = true; clip = null; });
  return clip;
}
/** A unit vector as the backend takes it: int8 (x127), base64. */
function packVec(values) {
  const v = Array.from(values, Number);
  const n = Math.hypot(...v) || 1;
  return Buffer.from(Int8Array.from(v, (x) => Math.max(-127, Math.min(127, Math.round((x / n) * 127)))).buffer).toString("base64");
}
/**
 * The query's CLIP text embedding, or null when the model can't load or isn't there within `wait` ms (true: as long as
 * it takes). It loads from disk in seconds: a search waits for it rather than rank by words alone (the vault's
 * command starts loading it as it starts).
 */
async function textVec(q, { wait = CLIP_WAIT_MS } = {}) {
  if (!String(q || "").trim()) return null;
  const pending = loadClip();
  if (!pending) return null;
  let timer;
  const done = await Promise.race([pending.catch(() => null), ...(wait === true ? [] : [new Promise((r) => { timer = setTimeout(() => r(null), Number(wait) || 0); })])]);
  clearTimeout(timer);
  if (!done) return null;
  try {
    const inputs = done.tokenizer([String(q)], { padding: true, truncation: true });
    const { text_embeds } = await done.model(inputs);
    return packVec(text_embeds.data);
  } catch { return null; }
}

// ---- this copy's own source: the Moving Image Archive's shots, from a file on disk ----

/**
 * The local index (scripts/vault-ingest.js --mia writes it; the owner's copy holds it, never git, the store or a
 * release): one line a film the vault may serve, {slug, licence, film: {title, year, synopsis, metadata}, clips: [{id,
 * durationSeconds, aspectRatio, colorMode, videoUrl, thumbnailUrl, seen?}]}, `seen` being its thumbnail's CLIP
 * embedding, size, colour and nearest words once --embed has run. Searched beside the host's rows under the same ids
 * (mia-<clip id>): when the host holds them too, after the review, nothing doubles. A copy with no file asks the host alone.
 */
const MIA_FILE = path.join(STATE_DIR, "vault", "mia.jsonl");
const MIA = "https://www.movingimagearchive.com";
const MIA_PACK = "moving-image-archive";

// Words as the backend reads them (the site's server/vault/vault.ts words): lower case, a plural's "s" off.
const STOP = new Set(["the", "and", "with", "for", "of", "in", "on", "a", "an", "to", "by", "or"]);
const words = (s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => (/(ch|sh|ss|x|z)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
const decade = (y) => (y >= 1850 && y <= 2100 ? `${Math.floor(y / 10) * 10}s` : "undated");

/** A shot's vault row from its film, its place in it, and what its thumbnail shows (`seen`: {emb, w, h, grey, words}, or none yet). */
function miaRow(film, slug, clip, n, total, seen = {}, licence = "public domain") {
  const md = { ...film.metadata };
  // (an archive's "unknown" maker names no one)
  if (/^\s*(unknown|n\/a|none)?\s*$/i.test(String(md.creator || ""))) delete md.creator;
  const year = Number(film.year) || Number(String(md.source_date || "").slice(0, 4)) || null;
  const title = String(film.title || slug).replace(/\s+/g, " ").trim();
  const dated = year ? `${title} (${year})` : title;
  // (from the picture itself, once seen: the archive's colorMode calls some black-and-white films colour)
  const colour = seen.grey === undefined ? "" : seen.grey ? "black-and-white" : "colour";
  const shows = (seen.words || []).slice(0, 5);
  return {
    id: `mia-${clip.id}`, kind: "footage", sub: decade(year), pack: MIA_PACK, name: `${dated}, shot ${n} of ${total}`.slice(0, 160),
    // (a shot not yet seen says what its film is about, so a shortlist reads more than a title)
    caption: `${shows.length ? `${shows.join(", ")}: ` : ""}${colour ? `${colour} ` : ""}archival footage from ${dated}${!shows.length && film.synopsis ? `: ${String(film.synopsis).replace(/\s+/g, " ").trim().slice(0, 140)}` : ""}`.slice(0, 300),
    tags: [...new Set([...(seen.words || []), decade(year), colour, clip.aspectRatio, "archival"].filter(Boolean))],
    about: [film.synopsis, md.creator, md.original_collection].filter(Boolean).map((x) => String(x).trim().replace(/\.+$/, "")).join(". ").replace(/\s+/g, " ").slice(0, 600),
    // (the crawl's probe of the video itself, else its thumbnail's size, which is the video's)
    m: { dur: Math.round(Number(clip.durationSeconds) * 100) / 100, ...(clip.w ? { w: clip.w, h: clip.h } : seen.w ? { w: seen.w, h: seen.h } : {}), ...(clip.fps ? { fps: clip.fps } : {}) },
    src: clip.videoUrl, srcThumb: clip.thumbnailUrl, licence,
    credit: `${dated}${md.creator ? `, ${md.creator}` : ""}${md.original_collection ? `, ${md.original_collection}` : ""}${String(licence).startsWith("CC BY") ? `, ${licence}` : ""} (the Moving Image Archive)`.slice(0, 300),
    page: `${MIA}/sources/${slug}?clip=${clip.id}`, ...(seen.emb ? { emb: seen.emb } : {}),
  };
}

/** The local index's films as written (a line that does not read, one cut by a crash, is passed over); [] with no file. */
function localFilms(file = MIA_FILE) {
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { return []; }
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try { const f = JSON.parse(line); if (f?.slug && Array.isArray(f.clips)) out.push(f); } catch { /* cut short */ }
  }
  return out;
}

let local = null;
/**
 * The local index as searched, read once a process (again when the file changes): each film's words and names (its
 * title, decade and synopsis, which its shots share: a row is made only for what a search answers) and each shot by id.
 */
function localIndex(file = MIA_FILE) {
  let mtime = 0;
  try { mtime = fs.statSync(file).mtimeMs; } catch { /* none */ }
  if (local?.file === file && local.mtime === mtime) return local;
  const shots = new Map();
  const subs = {};
  const films = localFilms(file).map((f, fi) => {
    const first = miaRow(f.film || {}, f.slug, { id: "", aspectRatio: "" }, 1, 1, {}, f.licence);
    f.clips.forEach((c, ci) => { shots.set(`mia-${c.id}`, [fi, ci]); subs[first.sub] = (subs[first.sub] || 0) + 1; });
    return { ...f, sub: first.sub, words: new Set(words(`footage ${first.sub} ${first.caption}`)), names: new Set(words(`${first.name} ${MIA_PACK} ${first.about}`)) };
  });
  local = { file, mtime, films, shots, subs };
  return local;
}
/** {films, shots} in the local index, or null with none. */
function localCount(file = MIA_FILE) {
  const l = localIndex(file);
  return l.shots.size ? { films: l.films.length, shots: l.shots.size } : null;
}
// (only a shot's id is looked up: an asset of the bought packs never loads the index)
const localAt = (id) => (/^mia-/.test(String(id)) ? localIndex().shots.get(String(id)) : null);
/** Local shot `id`'s full row, or null. */
function localRow(id) {
  const at = localAt(id);
  if (!at) return null;
  const f = local.films[at[0]], c = f.clips[at[1]];
  return miaRow(f.film || {}, f.slug, c, at[1] + 1, f.clips.length, c.seen, f.licence);
}
const vecs = new WeakMap();
const vecOfClip = (c) => {
  if (!c.seen?.emb) return null;
  if (!vecs.has(c)) vecs.set(c, Int8Array.from(Buffer.from(c.seen.emb, "base64")));
  return vecs.get(c);
};
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s / (127 * 127); };
/** A local row as a search answers it: the backend's card, its addresses left out (a fetch reads them from the index). */
function card(r, score) {
  const { emb, src, srcThumb, about, ...rest } = r;
  return { ...rest, ext: (/\.([a-z0-9]{1,5})$/i.exec(new URL(src).pathname) || [])[1]?.toLowerCase() || "mp4", ...(score !== undefined ? { score: Math.round(score * 1000) / 1000 } : {}) };
}
const cardOf = (l, [fi, ci, s]) => { const f = l.films[fi], c = f.clips[ci]; return card(miaRow(f.film || {}, f.slug, c, ci + 1, f.clips.length, c.seen, f.licence), s); };
// (a shot has no transparency and no loop: a search for either finds none)
const passes = (sub, c, o) => (!o.sub || sub === o.sub) && (o.minDur === undefined || Number(c.durationSeconds) >= o.minDur)
  && (o.maxDur === undefined || Number(c.durationSeconds) <= o.maxDur) && !o.alpha && !o.loop;
const nOf = (n, d = 20) => Math.max(1, Math.min(100, Math.floor(Number(n) || d)));
const ARCHIVE_PAGE = 24;

/**
 * The archive's own search (POST /api/search: OpenCLIP over several frames of each shot, which ranks launch-film
 * queries better than one thumbnail's embedding: review/f10-vault-report.md), its shots kept only when the local index
 * holds them (their film's rights read by us): [[film, clip]] in its order. Throws when it does not answer.
 */
async function archiveSearch(q, o, l, want) {
  const out = [];
  for (let offset = 0; out.length < want && offset < 4 * ARCHIVE_PAGE; offset += ARCHIVE_PAGE) {
    const res = await fetch(`${MIA}/api/search`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": require("./util/paths").userAgent() }, body: JSON.stringify({ query: q, color: "all", aspectRatio: "all", offset }), signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`the archive's own search answered HTTP ${res.status}`);
    const j = await res.json();
    for (const c of j.clips || []) {
      const at = l.shots.get(`mia-${c.id}`);
      if (at && passes(l.films[at[0]].sub, l.films[at[0]].clips[at[1]], o)) out.push(at);
    }
    if (!j.hasMore) break;
  }
  return out.slice(0, want);
}

/**
 * The local index's best shots for words `q` and filters: the archive's own ranking first, then the rest by the
 * backend's rule (caption and tag words, then names, then CLIP to `vec`, the query's text embedding, where a shot has
 * one). {rows, why}: `why` names a fallback taken (the archive's search not answering), "" for none.
 */
async function localSearch(q, o = {}, { vec = null } = {}) {
  const l = localIndex();
  if (!l.shots.size || (o.kind && o.kind !== "footage") || (o.pack && o.pack !== MIA_PACK)) return { rows: [], why: "" };
  const n = nOf(o.n);
  let why = "";
  const picked = [];
  if (String(q || "").trim()) {
    try { picked.push(...(await archiveSearch(String(q), o, l, n))); } catch (e) { why = `${String(e.message).slice(0, 160)}: the archive's shots ranked by their films' words alone`; }
  }
  const taken = new Set(picked.map(([fi, ci]) => `${fi}:${ci}`));
  const terms = [...new Set(words(q))].slice(0, 8);
  const v = vec ? Int8Array.from(Buffer.from(vec, "base64")) : null;
  const scored = [];
  l.films.forEach((f, fi) => {
    let cap = 0, nam = 0;
    for (const t of terms) if (f.words.has(t)) cap++; else if (f.names.has(t)) nam++;
    f.clips.forEach((c, ci) => {
      if (taken.has(`${fi}:${ci}`) || !passes(f.sub, c, o)) return;
      const own = c.seen?.words ? terms.filter((t) => !f.words.has(t) && words(c.seen.words.join(" ")).includes(t)).length : 0;
      const cv = v && vecOfClip(c);
      // (among a film's shots that tie, its first and last, its titles and credits as often as not, go after the rest)
      const s = (cap + own) * 100 + nam * 10 + (cv ? dot(v, cv) : 0) - (ci === 0 || ci === f.clips.length - 1 ? 1e-3 : 0);
      if (s > 0 || (!terms.length && !v)) scored.push([fi, ci, s]);
    });
  });
  scored.sort((a, b) => b[2] - a[2]);
  // (shots of one film that only its words found are alike to a search: at most two of each, so more films are offered)
  const per = new Map();
  const spread = scored.filter(([fi, ci]) => (per.set(fi, (per.get(fi) || 0) + 1).get(fi) <= 2) || l.films[fi].clips[ci].seen);
  return { rows: [...picked.map(([fi, ci], i) => [fi, ci, 1000 - i]), ...spread].slice(0, n).map((x) => cardOf(l, x)), why };
}

/** The local shots most like local shot `id`: by CLIP when both have it, else its own film's shots, nearest first; null for no such shot. */
function localSimilar(id, o = {}) {
  const at = localAt(id);
  if (!at) return null;
  const l = local;
  const t = vecOfClip(l.films[at[0]].clips[at[1]]);
  const out = [];
  l.films.forEach((f, fi) => f.clips.forEach((c, ci) => {
    if ((fi === at[0] && ci === at[1]) || !passes(f.sub, c, o)) return;
    const cv = t && vecOfClip(c);
    if (cv) out.push([fi, ci, dot(t, cv)]);
    else if (fi === at[0]) out.push([fi, ci, -Math.abs(ci - at[1]) / 1000]);
  }));
  return out.sort((a, b) => b[2] - a[2]).slice(0, nOf(o.n, 12)).map((x) => cardOf(l, x));
}

// ---- the search: the host's rows and this copy's own, one answer ----

let labels = null;
/** A vault sound's labels (scripts/sfx-tags.js: each of its cue-ready hits' heard label), for the ranking below. */
function labelsOf(id) {
  if (!labels) {
    labels = new Map();
    try { for (const h of Object.values(JSON.parse(fs.readFileSync(path.join(require("./util/paths").LIBRARY_DIR, "sfx", "vault.json"), "utf8")))) labels.set(h.id, `${labels.get(h.id) || ""} ${h.label || ""} ${h.kind || ""}`); } catch { /* none */ }
  }
  return labels.get(id) || "";
}
/**
 * The host's rows, the order among equal scores settled by how many of the query's words their own caption, name and
 * heard labels hold: the backend scores a word in a pack's sub-kind as one in the caption, so a row that says "whoosh"
 * only in its folder's name tied with a real whoosh, in the index's order.
 */
function rerank(rows, q) {
  const t = [...new Set(words(q))];
  const hits = (r) => { const w = new Set(words(`${r.caption || ""} ${r.name || ""} ${labelsOf(r.id)}`)); return t.filter((x) => w.has(x)).length; };
  return rows.map((r, i) => [r, hits(r), i]).sort((a, b) => (b[0].score ?? 0) - (a[0].score ?? 0) || b[1] - a[1] || a[2] - b[2]).map(([r]) => r);
}
/**
 * The host's rows and the local shots as one list of `n`: with footage asked for, the local shots first (the archive's
 * ranking); with no kind asked, every fourth row a local shot. `why` (a fallback taken) rides on the list.
 */
function merged(host, mine, o, n) {
  const ids = new Set(mine.rows.map((r) => r.id));
  const rest = host.filter((r) => !ids.has(r.id));
  let out;
  if (o.kind === "footage" || o.pack === MIA_PACK) out = [...mine.rows, ...rest].slice(0, n);
  else {
    // shortcut: a fixed share for the shots when no kind is asked; a merge by score waits for the host to rank them too
    out = [];
    let i = 0, j = 0;
    while (out.length < n && (i < rest.length || j < mine.rows.length)) out.push((out.length % 4 === 3 && j < mine.rows.length) || i >= rest.length ? mine.rows[j++] : rest[i++]);
  }
  if (mine.why) out.why = mine.why;
  return out;
}

const filters = (o = {}) => ({ kind: o.kind, sub: o.sub, pack: o.pack, n: o.n, alpha: o.alpha === undefined ? undefined : o.alpha ? 1 : 0, loop: o.loop === undefined ? undefined : o.loop ? 1 : 0, minDur: o.minDur, maxDur: o.maxDur });
// How far a picture may be enlarged to cover the frame before it is offered as small material (a 2.5x enlargement is soft).
const MAX_ENLARGE = 1.25;
/**
 * Each footage row that has a size told how it fits the reel's frame (config.js channel.frame): `fit` says it fills the frame, or
 * how far it must be enlarged to cover it and that it is used small or treated, never stretched full-frame. With `rank`
 * the rows that cover the frame go before the ones that do not (each group in its own order); none is dropped.
 */
function fitted(list, rank = false) {
  const f = require("./frame").frameOf();
  const need = (r) => (r.kind === "footage" && r.m?.w > 0 && r.m?.h > 0 ? Math.max(f.w / r.m.w, f.h / r.m.h) : 0);
  for (const r of list) {
    const x = need(r);
    if (x) r.fit = x <= MAX_ENLARGE ? "fills the frame" : `needs ${x.toFixed(1)}x to fill the frame: use it small or treated, never stretched full-frame`;
  }
  return rank ? list.sort((a, b) => (need(a) > MAX_ENLARGE) - (need(b) > MAX_ENLARGE)) : list;
}
/** Ranked rows for words `q` and filters ({kind, sub, pack, n, alpha, loop, minDur, maxDur}; travel, hue: byFit's): the host's and this copy's own. */
async function search(q, o = {}) {
  const vec = await textVec(q);
  const n = nOf(o.n);
  // (the host's most rows: its ties come in the index's order, so the order among them is settled here, never cut first)
  const [host, mine] = await Promise.all([get("search", { q, ...filters({ ...o, n: 100 }), vec }), localSearch(q, o, { vec })]);
  const list = fitted(merged(rerank(host.rows, q).slice(0, n), mine, o, n), true);
  // (a transition clip asked for a join: the clips that fit its motion and the brand's colour first)
  return o.travel !== undefined || o.hue ? Object.assign(byFit(list, o), { why: list.why }) : list;
}
/** One row per kind of `kinds`, or `n` of one kind spread across packs (`diverse`; footage: across films). */
async function batch(kinds, o = {}) {
  const list = [].concat(kinds);
  const got = await get("batch", { kinds: list.join(","), q: o.q, ...filters({ ...o, kind: undefined }), diverse: o.diverse ? 1 : undefined });
  const host = got.rows;
  if (!list.includes("footage") || !localCount()) return fitted(host);
  const per = nOf(o.n, list.length > 1 ? 1 : 6);
  const mine = await localSearch(o.q, { ...o, kind: "footage", n: o.diverse ? per * 8 : per }, { vec: await textVec(o.q) });
  const films = new Set();
  const shots = (o.diverse ? mine.rows.filter((r) => { const f = r.page.split("?")[0]; return !films.has(f) && films.add(f); }) : mine.rows).slice(0, per);
  const out = [...host.filter((r) => r.kind !== "footage"), ...merged(host.filter((r) => r.kind === "footage"), { rows: shots }, { kind: "footage" }, per)];
  if (mine.why) out.why = mine.why;
  return fitted(out);
}
/** The rows most like `id` (its own kind unless o.kind; "any" for every kind): a local shot's from the local index. */
async function similar(id, o = {}) {
  const own = localSimilar(id, o);
  if (own) return fitted(own, true);
  const got = await get("similar", { id, ...filters(o) });
  return fitted(got.rows, true);
}

// ---- clipCoverage: a transition clip measured, so its swap sits at full cover

// (frames measured at 48 px across; a pixel covers past half its alpha, or past half white for a clip on black)
const COVER_W = 48, COVER_MAX = 240;
/**
 * How a transition clip covers the frame, from its RGBA frames (`frames`: [Uint8Array w*h*4] at `fps`; `alpha`: its
 * alpha is the shape, else its light on black is): `cover` the share of the frame covered each frame (at most 240 values,
 * evened out over a longer clip), `peak` the second it first covers most, `dir` the way its cover travels to the peak
 * (degrees, y down: 0 to the right, 90 down; null when it grows in place), `hue` the covering part's mean colour at the peak.
 */
function coverOf(frames, w, h, fps, alpha) {
  const per = frames.map((px) => {
    let n = 0, sx = 0, sy = 0;
    for (let i = 0, k = 0; i < px.length; i += 4, k++) {
      const v = alpha ? px[i + 3] : 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      if (v > 127) { n++; sx += k % w; sy += Math.floor(k / w); }
    }
    return { c: n / (w * h), x: n ? sx / n / w : 0.5, y: n ? sy / n / h : 0.5 };
  });
  if (!per.length) return null;
  const top = Math.max(...per.map((p) => p.c)), pk = per.findIndex((p) => p.c >= top - 0.01);
  const first = per.findIndex((p) => p.c > 0.05);
  const a = per[first >= 0 && first < pk ? first : pk], b = per[pk];
  const dx = b.x - a.x, dy = b.y - a.y;
  let r = 0, g = 0, bl = 0, m = 0;
  const px = frames[pk];
  for (let i = 0; i < px.length; i += 4) {
    const v = alpha ? px[i + 3] : 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    if (v > 127) { r += px[i]; g += px[i + 1]; bl += px[i + 2]; m++; }
  }
  const hex = (x) => Math.round(m ? x / m : 0).toString(16).padStart(2, "0");
  const step = Math.max(1, Math.ceil(per.length / COVER_MAX));
  return {
    cover: per.filter((_, i) => i % step === 0).map((p) => Math.round(p.c * 100) / 100),
    peak: Math.round((pk / fps) * 1000) / 1000,
    dir: Math.hypot(dx, dy) < 0.08 ? null : Math.round((Math.atan2(dy, dx) * 180) / Math.PI),
    hue: `#${hex(r)}${hex(g)}${hex(bl)}`,
  };
}
/** clipCoverage of a transition clip's file: coverOf its frames, decoded at its own rate (VP9 with its alpha). null when it cannot be read. */
function clipCoverage(file) {
  const { probe, hasAlpha, ffmpegBytes } = require("./util/media");
  const p = probe(file);
  if (!(p?.width > 0 && p?.height > 0)) return null;
  const alpha = hasAlpha(file), w = COVER_W, h = Math.max(2, Math.round((COVER_W * p.height) / p.width / 2) * 2);
  const rate = require("child_process").spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8", windowsHide: true });
  const [nu, de] = String(rate.stdout || "30").trim().split("/").map(Number), fps = nu > 0 ? nu / (de || 1) : 30;
  let buf;
  try { buf = ffmpegBytes([...(alpha && /\.webm$/i.test(file) ? ["-c:v", "libvpx-vp9", "-i", file] : ["-i", file]), "-vf", `scale=${w}:${h}:flags=area,format=rgba`, "-f", "rawvideo", "-"], { timeoutMs: 5 * 60 * 1000 }); } catch { return null; }
  const size = w * h * 4, frames = [];
  for (let o = 0; o + size <= buf.length; o += size) frames.push(buf.subarray(o, o + size));
  return coverOf(frames, w, h, fps, alpha);
}
/**
 * Rows ranked by how a transition clip fits the join: its cover travelling the way the pair moves (`travel`, degrees,
 * y down) and its colour near the brand's (`hue`, '#RRGGBB'); a measured row before one without the measures, ties kept.
 */
function byFit(rows, { travel, hue } = {}) {
  const want = /^#[0-9a-f]{6}$/i.test(String(hue || "")) ? [1, 3, 5].map((i) => parseInt(hue.slice(i, i + 2), 16)) : null;
  const score = (r) => {
    const m = r.m || {};
    if (m.peak === undefined) return -1;
    let s = 0;
    if (travel !== undefined && Number.isFinite(Number(travel))) s += m.dir === null || m.dir === undefined ? 0.3 : 0.5 + 0.5 * Math.cos(((Number(travel) - m.dir) * Math.PI) / 180);
    if (want && /^#[0-9a-f]{6}$/i.test(m.hue || "")) s += 1 - Math.hypot(...[1, 3, 5].map((i, k) => parseInt(m.hue.slice(i, i + 2), 16) - want[k])) / 442;
    return s;
  };
  return rows.map((r, i) => [score(r), i, r]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, , r]) => r);
}

const SAFE_ID = /^[a-z0-9][a-z0-9-]{2,95}$/;
/** Every file in the cache with its size and last use, oldest first. */
function cached() {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else { const s = fs.statSync(f); out.push({ f, bytes: s.size, at: s.mtimeMs }); }
    }
  };
  try { walk(CACHE); } catch { /* no cache yet */ }
  return out.sort((a, b) => a.at - b.at);
}
/**
 * Delete the least recently used files until the cache is under `cap` bytes, never `keep` (the file just fetched: the
 * library store's share of the one cache can leave the vault's part at 0).
 */
function trim(cap = cacheBytes(), keep = "") {
  const all = cached();
  let total = all.reduce((n, x) => n + x.bytes, 0);
  for (const x of all) {
    if (total <= cap) break;
    if (x.f === keep) continue;
    fs.rmSync(x.f, { force: true });
    total -= x.bytes;
  }
}

/**
 * The file (or with `thumb`, the thumbnail) of vault item `id`: downloaded once into the cache, kept only when its bytes
 * are the sha256 the backend names it by (its ETag), then marked as just used. Its path. A file held at its source (a
 * shot of the local index, or one the host answers with a redirect there) never enters the shared cache: it goes
 * straight into `into` (the folder it is used in, which the job's own clean-up empties), when given.
 */
async function cachedFile(id, { thumb = false, at = base(), into = "" } = {}) {
  if (!SAFE_ID.test(String(id))) throw new Error(`not a vault id: ${JSON.stringify(id)}`);
  const own = localRow(id);
  const cache = path.join(CACHE, thumb ? "thumbs" : "files");
  const dirs = own && !thumb && into ? [into] : [cache];
  for (const d of dirs) {
    fs.mkdirSync(d, { recursive: true });
    const hit = fs.readdirSync(d).find((f) => f.startsWith(`${id}.`) && !f.endsWith(".part"));
    if (!hit) continue;
    const f = path.join(d, hit);
    const now = new Date();
    fs.utimesSync(f, now, now);
    return f;
  }
  const signal = AbortSignal.timeout(10 * 60 * 1000);
  let res, away = null;
  if (own) res = await fetch(thumb ? own.srcThumb : own.src, { headers: { "User-Agent": require("./util/paths").userAgent() }, signal });
  else {
    if (!at || !key()) throw new Error("no vault: machine.backend or the install token is unset (run npm run setup)");
    res = await fetch(`${at}/${thumb ? "thumb" : "file"}/${id}`, { headers: { Authorization: `Bearer ${key()}` }, redirect: "manual", signal });
    // (a row held at its source, as the Moving Image Archive's shots are, is a redirect there: followed without the key)
    away = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (away) res = await fetch(new URL(away, res.url), { signal });
  }
  if (!res.ok) throw Object.assign(new Error(`${own ? "the archive" : "the vault"} answered HTTP ${res.status} for ${id}`), { status: res.status });
  const dir = (own || away) && !thumb && into ? into : cache;
  fs.mkdirSync(dir, { recursive: true });
  const ext = (/filename="[^"]*?(\.[a-z0-9]{1,5})"/i.exec(res.headers.get("content-disposition") || "") || [])[1] || (/(\.[a-z0-9]{1,5})$/i.exec(new URL(res.url).pathname) || [])[1] || (thumb ? ".jpg" : ".bin");
  const sha = String(res.headers.get("etag") || "").replace(/"/g, "");
  // (streamed to disk, hashed on the way: a clip is never whole in memory; one part file a download, so two never share one)
  const tmp = path.join(dir, `${id}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.part`);
  const hash = crypto.createHash("sha256");
  try {
    await pipeline(Readable.fromWeb(res.body), async function* (chunks) { for await (const c of chunks) { hash.update(c); yield c; } }, fs.createWriteStream(tmp));
    if (/^[0-9a-f]{64}$/.test(sha) && hash.digest("hex") !== sha) throw new Error(`the vault's ${id} came with other bytes than its sha256: try again`);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  const f = path.join(dir, `${id}${ext.toLowerCase()}`);
  // (a rename that fails, the file held by another process, leaves no part file behind)
  try { retryBusy(() => fs.renameSync(tmp, f)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  if (dir === cache) trim(cacheBytes(), f);
  return f;
}

/**
 * Vault item `id` copied (hard-linked where it can be) into `<dir>/<o.to>/` (vault/ by default; a thumb into vault/thumbs/); its
 * path there. `o.line`: the plan's line it is for, made the job's material for that line (lineAsset).
 */
async function fetchTo(id, dir, o = {}) {
  const root = path.resolve(dir);
  const into = path.resolve(root, o.thumb ? "vault/thumbs" : String(o.to || "vault"));
  const rel = path.relative(root, into);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`"${o.to}" is outside your folder`);
  // (a line's material is the job's: only a reel's workspace, <job>/agent-pdoom, has a plan to answer)
  if (o.line && !o.thumb && (path.basename(root) !== "agent-pdoom" || !(Number(o.line) >= 1))) throw new Error("--line takes a line of the plan, in a reel's workspace");
  const src = await cachedFile(id, { ...o, into });
  const out = path.join(into, path.basename(src));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (!fs.existsSync(out)) { try { fs.linkSync(src, out); } catch { fs.copyFileSync(src, out); } }
  if (!o.thumb && /\.(mp4|webm|mov)$/i.test(out)) await coverSidecar(id, out);
  if (o.line && !o.thumb) lineAsset(root, out, { ...(await record(id, root, out, o)), id: `vault-${id}` }, o.line);
  else if (o.ledger && !o.thumb) await record(id, root, out, o);
  return out;
}

/**
 * The fetched file as the job's material for `line` of the plan, in its assets/assets.json as the scout's pieces are (the
 * board segment's exit check, the build and the credits read each piece by its line): `rec` (record's) with the file's
 * own path. `root` is a reel's workspace (<job>/agent-pdoom).
 */
function lineAsset(root, file, rec, line) {
  const list = path.join(path.dirname(root), "assets", "assets.json");
  let had = [];
  try { had = JSON.parse(fs.readFileSync(list, "utf8")); } catch { /* the first piece */ }
  const a = { ...rec, file, ...(rec.sheet ? { sheet: path.join(root, rec.sheet) } : {}), line: Number(line) };
  fs.mkdirSync(path.dirname(list), { recursive: true });
  fs.writeFileSync(list, JSON.stringify([...(Array.isArray(had) ? had : []).filter((x) => x?.id !== a.id), a], null, 2));
}

/**
 * A transition clip's measures beside it as <file>.cover.json ({cover, peak, dir, hue}: its row's, else measured here), which
 * the ffmpeg gate carries into its frames' folder so clipCut swaps at the peak by default. Nothing for any other kind.
 */
async function coverSidecar(id, file) {
  const r = localRow(id) || (await get(`row/${id}`).catch(() => null));
  if (r?.kind !== "transition") return;
  const m = r.m || {};
  const c = m.peak !== undefined ? { cover: m.cover || [], peak: m.peak, dir: m.dir ?? null, hue: m.hue || "" } : clipCoverage(file);
  if (c) fs.writeFileSync(`${file}.cover.json`, JSON.stringify(c));
}

const KIND = [[/\.(png|jpe?g|webp|gif|svg)$/i, "image"], [/\.(mp4|webm|mov)$/i, "video-clip"], [/\.(opus|ogg|mp3|wav|m4a|flac)$/i, "sound"]];
/**
 * A fetched file in the folder's grabbed.jsonl, as the media gate records what it takes (lib/grab.js): the material
 * scout keeps only files the ledger lists, and the job's credits and takedown list read it. A clip's thumbnail (its
 * contact sheet) goes beside it as <name>.sheet.jpg. Returns the record.
 */
async function record(id, root, file, o) {
  const r = localRow(id) || (await get(`row/${id}`).catch(() => null));
  const kind = (KIND.find(([re]) => re.test(file)) || [null, "file"])[1];
  const rel = (f) => path.relative(root, f).split(path.sep).join("/");
  let sheet = null;
  if (kind === "video-clip") {
    try { sheet = file.replace(/\.[^.\\/]+$/, ".sheet.jpg"); fs.copyFileSync(await cachedFile(id, { ...o, thumb: true }), sheet); } catch { sheet = null; }
  }
  const m = r?.m || {};
  // (a row held at its source names its own licence, credit and page, as the media gate records a grabbed file's)
  const own = r?.licence ? { licence: r.licence, credit: r.credit || r.name || id, ...(r.page ? { page: r.page } : {}) } : {};
  const rec = {
    kind, file: rel(file), ...(sheet ? { sheet: rel(sheet) } : {}), ...(m.w ? { width: m.w, height: m.h } : {}), ...(m.dur ? { seconds: m.dur, from: 0 } : {}),
    title: r?.caption || r?.name || id, url: `vault:${id}`, page: `vault:${id}`, credit: `the asset vault${r?.pack ? ` (${r.pack})` : ""}`,
    licence: "the asset vault, licensed for use in this install", ...own, grabbedAt: new Date().toISOString(),
  };
  fs.appendFileSync(path.join(root, "grabbed.jsonl"), `${JSON.stringify(rec)}\n`);
  return rec;
}

/** The vault's command as a session's Bash runs it, each call logged in the job folder the factory is making (the run's audit). */
function command() {
  const { cmdPath } = require("./opus");
  const job = require("./events").jobDir();
  return `node ${cmdPath(TOOL)}${job ? ` --log ${cmdPath(path.join(job, "vault-calls.jsonl"))}` : ""}`;
}

module.exports = { base, key, get, ready, clipCoverage, byFit, reason, search, batch, similar, cachedFile, fetchTo, trim, cached, loadClip, textVec, packVec, command, miaRow, localFilms, localCount, MIA_FILE, CACHE, TOOL, CLIP, _set: (s) => { known = s; knownAt = s ? Date.now() : 0; } };
