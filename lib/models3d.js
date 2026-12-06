// Real 3D models by name, as direct files: the open web's largest library of free models (Sketchfab's public search,
// its downloadable Creative Commons models) read through their open mirror (the Objaverse dataset: one .glb per
// model, no login, no form). A model library's own download wants an account; its mirror does not. Beside it, the
// Smithsonian's 3D collection (its keyless file search), each model only when the Smithsonian's open record says CC0.
//   node lib/models3d.js "<what to find>" [--count <n>]   prints the models found, best first, one JSON line each
// Only public, read-only requests: a search query and the mirror's index; never a login, a form or anyone's details.
// The mirror's index and the credits of the models found are a runtime cache in state/objaverse/ (never in git, the
// library, a release or the store): grab.js credits a mirrored file to its author and licence from it.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const media = require("./mediaDownload");
const { logger } = require("./util/log");

// How the finder names itself to the Smithsonian (the media gate's agent, lib/webMaterial.js AGENT; nothing names the owner).
const AGENT = require("./util/paths").userAgent();

const SEARCH = "https://api.sketchfab.com/v3/search";
const MIRROR = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/";
const CACHE = path.join(STATE_DIR, "objaverse");
/** The mirror's index (every mirrored model's id and its file's path), fetched once and kept. */
const INDEX = path.join(CACHE, "object-paths.json.gz");
/** Each model a search found, by its id: its name, author, licence and page, for its credit. */
const FOUND = path.join(CACHE, "found.json");
/** The largest model taken: past it a mesh is a scan's raw cloud, not a model a film draws. */
const MAX_FACES = 800_000;
/** The open licences, CC0 (public domain) and CC BY, credited in the post: listed first, and the only ones for an ad (lib/campaign.js ad). */
const OPEN = /CC0|public domain|^CC (Attribution|BY)( \d(\.\d)?)?$/i;
// Marks a model may carry in its name, tags or description: a branded model is skipped unless the reel is about that brand.
// shortcut: a fixed list of the marks models carry most (devices, cars, drinks, sportswear, toys, media franchises); grow it when a branded model slips through.
const BRANDS = ["apple (inc|logo|watch|store|tv)", "iphone", "ipad", "macbook", "imac", "airpods", "samsung", "galaxy s\\d+", "google pixel", "microsoft", "xbox", "surface pro", "sony", "playstation", "ps5", "ps4", "nintendo", "game ?boy", "oculus", "meta quest", "tesla", "bmw", "mercedes", "audi", "porsche", "ferrari", "lamborghini", "bugatti", "toyota", "honda", "ford", "chevrolet", "nissan", "volkswagen", "vw golf", "jeep", "land rover", "harley[- ]davidson", "ducati", "boeing", "airbus", "coca[- ]?cola", "coke", "pepsi", "red bull", "monster energy", "starbucks", "mcdonald'?s", "heineken", "nike", "adidas", "converse", "rolex", "gucci", "louis vuitton", "chanel", "lego", "barbie", "disney", "pixar", "marvel", "star wars", "pokemon", "pikachu", "batman", "spider[- ]?man", "minecraft", "fortnite", "nvidia", "geforce", "intel", "amd ryzen", "logitech", "razer", "canon eos", "nikon", "gopro", "dji", "ikea", "nasa"];
const BRAND = new RegExp(`\\b(${BRANDS.join("|")})\\b|\\b(logo|trademark|brand)s?\\b`, "i");
/**
 * The brand `text` (a model's name, tags and description) names that `about` (what the reel is about) does not: "" when
 * none, or when each mark it names is the reel's own subject (nominative use).
 */
