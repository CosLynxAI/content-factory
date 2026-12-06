require("./_env"); // isolated even when run on its own
// The studio's New reel, its reel pages and its Taste page in a real browser: the New reel form takes focus on its first
// field, says each file's problem as it is chosen and keeps what was typed when its start is refused; a copy with no
// channel starts its first reel from a brief; a reel page says what the reel was made without, shows its own
// frame whole and no job slug; Home says why a make that failed its pre-checks stopped
// ; the Taste page offers the principles of a board's notes to keep or drop.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp, hasChrome } = require("./_fixtures");
const events = require("../lib/events");
const taste = require("../lib/taste");
const uploads = require("../lib/studio/uploads");
const { createStudio } = require("../lib/studio/server");
const { ffmpeg } = require("../lib/util/media");

const DEMO = path.join(__dirname, "..", "fixtures", "studio-demo", "demo-reel");
const NAME = "2026-10-18-reel-demo-000000";
const skip = !hasChrome && "needs Google Chrome";

/** A jobs folder holding the demo job (16:9 cover and film, its log adding `lines`), and the studio over it. */
async function openStudio({ lines = [], wide = false, files = {}, paused = false, hearing = async () => [], doctor = async () => [] } = {}) {
  const jobs = tmp("jobs");
  const dir = path.join(jobs, NAME);
  fs.cpSync(DEMO, dir, { recursive: true });
  if (wide) {
    ffmpeg(["-f", "lavfi", "-i", "color=c=0x3355aa:s=160x90:d=1", "-frames:v", "1", path.join(dir, "cover.jpg")]);
    ffmpeg(["-f", "lavfi", "-i", "color=c=0x3355aa:s=160x90:d=1:r=10", "-pix_fmt", "yuv420p", "-c:v", "libx264", path.join(dir, "reel.mp4")]);
  }
  for (const [rel, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, rel), text);
  if (lines.length) fs.appendFileSync(path.join(dir, "events.jsonl"), lines.map((l) => `${JSON.stringify({ t: new Date().toISOString(), job: NAME, ...l })}\n`).join(""));
  if (paused) require("../lib/queue").add({ key: `reel:director:${NAME}`, id: NAME, format: "reel", title: "Revenue next to traffic", dir, status: "paused", pausedBy: "stop", reason: "stopped by you" });
  const studio = createStudio({ token: "t0ken", jobs, spawnRun: () => 999999, tickMs: 60000, hearing, doctor });
  await studio.listen(0);
  return studio;
}

async function withPage(studio, hash, fn) {
  const browser = await require("puppeteer-core").launch({ executablePath: require("../lib/util/chrome").googleChrome(), headless: true, userDataDir: tmp("chrome"), args: ["--no-first-run", "--no-default-browser-check"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 1000 });
    await page.goto(`http://127.0.0.1:${studio.port()}/#${hash}&token=t0ken`);
    await fn(page);
  } finally {
    await browser.close();
    await studio.close();
  }
}

