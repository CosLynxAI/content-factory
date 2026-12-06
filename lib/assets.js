/**
 * Real material for a piece: the source X post with the photos and videos attached to it,
 * screenshots of the pages the article links to (GitHub repos, docs, the blog), and the images
 * and demo videos those pages publish (og:image, og:video or an embedded MP4). Free, and factual
 * by construction: every pixel comes from a URL that is already in the source.
 *
 * Per page: a desktop viewport shot (dark scheme), a 900-wide "card" whose text reads at
 * phone size, a tall mobile shot to scroll through, the page's og:image and video when it
 * has them, and its own largest pictures at their native size (pageImages). Written to <job>/assets/ with assets.json. In an ad (lib/campaign.js ad), a share image or a post's photo whose
 * address or credit names a picture agency or a stock library is left out (agencyOf); a page's own video is kept
 * from any public host. A page's share image and video are credited to its site (the job's credits.txt and the caption's sources). The web's material beyond the pages (a video the story links, GitHub repos, other X posts) comes through webMaterial.js (gatherWeb).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");
const { logger } = require("./util/log");
const { probe } = require("./util/media");
const { assertCapturable } = require("./captureProxy");
const { launch, capture } = require("./captureBrowser");
const { POST_VIDEO_HOSTS, postMedia, twimgKey, capturePost } = require("./xpost");
const { downloadImage, downloadVideo } = require("./mediaDownload");
const footage = require("./footage");
const subject = require("./subject");
const web = require("./webMaterial");
const opus = require("./opus");

// A stop or a plan limit says nothing of the story: it ends the gather, so no manifest caches what it cut short.
const fatal = (e) => opus.isAborted() || opus.isInfraFailure(e);

/** Screenshots one URL to a file (the media gate's page capture). Always cleans up Chrome. */
async function shootOne(url, file, { kind = "desktop", dark = true, quote = "" } = {}) {
  await assertCapturable(url);
  const cdp = await launch();
  try {
    return await capture(cdp, url, kind, file, dark, { quote });
  } finally {
    await cdp.close();
  }
}

function readManifest(file) {
  try {
    const list = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(list) && list.length && list.every((a) => a && fs.existsSync(a.file)) ? list : null;
  } catch {
    return null;
  }
}

// Picture agencies and stock libraries: a page licenses their photos per use, and an ad holds no such licence
// (a paid claim; a film that is no ad takes them as any other web picture). Each is matched as whole words in an image's address and in its credit, in any case, with the
// joined forms addresses use (media.gettyimages.com, shutterstock_123.jpg).
const AGENCIES =["Getty", "Getty Images", "GettyImages", "AP Photo", "AP Images", "APNews", "Associated Press", "Reuters", "AFP", "EPA", "Shutterstock",
  "Alamy", "Bloomberg", "iStock", "iStockphoto", "Adobe Stock", "Corbis", "Dreamstime", "Depositphotos", "ZUMA Press", "ZUMA Wire",
  "ZumaPress", "Anadolu", "Xinhua", "NurPhoto", "SOPA Images", "PA Images", "PA Wire", "Rex Features", "picture alliance", "dpa", "imago"];
