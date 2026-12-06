// The media gate (lib/grab.js), the agents' one way to take a file off the web: its arguments, where it may write, what
// each kind of answer becomes (an animated GIF a clip with its contact sheet, a PNG kept with its transparency, a 3D
// model kept as it came, a script never), the licence check (a file only from a licensed source), and the ledger the
// credits read. Files are made here; nothing is downloaded.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ffmpeg } = require("../lib/util/media");
const grab = require("../lib/grab");

const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `grab-${n}-`));

test("grab: its options, with --seconds and --page held to their ranges", () => {
  const o = grab.optionsOf(["https://a.example/v", "footage/x", "--at", "12.5", "--seconds", "6", "--quote", "  the   exact words "]);
  assert.deepEqual([o.url, o.out, o.at, o.seconds, o.page, o.quote, o.pageAsked], ["https://a.example/v", "footage/x", 12.5, 6, "card", "the exact words", false]);
  assert.equal(grab.optionsOf(["u", "o"]).at, null);
  assert.equal(grab.optionsOf(["u", "o", "--page", "mobile"]).pageAsked, true);
  assert.deepEqual([grab.optionsOf(["u", "o", "--light"]).light, grab.optionsOf(["u", "o", "--light"]).pageAsked, grab.optionsOf(["u", "o"]).light], [true, true, false], "--light: a capture in the page's light scheme");
  assert.throws(() => grab.optionsOf(["u", "o", "--seconds", String(grab.MAX_SECONDS + 1)]), /--seconds/);
  assert.throws(() => grab.optionsOf(["u", "o", "--at", "-1"]), /--at/);
  assert.throws(() => grab.optionsOf(["u", "o", "--page", "tablet"]), /--page/);
  assert.deepEqual(["https://clip.cafe/x/y/", "https://www.getyarn.io/yarn-clip/z"].map((u) => grab.optionsOf([u, "o", "--seconds", "10"]).seconds), [grab.FILM_SECONDS, grab.FILM_SECONDS], "a film-clip site's clip stays under 3 s");
  assert.equal(grab.optionsOf(["https://notclip.cafe.example/v", "o", "--seconds", "10"]).seconds, 10, "every other source keeps its own seconds");
});

test("grab: <out> is a plain name inside the workspace; its extension is the media's own", () => {
  const ws = tmp("ws");
  assert.equal(grab.checkOut(path.join(ws, "public/media/feed.png"), ws), path.join(ws, "public", "media", "feed"));
  assert.ok(fs.existsSync(path.join(ws, "public", "media")), "its folder is made");
  for (const bad of [path.join(ws, "..", "out"), path.join(os.tmpdir(), "elsewhere"), "\\\\server\\share\\x", path.join(ws, "x.jpg:stream"), path.join(ws, "a b")]) {
    assert.throws(() => grab.checkOut(bad, ws), /<out>/, bad);
  }
});

test("grab: an animated GIF becomes a clip with its numbered contact sheet; a PNG keeps its transparency; a 3D model is kept as it came; a script never", () => {
  const ws = tmp("keep");
  const gif = path.join(ws, "src.gif");
  ffmpeg(["-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=2", gif]);
  const clip = grab.keep(gif, "image/gif", fs.readFileSync(gif).subarray(0, 12), "https://a.example/x.gif", path.join(ws, "loop"), { at: null, seconds: 8 });
  assert.equal(clip.kind, "video-clip");
  assert.ok(clip.file.endsWith("loop.mp4") && fs.existsSync(clip.sheet), "the clip and its sheet");
  assert.ok(clip.seconds > 1.5 && clip.frames.length > 1 && clip.frames[0].second < clip.frames[1].second, "each sheet frame's second");
  const png = path.join(ws, "src.png");
  ffmpeg(["-f", "lavfi", "-i", "color=c=red@0.5:size=64x48,format=rgba", "-frames:v", "1", png]);
  const img = grab.keep(png, "image/png", fs.readFileSync(png).subarray(0, 12), "https://a.example/x.png", path.join(ws, "logo"), {});
  assert.deepEqual([img.kind, path.basename(img.file), img.width, img.height], ["image", "logo.png", 64, 48]);
  const glb = path.join(ws, "src.bin");
  fs.writeFileSync(glb, Buffer.from("glTF\u0002\u0000\u0000\u0000"));
  const model = grab.keep(glb, "model/gltf-binary", fs.readFileSync(glb), "https://a.example/m/Box.glb", path.join(ws, "box"), {});
  assert.deepEqual([model.kind, path.basename(model.file), model.type], ["file", "box.glb", "model/gltf-binary"]);
  assert.throws(() => grab.keep(glb, "text/javascript", Buffer.alloc(4), "https://a.example/a.js", path.join(ws, "a"), {}), /never kept/);
  for (const [url, out] of [["https://a.example/x.mts", "a"], ["https://a.example/run.hta", "a"], ["https://a.example/go.tool", "a"]]) {
    assert.throws(() => grab.keep(glb, "application/octet-stream", Buffer.alloc(4), url, path.join(ws, out), {}), /never kept/, url);
  }
  // (a name bun, vite or npm reads as config would run what it names on the agent's next render)
  for (const [url, out] of [["https://a.example/c.toml", "bunfig"], ["https://a.example/p.json", "package"], ["https://a.example/t.json", "tsconfig"], ["https://a.example/v.json", "vite.config"]]) {
    assert.throws(() => grab.keep(glb, "application/octet-stream", Buffer.alloc(4), url, path.join(ws, out), {}), /runner's config/, out);
    assert.ok(!fs.existsSync(path.join(ws, `${out}${path.extname(url)}`)), `${out} is never written`);
  }
  assert.equal(grab.keep(glb, "application/json", Buffer.alloc(4), "https://a.example/d.json", path.join(ws, "data"), {}).kind, "file", "any other JSON is kept");
});

test("grab: an SVG (a brand's logo) is drawn at 300 dpi as a transparent PNG, sharp on a 1080-wide frame", async () => {
  const ws = tmp("svg");
  const svg = path.join(ws, "src.svg");
  fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path fill="#fff" d="M5 5h30v10H5z"/></svg>');
  const got = await grab.svgPng(svg, path.join(ws, "mark"));
  const meta = await require("sharp")(got.file).metadata();
  assert.deepEqual([got.kind, path.basename(got.file), got.width, got.height, meta.hasAlpha], ["image", "mark.png", 167, 83, true]);
});

test("grab: the ledger reads back with absolute paths; a line that does not read or points outside the workspace is passed over", () => {
  const ws = tmp("ledger");
  fs.writeFileSync(path.join(ws, "grabbed.jsonl"), [
    JSON.stringify({ kind: "image", file: "public/media/a.jpg", url: "https://a.example/a.jpg", credit: "a.example" }),
    "not json",
    JSON.stringify({ kind: "image", file: "../../etc/x", url: "https://a.example/x" }),
    JSON.stringify({ kind: "video-clip", file: "footage/b.mp4", sheet: "footage/b.sheet.jpg", url: "https://b.example/v" }),
    JSON.stringify({ kind: "image", file: process.platform === "win32" ? "Z:\\x.jpg" : "/etc/x.jpg", url: "https://a.example/z" }),
    JSON.stringify({ kind: "video-clip", file: "footage/c.mp4", sheet: "../c.sheet.jpg", url: "https://b.example/c" }),
  ].join("\n"));
  const got = grab.grabbed(ws);
  assert.deepEqual(got.map((r) => r.file), [path.join(ws, "public", "media", "a.jpg"), path.join(ws, "footage", "b.mp4")]);
  assert.equal(got[1].sheet, path.join(ws, "footage", "b.sheet.jpg"));
  assert.deepEqual(grab.grabbed(tmp("none")), []);
});

// A 1 s sound: 0.3 s of silence, then a 440 Hz knock that decays (its loudest point a few ms in), as an MP3.
const knock = (ws) => {
  const f = path.join(ws, "knock.mp3");
  ffmpeg(["-f", "lavfi", "-i", "aevalsrc=exprs='if(gte(t,0.3),0.8*sin(2*PI*440*t)*exp(-(t-0.3)*12),0)':s=48000:d=1", f]);
  return f;
};

test("grab: --audio is a flag (the word after it is still the url or <out>)", () => {
  const o = grab.optionsOf(["--audio", "https://a.example/s.mp3", "out/sfx/s", "--seconds", "2"]);
  assert.deepEqual([o.url, o.out, o.audio, o.seconds], ["https://a.example/s.mp3", "out/sfx/s", true, 2]);
  assert.equal(grab.optionsOf(["u", "o"]).audio, false);
});

test("grab: a sound file becomes a WAV clip, measured as the effects' catalogue is, with its waveform; --at and --seconds trim it", async () => {
  const ws = tmp("sound");
  const src = knock(ws);
  const head = fs.readFileSync(src).subarray(0, 12);
  const s = await grab.keep(src, "audio/mpeg", head, "https://a.example/knock.mp3", path.join(ws, "knock"), { at: null, seconds: 8 });
  assert.deepEqual([s.kind, path.basename(s.file), path.basename(s.wave)], ["sound", "knock.wav", "knock.wave.png"]);
  assert.ok(Math.abs(s.seconds - 1) < 0.06, `${s.seconds} s`);
  assert.ok(s.onset >= 0.28 && s.onset <= 0.33 && s.hit >= s.onset && s.hit < 0.36 && s.end > 0.5, `onset ${s.onset}, hit ${s.hit}, end ${s.end}`);
  assert.ok(s.loudness > -12 && s.peak > -3 && s.peak <= 0 && s.clipped === 0 && s.floor < s.loudness, JSON.stringify(s));
  const meta = await require("sharp")(s.wave).metadata();
  assert.deepEqual([meta.width, meta.height], [1200, 300]);
  const cut = await grab.keep(src, "application/octet-stream", head, "https://a.example/s/knock.mp3", path.join(ws, "cut"), { at: 0.2, seconds: 0.5 });
  assert.ok(cut.kind === "sound" && Math.abs(cut.seconds - 0.5) < 0.03 && Math.abs(cut.hit - (s.hit - 0.2)) < 0.03, `an octet-stream .mp3 is a sound too, trimmed: ${cut.seconds} s, hit ${cut.hit}`);
  // (Wikimedia serves its .ogg sounds as application/ogg: a sound by its name, and by --audio whatever its name)
  assert.equal((await grab.keep(src, "application/ogg", head, "https://a.example/Example.ogg", path.join(ws, "ogg"), { at: null, seconds: 8 })).kind, "sound");
  assert.equal((await grab.keep(src, "application/ogg", head, "https://a.example/play?id=4", path.join(ws, "asked"), { at: null, seconds: 8, audio: true })).kind, "sound");
  const silent = path.join(ws, "src-silent.wav");
  ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "1", silent]);
  await assert.rejects(grab.keep(silent, "audio/wav", Buffer.alloc(12), "https://a.example/silent.wav", path.join(ws, "silent"), { at: null, seconds: 8 }), /no sound/);
  assert.ok(!fs.existsSync(path.join(ws, "silent.wav")) && !fs.existsSync(path.join(ws, "silent.wave.png")), "nothing is left of it");
});