test("New reel: focus on the brief, each file checked as it is chosen, a copy with no channel asks for something to make the reel of, and a refused start keeps what was typed", { skip, timeout: 120000 }, async () => {
  const was = uploads.MAX_BYTES.footage;
  uploads.MAX_BYTES.footage = 1024 * 1024;
  // (the local hearing's models take up to a minute to load: here a few seconds, with one line to say)
  const studio = await openStudio({ hearing: () => new Promise((r) => setTimeout(() => r(["local hearing: Demucs: Python is not installed; without it sounds are heard in the whole mix"]), 1500)) });
  try {
    await withPage(studio, "/", async (page) => {
      await page.waitForSelector("#new:not([disabled])");
      await page.click("#new");
      await page.waitForSelector("#dialog form");
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Brief", "the first field has the focus");
      const forms = await page.$$eval("select[aria-label=Form] option", (os) => os.map((o) => o.textContent));
      assert.ok(forms.includes("Brand film") && forms.includes("Launch film") && !forms.includes("brandfilm"), `forms by name: ${forms.join(", ")}`);
      assert.ok(await page.$eval("select[aria-label=Form]", (s) => (s.closest("label").querySelector(".hint")?.textContent || "").length > 30), "its one line of description");
      await page.waitForFunction(() => [...document.querySelectorAll("select[aria-label='The narrator'] option")].some((o) => /No voice/.test(o.textContent)));
      assert.ok(await page.$("select[aria-label='The music']"), "a music pick");
      // (what this computer would make the reel without, from the preflight's own list: the voice and the words at once, the hearing's
      // models still loading, and the form is no less ready meanwhile)
      const without = () => page.evaluate(() => [...document.querySelectorAll("#dialog .field-row")].find((e) => /Made without/.test(e.textContent))?.textContent || "");
      await page.waitForFunction(() => /Still checking the local hearing/.test(document.querySelector("#dialog")?.textContent || ""), { timeout: 10000 });
      assert.match(await without(), /The voice is (the local one|off)/, "said before the hearing is in");
      // (no channel yet and nothing to make the reel of: said in place, the dialog stays)
      await page.click("button[type=submit]");
      assert.match(await page.$eval("#dialog p.problem", (p) => p.textContent), /channel is not set up yet: give a brief \(and its page\) and the reel sets one up from them, or set up your channel on Home/);
      assert.ok(await page.$("#dialog form"), "still open");
      await page.waitForFunction(() => /Demucs: Python is not installed/.test(document.querySelector("#dialog")?.textContent || "") && !/Still checking/.test(document.querySelector("#dialog")?.textContent || ""), { timeout: 20000 });
      // (each file is checked as it is chosen: its type, its size and how many)
      const pick = (label, specs) => page.evaluate((l, ss) => {
        const input = document.querySelector(`input[aria-label='${l}']`);
        const box = new DataTransfer();
        for (const [name, bytes, type] of ss) box.items.add(new File([new Uint8Array(bytes)], name, { type }));
        input.files = box.files;
        input.dispatchEvent(new Event("change"));
        return [input.files.length, input.parentElement.querySelector(".problem").textContent];
      }, label, specs);
      assert.deepEqual((await pick("Your footage", [["notes.txt", 10, "text/plain"]]))[0], 0);
      assert.match((await pick("Your footage", [["notes.txt", 10, "text/plain"]]))[1], /notes\.txt is not a video \(MP4, MOV, WebM, MKV\) or a picture \(PNG, JPEG\)/);
      assert.match((await pick("Your footage", [["big.mp4", 2 * 1024 * 1024, "video/mp4"]]))[1], /big\.mp4 is 2 MB: a clip is 1 MB at most/);
      const many = await pick("Your footage", Array.from({ length: 14 }, (_, i) => [`p${i}.png`, 10, "image/png"]));
      assert.equal(many[0], 12);
      assert.match(many[1], /at most 12 files here/);
      assert.match((await pick("Example videos", [["a.png", 10, "image/png"]]))[1], /a\.png is not a video/);
      await pick("Your footage", []);
      await pick("Example videos", []);
      // (a start the studio refuses brings the form back as it was typed: here a file that is no video once its bytes are read)
      await page.type("textarea[aria-label=Brief]", "keep this brief");
      await pick("Your footage", [["a.mp4", 10, "video/mp4"]]);
      await page.click("button[type=submit]");
      await page.waitForFunction(() => /What you typed is back below/.test(document.querySelector("#dialog")?.textContent || ""), { timeout: 30000 });
      assert.match(await page.$eval(".toast.bad", (t) => t.textContent), /footage is a video \(MP4, MOV, WebM, MKV\) or a picture/);
      assert.equal(await page.$eval("#dialog textarea[aria-label=Brief]", (t) => t.value), "keep this brief");
      assert.equal(await page.$eval("input[aria-label='Your footage']", (i) => i.files.length), 1, "its file too");
    });
  } finally {
    uploads.MAX_BYTES.footage = was;
  }
});

