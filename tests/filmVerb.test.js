// The film verb: footage allowed only on its route, a render refused off the timeline's frames, the beats joined in
// timeline order with their frames summed, cues in film time and the media log written; posts baked as page data.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const hf = require("../lib/util/hfguard");
const film = require("../lib/film");

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const PAGE = (body) => `<!doctype html><html><head><script src="vendor/gsap.min.js"></script></head><body><div id="main" data-composition-id="main" data-start="0" data-duration="1" data-width="1080" data-height="1920">${body}</div><script>window.__timelines = { main: gsap.timeline({ paused: true }) };</script></body></html>`;
// (a solid clip of `n` frames at 30 fps)
const clip = (file, n, colour = "red", size = "108x192") => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=${colour}:s=${size}:r=30`, "-frames:v", String(n), "-pix_fmt", "yuv420p", "-c:v", "libx264", file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
};
const TIMELINE = { fps: 30, seconds: 0.5, beats: [{ id: "B1", start: 0, frames: 6 }, { id: "B2", start: 0.2, frames: 4 }, { id: "B3", start: 1 / 3, frames: 5 }], lines: [], words: [{ w: "Happy?", start: 0.25, end: 0.3, line: 0 }] };
const workspace = (name) => { const ws = tmp(name); write(path.join(ws, "timeline/timeline.json"), JSON.stringify(TIMELINE)); return ws; };

test("a <video> plays on a Build film's routes (film render, and the gate's still, motion and render where a timeline is), never on a page with no timeline; only the footage a page names is staged", () => {
  const ws = workspace("film-video");
  const VIDEO = PAGE('<video class="clip" src="media/demo.mp4" muted data-start="0" data-duration="1"></video>');
  write(path.join(ws, "hf/b1/index.html"), VIDEO);
  write(path.join(ws, "public/media/demo.mp4"), "x");
  write(path.join(ws, "public/media/other.mp4"), "x");
  assert.throws(() => hf.checkBeat(ws, "b1"), /a video or audio element/);
  const plain = tmp("film-video-plain");
  write(path.join(plain, "hf/b1/index.html"), VIDEO);
  assert.throws(() => hf.run(["render", "b1"], { workspace: plain, spawn: () => assert.fail("never rendered") }), /a video or audio element/);
  // (a Build film's still: baked data, the page as long as its beat, the clip staged beside it)
  let page = null, clipStaged = false;
  hf.run(["still", "b1", "--at", "0.1"], { workspace: ws, spawn: (bin, args) => {
    if (args[1] === "browser") return { status: 0, stdout: process.execPath };
    const dir = args.find((a) => typeof a === "string" && fs.existsSync(path.join(a, "index.html")));
    if (dir) { page = fs.readFileSync(path.join(dir, "index.html"), "utf8"); clipStaged = fs.existsSync(path.join(dir, "media/demo.mp4")); }
    return { status: 1, stdout: "", stderr: "stub" };
  } });
  assert.match(page || "", /data-duration="0\.2"/, "6 frames at 30 fps");
  assert.ok(clipStaged, "the named clip is staged for the still");
  assert.ok(fs.existsSync(path.join(ws, "out/beats/shared/data.js")), "the still bakes the film's data first");
  assert.equal(hf.bannedIn("<audio src='media/x.wav'>")?.what.startsWith("a video or audio"), true);
  assert.equal(hf.bannedIn("<audio src='media/x.wav'>", true), null);
  const staged = hf.entriesOf(ws, "b1", { media: true }).map(([r]) => r);
  assert.ok(staged.includes("media/demo.mp4"), "the named clip is staged");
  assert.ok(!staged.includes("media/other.mp4"), "an unnamed clip is not");
  // (a cut-out the page plays, HF.cutout(host, 'media/<clip>-<f>'): its lift matte's frames and their twin, data for HF.data)
  write(path.join(ws, "public/media/demo-3.matte.json"), JSON.stringify({ frames: 2, fps: 30, from: 0.1 }));
  write(path.join(ws, "public/media/demo-3.matte/0001.png"), "x");
  write(path.join(ws, "public/media/demo-3.matte/0002.png"), "x");
  write(path.join(ws, "hf/b1/index.html"), PAGE(`<video id="a" class="clip" src="media/demo.mp4" muted data-start="0" data-duration="1"></video><script>HF.cutout('#front', 'media/demo-3');</script>`));
  const cut = new Map(hf.entriesOf(ws, "b1", { media: true }));
  assert.ok(cut.has("media/demo-3.matte/0001.png") && cut.has("media/demo-3.matte/0002.png"), "the mattes are staged");
  const twin = cut.get("media/demo-3.matte.json.js");
  assert.match(typeof twin === "function" ? twin() : "", /window\.__hfData\["media\/demo-3\.matte\.json"\] = \{"frames":2/);
  write(path.join(ws, "hf/b1/index.html"), VIDEO);
  // (a clip in the beat's own folder: footage only on this route)
  write(path.join(ws, "hf/b1/own.mp4"), "x");
  assert.doesNotThrow(() => hf.checkBeat(ws, "b1", { media: true }));
  assert.throws(() => hf.checkBeat(ws, "b1"), /html, css, js, json, svg, pictures and fonts only/);
  // (the rest of the gate holds on this route too)
  write(path.join(ws, "hf/b1/index.html"), PAGE('<video src="https://x.example/a.mp4"></video>'));
  assert.throws(() => hf.checkBeat(ws, "b1", { media: true }), /a URL/);
  assert.equal(hf.bannedIn("g = { ws: [] }"), null, "a script's key ws: is no socket address");
  assert.equal(hf.bannedIn("new WebSocket('wss://x')")?.what, "a URL");
});

// HyperFrames stubbed: its render writes a clip of `frames`; the page read answers `read`.
const stub = (frames, read = { warnings: [] }) => (bin, args, o) => {
  if (args[1] === "browser") return { status: 0, stdout: process.execPath };
  if (args[0] === hf.HF_BIN && args[1] === "render") {
    assert.equal(o.env.HYPERFRAMES_NO_TELEMETRY, "1");
    assert.ok(args.includes("--fps") && args[args.indexOf("--fps") + 1] === "30");
    assert.match(fs.readFileSync(path.join(args[2], "index.html"), "utf8"), /data-duration="0\.13333333333333333"/, "the page's length is the beat's frames over the fps");
    assert.match(fs.readFileSync(path.join(args[2], "index.html"), "utf8"), /Content-Security-Policy/);
    clip(args[args.indexOf("-o") + 1], frames, "red", "1080x1920");
    return { status: 0, stdout: "" };
  }
  if (/hf-tweens\.js$/.test(args[0])) return { status: 0, stdout: JSON.stringify(read) };
  return spawnSync(bin, args, o);
};

test("film render refuses and deletes a render whose frame count is not the timeline's; a right one writes its cues and media beside it", { timeout: 120000 }, () => {
  const ws = workspace("film-render");
  write(path.join(ws, "hf/b2/index.html"), PAGE('<img src="media/still.png"><script src="shared/data.js"></script><script>const post = "tw-x-dark";</script>'));
  write(path.join(ws, "public/media/still.png"), "x");
  assert.throws(() => film.render(ws, "b2", { spawn: stub(5) }), (e) => e.refused && /rendered 5 frames.*asks 4 frames/.test(e.message));
  assert.ok(!fs.existsSync(path.join(ws, "out/film/b2.mp4")), "the wrong render is deleted");
  assert.throws(() => film.render(ws, "b9", { spawn: stub(4) }), /no beat "b9".*b1, b2, b3 or film/);
  assert.deepEqual(film.partOf(TIMELINE, "film"), { id: "film", page: "film", start: 0, frames: 15 }, "the whole page is the timeline's frames");
  const cues = [{ t: 0.1, kind: "impact", what: "lands", weight: 1 }];
  const r = film.render(ws, "b2", { spawn: stub(4, { filmCues: cues, warnings: ["TEXT-SMALL 0.00 s: x"] }) });
  assert.match(r.text, /4 frames .* 1 cue\(s\)/);
  assert.match(r.text, /film: b2 TEXT-SMALL/);
  const side = JSON.parse(fs.readFileSync(path.join(ws, "out/film/b2.json"), "utf8"));
  assert.deepEqual([side.id, side.start, side.frames, side.cues], ["B2", 0.2, 4, cues]);
  assert.ok(side.media.includes("still.png"), side.media.join());
  assert.ok(fs.existsSync(path.join(ws, "out/beats/shared/data.js")), "render bakes the page data first");
  const none = film.render(ws, "b2", { spawn: stub(4, { tweens: [], warnings: [] }) });
  assert.match(none.text, /NO-CUES/);
  // (the gate's whole list on film render too: the page's own texts, kept beside the mp4 for the other beats' REPEAT-TEXT)
  const texts = [{ text: "Nearly 45% of recommended Instagram Reels", from: 0, to: 0.13, el: "#claim", box: [100, 1150, 900, 1300], px: 48, saidOk: true }, { text: "Nearly 45% of Instagram Reels", from: 0, to: 0.13, el: "#label", box: [100, 400, 900, 500], px: 60 }];
  const same = film.render(ws, "b2", { spawn: stub(4, { tweens: [], filmCues: cues, texts, warnings: [] }) });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "out/film/b2.json"), "utf8")).texts, texts);
  assert.doesNotMatch(same.text, /SAME-WORDS/, "together under 0.5 s: no repeat");
});

test("film join: the beats in timeline order, each frame-checked, their sum the film; contact sheet, cues in film time, the media log", { timeout: 120000 }, () => {
  const ws = workspace("film-join");
  // (each beat's page, and its render's record of what it was made from)
  const frames = { b1: 6, b2: 4, b3: 5 };
  for (const p of Object.keys(frames)) write(path.join(ws, "hf", p, "index.html"), PAGE(`<p>${p}</p>`));
  const inputs = (p) => hf.inputsOf(p, film.entriesFor(ws, p, frames[p] / 30));
  const side = (page, o) => write(path.join(ws, "out/film", `${page}.json`), JSON.stringify({ inputs: inputs(page), ...o }));
  // (written out of order: the timeline orders them)
  clip(path.join(ws, "out/film/b3.mp4"), 5, "blue");
  clip(path.join(ws, "out/film/b1.mp4"), 6, "red");
  clip(path.join(ws, "out/film/b2.mp4"), 3, "lime");
  side("b1", { cues: [{ t: 0.1, kind: "whoosh", what: "push", seconds: 0.4 }], media: ["a.jpg"] });
  side("b2", { cues: [{ t: 0.05, kind: "impact", label: "lands", weight: 0.8 }], media: ["a.jpg", "tw-x-dark"] });
  side("b3", { cues: [], media: ["demo.mp4"] });
  assert.throws(() => film.join(ws), (e) => e.refused && /b2\.mp4 has 3 frames, the timeline gives B2 4/.test(e.message));
  clip(path.join(ws, "out/film/b2.mp4"), 4, "lime");
  const r = film.join(ws);
  assert.match(r.text, /15 frames/);
  assert.equal(film.framesOf(path.join(ws, "out/film-silent.mp4")).frames, 15);
  // (frame 6 opens B2, frame 10 B3: their colours)
  const px = (n) => [...spawnSync("ffmpeg", ["-v", "error", "-i", path.join(ws, "out/film-silent.mp4"), "-vf", `select=eq(n\\,${n}),scale=1:1`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout];
  const [r5, g6, b10] = [px(5)[0], px(6)[1], px(10)[2]];
  assert.ok(r5 > 200 && g6 > 200 && b10 > 200, `${px(5)} ${px(6)} ${px(10)}`);
  assert.ok(fs.statSync(path.join(ws, "out/contact.jpg")).size > 0);
  const cues = JSON.parse(fs.readFileSync(path.join(ws, "out/cues.json"), "utf8"));
  assert.deepEqual(cues, [{ t: 0.1, kind: "whoosh", beat: "B1", label: "push", seconds: 0.4 }, { t: 0.25, kind: "impact", beat: "B2", label: "lands", weight: 0.8 }]);
  const log = JSON.parse(fs.readFileSync(path.join(ws, "out/film-silent.mp4.json"), "utf8"));
  assert.deepEqual(log.media.loaded, ["a.jpg", "demo.mp4", "tw-x-dark"]);
  assert.deepEqual(log.beats.map((b) => b.id), ["B1", "B2", "B3"]);
  // (a page changed after its render: its frames are not what it now says)
  write(path.join(ws, "hf/b3/index.html"), PAGE("<p>b3, rewritten</p>"));
  assert.throws(() => film.join(ws), (e) => e.refused && /out\/film\/b3\.mp4 is older than hf\/b3/.test(e.message));
});

test("film bake: each captured post's card as live HTML with its CSS scoped, in data the gate passes and the page reads back exactly", () => {
  const ws = workspace("film-bake");
  const dom = path.join(ws, "public/media/tw-x-dark.dom");
  write(path.join(dom, "components.json"), JSON.stringify({ components: [{ id: "card-1", file: "card-1.html", role: "card" }] }));
  const html = '<article class="c1"><span class="c2">Read https://t.co/x, location.reload() and fetch(it) <b>now</b></span></article>';
  write(path.join(dom, "card-1.html"), html);
  write(path.join(dom, "style.css"), ".c1{color:red}.c2,.c3{font-weight:700}");
  write(path.join(ws, "public/dom/app/components.json"), JSON.stringify({ components: [{ id: "nav-1", file: "nav-1.html", role: "nav" }] }));
  const { file, posts } = film.bake(ws);
  assert.deepEqual(posts, ["tw-x-dark"], "a snapshot with no card is no post");
  const text = fs.readFileSync(file, "utf8");
  assert.equal(hf.bannedIn(text), null, "data is never read as a reach off the page");
  const window = {};
  vm.runInNewContext(text, { window });
  assert.equal(window.FILMDATA.posts["tw-x-dark"].html, html);
  assert.equal(window.FILMDATA.posts["tw-x-dark"].css, ".post-tw-x-dark .c1{color:red}.post-tw-x-dark .c2,.post-tw-x-dark .c3{font-weight:700}");
  assert.deepEqual(JSON.parse(JSON.stringify(window.FILMDATA.beats)), TIMELINE.beats);
  assert.equal(window.FILMDATA.fps, 30);
  // (each word's caption page, by the subtitler's rules: hf-kit's captions group on it)
  assert.deepEqual(JSON.parse(JSON.stringify(window.FILMDATA.words)), [{ ...TIMELINE.words[0], cap: 0 }]);
});

test("film join refuses while a refusing check's line stands in a beat's side file; a kept line in its notes.md, quoting the ask, lets it through without a render", { timeout: 120000 }, () => {
  const ws = workspace("film-refuse");
  const frames = { b1: 6, b2: 4, b3: 5 };
  for (const p of Object.keys(frames)) {
    write(path.join(ws, "hf", p, "index.html"), PAGE(`<p>${p}</p>`));
    clip(path.join(ws, "out/film", `${p}.mp4`), frames[p]);
  }
  const side = (page, warnings) => write(path.join(ws, "out/film", `${page}.json`), JSON.stringify({ inputs: hf.inputsOf(page, film.entriesFor(ws, page, frames[page] / 30)), cues: [], media: [], warnings }));
  const same = 'SAME-WORDS 4.20-6.10 s: #claim "Nearly 45%" and #hf-cap "Nearly 45%" say one thing';
  side("b1", ["TEXT-SMALL 0.00 s: x", "kept EDGE-WORDS (the judges see it, the owner's ask, clause 1): fine"]);
  side("b2", [same]);
  side("b3", ["TEXT-CUT 0.50-1.00 s: #box \"Nearly 45%\" is cut short", "EMPTY-PLACE 0.5 s: the bottom 40% of the frame has nothing placed in it (a report)"]);
  assert.throws(() => film.join(ws), (e) => e.refused && /2 check line\(s\) refuse it/.test(e.message) && e.message.includes(`b2: ${same}`) && /b3: TEXT-CUT/.test(e.message) && !/TEXT-SMALL|b1:|EMPTY-PLACE/.test(e.message));
  assert.ok(!fs.existsSync(path.join(ws, "out/film-silent.mp4")), "refused before the cut");
  write(path.join(ws, "ask.md"), "A reel on the Reels ranking, the claim shown twice on purpose as a chorus\n");
  write(path.join(ws, "out/beats/b2/notes.md"), '- kept SAME-WORDS: "the claim shown twice on purpose": the owner asked for the chorus\n');
  write(path.join(ws, "out/beats/b3/notes.md"), '- kept TEXT-CUT: "a breath": too short to cite\n');
  assert.throws(() => film.join(ws), (e) => /1 check line\(s\)/.test(e.message) && /b3: TEXT-CUT/.test(e.message) && !/b2:/.test(e.message));
  side("b3", []);
  const joined = film.join(ws).text;
  assert.match(joined, /15 frames/);
  // (the join keeps the job's audit, its usage.json with the kit-use ledger, and the film's looks for the next reels)
  for (const f of ["audit.md", "usage.json", "looks.json"]) assert.ok(fs.existsSync(path.join(ws, f)), f);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ws, "usage.json"), "utf8")).kits.beats, ["b1", "b2", "b3"]);
});
