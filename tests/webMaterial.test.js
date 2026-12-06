require("./_env"); // isolated even when run on its own
// The web's material beyond a story's pages (lib/webMaterial.js) and how a story gathers it (assets.js gatherWeb): a
// GitHub repo's page and README pictures, an X post as X shows it, a video the story links, each with its credit, and
// each source's fail-soft path, for a film that is an ad and one that is not. Chrome, yt-dlp and the network
// are stubbed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { tmp, hasFfmpeg, hasFfprobe, makeVideo, withSettings } = require("./_fixtures");
// (a film that is an ad, as New reel's toggle starts it: lib/campaign.js ad)
const asAd = async (fn) => { process.env.FACTORY_CAMPAIGN = JSON.stringify({ ad: true }); try { return await fn(); } finally { delete process.env.FACTORY_CAMPAIGN; } };
const web = require("../lib/webMaterial");
const media = require("../lib/mediaDownload");
const browser = require("../lib/captureBrowser");
const xpost = require("../lib/xpost");
const { logger } = require("../lib/util/log");

const tools = hasFfmpeg && hasFfprobe;
// (no name is looked up for real: a capture's egress check, captureProxy.assertCapturable, is answered with a public
// address, so a test passes offline and where a name resolves privately)
require("dns").promises.lookup = async (host, o = {}) => (o.all ? [{ address: "93.184.216.34", family: 4 }] : { address: "93.184.216.34", family: 4 });
/** A JPEG of `w` x `h` (ffmpeg's colour source). */
const picture = (file, w = 640, h = 360) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=gray:s=${w}x${h}`, "-frames:v", "1", file], { windowsHide: true });
  assert.equal(r.status, 0);
  return file;
};

/** Runs fn with the named members of `obj` replaced; the log's info lines are returned with fn's result. */
async function stubbing(obj, stubs, fn) {
  const saved = Object.fromEntries(Object.keys(stubs).map((k) => [k, obj[k]]));
  const said = [];
  const info = logger.info;
  Object.assign(obj, stubs);
  logger.info = (m) => said.push(String(m));
  try { return { out: await fn(), said }; } finally { Object.assign(obj, saved); logger.info = info; }
}

test("web: addresses read as a repo and posts; anything else is none", () => {
  assert.deepEqual(web.repoOf("https://github.com/rough-stuff/rough/blob/main/README.md"), { owner: "rough-stuff", repo: "rough" });
  assert.equal(web.repoOf("https://github.com/topics/ai"), null);
  assert.deepEqual(web.postsOf("https://twitter.com/a/status/12345 then https://x.com/b/status/67890 and https://x.com/a/status/12345").map((p) => p.url), ["https://x.com/a/status/12345", "https://x.com/b/status/67890"]);
  const pics = web.readmeImages('![demo](docs/demo.png) ![ci](https://img.shields.io/badge/x.svg) <img src="https://example.org/shot.jpg" width=400> ![logo](logo.svg)', "https://raw.githubusercontent.com/o/r/HEAD/README.md");
  assert.deepEqual(pics, ["https://raw.githubusercontent.com/o/r/HEAD/docs/demo.png", "https://example.org/shot.jpg"], "badges and SVGs left out, a relative path read from the README's own address");
});

test("github: the repo's page as a card capture and its README's pictures; for an ad, only its own pictures under an open licence (badges, small icons and other hosts' pictures left out); nothing at all throws", { skip: !tools && "needs ffmpeg" }, async () => {
  const dir = tmp("gh");
  const md = "# Rough\n![ci](https://img.shields.io/x.svg)\n![other](https://example.org/hosted.png)\n![icon](icon.png)\n![shot](docs/shot.png)\n";
  const readme = { content: Buffer.from(md).toString("base64"), download_url: "https://raw.githubusercontent.com/o/r/main/README.md" };
  const urls = [];
  const capture = async (cdp, url, kind, file) => { urls.push(`${kind} ${url}`); fs.writeFileSync(file, "jpg"); fs.writeFileSync(browser.boxesFile(file), "[]"); return { title: "o/r: a repo", url, width: 1800, height: 1240 }; };
  const run = (spdx, into, open = false) => stubbing(browser, { capture }, () => stubbing(web.io, { getJson: async (url) => { urls.push(url); return /\/readme$/.test(url) ? readme : { license: spdx && { spdx_id: spdx } }; } }, () => stubbing(media, {
    downloadImage: async (src, file) => { urls.push(`image ${src}`); picture(file, ...(/icon/.test(src) ? [64, 64] : [900, 500])); },
  }, () => web.githubMaterial({ owner: "o", repo: "r" }, into, "gh1", { cdp: {}, open }))));
  const got = (await run("MIT", dir)).out.out.out;
  assert.deepEqual(got.map((a) => [a.id, a.kind]), [["gh1-card", "card"]], "an ad keeps the repo's page capture alone: the repo's licence never covers its README pictures");
  assert.deepEqual(urls.slice(0, 2), ["https://api.github.com/repos/o/r/readme", "card https://github.com/o/r"]);
  assert.ok(!urls.some((u) => u.startsWith("image ")), "no README picture downloaded");
  // a repo under no licence, or one that does not let a posted reel carry its files (ShareAlike would bind the reel's own licence): its page alone, no picture downloaded
  for (const spdx of [null, "GPL-3.0", "NOASSERTION", "CC-BY-SA-4.0"]) {
    urls.length = 0;
    const only = (await run(spdx, tmp("gh-closed"))).out.out.out;
    assert.deepEqual(only.map((a) => a.kind), ["card"], String(spdx));
    assert.ok(!urls.some((u) => u.startsWith("image ")), String(spdx));
  }
  // no ad (the default): every README picture but badges and icons, any host, under any licence, credited to the repo; no licence asked
  urls.length = 0;
  const open = (await run("GPL-3.0", tmp("gh-open"), true)).out.out.out;
  assert.deepEqual(open.map((a) => [a.kind, a.url, a.credit]), [["card", "https://github.com/o/r", "o/r (GitHub)"], ["readme-image", "https://example.org/hosted.png", "o/r (GitHub)"], ["readme-image", "https://raw.githubusercontent.com/o/r/main/docs/shot.png", "o/r (GitHub)"]]);
  assert.ok(!urls.includes("https://api.github.com/repos/o/r"), "no licence looked up");
  // a capture that fails keeps the README's pictures; with neither, the repo gave nothing
  const failed = async () => { throw new Error("HTTP 429"); };
  await stubbing(browser, { capture: failed }, () => stubbing(web.io, { getJson: async () => ({ content: Buffer.from("# Rough\n").toString("base64") }) }, () => assert.rejects(web.githubMaterial({ owner: "o", repo: "r" }, tmp("gh-none"), "gh1", { cdp: {} }), /nothing came from https:\/\/github\.com\/o\/r/)));
});

test("web: a JSON request that fails carries the HTTP status of its answer (GitHub's 404 for a repo with no README), at once; one that passes (no answer, a 5xx, a 429) is asked again, twice at most", async () => {
  const pageFetch = require("../lib/util/pageFetch");
  let asks = 0;
  const answering = (statuses) => { asks = 0; return { RETRY_MS: [0, 0], secureFetch: async () => ({ status: statuses[asks - 1] }), getRaw: async (url, o) => { asks += 1; await o.fetchImpl(url, {}); return statuses[asks - 1] === 200 ? { text: '{"ok":true}' } : null; } }; };
  await stubbing(pageFetch, answering([404, 200]), () => assert.rejects(web.io.getJson("https://api.github.com/repos/o/r/readme"), (e) => e.status === 404 && /HTTP 404/.test(e.message)));
  assert.equal(asks, 1, "a 404 is final");
  await stubbing(pageFetch, answering([503, 429, 200]), async () => assert.deepEqual(await web.io.getJson("https://commons.wikimedia.org/w/api.php"), { ok: true }));
  assert.equal(asks, 3, "a 5xx and a rate limit are asked again");
  await stubbing(pageFetch, { RETRY_MS: [0, 0], getRaw: async () => { asks += 1; return null; } }, () => { asks = 0; return assert.rejects(web.io.getJson("https://api.github.com/x"), (e) => e.status === 0); });
  assert.equal(asks, 3, "no answer at all (a dropped tunnel, a time-out) is asked again, then given up");
  // (an answer that is no JSON (a bot wall's page) is a failed source too, never a bare SyntaxError: the media gate retries on `status`)
  await stubbing(pageFetch, { RETRY_MS: [0, 0], getRaw: async () => ({ text: "<html>blocked</html>" }) }, () => assert.rejects(web.io.getJson("https://commons.wikimedia.org/w/api.php"), (e) => typeof e.status === "number"));
});

test("github: a repo whose README is missing or empty (an empty repository) gives nothing, its page never captured", async () => {
  const captured = [];
  const capture = async (cdp, url) => { captured.push(url); return {}; };
  const empty = async () => ({ content: Buffer.from("  \n").toString("base64") });
  const missing = async () => { throw Object.assign(new Error("https://api.github.com/repos/o/r/readme did not answer (HTTP 404)"), { status: 404 }); };
  await stubbing(browser, { capture }, () => stubbing(web.io, { getJson: empty }, () => assert.rejects(web.githubMaterial({ owner: "o", repo: "r" }, tmp("gh-empty"), "gh1", { cdp: {} }), /https:\/\/github\.com\/o\/r has an empty README/)));
  await stubbing(browser, { capture }, () => stubbing(web.io, { getJson: missing }, () => assert.rejects(web.githubMaterial({ owner: "o", repo: "r" }, tmp("gh-missing"), "gh1", { cdp: {} }), /has no README/)));
  assert.deepEqual(captured, []);
  // a rate limit or no answer is not an empty repo: the page is still captured
  for (const getJson of [async () => ({ message: "API rate limit exceeded" }), async () => { throw new Error("did not answer"); }]) {
    const got = (await stubbing(browser, { capture }, () => stubbing(web.io, { getJson }, () => web.githubMaterial({ owner: "o", repo: "r" }, tmp("gh-limit"), "gh1", { cdp: {} })))).out.out;
    assert.equal(got[0].kind, "card");
  }
  assert.equal(captured.length, 2);
});

test("x: the post on its page; behind a login wall its public embed; failing both, its first photo, or for an ad no material", async () => {
  const post = { url: "https://x.com/a/status/12345", user: "a", id: "12345" };
  const tries = [];
  const wall = async (cdp, p, file, { page = "" } = {}) => {
    tries.push(page ? "page" : "embed");
    if (page) throw new Error("the post did not render (deleted or protected?)");
    fs.writeFileSync(file, "png");
    return { width: 1650, height: 900 };
  };
  const { out, said } = await stubbing(xpost, { capturePost: wall }, () => web.xPostMaterial(post, tmp("x"), "xpost1", { cdp: {}, open: false }));
  assert.deepEqual(tries, ["page", "embed"]);
  assert.deepEqual([out[0].kind, out[0].title, out[0].credit], ["linked-post", "@a on X (its public embed)", "x.com/a"]);
  assert.ok(said.some((m) => /did not show on x\.com/.test(m)), "the wall is logged");
  const down = async () => { throw new Error("no render"); };
  const asked = [];
  await stubbing(xpost, { capturePost: down, postMedia: async () => { asked.push("photos"); return { photos: ["https://pbs.twimg.com/media/p.jpg?name=large"], videos: [] }; } }, () => stubbing(media, {
    downloadImage: async (src) => { asked.push(src); },
  }, () => assert.rejects(web.xPostMaterial(post, tmp("x-none"), "xpost1", { cdp: {}, open: false }), /showed nowhere \(no render\)/)));
  assert.deepEqual(asked, [], "off: no photo of another post is looked up or downloaded");
  if (!tools) return;
  const photo = await stubbing(xpost, { capturePost: down, postMedia: async () => ({ photos: ["https://pbs.twimg.com/media/p.jpg?name=large"], videos: [] }) }, () => stubbing(media, {
    downloadImage: async (src, file) => { picture(file, 1200, 800); },
  }, () => web.xPostMaterial(post, tmp("x-photo"), "xpost1", { cdp: {}, open: true })));
  assert.deepEqual(photo.out.out.map((a) => [a.kind, a.url, a.page, a.credit]), [["photo", "https://pbs.twimg.com/media/p.jpg?name=large", post.url, "x.com/a"]], "on: its first photo, credited to its account");
});

test("a story's material for an ad: a video link captured as its page (never its video), its repo and the other post it links, each credited; a source that fails is skipped", async () => asAd(async () => {
  const saved = { launch: browser.launch, capture: browser.capture };
  const posts = { capturePost: xpost.capturePost, postMedia: xpost.postMedia };
  const assetsPath = require.resolve("../lib/assets");
  const shot = [];
  const stubs = { githubMaterial: web.githubMaterial, xPostMaterial: web.xPostMaterial };
  const made = [];
  try {
    browser.launch = async () => ({ isDead: () => false, close: async () => {} });
    browser.capture = async (cdp, url, kind, file) => { shot.push(`${kind} ${url}`); fs.writeFileSync(file, "jpg"); return { title: "Page", url, width: 2160, height: 1350 }; };
    web.githubMaterial = async (r, dir, prefix, opts) => { made.push(`repo ${r.owner}/${r.repo} capture:${opts.capture}`); return [{ id: `${prefix}-image1`, kind: "readme-image", url: "u", page: "p", file: path.join(dir, "g.jpg"), width: 900, height: 500, credit: `${r.owner}/${r.repo} (GitHub)` }]; };
    web.xPostMaterial = async (p) => { made.push(`post ${p.id}`); throw new Error("the post did not render"); };
    // (assets.js takes the post's capture when it loads: these are in place before it loads again)
    xpost.capturePost = async (cdp, p, file) => { fs.writeFileSync(file, "png"); return { width: 1650, height: 900 }; };
    xpost.postMedia = async () => ({ photos: [], videos: [] });
    delete require.cache[assetsPath];
    const { gatherAssets, webTargets } = require("../lib/assets");
    // (a link that ends a sentence is read without its full stop or comma; a video link is no target of its own)
    const ends = webTargets({ text: "See https://youtu.be/dQw4w9WgXcQ. The code: https://github.com/o/r, and more." });
    assert.deepEqual(ends, { videos: [], repos: [{ owner: "o", repo: "r" }], posts: [], omitted: [] });
    const article = {
      slug: "s", post: { id: "11111", user: "me", url: "https://x.com/me/status/11111" },
      text: "Watch https://youtu.be/dQw4w9WgXcQ and the repo https://github.com/o/r/tree/main, said in https://x.com/b/status/22222 (and our own https://x.com/me/status/11111).",
      links: ["https://youtu.be/dQw4w9WgXcQ", "https://93.184.216.34/a"], brief: { anchor: "the demo video" },
    };
    const got = await gatherAssets(article, tmp("story-web"), { maxPages: 3 });
    assert.deepEqual(shot.map((s) => s.split(" ")[1]), [...Array(3).fill("https://youtu.be/dQw4w9WgXcQ"), ...Array(3).fill("https://93.184.216.34/a")], "the video's page is captured as a page, like any link");
    assert.deepEqual(made, ["repo o/r capture:true", "post 22222"], "the story's own post is not fetched again");
    const { pageKey } = require("../lib/assets"), keyed = (u) => ["desktop", "card", "mobile"].map((k) => `${pageKey(u)}-${k}`);
    assert.deepEqual(got.map((a) => a.id), ["post", ...keyed("https://youtu.be/dQw4w9WgXcQ"), ...keyed("https://93.184.216.34/a"), "gh1-image1"]);
    // with the sources off, none of it is fetched
    made.length = 0;
    await withSettings({ "sources.web": { github: false, xPosts: false } }, () => gatherAssets({ ...article, post: null }, tmp("story-web-off"), { maxPages: 0 }));
    assert.deepEqual(made, []);
  } finally {
    Object.assign(browser, saved);
    Object.assign(web, stubs);
    Object.assign(xpost, posts);
    delete require.cache[assetsPath];
  }
}));

test("a story's material for a film that is no ad: the video it links is taken (its thumbnail, a few seconds through yt-dlp and frames from them), credited to its title and channel, and its page is not captured", { skip: !tools && "needs ffmpeg" }, async () => {
  const ytdlp = require("../lib/util/ytdlp");
  const saved = { launch: browser.launch, capture: browser.capture, run: ytdlp.io.run, img: media.downloadImage };
  const assetsPath = require.resolve("../lib/assets");
  const shot = [], asked = [];
  try {
    browser.launch = async () => ({ isDead: () => false, close: async () => {} });
    browser.capture = async (cdp, url, kind, file) => { shot.push(url); fs.writeFileSync(file, "jpg"); return { title: "Page", url, width: 2160, height: 1350 }; };
    media.downloadImage = async (src, file) => { picture(file, 1280, 720); };
    ytdlp.forget();
    ytdlp.io.run = async (args) => {
      asked.push(args);
      if (args.includes("--version")) return { status: 0, out: "2026.10.01" };
      if (args.includes("--print-to-file")) { fs.writeFileSync(args[args.indexOf("--print-to-file") + 2], JSON.stringify({ id: "dQw4w9WgXcQ", title: "The demo", channel: "Maker", duration: 100 })); return { status: 0, out: "" }; }
      const out = args[args.indexOf("-o") + 1].replace("%(ext)s", "mp4");
      makeVideo(out, { seconds: 6 });
      return { status: 0, out: "" };
    };
    delete require.cache[assetsPath];
    const { gatherAssets, webTargets } = require("../lib/assets");
    assert.deepEqual(webTargets({ text: "See https://youtu.be/dQw4w9WgXcQ?t=42." }).videos, [{ id: "dQw4w9WgXcQ", start: 42 }]);
    const article = { slug: "s", post: null, text: "Watch https://youtu.be/dQw4w9WgXcQ?t=42", links: ["https://youtu.be/dQw4w9WgXcQ?t=42"] };
    const got = await gatherAssets(article, tmp("story-video"), { maxPages: 2 });
    assert.deepEqual(got.map((a) => a.kind), ["video-thumb", "video-clip", "video-frame", "video-frame", "video-frame"]);
    assert.deepEqual(shot, [], "the watch page is no capture");
    const clip = got.find((a) => a.kind === "video-clip");
    assert.deepEqual([clip.from, clip.credit], [42, '"The demo" by Maker (youtube.com)']);
    const section = asked.find((a) => a.includes("--download-sections"));
    assert.equal(section[section.indexOf("--download-sections") + 1], "*42-48", "only those seconds are downloaded");
  } finally {
    [browser.launch, browser.capture, ytdlp.io.run, media.downloadImage] = [saved.launch, saved.capture, saved.run, saved.img];
    ytdlp.forget();
    delete require.cache[assetsPath];
  }
});

test("a plan limit or a stop while the web's material is fetched ends the gather, its manifest unwritten, so the retry fetches it", async () => {
  const saved = { launch: browser.launch };
  const stubs = { githubMaterial: web.githubMaterial };
  const assetsPath = require.resolve("../lib/assets");
  const tried = [];
  let limit = true;
  const made = (dir, id, kind) => { fs.writeFileSync(path.join(dir, `${id}.jpg`), "jpg"); return { id, kind, url: "u", page: "p", file: path.join(dir, `${id}.jpg`), width: 1280, height: 720, credit: "c" }; };
  try {
    browser.launch = async () => ({ isDead: () => false, close: async () => {} });
    web.githubMaterial = async (r, dir, prefix) => {
      tried.push(r.repo);
      if (limit) throw Object.assign(new Error("usage limit reached"), { code: "PLAN_LIMIT" });
      return [made(dir, `${prefix}-image1`, "readme-image")];
    };
    delete require.cache[assetsPath];
    const { gatherAssets } = require("../lib/assets");
    const job = tmp("story-limit");
    const article = { slug: "s", text: "https://github.com/o/r", links: [], brief: { anchor: "the demo" } };
    await assert.rejects(gatherAssets(article, job, { maxPages: 0 }), (e) => e.code === "PLAN_LIMIT");
    assert.ok(!fs.existsSync(path.join(job, "assets", "assets.json")), "nothing cached as the story's material");
    limit = false;
    assert.deepEqual((await gatherAssets(article, job, { maxPages: 0 })).map((a) => a.id), ["gh1-image1"]);
    assert.deepEqual(tried, ["r", "r"], "the retry fetches the repo");
  } finally {
    Object.assign(browser, saved);
    Object.assign(web, stubs);
    delete require.cache[assetsPath];
  }
});

// A long video's Most Replayed (lib/replayed.js): YouTube's heatmap of 100 buckets, values relative to its own top.
const bucket = (n, len, value) => ({ start_time: (n * len) / 100, end_time: ((n + 1) * len) / 100, value });
const HEAT = (len, top) => Array.from({ length: 100 }, (_, n) => bucket(n, len, top[n] ?? 0.2));
// (automatic captions roll: each cue repeats the line before it, with word-timing tags)
const VTT = `WEBVTT
Kind: captions
Language: en

