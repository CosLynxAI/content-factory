/**
 * The open collections searched in one go, each item kept only when its own licence field says CC0, CC BY or the
 * public domain, the finds ranked by how well they match the search across every collection (never source by
 * source), each with its credit and the address the media gate (lib/grab.js licensedSource) takes it by. All read
 * with no key or sign-up:
 * - Openverse's images and sounds (its index takes in Flickr, the Smithsonian, Europeana, many museums, freesound and
 *   more): each result's own `license` code, cc0, pdm or by;
 * - Wikimedia Commons's photos and videos: each file's LicenseShortName (FREE_LICENCE);
 * - NASA's photos and videos (images.nasa.gov): a US government work, unless the item credits someone else (THIRD_PARTY_CREDIT);
 * - archive.org's films (the Prelinger Archives' first): each item's licenseurl (FREE_LICENCE_URL), never its 78s or live tapes;
 * - The Met, the Art Institute of Chicago and the Cleveland Museum of Art: each museum's open-access field (webMaterial MUSEUMS).
 * Not asked directly: the Smithsonian's and Europeana's own APIs (each wants a key; Openverse indexes both), the Library
 * of Congress (its rights cannot be read: lib/grab.js), Pexels and Pixabay (keys). No other keyless CC video source exists.
 *   node lib/openMedia.js "<words>" [--kind image|video|audio] [--count <n>]   prints the finds, best first, one JSON line each
 * Every request goes through webMaterial.io.getJson: as the product (nothing names the owner), a failure that passes
 * asked again. Openverse lets a keyless client 20 searches a minute and 200 a day.
 */
const web = require("./webMaterial");
const opus = require("./opus");
const { topicWords } = require("./assets");
const { FREE_LICENCE, FREE_LICENCE_URL, THIRD_PARTY_CREDIT } = require("./agentCommands");
const { logger } = require("./util/log");

// The finds asked of each collection, and the least share of a search's words a find must match (relevance).
const PER_SOURCE = 5;
const MIN_SCORE = 1 / 3;
// A Commons search's files, read for the few that pass (a licence, the search's words).
const COMMONS_ROWS = 30;
// The width a Commons photo is fetched at (the media gate's own side: Commons serves the original when it is smaller),
// and the most lines of a Commons transcode taken (a kit cover-fits footage to 1080x1920) and bytes of an archive.org
// file: the gate's own cap, which refuses a larger one.
const { SIDE: PHOTO_PX, MAX_VIDEO_BYTES: VIDEO_BYTES } = require("./mediaDownload");
const VIDEO_HEIGHT = 1080;
// NASA's renditions of a video, best first (its API names no sizes: the finder prints the smaller ones beside it, for
// when the gate finds one over its cap).
const NASA_FILES = ["~orig.mp4", "~large.mp4", "~medium.mp4", "~small.mp4", "~mobile.mp4"];
// Openverse's licence codes a posted reel may carry (never BY-SA, NC or ND).
const OPENVERSE_FREE = new Set(["cc0", "pdm", "by"]);

const enc = encodeURIComponent;
const strip = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const clip = (s) => strip(s).slice(0, 120);
const commonsPage = (name) => `https://commons.wikimedia.org/wiki/File:${enc(name.replace(/ /g, "_"))}`;
const meta = (info, k) => strip(info?.extmetadata?.[k]?.value);

const tokens = (t) => String(t).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const wordsOf = (t) => { const s = String(t).replace(/\b(File|Category):/g, " ").replace(/[_.]/g, " "); return new Set([...topicWords(s), ...tokens(s)]); };
/**
 * How well a find matches the search `q`, 0 to 1: each of its words counts twice in the find's title and once in the
 * words its collection files it under (`about`: its tags, categories or keywords). A title of short words ("ATM") is
 * matched as it is.
 */
function relevance(q) {
  const want = topicWords(q).size ? topicWords(q) : new Set(tokens(q));
  return (x) => {
    if (!want.size) return 0;
    const title = wordsOf(x.title), all = wordsOf(`${x.title} ${x.about || ""}`);
    let s = 0;
    for (const w of want) s += (title.has(w) ? 2 : 0) + (all.has(w) ? 1 : 0);
    return s / (3 * want.size);
  };
}

/** Openverse's `kind` ("image" or "audio") finds, each by its own licence code; the gate takes its Openverse page. */
const openverse = (kind) => async (q, n, keep, get) => {
  const j = await get(`https://api.openverse.org/v1/${kind === "image" ? "images" : "audio"}/?q=${enc(q)}&license=cc0,pdm,by&page_size=${Math.min(20, n * 4)}`);
  return (j?.results || []).map((r) => {
    const code = String(r?.license || "").toLowerCase();
    const licence = ["cc0", "pdm"].includes(code) ? code.toUpperCase() : `CC ${code.toUpperCase()} ${r?.license_version || ""}`.trim();
    if (!OPENVERSE_FREE.has(code) || !FREE_LICENCE.test(licence) || !r.url || !/^[0-9a-f-]{36}$/i.test(String(r.id))) return null;
    // (the credit the media gate writes for it)
    return { kind, url: `https://openverse.org/${kind}/${r.id}`, file: r.url, page: r.foreign_landing_url || `https://openverse.org/${kind}/${r.id}`, title: clip(r.title), author: clip(r.creator), licence, credit: `${clip(r.creator) || clip(r.title) || "its author"}, ${licence} (${clip(r.source || r.provider) || "Openverse"})`, about: (r.tags || []).map((t) => t?.name).join(" ") };
  }).filter((x) => x && keep(x));
};

