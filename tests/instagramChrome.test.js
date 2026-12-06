require("./_env"); // isolated even when run on its own
// Posting through Claude in Chrome (lib/instagramChrome.js): the session is faked (opus.runOnce), the gate is real. The
// caption check runs in a page made of plain objects, Share is reached only through the gate's GO, and publishNow
// weighs every outcome.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { tmp, withSettings } = require("./_fixtures");
const opus = require("../lib/opus");
const queue = require("../lib/queue");
const ig = require("../lib/instagramChrome");

const CAPTION = "Why the bridge sang.\n\nIt was the wind, not the steel.\n\n#bridges #physics";

/** A page whose top dialog's Share button carries `caption` in its React context (null: no Share on the page). */
function pageWith(caption) {
  const share = { innerText: "Share", children: [], getBoundingClientRect: () => ({ width: 40, height: 20 }), closest() { return this; }, __reactFiber$x: { memoizedProps: {}, return: { memoizedProps: { value: { caption } }, return: null } } };
  const dialog = { querySelectorAll: () => (caption === null ? [] : [share]) };
  return { document: { querySelectorAll: () => [dialog] } };
}

/** A session that types `typed`, runs the CHECK script in pageWith(typed), opens the gate, and replies `reply(answer)`. */
function session(typed, reply, seen = {}) {
  return async (args, opts) => {
    Object.assign(seen, { args, opts, prompt: opts.input, files: fs.readdirSync(opts.cwd).sort() });
    const script = opts.input.split("\n").find((l) => l.startsWith("(() => { const read"));
    const gate = vm.runInNewContext(script, pageWith(typed));
    seen.answers = [];
    for (let i = 0; i < (seen.visits || 1); i++) seen.answers.push(await (await fetch(gate)).text());
    if (seen.throwAfter) throw seen.throwAfter;
    return { text: JSON.stringify(reply(seen.answers[0])) };
  };
}
const said = (a) => ({ browser: "connected", stage: a.startsWith("GO") ? "confirm" : "gate", uploaded: true, coverSet: true, shareClicked: a.startsWith("GO"), shared: a.startsWith("GO"), error: "", detail: a.slice(0, 40) });

function files() {
  const dir = tmp("chrome-post");
  const reel = path.join(dir, "reel.mp4");
  const cover = path.join(dir, "cover.jpg");
  fs.writeFileSync(reel, "mp4");
  fs.writeFileSync(cover, "jpg");
  return { files: [reel], cover, caption: CAPTION };
}

test("chrome post: the session's data turns on Instagram's AI label while the aiLabel switch is on (the default), and says off when it is off", () => {
  const args = { account: "brand", cover: false, lines: ["A caption."], gate: "http://127.0.0.1:1/gate" };
  assert.match(ig.postInput(args), /^- AI label: on$/m);
  assert.match(ig.postInput({ ...args, aiLabel: false }), /^- AI label: off$/m);
  withSettings({ "switches.aiLabel": false }, () => assert.match(ig.postInput(args), /^- AI label: off$/m));
});

test("chrome post: a reel narrated by a generated voice gets the AI label whatever the aiLabel switch says; one read by the brand or its speaker follows the switch", async () => {
  const { aiLabelFor } = require("../lib/checkpoints");
  const job = (provider) => { const d = tmp("ai-label"); if (provider) fs.writeFileSync(path.join(d, "voice.json"), JSON.stringify({ provider })); return d; };
  await withSettings({ "switches.aiLabel": false, "channel.accounts.instagram": "the_channel" }, async () => {
    assert.deepEqual(["elevenlabs", "local", "own", "speaker", null].map((p) => aiLabelFor(job(p))), [true, true, false, false, false]);
    const broken = job(null);
    fs.writeFileSync(path.join(broken, "voice.json"), "{ not json");
    assert.equal(aiLabelFor(broken), true, "a voice.json that does not read fails closed: labelled");
    const piece = files(), seen = {};
    fs.writeFileSync(path.join(path.dirname(piece.files[0]), "voice.json"), JSON.stringify({ provider: "openrouter" }));
    await new ig.ChromePublisher({ run: session(CAPTION, said, seen) }).publish(piece, { dryRun: false });
    assert.match(seen.prompt, /^- AI label: on$/m, "the posting session turns it on");
  });
  assert.equal(aiLabelFor(job(null)), true, "the switch on: every reel");
});

