require("./_env"); // isolated even when run on its own
// channel.json (lib/channelFile.js): laid over config.js's channel and topics, an object key by key and a list whole;
// a file that cannot be read is a FAIL that stops every run; a wrong value it gives is named as channel.json's.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const channelFile = require("../lib/channelFile");
const doctor = require("../lib/doctor");

const fileWith = (text) => { const f = path.join(tmp("chan"), "channel.json"); fs.writeFileSync(f, text); return f; };

test("channel.json: objects merge key by key, a list or a value is replaced whole, and config.js's own values stay where it says nothing", () => {
  const base = { channel: { name: "A", site: { line: "x", every: 3 }, audiences: [{ key: "a" }, { key: "b" }] }, topics: { subreddits: ["one"] }, budgets: { m: 1 } };
  const config = structuredClone(base);
  channelFile.apply(config, fileWith(JSON.stringify({ channel: { name: "B", site: { every: 5 }, audiences: [{ key: "c" }] }, topics: { subreddits: [] } })));
  assert.deepEqual(config.channel, { name: "B", site: { line: "x", every: 5 }, audiences: [{ key: "c" }] });
  assert.deepEqual(config.topics.subreddits, []);
  assert.deepEqual(config.budgets, base.budgets);
  assert.deepEqual(Object.keys(config), ["channel", "topics", "budgets"], "the note on the file is out of the settings' sight");
  assert.equal(config.channelFile.gives("channel.site.every"), true);
  assert.equal(config.channelFile.gives("channel.site.line"), false);
  assert.equal(channelFile.apply(structuredClone(base), path.join(tmp("none"), "channel.json")).channelFile.problem, null, "no file: config.js as it is");
});

test("channel.json: a file that is not a JSON object of channel and topics is a problem, never a quiet fall back", () => {
  for (const [text, want] of [["{ name: 1 ", /not JSON/], ["[1]", /JSON object/], ['{"channel":{},"budgets":{}}', /"budgets"/], ['{"channel":"x"}', /"channel" must be an object/]]) {
    assert.match(channelFile.read(fileWith(text)).problem, want, text);
  }
  assert.deepEqual(channelFile.read(fileWith('{"channel":{"name":"x"}}')), { data: { channel: { name: "x" }, version: channelFile.VERSION }, was: 1 });
  assert.deepEqual(channelFile.read(fileWith(`{"version":${channelFile.VERSION},"channel":{"name":"x"}}`)), { data: { version: channelFile.VERSION, channel: { name: "x" } }, was: null });
});