// (named in a credit only: an address with "epa" in it is as likely epa.gov, the US agency's own public-domain images)
const CREDIT_ONLY = new Set(["EPA"]);
// Namesakes that publish their own open images: an image on the US EPA's site credited "EPA" is the agency's (public
// domain), and one on the Getty Museum's is its Open Content, never Getty Images'.
const NAMESAKES = { EPA: /(^|\.)epa\.gov$/i, Getty: /(^|\.)getty\.edu$/i };
const wordsOf = (t) => ` ${String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Why an image (its `url`, and the `credit` its page shows with it) is left out as an agency's photo, or "". */
function agencyOf(url, credit = "") {
  let address = String(url || "");
  try { address = decodeURIComponent(address); } catch { /* as it is */ }
  let host = "";
  try { host = new URL(String(url)).hostname.replace(/\.+$/, ""); } catch { /* no host */ }
  for (const [where, text] of [["address", address], ["credit", credit]]) {
    const agency = AGENCIES.find((a) => !(where === "address" && CREDIT_ONLY.has(a)) && !NAMESAKES[a]?.test(host) && wordsOf(text).includes(wordsOf(a)));
    if (agency) return `its ${where} names ${agency}, a picture agency or stock library whose photos are licensed per use`;
  }
  return "";
}

/**
 * A post's or a page's video, cleaned in place of what changes none of its content (HDR, interlacing, even black bars;
 * lib/footage.js): its cuts and its camera's moves are the demo itself, so it is never split nor stabilised, and its
 * sound stays. Returns its size and what was done (`footage`, `shots`); a clean that fails leaves the video as it came.
 */
function cleanVideo(file) {
  const tmp = `${file}.clean.mp4`;
  let got = {};
  try {
    const c = footage.clean(file, tmp, { oneShot: false, stabilise: false, audio: true, always: false, encode: ["-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart"] });
    if (c.encoded) fs.renameSync(tmp, file);
    got = { ...(c.done.length ? { footage: c.done } : {}), ...(c.shots ? { shots: c.shots } : {}) };
  } catch (e) {
    logger.info(`Factory: ${path.basename(file)} kept as it came (its clean-up failed: ${String(e.message).slice(0, 160)}).`);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  const { width, height } = probe(file);
  return { width, height, ...got };
}

/**
 * The source post's capture, videos and photos (the digest's embedded images when there is no post, or
 * X's endpoint is down), added to `assets`. `browser.cdp` is the headless Chrome the gather shares.
 */
async function gatherPost({ post, media, dir, assets, browser }) {
  // The post the story came from, then its own photos: the most direct real material there is.
  if (post) {
    const file = path.join(dir, "post.png");
    try {
      browser.cdp = await launch();
      const size = await capturePost(browser.cdp, post, file);
      assets.push({ id: "post", kind: "post", url: post.url, title: `@${post.user} on X (the post this story comes from)`, file, ...size });
    } catch (e) {
      logger.warn(`Factory: capture of the source post ${post.url} failed (${e.message}).`);
      if (browser.cdp) { await browser.cdp.close(); browser.cdp = null; }
    }
  }
  // The post's own media from X's public endpoint: its videos (a demo, a clip) and full-size
  // photos. The digest's embedded images stay as the fallback when the endpoint is down.
  let photos = media;
  if (post) {
    try {
      const got = await postMedia(post);
      const seen = new Set();
      photos = [...got.photos, ...media].filter((u) => !seen.has(twimgKey(u)) && seen.add(twimgKey(u))).slice(0, 4);
      for (const [i, v] of got.videos.slice(0, 2).entries()) {
        const file = path.join(dir, `post-video${i + 1}.mp4`);
        try {
          const { seconds } = await downloadVideo(v.url, file, { hosts: POST_VIDEO_HOSTS });
          assets.push({ id: `post-video${i + 1}`, kind: "post-video", url: v.url, page: post.url, title: v.gif ? "a GIF attached to the source post" : "the video attached to the source post", file, ...cleanVideo(file), seconds: Number(seconds.toFixed(2)) });
        } catch (e) {
          fs.rmSync(file, { force: true });
          logger.info(`Factory: video of the source post skipped (${e.message}).`);
        }
      }
    } catch (e) {
      logger.info(`Factory: media of the source post not fetched (${e.message}); using the digest's images.`);
    }
  }
  for (const [i, src] of photos.entries()) {
    const file = path.join(dir, `post-photo${i + 1}.jpg`);
    const agency = require("./campaign").ad() && agencyOf(src);
    if (agency) { logger.info(`Factory: photo ${src} from the source post left out: ${agency}.`); continue; }
    try {
      await downloadImage(src, file);
      const { width, height } = probe(file);
      if (width && height) assets.push({ id: `post-photo${i + 1}`, kind: "photo", url: src, page: post ? post.url : "", title: "a photo attached to the source post", file, width, height });
    } catch (e) {
      logger.info(`Factory: photo ${src} from the source post skipped (${e.message}).`);
    }
  }
}