function brandIn(text, about = "") {
  const t = String(text || "");
  for (const m of t.matchAll(new RegExp(BRAND.source, "gi"))) if (!new RegExp(`\\b${m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(String(about))) return m[0];
  return "";
}

// Words a model's title and a search share without naming the same thing.
const STOP = new Set(["the", "and", "for", "with", "its", "of", "model", "3d", "low", "poly", "free", "game", "asset", "scan", "old", "new", "small", "big", "real",
  // (words for a view or a piece of a thing, never the thing: "cable cross section" searches a cable, and a scan titled
  // "Drilonereis caulleryi: Middle Section 1" is a worm, not the section searched)
  "section", "cross", "middle", "anterior", "posterior", "part", "view", "detail", "half", "piece", "fragment", "sample", "cutaway"]);
// What a title ends on that is no physical thing a cutaway can open: a chart or an icon for an index fund.
const NOT_A_THING = new Set(["chart", "icon", "logo", "symbol", "emoji", "diagram", "graph", "sign", "text", "infographic", "badge", "pictogram", "map"]);
/** A text's stems as a title or a search is matched: lower case, three letters or more, a plural's s off, the stop words out (in order). */
const modelStems = (t) => new Set((String(t).toLowerCase().match(/[a-z0-9]{3,}/g) || []).map((w) => w.replace(/(?<=..)(es|s)$/, "")).filter((w) => !STOP.has(w)));
const clip = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 160);

/**
 * Why a model's title says it is not the thing searched (`wanted`: the search's stems), or "": the noun its name ends on
 * (of its part that shares the most with the search, before any 'with', 'for' or 'of'; a maker's code or a short
 * suffix the search never says, 'SCP', 'R1', 'Pro', passed over) is none of the search's words, nor one a word of it
 * ends on ('phone' for 'smartphone'), or names no physical thing (a pie chart, an icon): "ATM Machine" for a cash
 * cassette, "Intermittent Drive With Cylindrical Lock" for a pin tumbler, "Sourdough Bread" for its starter's jar.
 * No title, or nothing searched: "".
 */
function notTheThing(title, wanted) {
  if (!title || !String(title).trim() || !wanted.size) return "";
  const has = (w) => [...wanted].some((x) => x === w || x.endsWith(w) || w.endsWith(x));
  const parts = String(title).split(/\s[-\u2013|]\s|[:(),]/).map((x) => x.trim()).filter((x) => modelStems(x).size);
  const shared = (x) => [...modelStems(x)].filter(has).length;
  const name = parts.sort((a, b) => shared(b) - shared(a))[0] || "";
  const words = (name.split(/\s(?:with|for|of|on|in|from|by|and)\s/i)[0].match(/[A-Za-z0-9]+/g) || []).filter((x) => !/\d/.test(x) && !STOP.has(x.toLowerCase()));
  while (words.length > 1 && (/^[A-Z]{2,4}$/.test(words[words.length - 1]) || words[words.length - 1].length <= 3) && !has([...modelStems(words[words.length - 1])][0] ?? "")) words.pop();
  const head = [...modelStems(words.join(" "))].pop() ?? [...modelStems(name)].pop();
  if (!head) return "";
  if (NOT_A_THING.has(head)) return `its title "${clip(title)}" names a ${head}, no physical thing to open`;
  return has(head) ? "" : `its title "${clip(title)}" names a ${head}, not the thing searched`;
}

let index = null;
async function mirror() {
  if (index) return index;
  if (!fs.existsSync(INDEX)) {
    fs.mkdirSync(CACHE, { recursive: true });
    await media.downloadFile(`${MIRROR}object-paths.json.gz`, INDEX, { maxBytes: 64 * 1024 * 1024, hosts: /(^|\.)(huggingface\.co|hf\.co)$/ });
  }
  index = JSON.parse(zlib.gunzipSync(fs.readFileSync(INDEX)).toString("utf8"));
  return index;
}

const readFound = () => { try { return JSON.parse(fs.readFileSync(FOUND, "utf8")); } catch { return {}; } };

/**
 * The models of `query` the mirror holds, at most `count`: the open ones (OPEN) first, then (`open`: a film that is no ad)
 * any other licence (for an ad, the open ones alone), each group in the library's
 * own order (its relevance); only those whose title names the thing searched (notTheThing), never one whose name, tags or
 * description name a brand `about` (what the reel is about: by default the query) does not. Each { name, url (the .glb), page (the model's page), author, licence, faces,
 * credit }. `get` answers a search page (a test's stand-in).
 */
async function search(query, { count = 6, about = query, get = (u) => fetch(u, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) }), paths = null, open = !require("./campaign").ad() } = {}) {
  const held = paths || (await mirror()), out = [];
  let next = `${SEARCH}?type=models&downloadable=true&count=24&q=${encodeURIComponent(String(query).slice(0, 120))}`;
  // (a few pages: enough for the open ones to come forward past the rest)
  for (let page = 0; page < 4 && next && out.filter((m) => OPEN.test(m.licence)).length < count; page++) {
    if (!/^https:\/\/api\.sketchfab\.com\//.test(next)) break;
    const res = await get(next);
    if (!res.ok) throw new Error(`the model search answered HTTP ${res.status}`);
    const d = await res.json();
    for (const r of Array.isArray(d.results) ? d.results : []) {
      const file = held[r?.uid];
      if (!file || !(r.faceCount > 0) || r.faceCount > MAX_FACES) continue;
      const author = String(r.user?.displayName || r.user?.username || ""), licence = String(r.license?.label || "");
      if (!open && !OPEN.test(licence)) continue;
      const tags = (Array.isArray(r.tags) ? r.tags : []).map((x) => (typeof x === "string" ? x : x?.name || "")).join(" ");
      if (brandIn(`${r.name || ""} ${tags} ${String(r.description || "").slice(0, 2000)}`, about)) continue;
      // (the library matches tags and descriptions too: a hit is kept only when its own title names the thing searched)
      if (notTheThing(String(r.name || ""), modelStems(query))) continue;
      out.push({ uid: r.uid, name: String(r.name || ""), url: MIRROR + file, page: `https://sketchfab.com/3d-models/${r.uid}`, author, licence, faces: r.faceCount, credit: creditLine(author, licence) });
    }
    next = d.next || null;
  }
  const best = [...out.filter((m) => OPEN.test(m.licence)), ...out.filter((m) => !OPEN.test(m.licence))].slice(0, count);
  if (best.length) {
    const found = readFound();
    for (const m of best) found[m.uid] = { name: m.name, author: m.author, licence: m.licence, page: m.page };
    fs.mkdirSync(CACHE, { recursive: true });
    writeJsonAtomic(FOUND, found);
  }
  return best.map(({ uid, ...m }) => m);
}

