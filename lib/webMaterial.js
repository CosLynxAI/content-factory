/**
 * Real material from the web beyond the story's own pages (assets.js gathers those): a video the story links (its
 * thumbnail, a few of its seconds and frames from them: youtubeMaterial), a GitHub repo's page and its README's
 * pictures, an X post the story links as X shows it (or, when it shows nowhere, its first photo), and three museums'
 * open-access works (MUSEUMS: The Met, the Art Institute of Chicago, the Cleveland Museum of Art), public domain by the
 * museum's own field. For a film that is an ad (lib/campaign.js ad: licence-clean) no video is
 * taken, no README pictures, and a post never by its photo.
 * The media gate's clips of a video page on any site come through siteSection.
 * Each fetcher writes its files into `dir` under `prefix` and returns assets ({id, kind, url, page, title, file,
 * width, height, credit, ...}); `credit` is the line the job's credits.txt credits it with. A fetcher
 * throws when it got nothing.
 *
 * Every request goes as the product itself (Wikimedia rate-limits a bare "curl" client hardest), or as the capture
 * browser's own agent: nothing names the owner, their e-mail or their site.
 * The network and the programs go through `io`, which the tests stand in for.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const { probe, frameAt } = require("./util/media");
const ytdlp = require("./util/ytdlp");
const pageFetch = require("./util/pageFetch");
const media = require("./mediaDownload");
const browser = require("./captureBrowser");
const xpost = require("./xpost");
const { assertCapturable } = require("./captureProxy");

const AGENT = require("./util/paths").userAgent();
const README_IMAGES = 3;
// A README picture smaller than this is a badge, an icon or a logo: never material.
const MIN_IMAGE = { width: 320, height: 160 };
// A badge or a status shield, by its host or its name.

const io = {
  /**
   * A JSON answer; a failure throws, with the HTTP `status` of the last answer when there was one (0 for none). One
   * that passes (no answer, a 5xx, a 429) is asked again (pageFetch.retrying).
   */
  getJson: (url, accept = "application/json") => pageFetch.retrying(async () => {
    let status = 0;
    const fetchImpl = async (u, o) => { const res = await pageFetch.secureFetch(u, o); status = res.status; return res; };
    const r = await pageFetch.getRaw(url, { accept, userAgent: AGENT, fetchImpl });
    if (!r) throw Object.assign(new Error(`${url} did not answer${status ? ` (HTTP ${status})` : ""}`), { status });
    try { return JSON.parse(r.text); } catch { throw Object.assign(new Error(`${url} answered no JSON`), { status }); }
  }),
};

// ---- GitHub -------------------------------------------------------------------------------------------