// The page's own pictures kept beside its shots, at most.
const PAGE_IMAGES = 8;
// (the least long side a kept picture has: the frame's short side, so it never shows enlarged even whole across the frame)
const frameFloor = () => { const { FRAMES, jobFrame } = require("./frame"); return Math.min(...FRAMES[jobFrame()]); };
// What names an icon, a sprite, a logo, a face chip or a tracking pixel, in a picture's address or its id, class and alt.
// (a tracking pixel is caught by its size: "pixel" names a phone as often)
const NOT_CONTENT = /(^|[^a-z])(icons?|sprites?|logos?|favicons?|avatars?|badges?|emojis?|spacer|tracking|tracker|beacon|placeholder|gravatar)([^a-z]|$)/i;

/**
 * The page's own content pictures to keep, from what the capture found in it (captureBrowser PAGE_IMAGES: { url, w, h, shown,
 * sets, name, body, aside }), resolved against `base`: the article's own where the page marks one (`body`), never one in a
 * sidebar, menu, footer or related posts (`aside`); each picture's largest file (its srcset's widest, else what loaded), at least `min` px
 * on its long side as far as its natural size and srcset tell, never an icon, sprite, logo or tracking pixel, never SVG or AVIF
 * (the download takes PNG, JPEG, GIF and WebP), never the share image `og`; one a picture, the largest `max` first. [{ url, w, h, name }].
 * shortcut: srcset split on a comma before a space, as nearly every site writes it; a comma-dense one may lose its candidates.
 */
function pageImages(found, { base = "", og = "", max = PAGE_IMAGES, min = frameFloor() } = {}) {
  const abs = (u) => { try { const x = new URL(String(u || "").trim(), base || undefined); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; } };
  const key = (x) => `${x.host}${x.pathname}`.toLowerCase();
  const ogKey = abs(og) && key(abs(og));
  const best = new Map();
  const all = (Array.isArray(found) ? found : []).filter((c) => !c?.aside);
  const article = all.some((c) => c?.body);
  for (const c of all.filter((x) => !article || x?.body)) {
    const w0 = Number(c?.w) || 0, h0 = Number(c?.h) || 0, shown = Number(c?.shown?.[0]) || w0;
    const files = [{ url: abs(c?.url), w: w0 }];
    for (const set of Array.isArray(c?.sets) ? c.sets : []) {
      for (const part of String(set).split(/,\s+/)) {
        const [u, d = ""] = part.trim().split(/\s+/);
        const n = parseFloat(d);
        files.push({ url: abs(u), w: /w$/i.test(d) ? n : /x$/i.test(d) ? n * shown : w0 });
      }
    }
    const top = files.filter((f) => f.url && f.w > 0 && !/\.(svgz?|avif|ico)$/i.test(f.url.pathname)).sort((a, b) => b.w - a.w)[0];
    if (!top || NOT_CONTENT.test(`${top.url.pathname} ${c?.name || ""}`)) continue;
    const w = Math.round(top.w), h = Math.round(w0 && h0 ? (w * h0) / w0 : 0);
    if (Math.max(w, h) < min || key(top.url) === ogKey) continue;
    const k = key(top.url);
    if (!best.has(k) || best.get(k).w < w) best.set(k, { url: top.url.href, w, h, name: String(c?.name || "") });
  }
  return [...best.values()].sort((a, b) => b.w * (b.h || b.w) - a.w * (a.h || a.w)).slice(0, max);
}

/**
 * A picture of the page at `src` (its share image, or one it shows) as an asset, or null when it does not read: the ad's agency
 * screen and licence check first, then fetched through the public-only download. Throws why it was left out.
 */
async function pageImage(src, file, { id, landed, title, credit }) {
  const ad = require("./campaign").ad();
  const agency = ad && agencyOf(src, credit);
  if (agency) throw new Error(agency);
  // (a paid placement takes no unverified pixels: the picture needs a licence the source states)
  const lic = ad ? await require("./grab").licensedSource(src).catch(() => null) : null;
  if (ad && !lic) throw new Error(`no verifiable licence: ${src} is neither owner-owned nor openly licensed, so the ad leaves it out and keeps the page's own capture`);
  await downloadImage(src, file);
  const { width, height } = probe(file);
  return width && height ? { id, kind: "image", url: src, page: landed, title, file, width, height, credit: lic?.credit || hostOf(landed), ...(lic ? { licence: lic.licence } : {}) } : null;
}