const creditLine = (author, licence) => [author ? `${author} (Sketchfab)` : "Sketchfab", licence].filter(Boolean).join(", ");

// ---- Smithsonian Open Access: its 3D models, no key ----------------------------------------------------------

const SI_SEARCH = "https://3d-api.si.edu/api/v1.0/content/file/search";
const SI_PACKAGE = /^https:\/\/3d-api\.si\.edu\/content\/document\/3d_package:([0-9a-f-]{36})\/[^/?#]+\.glb$/i;
const SI_OPEN = "https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/";
// A package's builds a cutaway can load, best first (its thumb is too coarse).
const SI_QUALITY = ["Medium", "High", "Low"];
const siGet = (u, as) => fetch(u, { headers: { "User-Agent": AGENT, Accept: as === "text" ? "text/plain" : "application/json" }, signal: AbortSignal.timeout(120000) })
  .then((r) => { if (!r.ok) throw Object.assign(new Error(`${u} answered HTTP ${r.status}`), { status: r.status }); return as === "text" ? r.text() : r.json(); });
/** The network of the Smithsonian's reads (a test's stand-in), each shard of its open data read once a run. */
const io = { get: siGet };
const shards = new Map();
const MAX_SHARDS = 4;
let units = null;

/**
 * Smithsonian's own record of a 3D package (`pkg`, its uuid), read with no key: the package's document names its
 * record, and the Open Access data (the public bucket's dump, a unit's shard by the record id's SHA-1) holds it. Taken
 * only when the record's own usage field for this very package says CC0; { name, page, author, licence, credit }.
 * Throws why not (no record found, or another usage).
 */
async function smithsonianRecord(pkg) {
  const doc = await io.get(`https://3d-api.si.edu/content/document/3d_package:${pkg}/document.json`);
  const id = String(JSON.stringify(doc).match(/"edanRecordId":"(edanmdm:[\w-]+)"/)?.[1] || "");
  if (!id) throw new Error(`Smithsonian 3D package ${pkg} names no record, so its licence cannot be read`);
  // (the unit's folder is the longest of the dump's units the record id starts with: nmah_1318649 in nmah,
  // nmnhpaleobiology_... in nmnhpaleo; an id no unit's name starts (nmnhvz_...) is no record found)
  units ||= io.get(`${SI_OPEN}index.txt`, "text").then((t) => [...t.matchAll(/\/edan\/([\w-]+)\/index\.txt/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)).catch((e) => { units = null; throw e; });
  const unit = (await units).find((u) => id.slice(8).startsWith(u));
  if (!unit) throw new Error(`the Smithsonian's open data names no unit of ${id}, so its record says nothing of its usage`);
  const url = `${SI_OPEN}${unit}/${require("crypto").createHash("sha1").update(id).digest("hex").slice(0, 2)}.txt`;
  // (a shard is megabytes of text: only the last few are held)
  let shard = shards.get(url);
  if (!shard) {
    if (shards.size >= MAX_SHARDS) shards.delete(shards.keys().next().value);
    shards.set(url, shard = io.get(url, "text").catch((e) => { shards.delete(url); throw e; }));
  }
  const line = (await shard).split("\n").find((l) => l.includes(`"url":"${id}"`));
  const d = line ? JSON.parse(line).content?.descriptiveNonRepeating : null;
  const usage = (d?.online_media?.media || []).find((m) => String(m?.content || "").includes(pkg))?.usage?.access;
  if (usage !== "CC0") throw new Error(`the Smithsonian's open record of 3D package ${pkg} says ${usage ? `"${usage}"` : "nothing"} for its usage, not CC0`);
  const name = String(d.title?.content || d.title || ""), author = String(d.data_source || "Smithsonian Institution");
  return { name, page: d.guid || `https://3d.si.edu/explore?edan_q=${encodeURIComponent(name)}`, author, licence: "CC0", credit: `${author} (Smithsonian Open Access), CC0` };
}

/**
 * The Smithsonian's 3D models of `query` (its keyless file search), at most `count`: one .glb a package (SI_QUALITY),
 * only those its open record marks CC0 (smithsonianRecord), whose title names the thing searched and no brand `about`
 * does not. Shaped as search()'s. A record that cannot be read passes its model over.
 */
async function smithsonian(query, { count = 6, about = query } = {}) {
  const d = await io.get(`${SI_SEARCH}?q=${encodeURIComponent(String(query).slice(0, 120))}&file_type=glb&rows=100`);
  const packages = new Map();
  for (const r of Array.isArray(d?.rows) ? d.rows : []) {
    const pkg = SI_PACKAGE.exec(String(r?.content?.uri || ""))?.[1], rank = SI_QUALITY.indexOf(r?.content?.quality);
    if (!pkg || rank < 0 || brandIn(String(r.title || ""), about) || notTheThing(String(r.title || ""), modelStems(query))) continue;
    if (!packages.has(pkg) || rank < packages.get(pkg).rank) packages.set(pkg, { rank, url: r.content.uri });
  }
  const out = [];
  for (const [pkg, { url }] of packages) {
    if (out.length >= count) break;
    try { out.push({ ...(await smithsonianRecord(pkg)), url }); } catch (e) { logger.info(`models3d: ${url} not taken (${e.message}).`); }
  }
  return out;
}

/** A Smithsonian model file's credit, read from its open record (smithsonianRecord); null for any other address. */
async function smithsonianOf(url) {
  const pkg = SI_PACKAGE.exec(String(url))?.[1];
  return pkg ? smithsonianRecord(pkg) : null;
}

/** Every model finder at once: the mirror's (search), then the Smithsonian's in the places left, one at least. */
async function find(query, o = {}) {
  const mirrored = await search(query, o);
  let si = [];
  try { si = await smithsonian(query, { ...o, count: Math.max(1, (o.count ?? 6) - mirrored.length) }); } catch (e) { logger.info(`models3d: the Smithsonian's search for "${query}" failed (${e.message}).`); }
  return [...mirrored.slice(0, (o.count ?? 6) - si.length), ...si];
}

/** A mirrored model file's credit, { page, credit, licence, name, author }, or null for any other address. */
function creditOf(url) {
  const uid = /objaverse\/resolve\/main\/glbs\/[\w-]+\/([0-9a-f]{32})\.glb$/i.exec(String(url))?.[1];
  if (!uid) return null;
  const m = readFound()[uid];
  return { page: m?.page || `https://sketchfab.com/3d-models/${uid}`, credit: creditLine(m?.author || "", m?.licence || ""), licence: m?.licence || "", name: m?.name || "", author: m?.author || "" };
}

// Its command line, as the toolbox's models3d verb prints it (lib/tools/verbs.js reads it).
const USAGE = '"<what to find>" [--count <n>]';

module.exports = { USAGE, io, search, smithsonian, smithsonianOf, find, creditOf, mirror, brandIn, notTheThing, modelStems, MIRROR, OPEN };

if (require.main === module) {
  const args = process.argv.slice(2), at = args.indexOf("--count");
  const count = at >= 0 ? Math.max(1, Math.min(20, Number(args[at + 1]) || 6)) : 6;
  const query = args.filter((_, i) => at < 0 || (i !== at && i !== at + 1)).join(" ").trim();
  if (!query) { console.error(`usage: node lib/models3d.js ${USAGE}`); process.exit(2); }
  // (a brand is taken only when the search names it: the agent names one only when the reel is about it)
  find(query, { count }).then((list) => {
    if (!list.length) console.log(`no mirrored model of "${query}": try other words for it (its common name, its parts, a wider kind)`);
    for (const m of list) console.log(JSON.stringify(m));
  }, (e) => { console.error(`models3d: ${e.message}`); process.exit(1); });
}