test("channel.json: the doctor checks what it gives with every other setting, and a file it cannot read stops the run", () => {
  const config = structuredClone(require("../config"));
  channelFile.apply(config, fileWith(JSON.stringify({ channel: { brand: { palette: [{ hex: "red", role: "accent" }] } } })));
  const bad = doctor.checkConfig(config).filter((r) => r.level === "FAIL");
  assert.deepEqual(bad.map((r) => r.name), ["channel.json channel.brand"]);
  assert.match(bad[0].fix, /on the studio's Channel page, or in channel\.json/);
  const broken = structuredClone(require("../config"));
  channelFile.apply(broken, fileWith("{"));
  assert.deepEqual(doctor.configProblems(broken).filter((p) => p.level === "FAIL").map((p) => p.path), ["channel.json"]);
  assert.match(doctor.checkConfig(broken).find((r) => r.name === "channel.json").fix, /move it aside and run npm start: the studio's onboarding writes a new one/);
});

test("channel.json: written with only its two parts; the tests read none", () => {
  const f = path.join(tmp("chan"), "channel.json");
  channelFile.write({ channel: { name: "x" }, budgets: { m: 1 } }, f);
  assert.deepEqual(JSON.parse(fs.readFileSync(f, "utf8")), { version: channelFile.VERSION, channel: { name: "x" } });
  assert.equal(channelFile.fileOf(), null, "FACTORY_CHANNEL_FILE=none in tests/_env.js");
  assert.throws(() => channelFile.write({ channel: {} }), /none/);
});

test("channel.json: a save writes only what differs from config.js, refuses what the doctor fails, and a save of config.js's own values removes the file", () => {
  const config = structuredClone(require("../config"));
  channelFile.apply(config, null);
  const f = path.join(tmp("chan"), "channel.json");
  const edited = { channel: { ...structuredClone(config.channel), name: "Rouge", brand: { ...config.channel.brand, palette: [{ hex: "#C8324A", role: "accent" }] } }, topics: { subreddits: ["MakeupAddiction"] } };
  assert.deepEqual(channelFile.save(config, edited, doctor.configProblems, f).problems, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(f, "utf8")), { version: channelFile.VERSION, channel: { name: "Rouge", brand: { palette: [{ hex: "#C8324A", role: "accent" }] } }, topics: { subreddits: ["MakeupAddiction"] } });
  assert.equal(config.channel.name, "Rouge", "laid on the running config");
  const before = fs.readFileSync(f, "utf8");
  const bad = channelFile.save(config, { channel: { brand: { palette: [{ hex: "red", role: "accent" }] } }, topics: {} }, doctor.configProblems, f);
  assert.deepEqual(bad.problems.map((p) => p.path), ["channel.brand"]);
  assert.equal(fs.readFileSync(f, "utf8"), before, "nothing written");
  assert.deepEqual(channelFile.save(config, structuredClone(config.channelFile.base), doctor.configProblems, f).problems, []);
  assert.equal(fs.existsSync(f), false, "config.js's own channel again: no file");
  assert.equal(config.channelFile.data, null, "and none said to be there");
});

test("channel.json: changed on disk while it is open (an edit by hand), it is laid on again from config.js's own values; unchanged, nothing moves", () => {
  const config = { channel: { name: "A", site: { line: "x", every: 3 } }, topics: { subreddits: ["one"] } };
  const f = fileWith(JSON.stringify({ channel: { name: "B", site: { every: 5 } } }));
  channelFile.apply(config, f);
  assert.equal(channelFile.refresh(config).channel.name, "B", "unchanged: as read");
  const stamp = config.channelFile.stamp;
  fs.writeFileSync(f, JSON.stringify({ channel: { name: "Hand-edited" } }));
  fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
  channelFile.refresh(config);
  assert.deepEqual(config.channel, { name: "Hand-edited", site: { line: "x", every: 3 } }, "a value the file no longer gives is config.js's again");
  assert.notEqual(config.channelFile.stamp, stamp);
  fs.rmSync(f);
  channelFile.refresh(config);
  assert.deepEqual([config.channel.name, config.channelFile.data, config.channelFile.stamp], ["A", null, null], "the file gone: config.js's own channel");
});

test("channel.json: the previous release's file (no version) migrates in memory on load, passes the doctor, and the file is not written", () => {
  const f = path.join(tmp("chan"), "channel.json");
  fs.copyFileSync(path.join(__dirname, "fixtures", "channel-v1.json"), f);
  const before = fs.readFileSync(f, "utf8");
  const config = structuredClone(require("../config"));
  channelFile.apply(config, f);
  assert.equal(config.channelFile.problem, null);
  assert.deepEqual(doctor.configProblems(config).filter((p) => p.level === "FAIL"), []);
  assert.equal(fs.readFileSync(f, "utf8"), before, "reading writes nothing");
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ["channel.json"], "and leaves no backup");
  assert.equal(channelFile.read(f).data.version, channelFile.VERSION);
  // (the contact address the last release asked for is dropped: every fetch names the product and our site)
  assert.ok(!("contactUrl" in channelFile.read(f).data.channel) && !("contactUrl" in config.channel));
  // (and the subject's music mood words: the board picks the track by ear, for the sound plan's lead)
  assert.ok("moodWords" in JSON.parse(before).channel.subject && !("moodWords" in channelFile.read(f).data.channel.subject) && !("moodWords" in config.channel.subject));
  // the next real save keeps the old file beside the new one and writes the newest shape
  assert.deepEqual(channelFile.save(config, { channel: { name: "Saved" } }, () => []), { problems: [] });
  assert.equal(JSON.parse(fs.readFileSync(f, "utf8")).version, channelFile.VERSION);
  const backup = fs.readdirSync(path.dirname(f)).find((n) => /^channel\.json\.v1-\d{4}-\d\d-\d\d$/.test(n));
  assert.equal(fs.readFileSync(path.join(path.dirname(f), backup), "utf8"), before, "a dated backup of the old file");
});

test("channel.json: a version-3 file's accent becomes the brand kit's accent colour, and the file is not written", () => {
  const f = fileWith(JSON.stringify({ version: 3, channel: { accent: "#b4f03c", name: "A" } }));
  const before = fs.readFileSync(f, "utf8");
  const got = channelFile.read(f).data;
  assert.deepEqual(got.channel, { name: "A", brand: { palette: [{ hex: "#B4F03C", role: "accent" }] } });
  assert.equal(got.version, channelFile.VERSION);
  assert.equal(fs.readFileSync(f, "utf8"), before);
});

test("channel.json: 1.1.0's demo workspace address (version 5) becomes app with demo true, and passes the doctor", () => {
  const got = channelFile.read(fileWith(JSON.stringify({ version: 5, channel: { product: { app: "http://localhost:3000", demo: "https://demo.example.com/" } } }))).data;
  assert.deepEqual(got.channel.product, { app: "https://demo.example.com/", demo: true });
  assert.deepEqual(channelFile.read(fileWith(JSON.stringify({ version: 5, channel: { product: { app: "http://localhost:3000", demo: "" } } }))).data.channel.product, { app: "http://localhost:3000", demo: false });
  const f = fileWith(JSON.stringify({ version: 5, channel: { product: { demo: "https://demo.example.com/" } } }));
  const config = structuredClone(require("../config"));
  channelFile.apply(config, f);
  assert.deepEqual(doctor.configProblems(config).filter((p) => p.level === "FAIL" && /product/.test(p.path)), []);
});