/** A page's id stem, from its address: two capture calls never give two pages one id (and one file), however each numbers its links. */
const pageKey = (url) => `page-${crypto.createHash("sha1").update(url).digest("hex").slice(0, 8)}`;

/** Each linked page: its desktop, card and mobile captures, then its share image and video, added to `assets`. `skipped` takes every omitted URL, kind and cause, for the capture report. */
async function gatherPages({ links, dir, assets, browser, skipped = [], min = frameFloor() }) {
  for (const url of links) {
    const key = pageKey(url);
    try {
      await assertCapturable(url);
    } catch (e) {
      logger.warn(`Factory: skipping ${url} (${e.message}).`);
      skipped.push({ what: url, why: e.message });
      continue;
    }
    let title = "";
    let og = "";
    let credit = "";
    let video = "";
    let refused = false;
    // (every shot's pictures: a lazy one loads only on the scrolled shots)
    const found = [];
    // (a redirect lands elsewhere: relative share media resolves against the landed page, and the asset
    // names the page actually captured, never the alias that was asked for)
    let landed = url;
    for (const kind of ["desktop", "card", "mobile"]) {
      const file = path.join(dir, `${key}-${kind}.jpg`);
      try {
        // (a dead client still holds its proxy and its profile folder)
        if (browser.cdp && browser.cdp.isDead()) { await browser.cdp.close(); browser.cdp = null; }
        if (!browser.cdp) browser.cdp = await launch();
        const info = await capture(browser.cdp, url, kind, file);
        if (info.url && info.url !== landed) logger.info(`Factory: ${url} lands on ${info.url}: share media resolves against the landed page.`);
        landed = info.url || landed;
        title = title || String(info.title || "").trim();
        og = og || info.og || "";
        credit = credit || info.credit || "";
        video = video || info.video || "";
        if (Array.isArray(info.images)) found.push(...info.images);
        if (info.truncated) {
          logger.warn(`Factory: the ${kind} capture of ${url} stops at ${info.truncated[0]} CSS px of ${info.truncated[1]}: lower page sections are not material; capture the page's lower part on its own.`);
          skipped.push({ what: `${kind} capture of ${url} below ${info.truncated[0]} CSS px`, why: `the page runs to ${info.truncated[1]} CSS px` });
        }
        assets.push({ id: `${key}-${kind}`, kind, url: info.url || url, title, file, width: info.width, height: info.height });
      } catch (e) {
        // An error page or a bot wall is not the page, in any shot, and neither is its share image.
        if (e.code === "PAGE_REFUSED") {
          logger.warn(`Factory: skipping ${url} (${e.message}).`);
          skipped.push({ what: url, why: e.message });
          refused = true;
          break;
        }
        logger.warn(`Factory: ${kind} shot of ${url} failed (${e.message}).`);
        skipped.push({ what: `${kind} shot of ${url}`, why: e.message });
        // A stuck page can leave the browser wedged: start fresh for the next capture.
        if (browser.cdp) { await browser.cdp.close(); browser.cdp = null; }
      }
    }
    if (refused) continue;
    if (og) {
      try {
        const got = await pageImage(new URL(og, landed).toString(), path.join(dir, `${key}-image.jpg`), { id: `${key}-image`, landed, title, credit });
        if (got) assets.push(got);
      } catch (e) {
        skipped.push({ what: `share image of ${url}`, why: e.message });
        logger.info(`Factory: og:image of ${url} skipped (${e.message}).`);
      }
    }
    // (the page's own pictures at their native size: its screens and photos sharp, where a shot of the page holds them small)
    let n = 0;
    for (const p of pageImages(found, { base: landed, og, min })) {
      const file = path.join(dir, `${key}-img${n + 1}.jpg`);
      try {
        const got = await pageImage(p.url, file, { id: `${key}-img${n + 1}`, landed, title, credit: p.name });
        // (a srcset can claim a size its file lacks: the file's own long side decides)
        if (got && Math.max(got.width, got.height) >= min) { assets.push(got); n++; } else fs.rmSync(file, { force: true });
      } catch (e) {
        fs.rmSync(file, { force: true });
        skipped.push({ what: `picture ${p.url} of ${url}`, why: e.message });
        logger.info(`Factory: picture ${p.url} of ${url} skipped (${e.message}).`);
      }
    }
    if (video) {
      const file = path.join(dir, `${key}-video.mp4`);
      try {
        const src = new URL(video, landed).toString();
        // (a paid placement takes no unverified pixels: the embedded clip needs a licence the source states)
        let lic = null;
        if (require("./campaign").ad()) {
          lic = await require("./grab").licensedSource(src).catch(() => null);
          if (!lic) throw new Error(`no verifiable licence: ${src} is neither owner-owned nor openly licensed, so the ad leaves it out and keeps the page's own capture`);
        }
        const { seconds } = await downloadVideo(src, file);
        assets.push({ id: `${key}-video`, kind: "page-video", url: src, page: landed, title, file, ...cleanVideo(file), seconds: Number(seconds.toFixed(2)), credit: lic?.credit || hostOf(landed), ...(lic ? { licence: lic.licence } : {}) });
      } catch (e) {
        fs.rmSync(file, { force: true });
        skipped.push({ what: `embedded video of ${url}`, why: e.message });
        logger.info(`Factory: video on ${url} skipped (${e.message}).`);
      }
    }
  }
}