00:04:15.000 --> 00:04:18.000 align:start position:0%
we<00:04:15.500><c> believe</c><00:04:16.000><c> in</c>

00:04:18.000 --> 00:04:18.010 align:start position:0%
we believe in

00:04:18.010 --> 00:04:21.000 align:start position:0%
we believe in
challenging<00:04:19.000><c> the</c><00:04:19.500><c> status</c><00:04:20.000><c> quo</c>

00:09:00.000 --> 00:09:03.000
people don&#39;t buy what you do
`;

test("Most Replayed: the top 3 moments of a heatmap, its first and last 5% skipped, neighbours merged, heat relative to its own top; none for a video with no heatmap", () => {
  const { peaksOf, cuesOf, saidIn } = require("../lib/replayed");
  const len = 1000;
  // (the hottest bucket is the end card and a second hot one the intro: both skewed edges; 25-26 a plateau, one moment)
  const heat = HEAT(len, { 0: 0.9, 99: 1, 25: 0.95, 26: 0.9, 27: 0.4, 54: 0.8, 70: 0.6, 71: 0.3 });
  assert.deepEqual(peaksOf(heat, len), [{ from: 250, to: 270, heat: 0.95 }, { from: 540, to: 550, heat: 0.8 }, { from: 700, to: 710, heat: 0.6 }]);
  assert.deepEqual(peaksOf(HEAT(len, {}), len), [], "a flat heatmap has no moment");
  assert.deepEqual([peaksOf(null, len), peaksOf([], len), peaksOf([{ start_time: "x" }], len)], [[], [], []], "a heatmap the site does not show is no peak, never a guess");
  assert.equal(peaksOf(heat, 0)[0].from, 250, "an unknown length is read off the buckets");
  const cues = cuesOf(VTT);
  assert.deepEqual(cues.map((c) => c.text), ["we believe in", "challenging the status quo", "people don't buy what you do"], "rolling lines and tags left out, each line once");
  assert.equal(saidIn(cues, 250, 270), "we believe in challenging the status quo");
  assert.equal(saidIn([], 250, 270), "", "no captions: no words");
  assert.deepEqual([saidIn(cues, 256, 257), saidIn(cues, 543.5, 550)], ["we believe in", ""], "a cue counts while it is on screen in the window, never by a lookback");
});

test("videoInfo reads a video's views and heatmap into a file (its JSON outgrows the run's output tail); research <youtube url> writes its Most Replayed with the words said there", async () => {
  const ytdlp = require("../lib/util/ytdlp");
  const saved = ytdlp.io.run;
  const langs = [], len = 1115, info = { title: "A talk", channel: "Talks", duration: len, view_count: 22928339, language: "en", heatmap: HEAT(len, { 22: 1, 23: 0.95, 50: 0.7 }) };
  try {
    ytdlp.forget();
    ytdlp.io.run = async (args) => {
      if (args.includes("--version")) return { status: 0, out: "2026.10.01" };
      if (args.includes("--print-to-file")) { fs.writeFileSync(args[args.indexOf("--print-to-file") + 2], JSON.stringify(info)); return { status: 0, out: "x".repeat(4000) }; }
      if (args.includes("--write-auto-subs")) {
        const base = args[args.indexOf("-o") + 1].replace(".%(ext)s", "");
        langs.push(args[args.indexOf("--sub-langs") + 1]);
        // (a translation beside the spoken track: the spoken one is read)
        fs.writeFileSync(`${base}.en.vtt`, info.language ? VTT : VTT.replace(/believe in/g, "translated"));
        if (!info.language) fs.writeFileSync(`${base}.de-orig.vtt`, VTT);
        return { status: 0, out: "" };
      }
      return { status: 1, out: "" };
    };
    const v = await web.videoInfo("https://www.youtube.com/watch?v=qp0HIF3SfI4");
    assert.deepEqual([v.title, v.views, v.seconds, v.heatmap.length], ["A talk", 22928339, len, 100]);
    const page = await require("../lib/replayed").videoPage("https://www.youtube.com/watch?v=qp0HIF3SfI4");
    assert.match(page, /^# A talk\n\nhttps:\/\/www\.youtube\.com\/watch\?v=qp0HIF3SfI4 \(Talks, 22,928,339 views, 18:35\)/);
    assert.match(page, /- 4:05-4:28, heat 1 of its own top: "we believe in challenging the status quo"\n- 9:18-9:29, heat 0\.7 of its own top \(nothing said there\)\n$/);
    assert.equal(langs.at(-1), "en.*,en.*");
    assert.match(page, /never material and never its words/);
    assert.doesNotMatch(page, /Its lines, timed/, "a long video gives its peaks, not its whole transcript");
    info.heatmap = HEAT(len, { 0: 1, 99: 1 });
    assert.match(await require("../lib/replayed").videoPage("https://www.youtube.com/watch?v=qp0HIF3SfI4"), /No clear peak/, "a heatmap high only at its edges, or flat, has no clear peak");
    Object.assign(info, { language: "", heatmap: HEAT(len, { 22: 1 }) });
    assert.match(await require("../lib/replayed").videoPage("https://www.youtube.com/watch?v=qp0HIF3SfI4"), /heat 1 of its own top: "we believe in/, "no language named: the spoken track, never the translation");
    assert.equal(langs.at(-1), ".*-orig,en.*");
    info.heatmap = null;
    assert.match(await require("../lib/replayed").videoPage("https://www.youtube.com/watch?v=qp0HIF3SfI4"), /None: the site shows no heatmap/);
    Object.assign(info, { duration: 40, heatmap: null });
    assert.match(await require("../lib/replayed").videoPage("https://www.youtube.com/shorts/qp0HIF3SfI4"), /## Its lines, timed: map its beats\n\[4:15\] we believe in\n\[4:18\] challenging the status quo/, "a short gives its timed lines to map its beats");
    ytdlp.io.run = async (args) => (args.includes("--version") ? { status: 0, out: "1" } : { status: 1, out: "" });
    assert.deepEqual(await web.videoInfo("https://www.youtube.com/watch?v=qp0HIF3SfI4"), { title: "", channel: "", seconds: 0, views: 0, language: "", heatmap: null }, "unread: empty fields");
  } finally {
    ytdlp.io.run = saved;
    ytdlp.forget();
  }
});
