// One way in (lib/make.js, node run.js --make): the request is checked before anything runs, the make's channel is this
// copy's own or one set up for it from its page by code (always passing the doctor; its director sets it up on the onboard skill), the make's
// settings are laid on it and written beside the make (never over channel.json), and the make makes its job and starts
// its director session on that channel.
const { withConfig } = require("./_env");
const fx = require("./_fixtures");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const config = require("../config");
const make = require("../lib/make");
const campaign = require("../lib/campaign");
const channelFile = require("../lib/channelFile");
const { configProblems } = require("../lib/doctor");

const fails = (made) => configProblems({ ...config, channel: made.channel, topics: made.topics }).filter((p) => p.level === "FAIL").map((p) => p.path);

const req = (args, o) => make.requestOf(make.rawOf(args), o);

test("one request, one check: the flags build the JSON --request reads, every problem said in plain words before anything runs; no idea is refused for the idea step", () => {
  const r = req(["--make", "a launch film", "--url", "https://github.com/acme/app", "--app", "http://localhost:8787/p/demo", "--form", "product", "--frame", "16:9", "--seconds", "45", "--channel", "new", "--own", "--check"]);
  assert.match(r.id, /^[0-9a-f]{10}$/);
  assert.deepEqual({ ...r, id: "" }, { id: "", idea: "a launch film", title: "a launch film", brief: "a launch film", url: "https://github.com/acme/app", app: "http://localhost:8787/p/demo", captures: "", form: "product", frame: "16:9", frames: [], seconds: 45, voice: "", music: "", channel: "new", own: true, check: true, ad: false, until: "", footage: [], examples: [], goal: "", audience: null, market: [], creative: {}, show: [], picks: {} });
  // (the one toggle, lib/campaign.js ad: --ad, or the studio's "This reel is an ad", rides to the run's campaign)
  assert.deepEqual([req(["--make", "x", "--ad"]).ad, make.campaignOf(req(["--make", "x", "--ad"]), { dir: "", hold: false }).ad], [true, true]);
  assert.equal(req(["--make", "x", "--app", "http://127.0.0.1:4850/#token=secret123"]).app, "http://127.0.0.1:4850/", "a studio key never reaches make.json");
  // (no idea is never inferred in the run: a page, footage or examples alone are refused with `missing`, for the idea step)
  for (const args of [["--make"], ["--make", "--url", "https://acme.example"], ["--make", "--footage", "clips"], ["--make", "--example", "https://www.instagram.com/reel/abc/"]]) {
    assert.throws(() => req(args), (e) => e.missing?.[0] === "idea" && /no idea yet/.test(e.message), args.join(" "));
  }
  assert.throws(() => req(["--make", "https://coslynx.com/"]), /The brief is a page's address/, "a page is never the brief, nor the title");
  assert.throws(() => make.requestOf({ idea: "x", picks: { idea: "the week's top question" }, title: "https://acme.example/" }), /The title is a page's address/);
  assert.equal(make.requestOf({ brief: "the owner's own", idea: "an agent's", picks: { idea: "why" } }).idea, "the owner's own", "the owner's brief is the idea");
  // (every problem in plain words, never a command line's flags; each field checked before the idea is asked for)
  const bad = (body) => { const f = path.join(require("node:os").tmpdir(), `req-${Math.random().toString(36).slice(2)}.json`); fs.writeFileSync(f, JSON.stringify(body)); try { return make.requestOf(make.rawOf(["--request", f])); } finally { fs.rmSync(f); } };
  assert.throws(() => bad({ form: "nope", brief: "x" }), (e) => /^The form is one of/.test(e.message) && !/--/.test(e.message));
  assert.throws(() => bad({ brief: "x", seconds: 3 }), (e) => /^The length is a whole number of seconds/.test(e.message) && !/--/.test(e.message));
  assert.throws(() => bad({ url: "ftp://x" }), (e) => /^The page address must start with http/.test(e.message) && !e.missing);
  assert.throws(() => bad({}), (e) => e.missing?.[0] === "idea");
  assert.deepEqual([bad({ brief: "x", ad: true }).ad, bad({ brief: "x", ad: "yes" }).ad], [true, false], "only a ticked box makes an ad");
  assert.throws(() => bad({ brief: "x", frames: ["9x16", "16:9"] }), /position 1 \("9x16"\) is not one of/, "a misspelt master frame is refused, never replaced by the next one");
  assert.deepEqual(bad({ brief: "x", frames: ["16:9", "9:16"] }).frames, ["16:9", "9:16"]);
  assert.deepEqual(req(["--make", "x", "--footage", "clips", "--footage", "head.mov"]).footage, [path.resolve("clips"), path.resolve("head.mov")], "each --footage one more");
  assert.deepEqual(req(["--make", "x", "--example", "https://www.instagram.com/reel/abc/", "--example", "ref.mp4"]).examples, ["https://www.instagram.com/reel/abc/", path.resolve("ref.mp4")], "a link kept, a file resolved");
  assert.throws(() => req(["--make", "x", "--example", "a.mp4", "--example", "b.mp4", "--example", "c.mp4", "--example", "d.mp4"]), /at most 3/);
  assert.throws(() => req(["--make", "x", "--form", "promo"]), /The form is one of/);
  assert.throws(() => req(["--make", "x", "--frame", "21:9"]), /The frame is one of/);
  assert.throws(() => req(["--make", "x", "--seconds", "400"]), /6-180/);
  assert.throws(() => req(["--make", "x", "--app", "localhost:3000"]), /The app address must start with http/);
  assert.throws(() => req(["--make", "x", "--publish"]), /--publish is no --make option/, "a make never posts");
  // (the market reels a pick takes after: at most two, each an address with why, never the brand's own page)
  const reels = [{ url: "https://www.instagram.com/reel/AAA/", why: "its hook: a thing everyone has seen" }];
  assert.deepEqual(bad({ brief: "x", market: reels }).market, reels);
  assert.throws(() => bad({ brief: "x", market: [...reels, ...reels, ...reels] }), /at most 2 market reels/);
  assert.throws(() => bad({ brief: "x", market: [{ url: "not a link", why: "w" }] }), /Each market reel is/);
  assert.throws(() => bad({ brief: "x", market: [{ url: "https://www.instagram.com/reel/AAA/" }] }), /Each market reel is/, "a reel with no why");
  const config = require("../config"), filled = make.requestOf({ brief: "x", market: reels }, { channel: config.channel });
  assert.equal(filled.picks.market, "named with the request", "a request's market reels with no why of a pick still ride in the system's pick");
  assert.match(require("../lib/campaign").askOf(filled).split("# The system's pick")[1], /- Takes after .*reel\/AAA\//);
  assert.throws(() => make.requestOf({ brief: "x", market: [{ url: "https://x.com/AcmeBrand/status/1", why: "w" }] }, { channel: { ...config.channel, accounts: { x: "@acmebrand" } } }), /never the brand's own page or account/);
  assert.throws(() => make.requestOf({ brief: "x", market: [{ url: "https://www.tiktok.com/@acme/video/1", why: "w" }] }, { channel: { ...config.channel, accounts: { tiktok: "https://tiktok.com/@acme" } } }), /own page or account/);
  assert.equal(make.requestOf({ brief: "x", market: [{ url: "https://x.com/rival/status/1", why: "w" }] }, { channel: { ...config.channel, accounts: { x: "@acmebrand" } } }).market.length, 1, "another account is a market reel");
  // (one id per request: two requests never share a folder; a request read again keeps its own)
  assert.notEqual(req(["--make", "x"]).id, req(["--make", "x"]).id, "the same words asked twice are two makes");
  assert.equal(make.requestOf(r).id, r.id);
  assert.equal(make.dirOf(r), path.join(require("../lib/util/paths").STATE_DIR, "makes", r.id));
  for (const n of [8, 15, 20, 30, 45, 90, 180]) {
    const { min, max } = campaign.spanOf(n);
    assert.ok(min >= 6 && max <= 180 && max - min >= 6 && max >= n, `${n}: ${min}-${max}`);
  }
  assert.equal(campaign.spanOf(5), null, "under 6 s is no reel");
});

test("a request's empty fields are filled from its channel, each named with its source; the owner's stay theirs; read again it is the same request; ask.md keeps the two apart", () => {
  const channel = { ...structuredClone(config.channel), site: { line: "more at acme.example", every: 4 } };
  const r = make.requestOf({ brief: "why clocks drift" }, { channel });
  assert.deepEqual([r.form, r.audience, r.frame, r.seconds], ["explainer", "creators", "9:16", 0]);
  assert.deepEqual(r.picks, {
    form: "the channel's form", audience: "the channel's main audience, listed first (also marketers, builders; \"all\" is every one at once)", frame: "the channel's frame",
    seconds: "30-120 s, the explainer form's band", voice: "the best hook take of jessica, liam, chris, auditioned when the script casts none", music: "a steady bed under the narration: chosen by ear at the sound step from the trending and library tracks, none of the last 8 reels' tracks",
    cta: "\"more at acme.example\", the channel's site line", mandatories: "none: the owner named none", mustNots: "none: the owner named none",
  });
  assert.deepEqual(make.requestOf(r, { channel }), r, "a field already picked keeps its value and its why");
  const own = make.requestOf({ brief: "x", form: "showreel", audience: "builders", frame: "16:9" }, { channel });
  assert.deepEqual([own.picks.form, own.picks.audience, own.picks.frame, own.picks.voice], [undefined, undefined, undefined, "none: the showreel form is cut to its music"]);
  assert.match(own.picks.music, /^the track up front, every cut on its beat: /, "the music's role is the form's lead");
  assert.match(make.requestOf({ brief: "x", ad: true }, { channel }).picks.music, /from the CC0 library and the owner's own tracks \(an ad\)/);
  assert.equal(make.requestOf({ brief: "x" }, { channel: { ...channel, brand: { voice: { narrator: "george" } } } }).picks.voice, "george, the brand's narrator");
  assert.throws(() => make.requestOf({ brief: "x", form: "showreel" }, { channel: { ...channel, house: { forms: ["explainer"] } } }), /The channel holds explainer: "showreel" is not one of its forms/, "the house's forms, before anything is written");
  assert.throws(() => make.requestOf({ brief: "x", seconds: 150 }, { channel: { ...channel, platforms: ["instagram", "x"] } }), /past x \(takes 140 s\)/, "a length the channel's platforms cannot take");
  const ask = campaign.askOf(r);
  const [owner, picked] = ask.split("# The system's pick");
  assert.match(owner, /^# The owner's ask\n[\s\S]*\nwhy clocks drift\n/);
  assert.doesNotMatch(owner, /Form|Audience|creators/, "a filled field is never the owner's");
  assert.match(picked, /- Form: explainer \(the channel's form\)\n- Frame: 9:16 \(the channel's frame\)\n- Length: 30-120 s, the explainer form's band\n- Audience: creators \(the channel's main audience/);
  assert.match(campaign.askOf({ idea: "the reveal", picks: { idea: "the week's top question" } }), /\(No brief: the idea is the system's pick, below\.\)[\s\S]*- Idea: the reveal \(the week's top question\)/);
  // (the page rule: the channel's own page is its brand and call to action, never the subject; another page is the idea's source)
  const page = { ...channel, product: { ...channel.product, url: "https://coslynx.com", pages: ["https://coslynx.com/pricing"] } };
  assert.deepEqual([make.ownPage("https://www.coslynx.com/", page), make.ownPage("https://coslynx.com/pricing", page), make.ownPage("https://coslynx.com/blog/a", page), make.ownPage("https://other.example", page)], [true, true, false, false]);
  assert.match(campaign.askOf({ brief: "x", url: "https://coslynx.com" }, { ownPage: true }), /- The brand's own page \(the close and its call to action, never the subject\): https:\/\/coslynx\.com/);
});

test("this copy's own channel takes the make's settings for this make only, and passes the doctor; channel.json is never written", async () => {
  const asked = req(["--make", "how the queue drains", "--frame", "16:9", "--seconds", "30", "--app", "http://localhost:3000"]);
  const base = await make.baseOf(asked, make.dirOf(asked), { newChannel: () => assert.fail("no call for a copy with a channel") });
  assert.equal(base.own, true);
  const r = make.requestOf(asked, { channel: base.channel });
  const made = make.compose(r, base);
  assert.deepEqual([made.channel.form, made.channel.frame, made.seconds, made.channel.product.app], ["explainer", "16:9", { min: 24, max: 30 }, "http://localhost:3000"]);
  assert.deepEqual(fails(made), []);
  assert.equal(config.channel.frame, "9:16", "the copy's own channel is as it was");
});

test("a channel set up for the make from its page alone, by code: its name, the brief as its topic, the brand kit read into the make's own brand/; it passes the doctor, for its director to set up on the onboard skill", async () => {
  const { newChannel, template } = require("../lib/makeChannel");
  const page = async (url) => ({ url, title: "Tallyline", text: "Open-source web analytics that shows revenue next to traffic." });
  const kit = { source: "https://github.com/acme/tallyline", palette: [{ hex: "#1B3C78", role: "accent" }], faces: {}, logo: {}, shots: [], files: [] };
  const read = [];
  const got = await newChannel({ url: "https://github.com/acme/tallyline", brief: "a launch film", form: "product", fetch: page, brandDir: "brand-dir", readBrand: async (url, o) => { read.push([url, o.dir]); return { kit, notes: [] }; } });
  assert.deepEqual(read, [["https://github.com/acme/tallyline", "brand-dir"]], "the brand is read from the product's page, into the make's own brand/");
  assert.deepEqual([got.channel.name, got.channel.topic, got.channel.brand.palette[0].hex, got.channel.form, got.channel.product.url], ["Tallyline", "a launch film", "#1B3C78", "product", "https://github.com/acme/tallyline"]);
  assert.ok(got.channel.audiences.length >= 1 && got.channel.subject.classes, "starting answers");
  assert.deepEqual(fails(got), []);
  const none = await newChannel({ url: "https://github.com/acme/tallyline", brief: "a launch film", form: "product", fetch: async () => { throw new Error("down"); }, brandDir: "brand-dir", readBrand: async () => { throw new Error("the page would not load"); } });
  assert.deepEqual([none.channel.name, none.channel.brand], ["github.com", template().channel.brand], "a page that cannot be read leaves its host as the name and the template's kit, never a stop");
  assert.deepEqual(fails(none), []);
});

test("the make: --check runs nothing and says the plan; a make makes its job and starts its director session on its own channel file", async () => {
  const built = { channel: { ...structuredClone(config.channel), name: "Tallyline", form: "product", product: { name: "Tallyline", url: "https://github.com/acme/tallyline", logo: "", pages: ["https://github.com/acme/tallyline"], feeds: [] } }, topics: structuredClone(config.topics) };
  // (a request file with its id, as the studio writes one: started again, it is the same make)
  const reqFile = path.join(fx.tmp("make-request"), "request.json");
  fs.writeFileSync(reqFile, JSON.stringify({ id: "a1b2c3d4e5", brief: "a launch film", url: "https://github.com/acme/tallyline", frame: "16:9", seconds: 45, channel: "new" }));
  const args = ["--make", "--request", reqFile];
  const lines = [];
  const launches = [];
  let builds = 0;
  const opts = { log: (l) => lines.push(l), check: async () => [], build: async () => { builds++; return built; }, stopAsked: () => false, launch: async (job, o) => { launches.push({ job, ...o }); return 0; } };
  assert.equal(await make.make([...args, "--check"], opts), 0);
  assert.deepEqual([launches.length, builds], [0, 0], "--check makes no call and runs nothing");
  assert.match(lines.join("\n"), /a channel is set up for it/);
  assert.match(lines.join("\n"), /the film: two sessions in the job's workspace, Prep \(.*the web\) then Build \(the picture and the sound; no web, no keys\), Claude Code \(.+ at .+\), up to 360 min in all/);
  assert.equal(await make.make(args, opts), 0);
  assert.equal(launches.length, 1);
  const { job, env } = launches[0];
  const file = env.FACTORY_CHANNEL_FILE;
  assert.equal(path.dirname(file), make.dirOf({ id: "a1b2c3d4e5" }));
  const { data } = channelFile.read(file);
  assert.deepEqual([data.channel.name, data.channel.frame, data.channel.form], ["Tallyline", "16:9", "product"]);
  assert.equal(path.dirname(job), require("../lib/directorSession").JOBS);
  const brief = JSON.parse(fs.readFileSync(path.join(job, "brief.json"), "utf8"));
  assert.deepEqual([brief.brief, brief.idea, brief.url, brief.form, brief.frame, brief.seconds, brief.channel, brief.newChannel], ["a launch film", "a launch film", "https://github.com/acme/tallyline", "product", "16:9", 45, file, true], "a channel started from the page: its director sets it up first");
  assert.equal(brief.picks.form, "the channel's form", "the form the owner left empty is the made channel's, said, never forced by the page");
  assert.match(fs.readFileSync(path.join(job, "ask.md"), "utf8"), /The brand's own page \(the close and its call to action, never the subject\): https:\/\/github\.com\/acme\/tallyline[\s\S]*# The system's pick\n[\s\S]*- Form: product \(the channel's form\)/);
  assert.equal(require("../lib/queue").load().items.find((x) => x.dir === job).status, "making", "the studio lists it as being made");
  // (asked again: the same make, on the channel it kept; no second setup call)
  await make.make(args, opts);
  assert.equal(builds, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(launches.at(-1).job, "brief.json"), "utf8")).newChannel, true, "its director never recorded the setup: the retry sets it up again");
  const kept = req(args), dirKept = make.dirOf(kept);
  assert.equal((await make.baseOf(kept, dirKept)).fresh, true);
  fs.writeFileSync(path.join(dirKept, "onboarded"), "");
  assert.equal((await make.baseOf(kept, dirKept)).fresh, undefined, "once recorded (makeChannel.record) it is kept as it is");
  fs.rmSync(path.join(dirKept, "onboarded"));
  // (a problem stops it before it runs, one line each)
  lines.length = 0;
  assert.equal(await make.make(args, { ...opts, check: async () => ["the app at http://localhost:1 does not answer: start it first"] }), 1);
  assert.match(lines.join("\n"), /STOPS IT: the app at http:\/\/localhost:1 does not answer/);
  assert.equal(launches.length, 2);
  // (and it leaves its reason as a run the studio shows, begun, failed at the preflight and ended; --check leaves none)
  const events = require("../lib/events");
  const runList = () => require("../lib/studio/runs").runList();
  const was = runList().length;
  assert.equal(await make.make([...args, "--check"], { ...opts, check: async () => ["the app does not answer"] }), 1);
  assert.equal(runList().length, was, "--check changes nothing");
  assert.equal(await make.make(args, { ...opts, check: async () => ["the app at http://localhost:1 does not answer: start it first", "no library"] }), 1);
  const stopped = runList()[0];
  assert.ok(stopped.endedAt && !stopped.live, "the refused make is a run that ended");
  const saved = require("../lib/studio/runs").readJsonl(path.join(events.RUN_DIR, `${stopped.run}.jsonl`)).find((l) => l.kind === "error");
  assert.deepEqual([saved.step, saved.code], ["preflight", "PRECHECK"]);
  assert.match(saved.message, /does not answer: start it first; no library/);
  // (footage given: copied into the job's workspace, where every verb reads, and listed there in its brief; none it can read stops it)
  const clip = path.join(make.dirOf(kept), "..", "own.png");
  fs.mkdirSync(path.dirname(clip), { recursive: true });
  fs.writeFileSync(clip, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const flags = ["--make", "a launch film", "--url", "https://github.com/acme/tallyline", "--frame", "16:9", "--seconds", "45", "--channel", "new", "--footage", clip];
  await make.make(flags, opts);
  const ws = path.join(launches.at(-1).job, "agent-pdoom");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(launches.at(-1).job, "brief.json"), "utf8")).footage, [path.join(ws, "footage", "owner", "own.png")]);
  assert.ok(fs.existsSync(path.join(ws, "footage", "owner", "own.png")));
  // (and the make's campaign rides to its session: every verb's brief, and what the debug report scrubs)
  const campaign = JSON.parse(launches.at(-1).env.FACTORY_CAMPAIGN);
  assert.deepEqual([campaign.make, campaign.brief, campaign.footage, path.dirname(campaign.dir)], [true, "a launch film", [clip], path.dirname(dirKept)]);
  assert.notEqual(campaign.dir, dirKept, "a new request, a new make: never a folder another make holds");
  assert.deepEqual(require("../lib/campaign").of(campaign).footage, [clip], "as the run reads it");
  assert.match((await make.problemsOf({ channel: null }, { footage: [path.join(path.dirname(clip), "none.mp4")] }, { hearing: async () => [], prune: async () => {}, engine: () => "" })).join("\n"), /none of the footage given is a video/);
});

test("an empty --make: the idea step picks the reel first (injected here, never a session), then the make goes on with the request it recorded; none recorded, nothing is made", async () => {
  const launches = [], asked = [];
  const opts = { log: () => {}, check: async () => [], stopAsked: () => false, launch: async (job) => { launches.push(job); return 0; } };
  assert.equal(await make.make(["--make", "--check"], { ...opts, pick: () => assert.fail("--check runs nothing") }), 0);
  assert.equal(await make.make(["--make", "--footage", "x.mp4"], { ...opts, pick: async (ask) => { asked.push(ask); return ""; } }), 1);
  assert.deepEqual([asked[0].footage, launches.length], [["x.mp4"], 0], "the owner's fields go to the idea step; nothing recorded, nothing made");
  const file = path.join(fx.tmp("picked"), "request.json");
  fs.writeFileSync(file, JSON.stringify({ id: "0123456789", idea: "Why the sale ends at midnight", picks: { idea: "the week's top question" } }));
  assert.equal(await make.make(["--make"], { ...opts, pick: async () => file }), 0);
  const job = launches[0];
  assert.match(fs.readFileSync(path.join(job, "ask.md"), "utf8"), /\(No brief: the idea is the system's pick, below\.\)[\s\S]*- Idea: Why the sale ends at midnight \(the week's top question\)/);
  assert.equal(require("../lib/queue").load().items.find((x) => x.dir === job).title, "Why the sale ends at midnight");
});

test("a make clears the finished jobs before it measures the disk; --check clears nothing", async () => {
  let pruned = 0;
  const deps = { hearing: async () => [], prune: async () => { pruned++; }, engine: () => "" };
  await make.problemsOf({ channel: null }, { check: true }, deps);
  assert.equal(pruned, 0, "--check changes nothing");
  await make.problemsOf({ channel: null }, {}, deps);
  assert.equal(pruned, 1);
});

test("a make with an example file: its looks and motion are measured, and the run's target films are the owner's example, not the global bar", { skip: !(fx.hasFfmpeg && fx.hasFfprobe) }, async () => {
  const ex = fx.makeVideo(path.join(fx.tmp("make-example"), "like-this.mp4"), { size: "108x192", seconds: 4, color: "navy" });
  let env;
  const opts = { log: () => {}, check: async () => [], stopAsked: () => false, launch: async (job, o) => { env = o.env; return 0; } };
  assert.equal(await make.make(["--make", "like this one", "--example", ex, "--example", "https://www.instagram.com/reel/abc/"], opts), 0);
  const was = process.env.FACTORY_CAMPAIGN;
  process.env.FACTORY_CAMPAIGN = env.FACTORY_CAMPAIGN;
  try {
    const grammar = require("../lib/mediums").targetGrammar();
    assert.deepEqual(grammar.films.map((f) => f.slug), [require("../lib/examples").slugOf(ex, 0)], "the file is measured and is the target; the link is the director's to study");
    assert.match(require("../lib/examples").lines()[0], /^- example-1-\w+ \(like-this\.mp4\): an example to make this reel like \(study only: never its footage, words or marks\)\.$/);
  } finally {
    if (was === undefined) delete process.env.FACTORY_CAMPAIGN; else process.env.FACTORY_CAMPAIGN = was;
  }
});

test("a make refused for disk names the finished reels the factory parks by itself", async () => {
  const deps = { hearing: async () => [], prune: async () => {}, engine: () => "", preflight: async () => [], parked: (check) => (check ? "the factory parks the oldest finished reels waiting for sign-off by itself: a, b" : "") };
  await withConfig({ "machine.minFreeGB": 1e6 }, async () => {
    assert.match((await make.problemsOf({ channel: null }, { check: true }, deps)).join(" | "), /only .* GB free.*parks the oldest finished reels.*a, b/s);
    assert.doesNotMatch((await make.problemsOf({ channel: null }, {}, deps)).join(" | "), /parks the oldest/);
  });
});

test("the studio's Stop reaches a make before its director starts: nothing is run", async () => {
  const launches = [];
  const opts = { log: () => {}, check: async () => [], launch: async (job) => { launches.push(job); return 0; } };
  assert.equal(await make.make(["--make", "a stop test film", "--url", "https://acme.example/stop"], { ...opts, stopAsked: () => true }), 130);
  assert.equal(launches.length, 0);
});


test("a make keeps its session env in the job (resume.json); --resume goes on with only a paused film, on exactly that env, in a fresh session", async () => {
  const queue = require("../lib/queue");
  let made;
  const opts = { log: () => {}, check: async () => [], stopAsked: () => false, launch: async (job, o) => { made = { job, ...o }; return 130; } };
  assert.equal(await make.make(["--make", "a film to pause and resume", "--url", "https://acme.example/resume"], opts), 130);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(made.job, make.RESUME), "utf8")), made.env);
  const key = queue.load().items.find((x) => x.dir === made.job).key;
  const lines = [], launches = [];
  const ropts = { log: (l) => lines.push(l), launch: async (job, o) => { launches.push({ job, ...o }); return 0; } };
  // (a film still being made, or one that ended, is no paused film)
  assert.equal(await make.resume(made.job, ropts), 2);
  assert.match(lines.pop(), /is making, not paused: nothing to resume/);
  queue.update(key, { status: "paused", pausedBy: "window", reason: "past the window" });
  assert.equal(await make.resume(made.job, ropts), 0);
  assert.deepEqual(launches, [{ job: path.resolve(made.job), env: made.env, resume: true }]);
  assert.match(lines.at(-2), /^Resuming .* in its Prep \(paused: past the window\)\.$/, "no brief.md yet: Prep goes on");
  // (Prep's brief.md alone is no hand-over: Build cannot make the film's clock)
  fs.writeFileSync(path.join(made.job, "brief.md"), "# Brief\n");
  queue.update(key, { status: "paused", pausedBy: "window", reason: "past the window" });
  assert.equal(await make.resume(made.job, ropts), 0);
  assert.match(lines.at(-2), /^Resuming .* in its Prep \(paused: past the window\)\.$/, "no timeline yet: Prep goes on");
  launches.pop();
  // (brief.md and the timeline beside it: the make goes on in its Build)
  const clock = path.join(require("../lib/agentWorkspace").workspaceOf(made.job), "timeline");
  fs.mkdirSync(clock, { recursive: true });
  fs.writeFileSync(path.join(clock, "timeline.json"), "{}");
  queue.update(key, { status: "paused", pausedBy: "window", reason: "past the window" });
  assert.equal(await make.resume(made.job, ropts), 0);
  assert.match(lines.at(-2), /^Resuming .* in its Build \(paused: past the window\)\.$/);
  launches.pop();
  // (a job with no resume.json, one made with node run.js job new, goes on on this copy's channel)
  queue.update(key, { status: "paused" });
  fs.rmSync(path.join(made.job, make.RESUME));
  assert.equal(await make.resume(made.job, ropts), 0);
  assert.deepEqual(launches.pop(), { job: path.resolve(made.job), env: {}, resume: true });
  assert.match(lines.at(-2), /in its Build on this copy's channel/);
  // (a job whose make channel is gone is failed, so the studio never starts it again at every tick)
  queue.update(key, { status: "paused" });
  fs.writeFileSync(path.join(made.job, make.RESUME), JSON.stringify({ FACTORY_CHANNEL_FILE: path.join(made.job, "gone", "channel.json") }));
  assert.equal(await make.resume(made.job, ropts), 2);
  assert.equal(launches.length, 1);
  assert.equal(queue.load().items.find((x) => x.key === key).status, "failed");
});

test("--resume: a factory run that died (still making, its session's settings in the job, no run live) is settled and goes on at once; a job of the old make-film path is failed, to be started again", async () => {
  const queue = require("../lib/queue"), ds = require("../lib/directorSession");
  const job = async (brief) => { let j; await make.make(["--make", brief, "--url", "https://acme.example/dead"], { log: () => {}, check: async () => [], stopAsked: () => false, launch: async (dir) => { j = dir; return 130; } }); return j; };
  const launches = [], ropts = { log: () => {}, launch: async (dir, o) => { launches.push({ dir, ...o }); return 0; } };
  const dead = await job("a film whose run was killed");
  fs.writeFileSync(path.join(dead, "session-settings.json"), "{}");
  assert.equal(await make.resume(dead, ropts), 0);
  assert.equal(launches.length, 1);
  assert.equal(queue.load().items.find((x) => x.dir === dead).pausedBy, "error");
  const old = await job("a film of the old path");
  fs.writeFileSync(path.join(old, "voice.json"), "{}");
  queue.update(`reel:director:${path.basename(old)}`, { status: "paused", pausedBy: "window" });
  assert.ok(ds.oldPath(old));
  assert.equal(await make.resume(old, ropts), 2);
  assert.equal(launches.length, 1);
  const it = queue.load().items.find((x) => x.dir === old);
  assert.deepEqual([it.status, /start it again/.test(it.error)], ["failed", true]);
});

test("a make may end at its storyboard: until is board or left out, and rides in the campaign", () => {
  assert.equal(req(["--make", "a reel", "--until", "board"]).until, "board");
  assert.equal(make.requestOf({ brief: "a reel" }).until, "");
  assert.throws(() => make.requestOf({ brief: "a reel", until: "stills" }), /"until" is "board"/);
  assert.equal(make.campaignOf(req(["--make", "a reel", "--until", "board"]), { dir: "", hold: false }).until, "board");
  assert.ok(!("until" in make.campaignOf(make.requestOf({ brief: "a reel" }), { dir: "", hold: false })));
});