/** Commons's files of `type` ("bitmap" or "video") for `q`, under CC0, CC BY or the public domain by their own licence field. */
const commons = (type) => async (q, n, keep, get) => {
  const info = type === "video" ? "videoinfo" : "imageinfo";
  const props = type === "video" ? "prop=videoinfo|categories&cllimit=max&clshow=!hidden&viprop=url|mime|size|extmetadata|derivatives&viextmetadatafilter=LicenseShortName|Artist"
    : `prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${PHOTO_PX}&iiextmetadatafilter=LicenseShortName|ImageDescription|Categories|Artist`;
  const j = await get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=${COMMONS_ROWS}&gsrsearch=${enc(`${q} filetype:${type}`)}&${props}`);
  return Object.values(j?.query?.pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map((p) => {
    const v = p?.[info]?.[0], licence = meta(v, "LicenseShortName"), name = String(p?.title || "").replace(/^File:/, "");
    if (!v || !FREE_LICENCE.test(licence) || (type === "video" ? !/^video\//.test(v.mime || "") : !v.thumburl)) return null;
    const author = clip(meta(v, "Artist")).slice(0, 80);
    const base = { url: v.descriptionurl || commonsPage(name), page: v.descriptionurl || commonsPage(name), title: name, author, licence, credit: `${author || name}, ${licence} (Wikimedia Commons)` };
    if (type !== "video") return { ...base, kind: "image", file: v.thumburl, about: `${meta(v, "ImageDescription")} ${meta(v, "Categories")}` };
    // (a transcode of at most VIDEO_HEIGHT lines where one exists)
    const src = (v.derivatives || []).filter((d) => Number(d.height) <= VIDEO_HEIGHT).sort((a, b) => Number(b.height) - Number(a.height))[0]?.src || v.url;
    return { ...base, kind: "video", srcs: [src], about: (p.categories || []).map((c) => c.title).join(" ") };
  }).filter((x) => x && keep(x));
};

/** NASA's own items of `type` ("image" or "video"): never one it credits to a third party. */
const nasa = (type) => async (q, n, keep, get) => {
  const j = await get(`https://images-api.nasa.gov/search?media_type=${type}&q=${enc(q)}&page_size=${n * 4}`);
  const out = [];
  for (const it of j?.collection?.items || []) {
    const d = it?.data?.[0];
    if (out.length >= n) break;
    if (!d?.nasa_id || THIRD_PARTY_CREDIT.test(`${d.description || ""} ${d.secondary_creator || ""} ${d.photographer || ""}`)) continue;
    const x = { kind: type, page: `https://images.nasa.gov/details/${enc(d.nasa_id)}`, title: clip(d.title), author: "NASA", licence: "public domain (a US government work)", credit: `NASA (${clip(d.title)}), public domain`, about: (d.keywords || []).join(" ") };
    if (!keep(x)) continue;
    if (type === "image") {
      // (its large rendition, else its largest JPEG)
      const jpgs = (it.links || []).filter((l) => l?.render === "image" && /\.jpe?g$/i.test(String(l.href))).sort((a, b) => Number(b.width || 0) - Number(a.width || 0));
      const file = (jpgs.find((l) => /~large\.jpe?g$/i.test(l.href)) || jpgs[0])?.href;
      if (file) out.push({ ...x, url: encodeURI(file), file });
      continue;
    }
    const files = ((await get(`https://images-api.nasa.gov/asset/${enc(d.nasa_id)}`))?.collection?.items || []).map((f) => String(f.href || "").replace(/^http:/, "https:"));
    const srcs = NASA_FILES.map((s) => files.find((f) => f.endsWith(s))).filter(Boolean);
    if (srcs.length) out.push({ ...x, url: encodeURI(srcs[0]), srcs });
  }
  return out;
};