// The most videos, repos and other X posts one story's material takes.
const WEB_MAX = 2;

/**
 * What the web holds for a story beyond its pages, each source as config.js sources.web switches it: the videos it
 * links (only for a film that is no ad, lib/campaign.js ad; in an ad, a link to one is captured as its page, like any
 * other link), the GitHub repos it names and the X posts it links besides its own.
 */
function webTargets(article, open = !require("./campaign").ad()) {
  const on = config.sources.web;
  // (a link that ends a sentence leaves its full stop or comma behind)
  const urls = ([article.text, ...(article.links || [])].join("\n").match(/https?:\/\/[^\s<>()[\]"'`]+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, ""));
  const once = (list, key, what) => {
    const deduped = [...new Map(list.filter(Boolean).map((x) => [key(x), x])).values()];
    for (const x of deduped.slice(WEB_MAX)) omitted.push({ what: what(x), why: `past the ${WEB_MAX} the capture enriches` });
    return deduped.slice(0, WEB_MAX);
  };
  const omitted = [];
  const targets = {
    videos: open ? once(urls.map(web.youtubeOf), (v) => v.id, (v) => `video ${v.id}`) : [],
    repos: on.github ? once(urls.map(web.repoOf), (r) => web.repoUrl(r).toLowerCase(), (r) => `repository ${web.repoUrl(r)}`) : [],
    // (the market's matched X posts last: the foil a story argues against, shown as X shows it)
    posts: on.xPosts ? once(web.postsOf([...urls, ...require("./examples").marketPosts().map((m) => m.src)].join("\n")).filter((p) => p.id !== String(article.post?.id || "")), (p) => p.id, (p) => `X post ${p.url || p.id}`) : [],
  };
  return { ...targets, omitted };
}

/**
 * The web's material (webTargets) added to `assets`: each video's thumbnail, seconds and frames, each repo's page
 * (unless a capture of it was made already) and README pictures, each other post as X shows it. A source that gives nothing is logged and skipped; a stop or a plan
 * limit (fatal) is thrown.
 */
async function gatherWeb({ article, targets, dir, assets, browser, skipped = [] }) {
  const cdp = async () => {
    if (browser.cdp && browser.cdp.isDead()) { await browser.cdp.close(); browser.cdp = null; }
    return (browser.cdp ||= await launch());
  };
  const tried = async (what, fn) => { try { assets.push(...await fn()); } catch (e) { if (fatal(e)) throw e; skipped.push({ what, why: e.message }); logger.info(`Factory: ${what} gave no material (${e.message}).`); } };
  for (const [i, v] of targets.videos.entries()) await tried(`video ${v.id}`, () => web.youtubeMaterial(v, dir, `yt${i + 1}`));
  const shot = new Set(assets.filter((a) => ["desktop", "card", "mobile"].includes(a.kind)).map((a) => String(a.url).replace(/\/+$/, "").toLowerCase()));
  for (const [i, r] of targets.repos.entries()) {
    const capture = !shot.has(web.repoUrl(r).toLowerCase());
    await tried(web.repoUrl(r), async () => web.githubMaterial(r, dir, `gh${i + 1}`, { cdp: capture ? await cdp() : null, capture, skipped }));
  }
  for (const [i, p] of targets.posts.entries()) await tried(p.url, async () => web.xPostMaterial(p, dir, `xpost${i + 1}`, { cdp: await cdp() }));
}

/**
 * Captures the source post, its media and the article's links into <outDir>/assets/. Returns the
 * manifest (also written to assets.json, and reused while its files exist). Never throws but for a stop or a plan
 * limit (fatal), which writes no manifest: a piece without real material still gets made.
 */
// Words that say nothing about what a story is about, in a page's title or in the story's own.
const TOPIC_FILLER = new Set(["about", "actually", "after", "also", "best", "blog", "could", "daily", "even", "first", "from", "have", "here", "home", "into", "issue", "just", "last", "like", "made", "make", "more", "most", "news", "newsletter", "only", "over", "page", "people", "post", "posts", "really", "report", "said", "says", "should", "some", "study", "than", "that", "their", "them", "then", "there", "these", "they", "this", "those", "time", "today", "update", "updates", "used", "using", "week", "weekly", "what", "when", "which", "will", "with", "would", "year", "years", "your"]);

/**
 * A title word by its stem, so that a word and its endings meet and two words never do: a plural loses its "s"
 * ("phones" is "phone", "boxes" "box", "batteries" "battery"), then "-ing", "-ed" and "-er(s)" go, and a final "e"
 * goes only after two consonants, where no other word is left ("change", "changed" and "changing" are "chang"), never
 * after one ("plane" is not "plan", "rate" not "rat", "site" not "sit").
 */
function topicStem(word) {
  const w = word.replace(/ies$/, "y").replace(/(?<=(?:s|x|z|ch|sh))es$/, "").replace(/(?<!s)s$/, "").replace(/(?:ing|ers|er|ed)$/, "");
  return /[^aeiouy]{2}e$/.test(w) ? w.slice(0, -1) : w;
}

/**
 * The words of a title that name a subject: 4+ letters, not filler, stemmed (topicStem), and the short acronyms
 * written in capitals ("PDF", "SPFs", "DNA" are pdf, spf, dna), once the subject's common words (config.js
 * subject.commonWords: a phrase whole, a "*" stem with its endings) are taken out: nearly every title has one. (A
 * title all in capitals has no acronyms to tell: every short word would be one.)
 */
function topicWords(text) {
  const raw = subject.withoutCommon(text);
  const words = raw.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !TOPIC_FILLER.has(w))
    .map(topicStem)
    .filter((w) => w.length >= 3);
  const acronyms = /\p{Ll}/u.test(raw) ? raw.match(/(?<![\p{L}\p{N}])\p{Lu}{2,4}(?=s?(?![\p{L}\p{N}]))/gu) || [] : [];
  return new Set([...words, ...acronyms.map((a) => a.toLowerCase())]);
}

/** The host of an address without "www.", or "" when it is not one. */
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./i, ""); } catch { return ""; } };