// github.com's own pages, never a user's repository.
const NOT_OWNERS = new Set(["about", "apps", "collections", "customer-stories", "enterprise", "explore", "features", "login", "marketplace", "new", "notifications", "orgs", "pricing", "pulls", "issues", "search", "security", "settings", "site", "sponsors", "team", "topics", "trending", "users"]);
/** A GitHub address -> { owner, repo } (any page inside the repository), else null. */
function repoOf(url) {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?(?:[/?#]|$)/i.exec(String(url || ""));
  return m && !NOT_OWNERS.has(m[1].toLowerCase()) ? { owner: m[1], repo: m[2] } : null;
}
const repoUrl = ({ owner, repo }) => `https://github.com/${owner}/${repo}`;

// A badge or a status shield, by its host or its name.
const BADGE = /shields\.io|badgen\.net|badge\.fury\.io|travis-ci\.|codecov\.io|coveralls\.io|circleci\.com|\/workflows\/|star-history\.com|deepwiki\.com|badge|shield|avatar|\.svg($|[?#])/i;
/** The pictures a README shows, in order, as absolute addresses resolved from `base` (its own address), badges left out. */
function readmeImages(markdown, base) {
  const out = [];
  const text = String(markdown || "");
  for (const m of text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    let u;
    try { u = new URL(m[1] || m[2], base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || BADGE.test(u.href)) continue;
    // (a picture linked through github.com's blob page is its raw file)
    if (u.hostname === "github.com" && /\/blob\//.test(u.pathname)) { u.searchParams.set("raw", "true"); }
    if (!out.includes(u.href)) out.push(u.href);
  }
  return out;
}

/**
 * A repo's real material in `dir`: its page as a card capture (its name, description, stars and the README's top,
 * with its parts' map) when `capture` and a browser (`cdp`) are given, and up to `images` pictures from its README
 * (`open`: a film that is no ad, lib/campaign.js ad; for an ad, only the page capture: the repo's licence covers its
 * code, never the pictures embedded in its README).
 * A repo whose README is missing, unread or empty (an empty repository's page says only that) gives nothing: it
 * throws, as it does when it got nothing.
 */
async function githubMaterial(ref, dir, prefix, { cdp = null, capture = true, images = README_IMAGES, open = !require("./campaign").ad(), skipped = [] } = {}) {
  const url = repoUrl(ref);
  const credit = `${ref.owner}/${ref.repo} (GitHub)`;
  const title = `${ref.owner}/${ref.repo} on GitHub`;
  const out = [];
  let readme = {};
  try {
    readme = await io.getJson(`https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/readme`, "application/vnd.github+json") || {};
  } catch (e) {
    // (a 404 is no README, or no such repo: an empty repo; any other failure, a rate limit or no answer, keeps the page)
    if (e.status === 404) throw new Error(`${url} has no README`);
    logger.info(`Factory: the README of ${url} was not read (${e.message}); its page alone.`);
  }
  const md = Buffer.from(String(readme.content || ""), "base64").toString("utf8");
  if (!readme.message && !md.trim() && "content" in readme) throw new Error(`${url} has an empty README`);
  fs.mkdirSync(dir, { recursive: true });
  if (capture && cdp) {
    const file = path.join(dir, `${prefix}-card.jpg`);
    try {
      await assertCapturable(url);
      const info = await browser.capture(cdp, url, "card", file);
      out.push({ id: `${prefix}-card`, kind: "card", url: info.url || url, page: url, title: String(info.title || title).trim(), file, width: info.width, height: info.height, credit });
    } catch (e) {
      logger.info(`Factory: capture of ${url} skipped (${e.message}).`);
    }
  }
  // (a repo's licence covers its code, never the pictures embedded in its README: an ad keeps the page capture alone)
  const pics = images > 0 && open ? readmeImages(md, readme.download_url || `https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/HEAD/`) : [];
  let n = 0;
  for (const src of pics) {
    if (n >= images) break;
    const file = path.join(dir, `${prefix}-image${n + 1}.jpg`);
    try {
      await media.downloadImage(src, file, { agent: AGENT });
      const { width, height } = probe(file);
      if (width < MIN_IMAGE.width || height < MIN_IMAGE.height) { fs.rmSync(file, { force: true }); continue; }
      n += 1;
      out.push({ id: `${prefix}-image${n}`, kind: "readme-image", url: src, page: url, title: `a picture in the README of ${ref.owner}/${ref.repo}`, file, width, height, credit });
    } catch (e) {
      fs.rmSync(file, { force: true });
      logger.info(`Factory: README image ${src} skipped (${e.message}).`);
    }
  }
  if (!out.length) throw new Error(`nothing came from ${url}`);
  if (pics.length > images) skipped.push({ what: `${pics.length - images} more README image(s) from ${url}`, why: `only the first ${images} are staged (${pics.slice(images).join(", ").slice(0, 160)}); say which to stage` });
  return out;
}

// ---- Museum open access ------------------------------------------------------------------------------------

const strip = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const met = "https://collectionapi.metmuseum.org/public/collection";
const aic = "https://api.artic.edu/api/v1/artworks";
const AIC_FIELDS = "id,title,image_id,is_public_domain,artist_title,medium_display,classification_titles,term_titles";
const cma = "https://openaccess-api.clevelandart.org/api/artworks";
/**
 * Three museums' open-access works, read with no key, each taken only when the museum's own field says so (The Met's
 * isPublicDomain, the Art Institute of Chicago's is_public_domain, the Cleveland Museum of Art's share_license_status
 * CC0): per museum its object pages (`page`: the address an agent gives the gate, its id), one object's record
 * (`one`), a search's records (`find`), and a record as material (`item`: null when its field says no or is missing).
 */
const MUSEUMS = [
  {
    name: "The Met", page: /^(?:www\.)?metmuseum\.org\/art\/collection\/search\/(\d+)/,
    one: (get, id) => get(`${met}/v1/objects/${id}`),
    // (its search has no public-domain filter: works made by 1925 first, which mostly are; each is still held to its field)
    find: async (get, q, n) => Promise.all(((await get(`${met}/v1.1/search?hasImages=true&dateBegin=-8000&dateEnd=1925&limit=${n}&q=${encodeURIComponent(q)}`))?.objectIDs || []).slice(0, n).map((id) => get(`${met}/v1/objects/${id}`).catch(() => null))),
    item: (o) => (o?.isPublicDomain === true && o.primaryImage ? { file: o.primaryImage, page: o.objectURL || `https://www.metmuseum.org/art/collection/search/${o.objectID}`, work: strip(o.title), author: strip(o.artistDisplayName), about: strip([o.title, o.objectName, o.medium, o.classification, ...(o.tags || []).map((t) => t?.term)].join(" ")) } : null),
  },
  {
    name: "Art Institute of Chicago", page: /^(?:www\.)?artic\.edu\/artworks\/(\d+)/,
    one: async (get, id) => (await get(`${aic}/${id}?fields=${AIC_FIELDS}`))?.data,
    find: async (get, q, n) => (await get(`${aic}/search?q=${encodeURIComponent(q)}&query%5Bterm%5D%5Bis_public_domain%5D=true&fields=${AIC_FIELDS}&limit=${n}`))?.data || [],
    // (its IIIF server's largest width for a public-domain work)
    item: (o) => (o?.is_public_domain === true && o.image_id ? { file: `https://www.artic.edu/iiif/2/${o.image_id}/full/1686,/0/default.jpg`, page: `https://www.artic.edu/artworks/${o.id}`, work: strip(o.title), author: strip(o.artist_title), about: strip([o.title, o.medium_display, ...(o.classification_titles || []), ...(o.term_titles || [])].join(" ")) } : null),
  },
  {
    name: "Cleveland Museum of Art", page: /^(?:www\.)?clevelandart\.org\/art\/([\w.-]+)/,
    one: async (get, id) => (await get(`${cma}/${encodeURIComponent(id)}`))?.data,
    find: async (get, q, n) => (await get(`${cma}/?q=${encodeURIComponent(q)}&cc0=1&has_image=1&limit=${n}`))?.data || [],
    item: (o) => (o?.share_license_status === "CC0" && o.images?.web?.url ? { file: o.images.web.url, page: o.url || `https://clevelandart.org/art/${o.accession_number}`, work: strip(o.title), author: strip(o.creators?.[0]?.description), about: strip([o.title, o.type, o.technique, o.description].join(" ")) } : null),
  },
];
/** A museum's work as material: its file, page, title, author and credit, all public domain (CC0). */
const museumItem = (m, x) => ({ ...x, licence: "CC0", credit: `${x.author || x.work || "its maker"}, CC0 (${m.name})` });

/**
 * The open-access works the three museums find for `q` (MUSEUMS), `n` asked of each, in each museum's order: only those
 * its own field marks public domain, each with `about` (its title and the words the museum files it under). A museum
 * that does not answer is logged and passed over. `get`: the JSON reader.
 */
async function museumSearch(q, { n = 4, get = io.getJson } = {}) {
  const out = [];
  for (const m of MUSEUMS) {
    try { for (const o of await m.find(get, q, n)) { const x = m.item(o); if (x) out.push(museumItem(m, x)); } } catch (e) { logger.info(`Factory: ${m.name} found nothing for "${q}" (${e.message}).`); }
  }
  return out;
}

/**
 * The work at a museum's object page `url` (MUSEUMS) as the gate takes it, read from the museum's own API; null for an
 * address no museum's page is. Throws when the museum does not mark it public domain.
 */
async function museumWork(url, get = io.getJson) {
  const at = String(url).replace(/^https?:\/\//, "");
  for (const m of MUSEUMS) {
    const id = m.page.exec(at)?.[1];
    if (!id) continue;
    const x = m.item(await m.one(get, id));
    if (!x) throw new Error(`${m.name} does not mark ${url} public domain (its open-access field), so it is not taken`);
    return museumItem(m, x);
  }
  return null;
}

// ---- X ------------------------------------------------------------------------------------------------

/** Every X post a text links, in order, once each: [{ url, user, id }]. */
function postsOf(text) {
  const seen = new Set();
  const out = [];
  for (const m of String(text || "").matchAll(/https?:\/\/(?:www\.|mobile\.)?(?:x|twitter|fixupx|fxtwitter|vxtwitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{5,25})/g)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push({ url: `https://x.com/${m[1]}/status/${m[2]}`, user: m[1], id: m[2] });
  }
  return out;
}

/**
 * An X post as X shows it, in `dir`: its page on x.com cut out along the post; behind a login wall X's public
 * embed of it; failing both, with `open` (a film that is no ad), the first photo attached to it (X's
 * public syndication endpoint). Throws when none came.
 */
async function xPostMaterial(post, dir, prefix, { cdp, tz, open = !require("./campaign").ad() }) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${prefix}.png`);
  const credit = `x.com/${post.user}`;
  const asset = (size, how) => ({ id: prefix, kind: "linked-post", url: post.url, page: post.url, title: `@${post.user} on X (${how})`, file, ...size, credit });
  try {
    return [asset(await xpost.capturePost(cdp, post, file, { page: post.url, tz }), "its page")];
  } catch (e) {
    logger.info(`Factory: ${post.url} did not show on x.com (${e.message}); trying its public embed.`);
  }
  try {
    return [asset(await xpost.capturePost(cdp, post, file, { tz }), "its public embed")];
  } catch (e) {
    if (!open) throw new Error(`${post.url} showed nowhere (${e.message})`);
    logger.info(`Factory: the embed of ${post.url} did not render (${e.message}); trying its photos.`);
  }
  const { photos } = await xpost.postMedia(post);
  if (!photos.length) throw new Error(`${post.url} showed nowhere and has no photo`);
  const photo = path.join(dir, `${prefix}-photo.jpg`);
  await media.downloadImage(photos[0], photo, { agent: AGENT });
  const { width, height } = probe(photo);
  return [{ id: `${prefix}-photo`, kind: "photo", url: photos[0], page: post.url, title: `a photo attached to @${post.user}'s post on X`, file: photo, width, height, credit }];
}

// ---- videos (any site yt-dlp has its own reader for) --------------------------------------------------------

const YT_ID = /^[\w-]{11}$/;
/** "1m30s", "90s", "90" -> 90; anything else null. */
const secondsOf = (t) => {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(String(t || ""));
  return m && m[0] ? (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0) : null;
};
/** A video site's address -> { id, start } (start: its t= in seconds, or null); null for any other address. */
function youtubeOf(url) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./i, "").toLowerCase();
  let id = "";
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") id = u.pathname === "/watch" ? u.searchParams.get("v") || "" : (/^\/(?:shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname) || [])[1] || "";
  return YT_ID.test(id) ? { id, start: secondsOf(u.searchParams.get("t") || u.searchParams.get("start")) } : null;
}
const SITE = "youtube.com";
const watchUrl = (id) => `https://www.${SITE}/watch?v=${id}`;
// (up to 4K: the gate keeps a clip at the stills' long side, so a push into it stays sharp; with its sound when kept whole)
const VIDEO_FORMAT = "bv*[height<=2160][ext=mp4]/b[height<=2160][ext=mp4]/bv*[height<=2160]/b";
const WHOLE_FORMAT = "bv*[height<=2160]+ba/b[height<=2160]/bv*+ba/b";
// The seconds of a linked video taken, and the frames cut from them.
const SECTION_S = 6;
const FRAMES = 3;
const creditOf = (title, by, where) => [title && `"${String(title).replace(/\s+/g, " ").trim().slice(0, 70)}"`, by && `by ${by}`, `(${where})`].filter(Boolean).join(" ");

/**
 * `seconds` of the video (or, with `audio`, the sound) on a page of any site yt-dlp has its own reader for (its generic
 * page reader is off: it would fetch whatever a page embeds), from `at`, into `dir` as `<name>.<ext>`: its path. Throws
 * when yt-dlp does not run here or wrote nothing; what a failed or timed-out run left behind (a .part, one format of
 * two) is deleted.
 */
async function siteSection(url, at, seconds, dir, name, { audio = false, whole = false } = {}) {
  await require("./captureProxy").assertCapturable(url);
  if (!(await ytdlp.runs())) throw new Error(`yt-dlp does not run here (${ytdlp.INSTALL} installs it)`);
  fs.mkdirSync(dir, { recursive: true });
  const from = Math.max(0, Math.round(Number(at) || 0));
  const mine = () => fs.readdirSync(dir).filter((f) => f.startsWith(`${name}.`));
  const got = () => mine().filter((f) => !/\.(part|ytdl)$|\.f\d+\.|\.temp\./.test(f)).map((f) => path.join(dir, f))[0];
  // (a kill between yt-dlp and cleanup leaves an intermediate a later run would mistake for its own section:
  // start clean, so a skipped download can never return another URL's clip)
  for (const f of mine()) fs.rmSync(path.join(dir, f), { force: true });
  // (a %-sign in the folder would read as a field of yt-dlp's template)
  const r = await ytdlp.io.run(["--no-playlist", "--use-extractors", "default,-generic", "-f", audio ? "ba/b" : whole ? WHOLE_FORMAT : VIDEO_FORMAT, ...(audio ? [] : [whole ? "--merge-output-format" : "--remux-video", "mp4"]),
    "--download-sections", `*${from}-${from + seconds}`, "-o", `${path.join(dir, name).replace(/%/g, "%%")}.%(ext)s`, url], 240000);
  if (r.status !== 0 || !got()) {
    for (const f of mine()) fs.rmSync(path.join(dir, f), { force: true });
    throw new Error(`yt-dlp: ${String(r.out || "nothing written").trim().split("\n").pop().slice(0, 160)}`);
  }
  return got();
}

/**
 * The title, channel, length, views, language and Most Replayed heatmap (YouTube's, null where it shows none: too few
 * views, another site) of the video on a page of any site yt-dlp has its own reader for, or empty fields when yt-dlp
 * does not run here or cannot read it.
 */
async function videoInfo(url) {
  const none = { title: "", channel: "", seconds: 0, views: 0, language: "", heatmap: null };
  if (!(await ytdlp.runs())) return none;
  // (into a file: a heatmap's JSON outgrows the output's tail a run keeps)
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "factory-info-")), file = path.join(dir, "info.json");
  try {
    await ytdlp.io.run(["--no-playlist", "--use-extractors", "default,-generic", "--skip-download", "--print-to-file", "%(.{title,channel,uploader,duration,view_count,language,heatmap})j", file.replace(/%/g, "%%"), url]);
    const v = JSON.parse(fs.readFileSync(file, "utf8").trim().split("\n").pop());
    return { title: String(v.title || ""), channel: String(v.channel || v.uploader || ""), seconds: Number(v.duration) || 0, views: Number(v.view_count) || 0, language: typeof v.language === "string" ? v.language : "", heatmap: Array.isArray(v.heatmap) && v.heatmap.length ? v.heatmap : null };
  } catch { return none; } finally { require("./cleanup").removeTree(dir); }
}

/**
 * A video's captions as WebVTT text, in its language `lang` (a base code; "" when the site names none) or else English:
 * the spoken track (an automatic one's "-orig") before a translation. "" when it has none or yt-dlp cannot read them.
 */
async function videoCaptions(url, lang = "") {
  if (!(await ytdlp.runs())) return "";
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "factory-captions-"));
  try {
    await ytdlp.io.run(["--no-playlist", "--use-extractors", "default,-generic", "--skip-download", "--write-subs", "--write-auto-subs", "--sub-langs", `${lang ? `${lang}.*` : ".*-orig"},en.*`, "--sub-format", "vtt", "-o", `${path.join(dir, "captions").replace(/%/g, "%%")}.%(ext)s`, url]);
    const rank = (f) => (/-orig\.vtt$/.test(f) ? 0 : lang && f.startsWith(`captions.${lang}`) ? 1 : 2);
    const vtt = fs.readdirSync(dir).filter((f) => f.endsWith(".vtt")).sort((a, b) => rank(a) - rank(b))[0];
    return vtt ? fs.readFileSync(path.join(dir, vtt), "utf8") : "";
  } finally { require("./cleanup").removeTree(dir); }
}