test("a reel's page: what it was made without, its own frame whole, no job slug", { skip, timeout: 120000 }, async () => {
  const studio = await openStudio({
    wide: true,
    lines: [
      { step: "director", kind: "note", degraded: { what: "the voice is the local one", why: "no ElevenLabs key" } },
      { step: "director", kind: "note", degraded: { what: "the material scout did not run", why: "" } },
      // (the demo job's log names the old chain's steps, which the page no longer reads: its film, as the director gives it)
      { step: "director", kind: "file", path: "reel.mp4" },
    ],
  });
  await withPage(studio, `/job/${NAME}/steps`, async (page) => {
    await page.waitForSelector(".banner.degraded");
    const text = await page.$eval(".banner.degraded", (b) => b.textContent);
    assert.match(text, /Made without/);
    assert.match(text, /The voice is the local one\. No ElevenLabs key\./);
    assert.match(text, /The material scout did not run\./);
    assert.equal(await page.$(".reel-head .meta .chip"), null, "no raw job slug");
    // (a 16:9 film on a 9:16 channel: its box takes its own shape and holds it whole)
    await page.waitForFunction(() => document.querySelector(".tile-film")?.style.getPropertyValue("--film-aspect") === "160 / 90", { timeout: 20000 });
    assert.equal(await page.$eval(".tile-film video, .tile-film img", (m) => getComputedStyle(m).objectFit), "contain");
  });
});

test("Home says why a make that failed its pre-checks stopped, and the Taste page offers a board's principles to keep or drop", { skip, timeout: 120000 }, async () => {
  events.begin({ who: "app", make: true });
  events.error("preflight", Object.assign(new Error("the app at http://localhost:1 does not answer: start it first"), { code: "PRECHECK" }));
  events.end({ made: [] });
  const at = new Date().toISOString();
  fs.mkdirSync(path.dirname(taste.fileOf()), { recursive: true });
  fs.writeFileSync(taste.fileOf(), JSON.stringify({ version: 1, rules: [
    { id: "s1", rule: "Fill the whole frame, edge to edge; words stay in the read zone.", on: false, suggested: true, principle: true, job: NAME, card: 2, at },
    { id: "s2", rule: "On paper, collage: the sticker is too small", on: false, suggested: true, job: NAME, card: 3, at },
    { id: "k1", rule: "Never a flat grey frame", on: true, job: NAME, card: 1, at },
  ] }));
  try {
    const studio = await openStudio();
    await withPage(studio, "/", async (page) => {
      // (a copy with no channel is taken to its setup once: Home is one step back)
      await page.waitForFunction(() => location.hash.startsWith("#/setup"), { timeout: 20000 });
      await page.evaluate(() => { location.hash = "#/"; });
      await page.waitForFunction(() => /does not answer: start it first/.test(document.querySelector(".last-run")?.textContent || ""), { timeout: 20000 });
      assert.match(await page.$eval(".last-run", (e) => e.textContent), /stopped at Getting ready/);
      await page.evaluate(() => { location.hash = "#/taste"; });
      await page.waitForFunction(() => /Suggested from your last board/.test(document.body.textContent));
      assert.equal(await page.$$eval("h2", (hs) => hs.filter((h) => h.textContent === "Your rules").length), 1);
      assert.match(await page.$eval("main", (m) => m.textContent), /Still in your own words: its principle is being written/);
      assert.doesNotMatch(await page.$eval("main", (m) => m.textContent), /null|undefined/, "no stray word from an empty slot");
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Keep").click());
      await page.waitForFunction(() => document.querySelectorAll(".rules li").length === 3 && /1 to keep or drop/.test(document.body.textContent), { timeout: 10000 });
      assert.deepEqual(taste.rules().map((r) => [r.id, r.on, !!r.suggested]), [["s1", true, false], ["s2", false, true], ["k1", true, false]]);
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Drop").click());
      await page.waitForFunction(() => !/Suggested from your last board/.test(document.body.textContent), { timeout: 10000 });
      assert.deepEqual(taste.rules().map((r) => r.id), ["s1", "k1"]);
    });
  } finally {
    fs.rmSync(taste.fileOf(), { force: true });
  }
});