test("grab: with --audio a video file gives its sound; without, its picture", async () => {
  const ws = tmp("vsound");
  const v = path.join(ws, "v.mp4");
  ffmpeg(["-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=1", "-i", knock(ws), "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", v]);
  const head = fs.readFileSync(v).subarray(0, 12);
  const s = await grab.keep(v, "video/mp4", head, "https://a.example/v.mp4", path.join(ws, "engine"), { at: null, seconds: 8, audio: true });
  assert.ok(s.kind === "sound" && s.file.endsWith("engine.wav") && s.hit > 0.25, JSON.stringify(s));
  assert.equal((await grab.keep(v, "video/mp4", head, "https://a.example/v.mp4", path.join(ws, "pic"), { at: null, seconds: 8 })).kind, "video-clip");
});

// NASA's library API: an item, one credited to a third party, or none.
const nasaApi = (u) => /gone/.test(u) ? { collection: { items: [] } } : { collection: { items: [{ data: [/esa-credited/.test(u) ? { title: "Pillars", description: "Image courtesy of ESA", secondary_creator: "ESA/Hubble" } : { title: "The Moon", description: "The Moon from Apollo 17." }] }] } };

test("grab: for an ad, a file comes only from a licensed source, its licence and author read from the source itself; anything else is refused", async () => {
  const web = require("../lib/webMaterial");
  const real = web.io.getJson;
  const answers = {
    "commons.wikimedia.org": (u) => ({ query: { pages: { 1: { imageinfo: [{ url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Pump.jpg", thumburl: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Pump.jpg/2880px-Pump.jpg", mime: "image/jpeg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Pump.jpg", extmetadata: { LicenseShortName: { value: /NC/.test(u) ? "CC BY-NC 2.0" : /SA/.test(u) ? "CC BY-SA 4.0" : "CC BY 4.0" }, Artist: { value: '<a href="//x">Ann Lee</a>' } } }] } } } }),
    "api.openverse.org": (u) => ({ url: "https://live.staticflickr.com/1/2_b.jpg", license: /0000-0000-0000-0000-00000000000f/.test(u) ? "by-nc" : /0000-0000-0000-0000-00000000000e/.test(u) ? "by-sa" : "by", title: "Pump at dusk", license_version: "2.0", creator: "Bo", source: "flickr", foreign_landing_url: "https://www.flickr.com/photos/bo/2" }),
    "archive.org": (u) => ({ metadata: { licenseurl: /old-film/.test(u) ? "http://creativecommons.org/publicdomain/mark/1.0/" : /sa-film/.test(u) ? "http://creativecommons.org/licenses/by-sa/4.0/" : "", creator: "Prelinger" } }),
    "images-api.nasa.gov": nasaApi,
  };
  web.io.getJson = async (u) => answers[new URL(u).hostname](u);
  try {
    assert.deepEqual(await grab.licensedSource("https://images.unsplash.com/photo-1?w=2880"), { file: "https://images.unsplash.com/photo-1?w=2880", page: "https://unsplash.com", licence: "Unsplash License", credit: "Unsplash" });
    await assert.rejects(grab.licensedSource("https://plus.unsplash.com/premium_photo-1"), /Unsplash\+/);
    const commons = await grab.licensedSource("https://commons.wikimedia.org/wiki/File:Pump.jpg");
    assert.deepEqual([commons.file, commons.licence, commons.credit, commons.work, commons.author], ["https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Pump.jpg/2880px-Pump.jpg", "CC BY 4.0", "Ann Lee, CC BY 4.0 (Wikimedia Commons)", "Pump", "Ann Lee"], "the licence, title and author as Commons states them, the licence in the credit");
    await assert.rejects(grab.licensedSource("https://upload.wikimedia.org/wikipedia/commons/a/ab/Pump_NC.jpg"), /CC BY-NC 2\.0, not CC0/);
    // (ShareAlike would bind the posted reel's own licence: refused at the gate, before anything is fetched)
    await assert.rejects(grab.licensedSource("https://commons.wikimedia.org/wiki/File:Pump_SA.jpg"), /CC BY-SA 4\.0, not CC0, CC BY or the public domain/);
    assert.equal(await grab.licensedSource("https://upload.wikimedia.org/wikipedia/en/a/ab/Poster.jpg"), null, "a language Wikipedia's file (fair use) is no licensed source");
    const ov = await grab.licensedSource("https://openverse.org/image/00000000-0000-0000-0000-000000000001");
    assert.deepEqual([ov.file, ov.licence, ov.credit, ov.page, ov.work, ov.author], ["https://live.staticflickr.com/1/2_b.jpg", "CC BY 2.0", "Bo, CC BY 2.0 (flickr)", "https://www.flickr.com/photos/bo/2", "Pump at dusk", "Bo"]);
    await assert.rejects(grab.licensedSource("https://openverse.org/image/00000000-0000-0000-0000-00000000000e"), /CC BY-SA 2\.0, not CC0/);
    await assert.rejects(grab.licensedSource("https://openverse.org/image/00000000-0000-0000-0000-00000000000f"), /CC BY-NC 2\.0, not CC0/);
    assert.deepEqual(await grab.licensedSource("https://images-assets.nasa.gov/image/a/a~orig.jpg"), { file: "https://images-assets.nasa.gov/image/a/a~orig.jpg", page: "https://images.nasa.gov/details/a", licence: "public domain (a US government work)", credit: "NASA (The Moon), public domain" });
    // (an item NASA credits to someone else is theirs, as the bench skips it; another .gov file is refused: a bare .gov/.mil address is never a US government work, LAUNCH #134)
    await assert.rejects(grab.licensedSource("https://images-assets.nasa.gov/image/esa-credited/esa-credited~orig.jpg"), /NASA credits esa-credited to someone else \(ESA\/Hubble\)/);
    await assert.rejects(grab.licensedSource("https://images-assets.nasa.gov/video/gone/gone~mobile.mp4"), /NASA's library has no item gone/);
    await assert.rejects(grab.licensedSource("https://www.noaa.gov/media/storm.jpg"), /alone is not a US government work/);
    assert.match((await grab.licensedSource("https://archive.org/download/old-film/old-film.mp4")).licence, /publicdomain\/mark/);
    await assert.rejects(grab.licensedSource("https://archive.org/download/new-film/new-film.mp4"), /not marked public domain/);
    await assert.rejects(grab.licensedSource("https://archive.org/download/sa-film/sa-film.mp4"), /not marked public domain, CC0 or CC BY \(its licence: http:\/\/creativecommons\.org\/licenses\/by-sa/);
    assert.equal(await grab.licensedSource("https://freepngimg.com/download/x.png"), null);
    // (a Commons file by any of its addresses keeps its credit)
    for (const u of ["https://commons.wikimedia.org/wiki/Special:FilePath/Pump.jpg?width=300", "https://commons.wikimedia.org/w/index.php?title=File:Pump.jpg&action=raw"]) assert.equal((await grab.licensedSource(u)).credit, commons.credit, u);
    assert.equal(await grab.licensedSource("https://commons.wikimedia.org/w/index.php?title=Category:Pumps"), null, "a page that is no file is no licensed source");
  } finally {
    web.io.getJson = real;
  }
  // (an address no licence covers: its headers only, and a file there is refused; never downloaded)
  const ws = tmp("refused");
  const media = require("../lib/mediaDownload");
  const realDl = [media.downloadFile, process.env.FACTORY_WORKSPACE];
  const asked = [];
  process.env.FACTORY_WORKSPACE = ws;
  media.downloadFile = async (url, file, o) => { asked.push(o.skip("image/png")); return { type: "image/png", saved: false, bytes: 0, head: Buffer.alloc(0) }; };
  try {
    await assert.rejects(grab.grab({ url: "https://93.184.216.34/cutout.png", out: path.join(ws, "x"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, open: false }), /no licensed source, so a file there is never taken/);
    assert.deepEqual(asked, [true], "only its headers were read");
    assert.ok(!fs.existsSync(path.join(ws, "grabbed.jsonl")));
  } finally {
    [media.downloadFile] = realDl;
    if (realDl[1] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = realDl[1];
  }
});

test("grab: its cap counts grab's own pieces, never a capture's shots and page pictures", async () => {
  const ws = tmp("cap"), was = process.env.FACTORY_WORKSPACE, media = require("../lib/mediaDownload"), dl = media.downloadFile;
  process.env.FACTORY_WORKSPACE = ws;
  // (nothing is downloaded: past the cap, the download is where it stops)
  media.downloadFile = async () => { throw new Error("download reached"); };
  const MAX = require("../config").sources.maxGrabs;
  const lines = (by, n) => Array.from({ length: n }, (_, i) => JSON.stringify({ ...(by ? { by } : {}), kind: "image", file: `a${i}.jpg`, url: `https://x.example/${i}` })).join("\n");
  const call = () => grab.grab({ url: "https://93.184.216.34/x.png", out: path.join(ws, "x"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, open: true });
  try {
    fs.writeFileSync(path.join(ws, "grabbed.jsonl"), `${lines("", MAX)}\n`);
    await assert.rejects(call(), new RegExp(`has its ${MAX} grabs`));
    assert.equal(MAX, 150, "the cap is config.sources.maxGrabs");
    fs.writeFileSync(path.join(ws, "grabbed.jsonl"), `${lines("capture", MAX + 20)}\n`);
    await assert.rejects(call(), /download reached/, "a capture's lines leave the cap free");
  } finally {
    media.downloadFile = dl;
    if (was === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = was;
  }
});

test("grab: the job's one toggle decides: a film that is no ad takes any public image (a Pinterest pin's file) as it is, credited to its site; an ad (job new --ad, brief.json `ad: true`) refuses it, licence-clean only", async () => {
  const job = tmp("ad");
  const ws = path.join(job, "agent-pdoom");
  fs.mkdirSync(ws);
  const media = require("../lib/mediaDownload");
  const saved = [media.downloadFile, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  const png = path.join(job, "src.png");
  ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x48", "-frames:v", "1", png]);
  media.downloadFile = async (url, file, o) => {
    if (o.skip("image/png")) return { type: "image/png", saved: false, bytes: 0, head: Buffer.alloc(0) };
    fs.copyFileSync(png, file);
    return { type: "image/png", saved: true, bytes: fs.statSync(file).size, head: fs.readFileSync(file).subarray(0, 12) };
  };
  const take = (out) => grab.grab({ url: "https://i.pinimg.com/originals/aa/bb/pin.png", out: path.join(ws, out), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false });
  try {
    fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ brief: "a reel" }));
    const got = await take("pin");
    assert.deepEqual([got.kind, got.file, got.credit], ["image", "public/media/pin.png", "i.pinimg.com"], "a picture written outside public/media is served from there");
    await assert.rejects(take("pin"), /public\/media\/pin\.png is taken: grab it again as public\/media\/<another name>/, "never over another piece");
    assert.ok(!fs.existsSync(path.join(ws, "pin.png")), "the refused copy is gone");
    fs.writeFileSync(path.join(job, "brief.json"), JSON.stringify({ brief: "a reel", ad: true }));
    await assert.rejects(take("pin2"), /no licensed source, so a file there is never taken/);
    assert.ok(!["pin2.png", "public/media/pin2.png"].some((f) => fs.existsSync(path.join(ws, f))));
  } finally {
    [media.downloadFile] = saved;
    if (saved[1] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = saved[1];
  }
});

test("grab: the open collections (three museums, Poly Haven, the Smithsonian's 3D, archive.org's Prelinger films) give a file only when their own field says public domain or CC0; the Library of Congress, the 78s and live tapes never", async () => {
  const web = require("../lib/webMaterial");
  const models3d = require("../lib/models3d");
  const crypto = require("crypto");
  const real = [web.io.getJson, models3d.io.get];
  const ia = { "pd-film": "http://creativecommons.org/licenses/publicdomain/", "by-film": "https://creativecommons.org/licenses/by/3.0/", "nc-film": "http://creativecommons.org/licenses/by-nc/3.0/", "nd-film": "http://creativecommons.org/licenses/by-nd/4.0/", "sa-film": "http://creativecommons.org/licenses/by-sa/4.0/" };
  const answers = {
    "collectionapi.metmuseum.org": (u) => ({ objectID: 1, isPublicDomain: /\/objects\/1$/.test(u), primaryImage: "https://images.metmuseum.org/CRDImages/dp/original/DP1.jpg", objectURL: "https://www.metmuseum.org/art/collection/search/1", title: "A Steam Engine", artistDisplayName: "Ann Etcher" }),
    // (an unknown field is no licence: the work is passed over)
    "api.artic.edu": (u) => ({ data: { id: 2, title: "Engine", image_id: "abc", artist_title: "Bo", ...(/\/2\?/.test(u) ? { is_public_domain: true } : {}) } }),
    "openaccess-api.clevelandart.org": (u) => ({ data: { title: "Engine print", url: "https://clevelandart.org/art/1.2", images: { web: { url: "https://openaccess-cdn.clevelandart.org/1.2/1.2_web.jpg" } }, creators: [{ description: "Cy (American)" }], share_license_status: /1\.2$/.test(u) ? "CC0" : "Copyrighted" } }),
    "api.polyhaven.com": (u) => { if (/nope/.test(u)) throw Object.assign(new Error("HTTP 404"), { status: 404 }); return { name: "Rusty Metal 02", authors: { "Rob Tuytel": "All" } }; },
    "archive.org": (u) => ({ metadata: { licenseurl: ia[/metadata\/([\w-]+)/.exec(u)[1]] || "http://creativecommons.org/publicdomain/mark/1.0/", creator: "Prelinger", collection: /78-record/.test(u) ? ["78rpm", "audio_music"] : /live-show/.test(u) ? "etree" : ["prelinger"] } }),
  };
  web.io.getJson = async (u) => answers[new URL(u).hostname](u);
  // (the Smithsonian: a package's document names its record; the open data's shard holds it, its usage per package)
  const rec = (id, usage) => JSON.stringify({ url: id, content: { descriptiveNonRepeating: { title: { content: "Telegraph Key" }, data_source: "National Museum of American History", guid: "https://n2t.net/ark:/1", online_media: { media: [{ content: `https://3d-api.si.edu/voyager/3d_package:${usage === "CC0" ? "11111111-1111-1111-1111-111111111111" : "22222222-2222-2222-2222-222222222222"}`, usage: { access: usage } }] } } } });
  const shard = (id) => `metadata/edan/nmah/${crypto.createHash("sha1").update(id).digest("hex").slice(0, 2)}.txt`;
  models3d.io.get = async (u) => {
    if (/index\.txt$/.test(u)) return "https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/nmah/index.txt\nhttps://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/nm/index.txt";
    if (/document\.json$/.test(u)) return { metas: [{ collection: { edanRecordId: /1111/.test(u) ? "edanmdm:nmah_1" : "edanmdm:nmah_2" } }] };
    if (u.endsWith(shard("edanmdm:nmah_1"))) return `${rec("edanmdm:nmah_1", "CC0")}\n`;
    if (u.endsWith(shard("edanmdm:nmah_2"))) return `${rec("edanmdm:nmah_2", "Usage conditions apply")}\n`;
    throw new Error(`unexpected ${u}`);
  };
  try {
    const met = await grab.licensedSource("https://www.metmuseum.org/art/collection/search/1");
    assert.deepEqual([met.file, met.licence, met.credit, met.work, met.author], ["https://images.metmuseum.org/CRDImages/dp/original/DP1.jpg", "CC0", "Ann Etcher, CC0 (The Met)", "A Steam Engine", "Ann Etcher"], "the museum's image of a public-domain work, credited to its maker");
    await assert.rejects(grab.licensedSource("https://www.metmuseum.org/art/collection/search/7"), /The Met does not mark .* public domain/);
    assert.equal((await grab.licensedSource("https://www.artic.edu/artworks/2")).file, "https://www.artic.edu/iiif/2/abc/full/1686,/0/default.jpg");
    await assert.rejects(grab.licensedSource("https://www.artic.edu/artworks/3"), /Art Institute of Chicago does not mark/, "no is_public_domain field: unknown, refused");
    assert.equal((await grab.licensedSource("https://www.clevelandart.org/art/1.2")).credit, "Cy (American), CC0 (Cleveland Museum of Art)");
    await assert.rejects(grab.licensedSource("https://www.clevelandart.org/art/9.9"), /Cleveland Museum of Art does not mark/);
    assert.equal(await grab.licensedSource("https://images.metmuseum.org/CRDImages/dp/original/DP1.jpg"), null, "a museum's file without its page: its licence cannot be read");
    const ph = await grab.licensedSource("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rusty_metal_02/rusty_metal_02_diff_1k.jpg");
    assert.deepEqual([ph.licence, ph.credit, ph.page], ["CC0", "Rob Tuytel, CC0 (Poly Haven)", "https://polyhaven.com/a/rusty_metal_02"]);
    assert.equal((await grab.licensedSource("https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/aarfontein_dawn_2_1k.hdr")).licence, "CC0", "an HDRI's asset from its file's name");
    await assert.rejects(grab.licensedSource("https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/nope_1k.hdr"), /HTTP 404/);
    const si = await grab.licensedSource("https://3d-api.si.edu/content/document/3d_package:11111111-1111-1111-1111-111111111111/key-150k-2048-medium.glb");
    assert.deepEqual([si.licence, si.credit, si.work], ["CC0", "National Museum of American History (Smithsonian Open Access), CC0", "Telegraph Key"]);
    await assert.rejects(grab.licensedSource("https://3d-api.si.edu/content/document/3d_package:22222222-2222-2222-2222-222222222222/x-150k-2048-medium.glb"), /says "Usage conditions apply" for its usage, not CC0/);
    assert.equal(await grab.licensedSource("https://tile.loc.gov/storage-services/service/pnp/cph/3a01011r.jpg"), null, "the Library of Congress holds others' works: never a federal work");
    assert.match((await grab.licensedSource("https://archive.org/download/pd-film/pd-film.mp4")).licence, /licenses\/publicdomain/, "a Prelinger film under the old public domain dedication");
    assert.match((await grab.licensedSource("https://archive.org/download/by-film/by-film.mp4")).credit, /^Prelinger \(archive\.org, creativecommons\.org\/licenses\/by\/3\.0\/\)$/, "CC BY carries its credit");
    for (const f of ["nc-film", "nd-film", "sa-film"]) await assert.rejects(grab.licensedSource(`https://archive.org/download/${f}/${f}.mp4`), /not marked public domain, CC0 or CC BY/, f);
    await assert.rejects(grab.licensedSource("https://archive.org/download/78-record/a.mp3"), /in its 78rpm collection/);
    await assert.rejects(grab.licensedSource("https://archive.org/download/live-show/a.mp3"), /in its etree collection/);
  } finally {
    [web.io.getJson, models3d.io.get] = real;
  }
});

test("grab --app: the product's own interface carries the caution that its live figures are only that moment's", async () => {
  const ws = tmp("app-shows");
  const appCapture = require("../lib/appCapture");
  const real = [appCapture.captureApp, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  appCapture.captureApp = async (url, out) => { const file = `${out}.png`; ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x48", "-frames:v", "1", file]); return { kind: "app", file, width: 64, height: 48, steps: [] }; };
  try {
    const r = await grab.grab({ url: "https://93.184.216.34/app", out: path.join(ws, "tour"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, app: true });
    assert.match(r.shows, /live figures .* only that moment's/);
    assert.match(grab.grabbed(ws)[0].shows, /live figures/);
  } finally {
    appCapture.captureApp = real[0];
    if (real[1] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[1];
  }
});

const PUBLIC = { at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, record: true };

test("grab --record/--do on a public page: a private address, --dark without --app, typing, a key, a form's or a sign-in's press are refused before Chrome starts", async () => {
  const ws = tmp("public-refused");
  const browser = require("../lib/captureBrowser");
  const real = [browser.launch, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  browser.launch = async () => { throw new Error("Chrome started"); };
  try {
    assert.throws(() => grab.optionsOf(["https://a.example/", "o", "--record", "--dark"]), /--dark takes --app/);
    for (const url of ["http://127.0.0.1/", "http://10.0.0.5/admin", "http://169.254.169.254/latest"]) await assert.rejects(grab.grab({ ...PUBLIC, url, out: path.join(ws, "p"), steps: ["scroll:400"] }), /blocked/, url);
    for (const step of ["type:q=hello", "key:Enter", "hover:Menu", "go:https://93.184.216.34/x"]) await assert.rejects(grab.grab({ ...PUBLIC, url: "https://93.184.216.34/", out: path.join(ws, "p"), steps: [step] }), /scroll:<px>, wait:<ms> and click:<words> only/, step);
    for (const step of ["click:Submit", "click:Sign in", "click:Sign up", "click:Download", "click:Buy now", "click:Post comment"]) await assert.rejects(grab.grab({ ...PUBLIC, url: "https://93.184.216.34/", out: path.join(ws, "p"), steps: [step] }), /only looked at/, step);
    assert.equal(grab.grabbed(ws).length, 0, "nothing is recorded");
  } finally {
    browser.launch = real[0];
    if (real[1] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[1];
  }
});

test("grab --record on a public page: parsed without --app, run on a fresh profile behind the public-only proxy, recorded as a page's commentary capture", async () => {
  const ws = tmp("public-record");
  const browser = require("../lib/captureBrowser");
  const appCapture = require("../lib/appCapture");
  const real = [browser.launch, appCapture.capturePage, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  const o = grab.optionsOf(["https://93.184.216.34/remotion-dev/remotion", "rec/repo", "--record", "--do", "wait:500", "--do", "scroll:1200", "--do", "click:Issues"]);
  assert.deepEqual([o.url, o.record, o.steps, o.app], ["https://93.184.216.34/remotion-dev/remotion", true, ["wait:500", "scroll:1200", "click:Issues"], undefined]);
  let opened = null;
  browser.launch = async (opts = {}) => { opened = opts; throw new Error("launched"); };
  try {
    await assert.rejects(grab.grab({ ...o, out: path.join(ws, "rec", "repo") }), /launched/);
    assert.ok(opened && !opened.allow && !opened.profile, "no app let through, no kept sign-in: the capture proxy's public-only rule and a fresh profile");
    assert.equal(opened.scale, appCapture.SHOT.dpr, "no --page: the laptop viewport");
    await assert.rejects(grab.grab({ ...grab.optionsOf([o.url, "rec/m", "--record", "--page", "mobile", "--do", "scroll:800"]), out: path.join(ws, "rec", "m") }), /launched/);
    assert.equal(opened.scale, browser.SHOTS.mobile.dpr, "--page mobile records the phone's viewport, never silently the laptop's");
    assert.throws(() => appCapture.publicStepsOf(["scroll:1500|wait:1500"]), /one step a --do: --do scroll:1500 --do wait:800/, "a pipe chain names the form that works");
    assert.ok(!grab.USAGE.includes("|wait:"), "the help never shows steps piped");
    // (what a recording writes is recorded as the app's is: its clip, still, sheet and steps; credited to the page's site)
    appCapture.capturePage = async (url, out, opts) => {
      ffmpeg(["-f", "lavfi", "-i", "testsrc=size=160x120:rate=30:duration=2", "-pix_fmt", "yuv420p", `${out}.mp4`]);
      ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x48", "-frames:v", "1", `${out}.jpg`]);
      return { kind: "page-recording", file: `${out}.mp4`, still: `${out}.jpg`, width: 160, height: 120, seconds: 2, fps: 30, steps: opts.steps.map((s) => ({ do: `${s.kind}:${s.arg ?? s.n}` })) };
    };
    const r = await grab.grab({ ...o, out: path.join(ws, "rec", "repo") });
    assert.deepEqual([r.kind, r.file, r.still, r.credit, r.licence], ["page-recording", "rec/repo.mp4", "rec/repo.jpg", "93.184.216.34", "a capture of a public page or post, as commentary on it"]);
    assert.ok(fs.existsSync(path.join(ws, "rec", "repo.sheet.jpg")) && fs.existsSync(path.join(ws, "rec", "repo.steps.json")), "its contact sheet and steps");
    assert.equal(r.shows, undefined, "never the app's caution");
    assert.equal(grab.grabbed(ws)[0].kind, "page-recording");
  } finally {
    [browser.launch, appCapture.capturePage] = real;
    if (real[2] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[2];
  }
});

test("grab: for an ad, a licensed file is recorded with its licence and credit; --logo takes a brand's own image only", async () => {
  const ws = tmp("licensed");
  const media = require("../lib/mediaDownload");
  const real = [media.downloadFile, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  const png = path.join(ws, "src.png");
  ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x48", "-frames:v", "1", png]);
  media.downloadFile = async (url, file) => {
    if (/page/.test(url)) return { type: "text/html", saved: false, bytes: 0, head: Buffer.alloc(0) };
    fs.copyFileSync(png, file);
    return { type: "image/png", saved: true, bytes: fs.statSync(file).size, head: fs.readFileSync(file).subarray(0, 12) };
  };
  const web = require("../lib/webMaterial");
  const realJson = web.io.getJson;
  web.io.getJson = async (u) => nasaApi(u);
  try {
    const args = { at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, open: false };
    const r = await grab.grab({ ...args, url: "https://images-assets.nasa.gov/image/a/a~orig.png", out: path.join(ws, "moon") });
    assert.deepEqual([r.kind, r.file, r.licence, r.credit], ["image", "public/media/moon.png", "public domain (a US government work)", "NASA (The Moon), public domain"]);
    const logo = await grab.grab({ ...args, url: "https://93.184.216.34/press/mark.png", out: path.join(ws, "mark"), logo: true });
    assert.deepEqual([logo.kind, logo.licence], ["image", "a brand's own mark, shown to name it"]);
    assert.deepEqual(grab.grabbed(ws).map((g) => g.licence), [r.licence, logo.licence]);
    assert.ok(grab.optionsOf(["u", "o", "--logo"]).logo);
  } finally {
    web.io.getJson = realJson;
    [media.downloadFile] = real;
    if (real[1] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[1];
  }
});

test("grab: for a film that is no ad (the default), any address's file is taken and credited to its site; a page's video gives the seconds asked (yt-dlp) and with --audio its sound; a licensed source still gives its licence", async () => {
  const ws = tmp("open");
  const media = require("../lib/mediaDownload");
  const ytdlp = require("../lib/util/ytdlp");
  const web = require("../lib/webMaterial");
  const real = [media.downloadFile, ytdlp.io.run, web.io.getJson, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  const png = path.join(ws, "src.png");
  ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x48", "-frames:v", "1", png]);
  const asked = [];
  media.downloadFile = async (url, file) => {
    if (/page/.test(url)) return { type: "text/html", saved: false, bytes: 0, head: Buffer.alloc(0) };
    fs.copyFileSync(png, file);
    return { type: "image/png", saved: true, bytes: fs.statSync(file).size, head: fs.readFileSync(file).subarray(0, 12) };
  };
  ytdlp.forget();
  ytdlp.io.run = async (args) => {
    asked.push(args);
    if (args.includes("--version")) return { status: 0, out: "2026.10.01" };
    if (args.includes("--print-to-file")) { fs.writeFileSync(args[args.indexOf("--print-to-file") + 2], JSON.stringify({ title: "The demo", channel: "Maker", duration: 100 })); return { status: 0, out: "" }; }
    const out = args[args.indexOf("-o") + 1].replace("%(ext)s", args.includes("ba/b") ? "m4a" : "mp4");
    ffmpeg(["-f", "lavfi", "-i", "testsrc=s=320x240:d=4", "-f", "lavfi", "-i", "sine=f=440:d=4", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", ...(args.includes("ba/b") ? ["-vn"] : []), out]);
    return { status: 0, out: "" };
  };
  web.io.getJson = async (u) => nasaApi(u);
  const assets = require("../lib/assets");
  const shootOne = assets.shootOne;
  try {
    const args = { at: null, seconds: 3, page: "card", quote: "", light: false, audio: false, pageAsked: false };
    const any = await grab.grab({ ...args, url: "https://93.184.216.34/cutout.png", out: path.join(ws, "cutout") });
    assert.deepEqual([any.kind, any.file, any.url, any.page, any.credit, any.licence], ["image", "public/media/cutout.png", "https://93.184.216.34/cutout.png", "https://93.184.216.34/cutout.png", "93.184.216.34", undefined], "taken, credited to its site, no licence claimed");
    const nasa = await grab.grab({ ...args, url: "https://images-assets.nasa.gov/image/a/a~orig.png", out: path.join(ws, "moon") });
    assert.equal(nasa.licence, "public domain (a US government work)", "a licensed source still gives its licence");
    const clip = await grab.grab({ ...args, at: 12, url: "https://93.184.216.34/video-page", out: path.join(ws, "footage", "demo") });
    assert.deepEqual([clip.kind, clip.file, clip.from, clip.credit, clip.licence], ["video-clip", "footage/demo.mp4", 12, '"The demo" by Maker (93.184.216.34)', undefined], "credited to the video's title and channel");
    assert.ok(clip.sheet && fs.existsSync(path.join(ws, clip.sheet)), "with its contact sheet");
    const section = asked.find((a) => a.includes("--download-sections"));
    assert.equal(section[section.indexOf("--download-sections") + 1], "*12-15", "only the seconds asked are downloaded");
    const sound = await grab.grab({ ...args, audio: true, url: "https://93.184.216.34/video-page", out: path.join(ws, "out", "sfx", "hum") });
    assert.deepEqual([sound.kind, sound.file], ["sound", "out/sfx/hum.wav"]);
    assert.deepEqual(fs.readdirSync(path.join(ws, "footage")).sort(), ["demo.mp4", "demo.sheet.jpg"], "yt-dlp's own file is not left behind");
    assert.equal(grab.grabbed(ws).length, 4, "each in the ledger for the credits");
    // a bot wall: yt-dlp's leftovers go, the page is captured instead and the reply says why; a sound fails
    ytdlp.io.run = async (args) => {
      if (args.includes("--version")) return { status: 0, out: "2026.10.01" };
      fs.writeFileSync(args[args.indexOf("-o") + 1].replace("%(ext)s", "mp4.part"), "x");
      return { status: 1, out: "ERROR: [youtube] x: Sign in to confirm you're not a bot" };
    };
    assets.shootOne = async (url, file) => { fs.writeFileSync(file, "jpg"); return { width: 1800, height: 1240, title: "A video" }; };
    const walled = await grab.grab({ ...args, at: 5, url: "https://93.184.216.34/video-page", out: path.join(ws, "walled", "demo") });
    assert.deepEqual([walled.kind, walled.file, walled.licence], ["page", "public/media/demo.jpg", "a capture of a public page or post, as commentary on it"]);
    assert.match(walled.section, /not taken \(yt-dlp: .*not a bot\): its page is captured instead/);
    assert.deepEqual(fs.readdirSync(path.join(ws, "walled")), [], "no .part left behind, the picture served from public/media");
    await assert.rejects(grab.grab({ ...args, audio: true, url: "https://93.184.216.34/video-page", out: path.join(ws, "walled", "hum") }), /not a bot/);
  } finally {
    assets.shootOne = shootOne;
    [media.downloadFile, ytdlp.io.run, web.io.getJson] = real;
    ytdlp.forget();
    if (real[3] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[3];
  }
});

test("grab: an X post is credited to its account in the ledger (x.com/<user>), never the bare site", async () => {
  const ws = tmp("post");
  const web = require("../lib/webMaterial");
  const browser = require("../lib/captureBrowser");
  const real = [web.xPostMaterial, browser.launch, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  browser.launch = async () => ({ close: async () => {} });
  web.xPostMaterial = async (post, dir, prefix) => {
    const file = path.join(dir, `${prefix}.png`);
    fs.writeFileSync(file, "png");
    return [{ file, width: 10, height: 10, credit: `x.com/${post.user}` }];
  };
  try {
    const r = await grab.grab({ url: "https://x.com/someone/status/1234567890", out: path.join(ws, "post"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false });
    assert.deepEqual([r.kind, r.file, r.credit], ["post", "public/media/post.png", "x.com/someone"]);
    assert.equal(grab.grabbed(ws)[0].credit, "x.com/someone");
  } finally {
    [web.xPostMaterial, browser.launch] = real;
    if (real[2] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[2];
  }
});

test("grab: for a film that is no ad, a Commons API that fails stops the grab for a retry, and only a licence refusal takes the file as it is", async () => {
  const web = require("../lib/webMaterial");
  const media = require("../lib/mediaDownload");
  const assets = require("../lib/assets");
  const ws = tmp("open");
  const saved = [web.io.getJson, media.downloadFile, assets.shootOne, process.env.FACTORY_WORKSPACE];
  const asked = [];
  process.env.FACTORY_WORKSPACE = ws;
  media.downloadFile = async (url) => { asked.push(url); return { type: "text/html", saved: false, bytes: 0, head: Buffer.alloc(0) }; };
  assets.shootOne = async () => { throw new Error("captured as a page"); };
  const take = (url) => grab.grab({ url, out: path.join(ws, "x"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, open: true });
  try {
    web.io.getJson = async () => { throw Object.assign(new Error("https://commons.wikimedia.org/w/api.php did not answer (HTTP 503)"), { status: 503 }); };
    await assert.rejects(take("https://commons.wikimedia.org/wiki/File:Pump.jpg"), /did not answer/);
    assert.deepEqual(asked, [], "nothing was taken without its credit");
    web.io.getJson = async () => ({ query: { pages: { 1: { imageinfo: [{ url: "https://upload.wikimedia.org/a.jpg", mime: "image/jpeg", extmetadata: { LicenseShortName: { value: "CC BY-NC 2.0" } } }] } } } });
    await assert.rejects(take("https://commons.wikimedia.org/wiki/File:Pump.jpg"), /captured as a page/);
    assert.deepEqual(asked, ["https://commons.wikimedia.org/wiki/File:Pump.jpg"], "a refusal falls back to the address as it is");
  } finally {
    [web.io.getJson, media.downloadFile, assets.shootOne] = saved;
    if (saved[3] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = saved[3];
  }
});

test("a page's own video file is found in its HTML, the largest first (a free footage site's clip page yt-dlp cannot read)", () => {
  const { videoFileOf } = require("../lib/grab");
  const html = '<meta property="og:video" content="https://assets.example.com/v/1/1-360.mp4"><video src="/v/1/1-720.mp4"></video> "https://assets.example.com/v/1/1-1080.mp4" <img src="x.jpg">';
  assert.equal(videoFileOf(html, "https://example.com/clip/1/"), "https://assets.example.com/v/1/1-1080.mp4");
  assert.equal(videoFileOf('<video><source src="clip.webm"></video>', "https://example.com/a/"), "https://example.com/a/clip.webm");
  assert.equal(videoFileOf("<p>no video</p>", "https://example.com/"), null);
});

test("grab: a wall met once is the job's: the next grab of that host and mode is refused at once with the way past it, a bare 404 never is; the app's lifts once it is signed in to again", async () => {
  const ws = tmp("walls");
  const appCapture = require("../lib/appCapture");
  const real = [appCapture.capturePage, appCapture.captureApp, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  let tried = 0, fail = null;
  appCapture.capturePage = appCapture.captureApp = async () => { tried++; throw fail; };
  const take = (url, more = {}) => grab.grab({ url, out: path.join(ws, "p"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, record: true, ...more });
  try {
    fail = Object.assign(new Error("HTTP 404"), { code: "PAGE_REFUSED" });
    await assert.rejects(take("https://93.184.216.34/gone"), /404/);
    assert.deepEqual(grab.walls(ws), [], "one page's 404 is no wall");
    fail = Object.assign(new Error("the steps reached a sign-in page (a password field)"), { code: "SIGNED_OUT" });
    await assert.rejects(take("https://93.184.216.34/feed"), /sign-in page/);
    assert.deepEqual(grab.walls(ws).map((w) => [w.host, w.mode]), [["93.184.216.34", "logged-out"]]);
    const before = tried;
    await assert.rejects(take("https://93.184.216.34/other"), /known wall in this job .*not tried again.*owner's Chrome.*grab <saved file> <out> --from <its url>/);
    assert.equal(tried, before, "the capture never started");
    fail = Object.assign(new Error("HTTP 404"), { code: "PAGE_REFUSED" });
    await assert.rejects(take("https://93.184.216.34/feed/post/1"), /404/);
    assert.equal(tried, before + 1, "a page under a logged-out wall (a post under a walled profile) is tried");
    fail = Object.assign(new Error("the steps reached a sign-in page (a password field)"), { code: "SIGNED_OUT" });
    // (the app: its wall stands until the owner signs in to it again, node run.js --app-login)
    await assert.rejects(take("https://93.184.216.34/app", { app: true }), /sign-in page/);
    await assert.rejects(take("https://93.184.216.34/app", { app: true }), /known wall in this job \(app.*--app-login/);
    assert.ok(appCapture.SESSION().startsWith(os.tmpdir()), `the test's state is a temp folder: ${appCapture.SESSION()}`);
    fs.mkdirSync(path.dirname(appCapture.SESSION()), { recursive: true });
    fs.writeFileSync(appCapture.SESSION(), "[]");
    fs.utimesSync(appCapture.SESSION(), new Date(), new Date(Date.now() + 60e3));
    const n = tried;
    await assert.rejects(take("https://93.184.216.34/app", { app: true }), /sign-in page/);
    assert.equal(tried, n + 1, "a sign-in since lifts the app's wall");
    await assert.rejects(take("https://93.184.216.34/other"), /known wall/, "a logged-out wall stays: its way past is the owner's Chrome");
  } finally {
    [appCapture.capturePage, appCapture.captureApp] = real;
    if (real[2] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real[2];
  }
});

test("grab: a 403 is asked once more with a referer, the page a capture found the file on (else its own site); a failed download names the ways past it", async () => {
  const ws = tmp("referer"), media = require("../lib/mediaDownload"), was = [media.downloadFile, process.env.FACTORY_WORKSPACE];
  process.env.FACTORY_WORKSPACE = ws;
  const png = path.join(ws, "src.png");
  ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=64x48", "-frames:v", "1", png]);
  const asked = [];
  media.downloadFile = async (url, file, o) => {
    asked.push([url, o.referer || ""]);
    if (/gone/.test(url)) throw Object.assign(new Error("HTTP 404"), { status: 404 });
    if (!o.referer) throw Object.assign(new Error("HTTP 403"), { status: 403 });
    fs.copyFileSync(png, file);
    return { type: "image/png", saved: true, bytes: fs.statSync(file).size, head: fs.readFileSync(file).subarray(0, 12) };
  };
  const take = (url, out) => grab.grab({ url, out: path.join(ws, "public", "media", out), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, open: true });
  try {
    fs.writeFileSync(path.join(ws, "grabbed.jsonl"), `${JSON.stringify({ by: "capture", kind: "image", file: "capture/1/a.jpg", url: "https://93.184.216.34/cdn/panel.png", page: "https://93.184.216.34/blog/post" })}\n`);
    await take("https://93.184.216.34/cdn/panel.png", "panel");
    await take("https://93.184.216.34/cdn/other.png", "other");
    assert.deepEqual(asked, [["https://93.184.216.34/cdn/panel.png", ""], ["https://93.184.216.34/cdn/panel.png", "https://93.184.216.34/blog/post"], ["https://93.184.216.34/cdn/other.png", ""], ["https://93.184.216.34/cdn/other.png", "https://93.184.216.34/"]]);
    await assert.rejects(take("https://93.184.216.34/gone.png", "gone"), /HTTP 404 for .*gone\.png: take the same thing from its page .*another outlet.*--from/);
    // (a file research listed on a page: --from names that page, its referer from the first ask and its credit)
    asked.length = 0;
    const o = grab.optionsOf(["https://93.184.216.34/cdn/hero.png", "public/media/hero", "--from", "https://203.0.113.9/help/article", "--seconds", "4"]);
    const r = await grab.grab({ ...o, out: path.join(ws, "public", "media", "hero"), open: true });
    assert.deepEqual(asked, [["https://93.184.216.34/cdn/hero.png", "https://203.0.113.9/help/article"]]);
    assert.deepEqual([r.kind, r.url, r.page, r.credit], ["image", "https://93.184.216.34/cdn/hero.png", "https://203.0.113.9/help/article", "203.0.113.9"]);
    assert.throws(() => grab.optionsOf(["https://93.184.216.34/cdn/hero.png", "o", "--from", "https://203.0.113.9/a", "--record"]), /--from names the page a file is on/);
  } finally {
    [media.downloadFile] = was;
    if (was[1] === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = was[1];
  }
});

test("grab --from: a capture Claude in Chrome saved comes in as the page it shows, its temp file gone; any other file, a lookalike or a link out of its folder is refused and left alone", async () => {
  const sharp = require("sharp");
  const ws = tmp("saved");
  const real = process.env.FACTORY_WORKSPACE;
  process.env.FACTORY_WORKSPACE = ws;
  const saves = fs.mkdtempSync(path.join(os.tmpdir(), "claude-chrome-screenshots-"));
  const png = path.join(saves, "screenshot-1.png");
  await sharp({ create: { width: 704, height: 1200, channels: 3, background: "#336" } }).png().toFile(png);
  const from = "https://www.instagram.com/p/abc/";
  const take = (file, page = from) => grab.grab(grab.optionsOf([file, path.join(ws, "public", "media", "ig"), "--from", page]));
  try {
    // (a wall the job met on that host is no bar: the saved capture is the way past it)
    fs.writeFileSync(path.join(ws, "walls.jsonl"), `${JSON.stringify({ host: "instagram.com", mode: "logged-out", url: from, why: "a sign-in page", at: new Date().toISOString() })}\n`);
    const r = await take(png);
    assert.deepEqual([r.kind, r.file, r.width, r.height, r.url, r.page, r.credit], ["page", "public/media/ig.png", 704, 1200, from, from, "instagram.com"]);
    assert.match(r.licence, /owner sees it in their own Chrome/);
    assert.ok(fs.existsSync(path.join(ws, "public", "media", "ig.png")) && !fs.existsSync(png), "copied in, the saved file deleted");
    const ledger = fs.readFileSync(path.join(ws, "grabbed.jsonl"), "utf8");
    assert.ok(!ledger.includes("claude-chrome-screenshots") && !ledger.includes(os.tmpdir()) && !ledger.includes(os.tmpdir().split(path.sep).join("/")), "no local path (it names the computer's user) in the ledger");
    const refused = async (file, why, re = /--from takes only a capture Claude in Chrome saved/) => { await assert.rejects(take(file), re, why); assert.ok(fs.existsSync(file), `${why}: left where it was`); };
    const outside = path.join(ws, "x.png");
    await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).png().toFile(outside);
    await refused(outside, "a file outside the saves");
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "claude-chrome-other-"));
    fs.copyFileSync(outside, path.join(other, "s.png"));
    await refused(path.join(other, "s.png"), "another temp folder");
    fs.mkdirSync(path.join(saves, "deep"));
    fs.copyFileSync(outside, path.join(saves, "deep", "s.png"));
    await refused(path.join(saves, "deep", "s.png"), "a folder inside the saves");
    fs.writeFileSync(path.join(saves, "s.txt"), "x");
    await refused(path.join(saves, "s.txt"), "no image's name");
    fs.writeFileSync(path.join(saves, "fake.png"), "<svg/> not a png");
    await refused(path.join(saves, "fake.png"), "a lookalike", /no JPEG or PNG/);
    const link = path.join(os.tmpdir(), `claude-chrome-screenshots-link${process.pid}`);
    fs.symlinkSync(ws, link, "junction");
    await refused(path.join(link, "x.png"), "a junction out of the temp folder");
    await assert.rejects(take(path.join(ws, "nope.png")), /no such file/);
    fs.copyFileSync(outside, path.join(saves, "s2.png"));
    await assert.rejects(take(path.join(saves, "s2.png"), "file:///etc/passwd"), /only http\(s\)/, "--from is a page's web address");
    assert.throws(() => grab.optionsOf([path.join(saves, "s2.png"), "o", "--from", from, "--record"]), /as it is: no other option/);
  } finally {
    if (real === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = real;
  }
});

test("grab: --tz takes an IANA zone for a post or a page, and reaches the tab as Emulation.setTimezoneOverride", async () => {
  assert.equal(grab.optionsOf(["https://x.com/a/status/1", "o", "--tz", "Asia/Kolkata"]).tz, "Asia/Kolkata");
  assert.equal(grab.optionsOf(["u", "o"]).tz, undefined);
  assert.throws(() => grab.optionsOf(["u", "o", "--tz", "Mars/Olympus"]), /--tz takes/);
  assert.throws(() => grab.optionsOf(["a.png", "o", "--from", "https://x.example/p", "--tz", "UTC"]), /--from/);
  const calls = [];
  const cdp = { userAgent: "", on() {}, off() {}, send: async (m, p) => { calls.push([m, p]); return { targetId: "t", sessionId: "s" }; } };
  await require("../lib/captureBrowser").openTab(cdp, { width: 550, height: 900, dpr: 1, mobile: false }, true, { tz: "Asia/Kolkata" });
  assert.deepEqual(calls.find(([m]) => m === "Emulation.setTimezoneOverride")[1], { timezoneId: "Asia/Kolkata" });
  calls.length = 0;
  await require("../lib/captureBrowser").openTab(cdp, { width: 550, height: 900, dpr: 1, mobile: false }, true);
  assert.ok(!calls.some(([m]) => m === "Emulation.setTimezoneOverride"), "no zone asked: the computer's own");
});

test("grab: a capture the capture verb made in the workspace's capture/ folder enters the ledger and stays; any other file is refused", async () => {
  const ws = tmp("own"), was = process.env.FACTORY_WORKSPACE;
  process.env.FACTORY_WORKSPACE = ws;
  try {
    fs.mkdirSync(path.join(ws, "capture/1"), { recursive: true });
    const png = path.join(ws, "capture/1/page.png");
    ffmpeg(["-f", "lavfi", "-i", "color=c=blue:size=64x48", "-frames:v", "1", png]);
    const other = path.join(ws, "elsewhere.png");
    fs.copyFileSync(png, other);
    const opts = (file) => ({ url: file, out: path.join(ws, "public/media/own"), at: null, seconds: 8, page: "card", quote: "", light: false, audio: false, pageAsked: false, from: "https://93.184.216.34/post" });
    await assert.rejects(grab.grab(opts(other)), /--from takes only/, "a file outside capture/ claims nothing");
    await grab.grab(opts(png));
    const [row] = grab.grabbed(ws);
    assert.deepEqual([row.kind, row.page, path.basename(row.file)], ["page", "https://93.184.216.34/post", "own.png"]);
    assert.ok(fs.existsSync(png), "the verb's own file is kept");
  } finally {
    if (was === undefined) delete process.env.FACTORY_WORKSPACE; else process.env.FACTORY_WORKSPACE = was;
  }
});