/**
 * A video the story links (`video`: youtubeOf's { id, start }), as material in `dir`: its thumbnail (maxresdefault,
 * else hqdefault), then SECTION_S seconds from its moment (the link's t=, else 30% in) as `<prefix>-clip.mp4` and FRAMES
 * frames spread over them, each credited to its title and channel. Throws when not even the thumbnail came.
 */
async function youtubeMaterial(video, dir, prefix) {
  const { id } = video;
  if (!YT_ID.test(String(id))) throw new Error(`"${id}" is no video id`);
  const page = watchUrl(id);
  const info = await videoInfo(page);
  const credit = creditOf(info.title, info.channel, SITE);
  const title = info.title ? `${info.title}${info.channel ? ` (${info.channel}, ${SITE})` : ` (${SITE})`}` : "a video";
  const out = [];
  fs.mkdirSync(dir, { recursive: true });
  const thumb = path.join(dir, `${prefix}-thumb.jpg`);
  for (const q of ["maxresdefault", "hqdefault"]) {
    const url = `https://i.ytimg.com/vi/${id}/${q}.jpg`;
    try {
      await media.downloadImage(url, thumb, { agent: AGENT });
      const { width, height } = probe(thumb);
      if (width && height) { out.push({ id: `${prefix}-thumb`, kind: "video-thumb", url, page, title, file: thumb, width, height, credit }); break; }
    } catch (e) {
      logger.info(`Factory: ${q} thumbnail of ${page} skipped (${e.message}).`);
    }
  }
  if (!out.length) throw new Error(`no thumbnail of ${page}`);
  const at = Number.isFinite(video.start) ? video.start : info.seconds ? Math.round(info.seconds * 0.3) : 30;
  let clip;
  try {
    clip = await siteSection(page, at, SECTION_S, dir, `${prefix}-clip`);
  } catch (e) {
    logger.info(`Factory: the seconds of ${page} skipped (${e.message}); its thumbnail alone.`);
    return out;
  }
  const got = probe(clip);
  out.push({ id: `${prefix}-clip`, kind: "video-clip", url: `${page}&t=${at}s`, page, title, file: clip, width: got.width, height: got.height, seconds: Number((got.seconds || 0).toFixed(2)), from: at, credit });
  for (let k = 1; k <= FRAMES; k++) {
    const t = Number((((got.seconds || SECTION_S) * k) / (FRAMES + 1)).toFixed(2));
    const file = path.join(dir, `${prefix}-frame${k}.jpg`);
    try {
      frameAt(clip, t, file);
      out.push({ id: `${prefix}-frame${k}`, kind: "video-frame", url: `${page}&t=${Math.round(at + t)}s`, page, title, file, width: got.width, height: got.height, at: Number((at + t).toFixed(2)), credit });
    } catch (e) {
      logger.info(`Factory: a frame of ${page} at ${Math.round(at + t)} s skipped (${e.message}).`);
    }
  }
  return out;
}

module.exports = { io, repoOf, repoUrl, readmeImages, githubMaterial, museumSearch, museumWork, postsOf, xPostMaterial, youtubeOf, youtubeMaterial, siteSection, videoInfo, videoCaptions, watchUrl, creditOf, AGENT };