// What a capture of the product's own interface shows: its words are its own, and its live figures only that moment's.
const APP_SHOWS = "the product's own interface: its words are its own, never this reel's claim; its live figures (a score, a run time, a count: parts marked live in its boxes file) are only that moment's, so frame its rows and controls and keep the figures out of frame";

async function gatherAssets(article, outDir, { maxPages = config.sources.assetPages, minImage = frameFloor() } = {}) {
  const dir = path.join(outDir, "assets");
  const manifestFile = path.join(dir, "assets.json");
  // (a manifest is the captures' when it holds one: the material scout's finds saved beside a run that captured nothing
  // are not; they stay, and the pages are captured again)
  const cached = readManifest(manifestFile);
  const fetched = (cached || []).filter((a) => /^scout-/.test(String(a.id)));
  if (cached && cached.some((a) => !fetched.includes(a))) return cached;
  const targets = webTargets(article);
  // (a linked video taken whole by gatherWeb: its watch page is no capture; one left out still is)
  const takenVideos = new Set(targets.videos.map((v) => v.id));
  const pageLinks = (article.links || []).filter((u) => { const y = web.youtubeOf(u); return !(y && takenVideos.has(y.id)); });
  // (one page under two spellings, "https://a.com" and "https://a.com/", is captured once; two states of one
  // path, "?tab=overview" and "?tab=pricing", are two pages: research.js pageKey keeps the query)
  const { pageKey } = require("./research");
  // (a linked video left out of the download is still a page worth capturing: only taken videos skip page capture,
  // and anything past the cap is named so the owner or director can choose the sources)
  try {
    const all = [...new Set((article.links || []).map((u) => web.youtubeOf(u)).filter(Boolean).map((v) => v.id))];
    const omitted = all.filter((id) => !takenVideos.has(id));
    if (omitted.length) logger.warn(`Factory: ${omitted.length} linked video(s) past the ${takenVideos.size} the capture downloads (${omitted.join(", ")}): only the first are material; pass fewer links or choose the sources.`);
  } catch { /* the capture goes on with what it takes */ }
  const listed = maxPages > 0 ? pageLinks : [];
  const kept = [], collapsed = [];
  for (const u of listed) { const k = pageKey(u); if (kept.some((v) => pageKey(v) === k)) collapsed.push(u); else kept.push(u); }
  const skipped = [];
  // (a repo or post past the enrichment cap still gets its ordinary page capture; the missing enrichment is named)
  for (const o of targets.omitted || []) { logger.warn(`Factory: ${o.what} is ${o.why} (its page is still captured, without its README images or post embed): pass fewer links or choose the sources.`); skipped.push(o); }
  // (a link that captures as an already-listed page is said out loud, so no requested state silently vanishes)
  if (collapsed.length) { logger.warn(`Factory: ${collapsed.length} link(s) capture as an already-listed page (${collapsed.slice(0, 3).join(", ")}${collapsed.length > 3 ? ", ..." : ""}): only the first of each is material; pass fewer links or choose the sources.`); for (const u of collapsed) skipped.push({ what: u, why: "captures as an already-listed page" }); }
  const links = kept.slice(0, maxPages);
  if (kept.length > links.length) { logger.warn(`Factory: ${kept.length - links.length} link(s) past the ${maxPages} the capture visits (${kept.slice(links.length, links.length + 3).join(", ")}${kept.length - links.length > 3 ? ", ..." : ""}): only the first are material; pass fewer links or choose the sources.`); for (const u of kept.slice(links.length)) skipped.push({ what: u, why: `past the ${maxPages} pages the capture visits` }); }
  const webbed = targets.videos.length || targets.repos.length || targets.posts.length;
  const post = article.post && /^\d{5,25}$/.test(String(article.post.id)) ? article.post : null;
  const media = Array.isArray(article.media) ? article.media.slice(0, 4) : [];
  const assets = [];
  if (!links.length && !post && !media.length && !webbed) return fetched;
  fs.mkdirSync(dir, { recursive: true });
  const browser = { cdp: null };
  try {
    await gatherPost({ post, media, dir, assets, browser });
    await gatherPages({ links, dir, assets, browser, skipped, min: minImage });
    if (webbed) await gatherWeb({ article, targets, dir, assets, browser, skipped });
  } catch (e) {
    if (fatal(e)) throw e;
    logger.warn(`Factory: screenshots for ${article.slug} stopped (${e.message}).`);
  } finally {
    if (browser.cdp) await browser.cdp.close();
  }
  // A run that captured nothing tries again next time.
  if (assets.length) fs.writeFileSync(manifestFile, JSON.stringify([...assets, ...fetched], null, 2));
  logger.info(`Factory: ${assets.length} real assets for ${article.slug} from ${links.length} page(s)${post ? " and the source post" : ""}.`);
  // (skips ride on the return for the capture report: the array stays the manifest)
  const out = [...assets, ...fetched];
  out.skipped = skipped;
  return out;
}

module.exports = { gatherAssets, pageKey, topicWords, shootOne, agencyOf, webTargets, pageImages, APP_SHOWS };
