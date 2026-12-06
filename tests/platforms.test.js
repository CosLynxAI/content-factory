require("./_env"); // isolated even when run on its own
// The platforms a reel is made for (config.js channel.platforms, lib/platforms.js): the strictest safe zone of them all
// reaches the layout checks (lib/frame.js, the engine's src/format.ts).
const test = require("node:test");
const assert = require("node:assert/strict");
const { withConfig } = require("./_env");
const config = require("../config");
const doctor = require("../lib/doctor");
const { PLATFORMS, chosen, zoneOf, adZoneOf, secondsOf, endScreenOf, named } = require("../lib/platforms");
const { frameOf } = require("../lib/frame");
const filmEngine = require("../lib/filmEngine");

test("every platform has a zone inside the frame and its caption limits; Instagram alone is the factory's old zone", () => {
  for (const [k, p] of Object.entries(PLATFORMS)) {
    const s = p.safe;
    assert.ok(s.left >= 0 && s.right <= 1080 && s.left < s.right && s.top >= 0 && s.bottom <= 1920 && s.bottom - s.top > 800, k);
    assert.ok(Number.isInteger(p.caption) && Number.isInteger(p.hashtags) && p.hashtags >= 1, k);
  }
  assert.deepEqual(chosen(), ["instagram"], "the default");
  assert.deepEqual(chosen([]), ["instagram"], "none picked is Instagram");
  assert.deepEqual(chosen(["x", "nope", "tiktok"]), ["tiktok", "x"], "known ones only, in the table's order");
  assert.deepEqual(frameOf("9:16", ["instagram"]).safe, { left: 90, right: 930, top: 250, bottom: 1340 });
  assert.deepEqual(frameOf("9:16", ["instagram"]).captions, { top: 1366, bottom: 1496 });
});

test("several platforms keep the strictest zone and limits of them all", () => {
  const list = ["instagram", "youtube", "x"];
  const z = zoneOf(list);
  for (const k of list) {
    const s = PLATFORMS[k].safe;
    assert.ok(z.left >= s.left && z.right <= s.right && z.top >= s.top && z.bottom <= s.bottom, `inside ${k}'s`);
  }
  assert.deepEqual(z, { left: 90, right: 888, top: 288, bottom: 1248 });
  // the layout checks read it: the frame's safe area and caption band, and the engine's format.ts
  const f = frameOf("9:16", list);
  assert.deepEqual([f.safe, f.captions, f.apps], [z, { top: 1366, bottom: 1496 }, "Instagram, YouTube and X"]);
  const src = withConfig({ "channel.platforms": list }, () => filmEngine.framedFormat("9:16"));
  assert.match(src, /^export const SAFE = \{ left: 90, right: 888, top: 288, bottom: 1248 \};$/m);
  assert.match(src, /^export const CAPTIONS = \{ top: 1366, bottom: 1496 \};$/m);
  // a plain frame keeps its margin whatever the platforms
  assert.deepEqual(frameOf("4:5", list).safe, frameOf("4:5", ["instagram"]).safe);
});

test("channel.platforms: one or more known platforms, anything else refused", () => {
  const problems = (v) => withConfig({ "channel.platforms": v }, () => doctor.configProblems(config).filter((p) => p.path === "channel.platforms"));
  assert.deepEqual(problems(["instagram"]), []);
  assert.deepEqual(problems(["tiktok", "linkedin"]), []);
  for (const bad of [[], ["myspace"], "instagram", null]) assert.match(problems(bad)[0]?.problem || "", /one or more of "instagram"/, JSON.stringify(bad));
});