/** archive.org's films whose own licence is the public domain mark, CC0 or CC BY: the Prelinger Archives' first, never the 78s or live tapes. */
async function archiveFilms(q, n, keep, get) {
  const docs = [];
  for (const within of ["collection:prelinger AND ", ""]) {
    const j = await get(`https://archive.org/advancedsearch.php?output=json&rows=${n * 3}&fl[]=identifier&fl[]=title&fl[]=licenseurl&q=${enc(`(${q}) AND ${within}mediatype:movies AND licenseurl:(*publicdomain* OR *licenses\\/by\\/*) AND NOT collection:(78rpm OR georgeblood OR etree)`)}`);
    for (const doc of j?.response?.docs || []) if (!docs.some((d) => d.identifier === doc.identifier)) docs.push(doc);
  }
  const out = [];
  for (const doc of docs) {
    const lic = String(doc.licenseurl || ""), x = { kind: "video", page: `https://archive.org/details/${enc(doc.identifier)}`, title: clip(doc.title), licence: lic, credit: `${clip(doc.title)}, ${lic} (archive.org)`, about: "" };
    if (out.length >= n || !FREE_LICENCE_URL.test(lic) || !keep(x)) continue;
    // (its largest mp4 under the cap: an item's smallest is often a 320 px preview)
    const f = ((await get(`https://archive.org/metadata/${enc(doc.identifier)}`))?.files || []).filter((y) => /\.mp4$/i.test(y.name) && Number(y.size || 0) <= VIDEO_BYTES).sort((a, b) => Number(b.size || 0) - Number(a.size || 0))[0];
    if (f) { const src = `https://archive.org/download/${enc(doc.identifier)}/${f.name.split("/").map(enc).join("/")}`; out.push({ ...x, url: src, srcs: [src] }); }
  }
  return out;
}

/** The three museums' public-domain works (webMaterial.museumSearch); the gate takes a work's own page. */
async function museums(q, n, keep, get) {
  return (await web.museumSearch(q, { n, get })).map((w) => ({ kind: "image", url: w.page, file: w.file, page: w.page, title: w.work, author: w.author, licence: w.licence, credit: w.credit, about: w.about })).filter(keep);
}

/** Every collection, by its name: what kind of file it gives and its search ((q, n, keep, get) => finds). */
const SOURCES = [
  { name: "openverse", kind: "image", find: openverse("image") },
  { name: "commons", kind: "image", find: commons("bitmap") },
  { name: "nasa", kind: "image", find: nasa("image") },
  { name: "museums", kind: "image", find: museums },
  { name: "commons", kind: "video", find: commons("video") },
  { name: "nasa", kind: "video", find: nasa("video") },
  { name: "archive.org", kind: "video", find: archiveFilms },
  { name: "openverse", kind: "audio", find: openverse("audio") },
];

/**
 * The finds of `kind` ("image", "video" or "audio") for `q` across the collections (`sources`: their names, all by
 * default), `n` asked of each, best match first across them all (relevance; a tie keeps the collections' order):
 * { source, kind, url (the address the media gate takes), file (an image's or a sound's own file) or srcs (a video's
 * files, best first), page, title, author, licence, credit, about }. `keep(find)` says which are about the search,
 * before any further request a find costs (default: a third of its words matched). A collection that does not answer
 * is logged and passed over.
 */
async function search(q, { kind = "image", n = PER_SOURCE, keep, sources, get = web.io.getJson } = {}) {
  const score = relevance(q);
  const about = keep || ((x) => score(x) >= MIN_SCORE);
  const lists = await Promise.all(SOURCES.filter((s) => s.kind === kind && (!sources || sources.includes(s.name))).map(async (s) => {
    try { return (await s.find(String(q).slice(0, 200), n, about, get)).slice(0, n).map((x) => ({ source: s.name, ...x })); } catch (e) {
      if (opus.isAborted()) throw e;
      logger.info(`Factory: ${s.name} found no ${kind} for "${clip(q)}" (${clip(e.message)}).`);
      return [];
    }
  }));
  return lists.flat().map((x, i) => ({ x, i, s: score(x) })).sort((a, b) => b.s - a.s || a.i - b.i).map(({ x }) => x);
}

// Its command line, as the toolbox's media verb prints it (lib/tools/verbs.js reads it).
const USAGE = '"<words>" [--kind image|video|audio] [--count <n>]';

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const kind = opt("--kind") || "image", count = Math.max(1, Math.min(20, Number(opt("--count")) || 8));
  const query = args.filter((a, i) => !/^--(kind|count)$/.test(a) && !/^--(kind|count)$/.test(args[i - 1] || "")).join(" ").trim();
  if (!query || !["image", "video", "audio"].includes(kind)) { console.error(`usage: node lib/openMedia.js ${USAGE}`); process.exit(2); }
  search(query, { kind, n: count }).then((list) => {
    if (!list.length) console.log(`no licensed ${kind} found for "${query}": try other words for it (its common name, its parts, its place)`);
    for (const x of list.slice(0, count)) console.log(JSON.stringify({ source: x.source, kind: x.kind, url: x.url, ...(x.srcs?.length > 1 ? { smaller: x.srcs.slice(1) } : {}), page: x.page, title: x.title, licence: x.licence, credit: x.credit }));
  }, (e) => { console.error(`openMedia: ${e.message}`); process.exit(1); });
}

module.exports = { USAGE, search, relevance, SOURCES };