test("chrome post: the CHECK script reads the composer's caption in the page and names its hash in the gate's address; none when it cannot be read", () => {
  const script = ig.checkScript("http://127.0.0.1:1/gate/n0nce");
  assert.ok(!script.includes("\n"), "one line, handed to javascript_tool as given");
  assert.equal(vm.runInNewContext(script, pageWith("Why  the\nbridge sang. ")), `http://127.0.0.1:1/gate/n0nce/${ig.captionHash("Why the bridge sang.")}`, "spacing aside");
  assert.equal(vm.runInNewContext(script, pageWith(null)), "http://127.0.0.1:1/gate/n0nce/none");
  assert.equal(vm.runInNewContext(script, pageWith("")), "http://127.0.0.1:1/gate/n0nce/none", "an empty caption is no caption");
  assert.notEqual(ig.captionHash("a caption"), ig.captionHash("a caption."));
});

test("chrome post: the session's reply is checked at the trust boundary", () => {
  assert.deepEqual(ig.replyOf({ browser: "none" }).browser, "none");
  const r = ig.replyOf({ stage: "x".repeat(99), uploaded: "yes", shared: 1, error: "rm -rf", detail: "a\n\nb" });
  assert.deepEqual([r.stage.length, r.uploaded, r.shared, r.error, r.detail], [40, false, false, "", "a b"]);
  assert.equal(ig.replyOf(null).error, "other", "no reply that reads");
});