test("every platform names where its link goes, its length and frames, its limits", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(PLATFORMS).map(([k, p]) => [k, p.link])), { instagram: "bio", tiktok: "bio", youtube: "description", x: "reply", linkedin: "comment" });
  assert.deepEqual([PLATFORMS.instagram.caption, PLATFORMS.x.caption, PLATFORMS.youtube.caption, PLATFORMS.youtube.title, PLATFORMS.linkedin.caption, PLATFORMS.tiktok.caption], [2200, 280, 5000, 100, 3000, 2200]);
  assert.deepEqual([PLATFORMS.instagram.hashtags, PLATFORMS.x.hashtags], [5, 2]);
  assert.deepEqual([secondsOf("instagram"), secondsOf("x"), secondsOf("tiktok"), secondsOf("linkedin"), secondsOf("youtube", "9:16"), secondsOf("youtube", "16:9")], [180, 140, 600, 600, 180, 900]);
  // a Reels ad keeps 14% at the top and 35% at the foot clear; TikTok's template, its own
  assert.deepEqual(adZoneOf(["instagram"]), { left: 65, right: 1015, top: 269, bottom: 1248 });
  assert.deepEqual(adZoneOf(["instagram", "tiktok"]), { left: 120, right: 940, top: 269, bottom: 1248 });
  assert.equal(adZoneOf(["x"]), null, "X has no ad zone");
  // the profile grid and the feed crop a cover to a window of the 1920 tall frame
  assert.deepEqual([PLATFORMS.instagram.grid, PLATFORMS.instagram.feed], [{ top: 240, bottom: 1680 }, { top: 285, bottom: 1635 }]);
  assert.deepEqual(PLATFORMS.youtube.endScreen, { minSeconds: 25, lastSeconds: [5, 20], frame: "16:9", clear: 0.2 });
  // YouTube's end-screen room: a 16:9 film of 25 s or more keeps the outer fifth clear from its last 5 s; no other film, no other platform
  assert.deepEqual(endScreenOf("youtube", "16:9", 40), { from: 35, clear: 0.2 });
  assert.equal(endScreenOf("youtube", "16:9", 24), null, "under 25 s: no end screen");
  assert.equal(endScreenOf("youtube", "9:16", 40), null, "a Short has none");
  assert.equal(endScreenOf("x", "16:9", 40), null);
});

test("doctor: a form longer than a platform takes is a WARN naming the pair; a form that fits every platform passes", () => {
  const { FORMS } = require("../lib/forms");
  const plat = (platforms, form) => doctor.checkPlatformLength({ channel: { platforms, form, frame: "9:16" } });
  assert.equal(plat(["instagram", "x", "linkedin"], "explainer").level, "PASS");
  const keep = FORMS.launch.seconds;
  FORMS.launch.seconds = [30, 200];
  try {
    const warned = plat(["instagram", "x"], "launch");
    assert.equal(warned.level, "WARN");
    assert.match(warned.detail, /launch \(up to 200 s\) on Instagram \(180 s\), launch \(up to 200 s\) on X \(140 s\)/);
    assert.equal(plat(["linkedin"], "launch").level, "PASS", "LinkedIn takes 10 minutes");
  } finally { FORMS.launch.seconds = keep; }
});

test("a film that is an ad keeps clear of the ad's button and label too; an organic one is as before", () => {
  const before = process.env.FACTORY_CAMPAIGN;
  try {
    delete process.env.FACTORY_CAMPAIGN;
    assert.deepEqual(frameOf("9:16", ["instagram"]).safe, { left: 90, right: 930, top: 250, bottom: 1340 });
    process.env.FACTORY_CAMPAIGN = JSON.stringify({ ad: true });
    // Instagram's ad zone is y 269..1248: the foot and the head move in, the sides were already inside it
    assert.deepEqual(frameOf("9:16", ["instagram"]).safe, { left: 90, right: 930, top: 269, bottom: 1248 });
    assert.deepEqual(frameOf("9:16", ["instagram", "tiktok"]).safe, { left: 120, right: 930, top: 269, bottom: 1248 });
    assert.deepEqual(frameOf("9:16", ["x"]).safe, { left: 65, right: 940, top: 65, bottom: 1520 }, "X has no ad zone");
    assert.equal(frameOf("16:9", ["instagram"]).safe.bottom, 1080 - Math.round(0.06 * 1080), "a wide frame has its margin alone");
  } finally {
    if (before === undefined) delete process.env.FACTORY_CAMPAIGN; else process.env.FACTORY_CAMPAIGN = before;
  }
});