test("a reel being made says its work so far and the work left by the estimate, never a checkpoint's time it cannot know", { skip, timeout: 120000 }, async () => {
  const studio = createStudio({ token: "t0ken", demo: DEMO, replayGapMs: 400, waitHoldMs: 0 });
  await studio.listen(0);
  await withPage(studio, "/", async (page) => {
    // (the run's line: the director's work over every run, and what is left of what a reel takes; no reel finished here: the stated figure)
    await page.waitForFunction(() => { const t = [...document.querySelectorAll(".now-line span")].map((s) => s.textContent); return t.some((x) => /of work$/.test(x)) && t.some((x) => /^about .+ to go$|^up to .+ more$|^past the longest reel/.test(x)); }, { timeout: 60000 });
    assert.doesNotMatch(await page.$eval(".now-line", (e) => e.textContent), /your [a-z ]+ in about|\b1 s\b/);
  });
});

test("New reel shows the brief and its form, folds the rest with the system's pick in view, takes loose addresses and lengths, names the field that is wrong, and shows its start at once", { skip, timeout: 120000 }, async () => {
  const studio = await openStudio();
  await withPage(studio, "/", async (page) => {
    await page.waitForSelector("#new:not([disabled])");
    await page.click("#new");
    await page.waitForSelector("#dialog form");
    const folds = await page.$$eval("#dialog details.fold", (ds) => ds.map((d) => [d.querySelector("summary").textContent, d.open]));
    assert.deepEqual(folds.map(([, open]) => open), [false, false, false], "the optional groups are folded");
    assert.match(folds[1][0], /Frame, length, voice, music(9:16|3:4|4:5|16:9) · \d+-\d+ s/, "a folded Shape still shows what the system picks");
    assert.ok(await page.$eval("textarea[aria-label=Brief]", (e) => !!e.offsetParent) && await page.$eval("select[aria-label=Form]", (e) => !!e.offsetParent), "the brief and its form are in view");
    assert.equal(await page.$eval("input[aria-label='About this page']", (e) => e.closest("details")?.querySelector("summary").textContent), "Your materialThe page it is about, your app, footage, recordings, examples", "the page it is about is folded with the material");
    assert.match(await page.$eval("#dialog .estimate", (e) => e.textContent), /^Estimate: about [\d.]+( to [\d.]+)? hours of work .*\(by your one finished reel\)\.$/, "what a reel takes, in view above Start");
    // (a length that is none of the loose forms is said in place, and its field is opened and focused)
    const unfold = (i) => page.evaluate((n) => document.querySelectorAll("#dialog details.fold")[n].querySelector("summary").click(), i);
    await unfold(1);
    await page.type("textarea[aria-label=Brief]", "a film");
    await page.type("input[aria-label=Length]", "4.5");
    await page.click("button[type=submit]");
    assert.match(await page.$eval("#dialog p.problem", (p) => p.textContent), /6 to 180 seconds: write 45, 45s or 0:45/);
    assert.equal(await page.evaluate(() => [document.activeElement.getAttribute("aria-label"), document.activeElement.closest("details").open].join()), "Length,true");
    // (loose forms are sent as the studio wants them; Ctrl+Enter in the brief starts; the pill says so before the studio answers)
    await page.setRequestInterception(true);
    let held, body;
    page.on("request", (r) => { if (r.url().endsWith("/api/reel")) { body = JSON.parse(r.postData()); held = r; } else r.continue(); });
    await page.$eval("input[aria-label=Length]", (e) => { e.value = ""; });
    await page.type("input[aria-label=Length]", "0:45");
    await unfold(0);
    await page.type("input[aria-label='About this page']", "example.com/page");
    await page.type("input[aria-label='Your app']", "localhost:3000");
    await page.type("textarea[aria-label='Example links']", "youtu.be/abc");
    await page.focus("textarea[aria-label=Brief]");
    await page.keyboard.down("Control");
    await page.keyboard.press("Enter");
    await page.keyboard.up("Control");
    await page.waitForFunction(() => /Starting a reel/.test(document.querySelector("#status")?.textContent || ""), { timeout: 10000 });
    assert.deepEqual([body.url, body.app, body.seconds, body.examples], ["https://example.com/page", "http://localhost:3000", 45, ["https://youtu.be/abc"]]);
    held.continue();
  });
});