test("chrome post: the session may only post: its tools, its folder holding the reel and its cover alone, its prompt kept to instagram.com and naming no one", async () => {
  await withSettings({ "channel.accounts.instagram": "the_channel" }, async () => {
    const seen = {};
    const pub = new ig.ChromePublisher({ run: session(CAPTION, said, seen) });
    assert.deepEqual(await pub.publish(files(), { dryRun: false }), { shared: true });
    const allowed = seen.args.slice(seen.args.indexOf("--allowedTools") + 1, seen.args.indexOf("--disallowedTools"));
    assert.deepEqual(allowed, ig.POST_TOOLS);
    assert.ok(!allowed.includes("Read"), "Read is in the tool set for the upload, never allowed past the session's folder");
    assert.deepEqual(seen.args.slice(seen.args.indexOf("--tools"), seen.args.indexOf("--tools") + 2), ["--tools", "Read"]);
    for (const t of ["browser_batch", "upload_image", "shortcuts_execute", "switch_browser"]) assert.ok(seen.args.includes(`mcp__claude-in-chrome__${t}`), t);
    assert.ok(seen.args.includes("--chrome") && seen.args.includes("--safe-mode"));
    assert.deepEqual(seen.files, ["cover.jpg", "reel.mp4"]);
    assert.ok(!fs.existsSync(seen.opts.cwd), "the folder goes after the session");
    assert.ok(seen.prompt.startsWith(require("../lib/directorSession").skillSection("post", "Post the reel")), "its steps are the post skill's Post the reel, word for word");
    assert.match(seen.prompt, /Open only pages of https:\/\/www\.instagram\.com\//);
    assert.match(seen.prompt, /https:\/\/www\.instagram\.com\/the_channel\//);
    assert.ok(seen.prompt.includes(JSON.stringify(CAPTION.split("\n"))), "the caption's lines, fenced");
    assert.doesNotMatch(`${seen.prompt} ${seen.args.join(" ")}`, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, "no email address, the owner's least of all");
  });
});

test("chrome post: a reel cut to an Instagram track goes up without its bed, the track attached from Instagram's music at its start; its bedded reel only when the composer cannot give it", async () => {
  await withSettings({ "channel.accounts.instagram": "the_channel" }, async () => {
    const piece = files();
    fs.writeFileSync(path.join(path.dirname(piece.files[0]), "reel.nobed.mp4"), "bare");
    // (an unbound twin is refused: the sidecar binds it to this reel's bytes)
    fs.writeFileSync(path.join(path.dirname(piece.files[0]), "reel.nobed.json"), JSON.stringify({ reel: require("../lib/util/hash").fileHash(piece.files[0])?.sha1 }));
    const seen = {};
    const pub = new ig.ChromePublisher({ run: session(CAPTION, (a) => ({ ...said(a), music: "attached" }), seen) });
    const music = { id: "x", title: "Funkytown", artist: "Lipps Inc.", start: 63.9, instagram: true };
    assert.deepEqual(await pub.publish({ ...piece, music }, { dryRun: false }), { shared: true, music: "attached" });
    assert.deepEqual(seen.files, ["cover.jpg", "reel-bed.mp4", "reel.mp4"]);
    assert.match(seen.prompt, /search "Funkytown Lipps Inc\."/);
    assert.match(seen.prompt, /exactly "Funkytown" by "Lipps Inc\."/);
    assert.match(seen.prompt, /start at 1:03/);
    assert.match(seen.prompt, /give\s+reel-bed\.mp4 to the file input in step 3 instead of reel\.mp4/);
    // (a track from the library's own files, or no twin: the prompt is the one before)
    const plain = {};
    await new ig.ChromePublisher({ run: session(CAPTION, said, plain) }).publish({ ...files(), music: { ...music, instagram: undefined } }, { dryRun: false });
    assert.deepEqual(plain.files, ["cover.jpg", "reel.mp4"]);
    assert.doesNotMatch(plain.prompt, /MUSIC: search/);
    assert.match(plain.prompt, /^- Track: none/m);
  });
});

test("chrome post: only the gate's GO lets Share be pressed, after onBeforeShare; another caption, an unreadable one, a dry run, a stop or a hold never get one", async () => {
  await withSettings({ "channel.accounts.instagram": "the_channel" }, async () => {
    const run = async (typed, opts = {}, seen = {}) => {
      let marked = 0;
      const pub = new ig.ChromePublisher({ run: session(typed, opts.reply || said, seen) });
      let res = null;
      let err = null;
      try { res = await pub.publish(files(), { dryRun: !!opts.dryRun, onBeforeShare: () => { marked++; if (opts.held) throw Object.assign(new Error("held"), { code: "ABORTED", held: true }); }, shouldStop: () => !!opts.stop }); } catch (e) { err = e; }
      return { res, err, marked, pub, answers: seen.answers };
    };
    const ok = await run(CAPTION);
    assert.deepEqual([ok.res, ok.marked, ok.pub.shareClicked, ok.answers[0].slice(0, 2)], [{ shared: true }, 1, true, "GO"]);
    const other = await run("Why the bridge sang, almost.", {}, { visits: 1 });
    assert.deepEqual([other.marked, other.pub.shareClicked, other.pub.uploaded, other.err.code], [0, false, true, undefined], "another caption: a failed step, after the upload");
    assert.match(other.answers[0], /^STOP: the caption Instagram would post is not the reel's/);
    const unread = await run(null);
    assert.deepEqual([unread.marked, unread.err.code], [0, "CAPTION_UNVERIFIED"]);
    const dry = await run(CAPTION, { dryRun: true });
    assert.deepEqual([dry.res, dry.marked], [{ shared: false, dryRun: true, screenshot: null }, 0]);
    assert.match(dry.answers[0], /^DRY RUN/);
    const stopped = await run(CAPTION, { stop: true });
    assert.equal(stopped.err.code, "ABORTED");
    const held = await run(CAPTION, { held: true });
    assert.deepEqual([held.marked, held.pub.shareClicked, held.err.held], [1, false, true], "a hold set during the upload stops it at the gate");
    // (the gate answers once: a second visit after a STOP, with the right caption typed since, still hears STOP)
    const seen = { visits: 2 };
    let marked = 0;
    const pub = new ig.ChromePublisher({ run: async (args, opts) => {
      const script = opts.input.split("\n").find((l) => l.startsWith("(() => { const read"));
      const first = await (await fetch(vm.runInNewContext(script, pageWith("a wrong caption")))).text();
      const again = await (await fetch(vm.runInNewContext(script, pageWith(CAPTION)))).text();
      Object.assign(seen, { first, again });
      return { text: JSON.stringify(said(again)) };
    } });
    await assert.rejects(pub.publish(files(), { dryRun: false, onBeforeShare: () => { marked++; } }));
    assert.equal(seen.again, seen.first);
    assert.equal(marked, 0);
  });
});

test("chrome post: after the GO the reel may be live whatever ends the session; before it, no browser, logged out, another account and a changed page say nothing of the reel", async () => {
  await withSettings({ "channel.accounts.instagram": "the_channel" }, async () => {
    const fails = async (run) => { const pub = new ig.ChromePublisher({ run }); try { await pub.publish(files(), { dryRun: false, onBeforeShare: () => {} }); } catch (e) { return { e, pub }; } assert.fail("no failure"); };
    const died = await fails(session(CAPTION, said, { throwAfter: Object.assign(new Error("claude -p timed out"), { code: "PLAN_LIMIT" }) }));
    assert.equal(died.pub.shareClicked, true);
    const silent = await fails(session(CAPTION, () => ({ browser: "connected", stage: "share", uploaded: true, shared: false })));
    assert.deepEqual([silent.pub.shareClicked, silent.pub.shared], [true, false]);
    assert.match(silent.e.message, /did not confirm/);
    const reply = (r) => async () => ({ text: JSON.stringify({ browser: "connected", ...r }) });
    for (const [r, code] of [[{ browser: "none" }, "NO_BROWSER"], [{ stage: "profile", error: "account" }, "IG_ACCOUNT"], [{ stage: "profile", error: "logged_out" }, undefined], [{ stage: "crop", uploaded: true, error: "ui_changed" }, "UI_CHANGED"]]) {
      const { e, pub } = await fails(reply(r));
      assert.equal(e.code, code, JSON.stringify(r));
      assert.equal(pub.shareClicked, false);
      assert.equal(pub.uploaded, r.uploaded === true, "the file had reached Instagram only when the session says so");
    }
    // (Share pressed with no GO, against its rules: taken as live, and recorded as the GO would have)
    let marked = 0;
    const rogue = new ig.ChromePublisher({ run: reply({ stage: "share", uploaded: true, shareClicked: true }) });
    await assert.rejects(rogue.publish(files(), { dryRun: false, onBeforeShare: () => { marked++; } }));
    assert.deepEqual([rogue.shareClicked, marked], [true, 1]);
  });
  await withSettings({ "channel.accounts.instagram": "" }, async () => {
    await assert.rejects(new ig.ChromePublisher({ run: () => assert.fail("no session") }).publish(files(), { dryRun: false }), (e) => e.code === "IG_ACCOUNT" && e.reason === "unset");
  });
});

test("chrome post: publishNow posts through it: rendered -> sharing at the GO -> posted, its Share recorded; a session that dies after the GO leaves it unconfirmed", async (t) => {
  const factory = require("../lib/index");
  const keep = opus.runOnce;
  t.after(() => { opus.runOnce = keep; });
  await withSettings({ "channel.accounts.instagram": "the_channel", "instagram.postHours": "", "instagram.dailyCap": 50, "instagram.minGapMinutes": 0 }, async () => {
    const piece = (id) => {
      const dir = tmp(`job-${id}`);
      const reel = path.join(dir, "reel.mp4");
      fs.writeFileSync(reel, "mp4");
      const key = queue.key(`origin/${id}.md`, id, "reel");
      queue.add({ key, id, format: "reel", status: "rendered", dir, upload: [reel], cover: "", caption: CAPTION, title: id, origin: `origin/${id}.md` });
      return key;
    };
    const entry = (key) => queue.load().items.find((x) => x.key === key);
    const ok = piece("chrome-ok");
    let atGate = null;
    opus.runOnce = session(CAPTION, (a) => { atGate = entry(ok).status; return said(a); });
    assert.deepEqual(await factory.publishNow({ dryRun: false, id: "chrome-ok" }), { shared: true });
    assert.equal(atGate, "sharing", "marked before Share could be pressed");
    assert.equal(entry(ok).status, "posted");
    assert.ok(queue.wasShared(ok));
    const lost = piece("chrome-lost");
    opus.runOnce = session(CAPTION, said, { throwAfter: new Error("claude -p timed out after 1200s") });
    assert.equal(await factory.publishNow({ dryRun: false, id: "chrome-lost" }), null);
    assert.equal(entry(lost).status, "unconfirmed", "never posted again automatically");
    const wrong = piece("chrome-wrong");
    opus.runOnce = session("another caption", said);
    assert.equal(await factory.publishNow({ dryRun: false, id: "chrome-wrong" }), null);
    assert.deepEqual([entry(wrong).status, entry(wrong).publishAttempts, queue.wasShared(wrong)], ["rendered", 1, false], "a failed step after the upload: one attempt");
    for (const k of [wrong]) queue.hold(entry(k).id, "test over");
  });
});