test("channel.json: a version-7 file's topic lanes and subject word lists are dropped on read, so it passes the doctor with no unknown setting", () => {
  const f = path.join(tmp("chan"), "channel.json");
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "channel.json"), "utf8"));
  const dead = { offLimits: { scares: ["recall*"] }, insider: "x", insiderScope: "x", insiderHosts: ["a.example"], insiderWords: [], jargon: ["x"], plainWords: [], everyday: ["x"], words: { names: [], terms: ["x"] }, pegSpared: { things: [], phrases: [] }, cliches: { pictures: "", scenes: [] }, reframeExamples: [] };
  fs.writeFileSync(f, JSON.stringify({ version: 7, channel: { ...old.channel, subject: { ...old.channel.subject, ...dead } }, topics: { ...old.topics, lanes: { demand: true }, trendsGeos: ["US"], bankFile: "state/topics/bank.json" } }));
  const config = structuredClone(require("../config"));
  channelFile.apply(config, f);
  assert.deepEqual(Object.keys(config.topics).sort(), ["feeds", "subreddits"]);
  assert.deepEqual(Object.keys(config.channel.subject).sort(), ["classes", "commonWords", "nearMisses", "scope", "stakes", "viewerWorld"]);
  assert.deepEqual(doctor.configProblems(config).filter((p) => p.level === "FAIL" || p.unknown), []);
});

test("channel.json: an older version runs every step in order; a newer one than the code reads is a FAIL", () => {
  const f = fileWith(JSON.stringify({ channel: { accent: "#123456", name: "A" } }));
  const steps = [
    (d) => ({ ...d, channel: { ...d.channel, brand: { accent: d.channel.accent }, accent: undefined } }),
    (d) => ({ ...d, channel: { ...d.channel, name: `${d.channel.name}!` } }),
  ];
  const before = fs.readFileSync(f, "utf8");
  const config = { channel: {}, topics: {} };
  channelFile.apply(config, f, steps);
  assert.equal(fs.readFileSync(f, "utf8"), before, "the file is as it was");
  assert.deepEqual(JSON.parse(JSON.stringify(config.channelFile.data)), { channel: { name: "A!", brand: { accent: "#123456" } }, version: 3 });
  assert.equal(config.channel.brand.accent, "#123456", "the run reads the new shape");
  assert.match(channelFile.read(fileWith(JSON.stringify({ version: channelFile.VERSION + 1, channel: {} }))).problem, /newer than this copy's code reads.*npm run update/);
  assert.match(channelFile.read(fileWith('{"version":"2"}')).problem, /whole number/);
});

test("channel.json: the product app's address keeps no studio key, on read and on write", () => {
  assert.equal(channelFile.noToken("http://127.0.0.1:4850/#token=abc_DEF-1"), "http://127.0.0.1:4850/");
  assert.equal(channelFile.noToken("http://127.0.0.1:4850/#/run/x&token=abc"), "http://127.0.0.1:4850/#/run/x");
  assert.equal(channelFile.noToken("https://app.example.com/a?b=1"), "https://app.example.com/a?b=1");
  const f = fileWith(JSON.stringify({ channel: { product: { app: "http://127.0.0.1:4850/#token=secret123" } } }));
  assert.equal(channelFile.read(f).data.channel.product.app, "http://127.0.0.1:4850/");
  channelFile.write({ channel: { product: { app: "http://localhost:4850/#token=secret123" } } }, f);
  assert.doesNotMatch(fs.readFileSync(f, "utf8"), /token=/);
});

test("an older release's saved studio key: every make.json, saved prompt and log under state/ loses it at the first run, once", () => {
  const state = tmp("token-sweep");
  const files = {
    "makes/abc/make.json": JSON.stringify({ brief: "x", app: "http://127.0.0.1:4848/#token=SECRETKEY1" }),
    "jobs/j1/agent-pdoom/agent-system.0123456789ab.md": "Open the studio at http://127.0.0.1:4848/#token=SECRETKEY2 and record it.",
    "jobs/j1/judged/send-final/prompt.md": "nothing to strip",
    "media/frame.png": "#token=binary-not-swept",
  };
  for (const [rel, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(state, rel)), { recursive: true }); fs.writeFileSync(path.join(state, rel), s); }
  const changed = channelFile.sweepTokens(state).map((p) => path.relative(state, p).split(path.sep).join("/")).sort();
  assert.deepEqual(changed, ["jobs/j1/agent-pdoom/agent-system.0123456789ab.md", "makes/abc/make.json"]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(state, "makes/abc/make.json"), "utf8")).app, "http://127.0.0.1:4848/");
  assert.equal(fs.readFileSync(path.join(state, "jobs/j1/agent-pdoom/agent-system.0123456789ab.md"), "utf8"), "Open the studio at http://127.0.0.1:4848/ and record it.");
  assert.equal(fs.readFileSync(path.join(state, "media/frame.png"), "utf8"), "#token=binary-not-swept", "only saved text");
  fs.writeFileSync(path.join(state, "makes/abc/make.json"), "#token=again");
  assert.deepEqual(channelFile.sweepTokens(state), [], "once a copy: its marker holds");
});