test("Resume is one click from Home and from the top of a paused reel's page, says Resuming at once, and is never sent twice", { skip, timeout: 120000 }, async () => {
  const studio = await openStudio({ paused: true, lines: [{ step: "director", kind: "note", text: "paused" }] });
  await withPage(studio, "/", async (page) => {
    let posts = 0;
    page.on("request", (r) => { if (r.url().endsWith("/api/resume")) posts++; });
    // (a copy with no channel is taken to its setup once: Home is one step back)
    await page.waitForFunction(() => location.hash.startsWith("#/setup"), { timeout: 20000 });
    await page.evaluate(() => { location.hash = "#/"; });
    await page.waitForSelector(".need[data-kind=paused] button");
    assert.match(await page.$eval(".need[data-kind=paused]", (n) => n.textContent), /Revenue next to traffic.*Paused: Stopped by you\. Everything made so far is kept\./);
    // (the state is on the button in the same tick as the click, before any answer)
    assert.deepEqual(await page.$eval(".need[data-kind=paused] button", (b) => { b.click(); return [b.disabled, b.textContent]; }), [true, "Resuming…"]);
    await page.waitForFunction(() => document.querySelector(".toast")?.textContent.startsWith("Resumed"), { timeout: 10000 });
    // (the ledger still says paused here: the button stays off, on the reel's own page too)
    await page.evaluate((n) => { location.hash = `#/job/${n}/steps`; }, NAME);
    await page.waitForSelector(".what-now button");
    assert.deepEqual(await page.$eval(".what-now button", (b) => [b.disabled, b.textContent]), [true, "Resuming…"]);
    assert.equal(posts, 1);
  });
});

test("the job page reads ask.md as two chunks, what you asked for and what the system picked with why, without the lines written for the agent", { skip, timeout: 120000 }, async () => {
  const ask = require("../lib/campaign").askOf({ brief: "a 45-second film on how the dashboard shows revenue", url: "https://acme.example", form: "brandfilm", seconds: 0, creative: {}, picks: { form: "the channel's form", seconds: "15-60 s, the brandfilm form's band" } });
  const studio = await openStudio({ files: { "ask.md": ask }, lines: [{ step: "director", kind: "note", text: "x" }] });
  await withPage(studio, `/job/${NAME}/director`, async (page) => {
    await page.waitForSelector("details.card summary");
    await page.$eval("details.card summary", (s) => s.click());
    const text = await page.$eval("details.card", (d) => d.textContent);
    assert.match(text, /What you asked for.*a 45-second film on how the dashboard shows revenue.*About: https:\/\/acme\.example.*What the system picked, and why.*Form: Brand film \(the channel's form\).*Length: 15-60 s/);
    assert.doesNotMatch(text, /Where a skill|Filled where/, "no line meant for the agent");
    assert.equal(await page.$$eval("details.card ul", (u) => u.length), 2);
  });
});

test("the Machine page sets the schedule by a pick of rhythms, keeps a custom one, and says it in words", { skip, timeout: 120000 }, async () => {
  const checkpoints = require("../lib/checkpoints");
  assert.equal(checkpoints.change({ reelEvery: 5 }), "");
  const studio = await openStudio();
  await withPage(studio, "/machine", async (page) => {
    await page.waitForSelector("select[aria-label='Make a reel by itself']");
    const options = await page.$$eval("select[aria-label='Make a reel by itself'] option", (os) => os.map((o) => o.textContent));
    assert.deepEqual(options, ["Off: each reel starts from New reel", "Every day", "Every 2 days", "Every 3 days", "Every 5 days", "Every week", "Every 2 weeks", "Every month"]);
    assert.equal(await page.$eval("select[aria-label='Make a reel by itself']", (s) => s.selectedOptions[0].textContent), "Every 5 days", "the schedule it has stays picked");
    await page.select("select[aria-label='Make a reel by itself']", "7");
    await page.waitForFunction(() => /A reel by itself every week: picked from your channel/.test(document.querySelector(".toast")?.textContent || ""), { timeout: 10000 });
    assert.equal(checkpoints.settings().reelEvery, 7);
    await page.select("select[aria-label='Make a reel by itself']", "0");
    await page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => /No reel by itself/.test(t.textContent)), { timeout: 10000 });
    assert.equal(checkpoints.settings().reelEvery, 0);
  });
  checkpoints.change({ reelEvery: 0 });
});
