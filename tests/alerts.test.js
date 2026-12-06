require("./_env"); // isolated even when run on its own
// Phone alerts (lib/alerts.js): only to the owner's own ntfy topic or Telegram bot, a line saying what waits; none when
// neither is set; one that fails never throws.
const test = require("node:test");
const assert = require("node:assert/strict");
const alerts = require("../lib/alerts");

test("alerts: an ntfy topic name goes to ntfy.sh, an https address to itself, a Telegram bot to its chat; nothing set sends nothing", async () => {
  assert.deepEqual(alerts.requests("x", {}), []);
  assert.equal(alerts.requests("x", { ntfy: "my-studio-8f3k" })[0].url, "https://ntfy.sh/my-studio-8f3k");
  assert.equal(alerts.requests("x", { ntfy: "https://ntfy.example.org/studio" })[0].url, "https://ntfy.example.org/studio");
  assert.deepEqual(alerts.requests("x", { ntfy: "not a topic/../x" }), [], "neither a topic name nor an https address");
  const [tg] = alerts.requests("waiting", { telegramBot: "123:abc", telegramChat: "42" });
  assert.equal(tg.url, "https://api.telegram.org/bot123%3Aabc/sendMessage");
  assert.deepEqual(JSON.parse(tg.init.body), { chat_id: "42", text: "waiting" });
  assert.deepEqual(alerts.requests("x", { telegramBot: "123:abc" }), [], "a bot with no chat");
  const sent = [];
  assert.equal(await alerts.send("The studio is waiting for you: pick the concept.", { keys: { ntfy: "t1", telegramBot: "b", telegramChat: "c" }, fetchFn: async (url, init) => { sent.push([url, init.body]); return { ok: true }; } }), 2);
  assert.deepEqual(sent.map(([u]) => new URL(u).host).sort(), ["api.telegram.org", "ntfy.sh"]);
  assert.equal(await alerts.send("x", { keys: { ntfy: "t1" }, fetchFn: async () => { throw new Error("offline"); } }), 0, "a failure never throws");
  assert.equal(await alerts.send("x", { keys: {}, fetchFn: async () => assert.fail("nothing to send to") }), 0);
});

test("alerts: a studio setting, off by default; one that cannot send is refused and nothing is saved, and an address that is not one never reaches a request", async () => {
  assert.equal(await alerts.send("x", { keys: { ntfy: "https://my server/topic" }, fetchFn: async () => assert.fail("no request") }), 0);
  const fs = require("fs");
  const checkpoints = require("../lib/checkpoints");
  fs.rmSync(checkpoints.SETTINGS, { force: true });
  assert.deepEqual(checkpoints.settings().alerts, { ntfy: { set: false }, telegramBot: { set: false }, telegramChat: "" }, "none until the owner sets one");
  assert.equal(await alerts.send("x", { fetchFn: async () => assert.fail("nothing to send to") }), 0);
  for (const topic of ["ntfy.sh/my-topic", "http://my-server/topic", "https://my server/topic"]) assert.match(checkpoints.change({ alerts: { ntfy: topic } }), /the ntfy topic is a topic.s name/, topic);
  assert.match(checkpoints.change({ alerts: { telegramBot: "123:abc" } }), /needs both/);
  assert.match(checkpoints.change({ alerts: { ntfy: 5 } }), /each text/);
  assert.equal(fs.existsSync(checkpoints.SETTINGS), false, "a refused setting writes nothing");
  assert.equal(checkpoints.change({ alerts: { ntfy: " my-studio-8f3k ", telegramBot: "123:abc", telegramChat: "42" } }), "");
  assert.deepEqual(checkpoints.settings(), { mode: "copilot", post: false, reports: false, downloadFilms: true, viewPlatforms: true, aiLabel: true, autoResearch: true, reelEvery: 0, igAccount: "", claude: "plan", keyUsdDay: 0, projectMB: 300, alerts: { ntfy: { set: true }, telegramBot: { set: true }, telegramChat: "42" } }, "kept beside the mode and the posting switch; the page is told the secrets are set, never what they are");
  assert.deepEqual(checkpoints.alertKeys(), { ntfy: "my-studio-8f3k", telegramBot: "123:abc", telegramChat: "42" });
  const sent = [];
  assert.equal(await alerts.send("waiting", { fetchFn: async (url) => { sent.push(new URL(url).host); return { ok: true }; } }), 2, "sent to what the studio names");
  assert.deepEqual(sent.sort(), ["api.telegram.org", "ntfy.sh"]);
  // (the page sends a secret back empty, never having had it: the saved one stays; null removes it)
  assert.equal(checkpoints.change({ post: true, alerts: { ntfy: "", telegramBot: "", telegramChat: "42" } }), "");
  assert.deepEqual(checkpoints.alertKeys(), { ntfy: "my-studio-8f3k", telegramBot: "123:abc", telegramChat: "42" }, "empty keeps what is saved");
  assert.equal(checkpoints.settings().post, true);
  assert.equal(checkpoints.change({ alerts: { ntfy: "another-topic-9x", telegramBot: null, telegramChat: "" } }), "");
  assert.deepEqual(checkpoints.alertKeys(), { ntfy: "another-topic-9x", telegramBot: "", telegramChat: "" }, "a new one replaces it; null removes it");
  assert.match(checkpoints.change({ alerts: { telegramChat: null } }), /each text/, "only a secret is removed by null");
  fs.rmSync(checkpoints.SETTINGS, { force: true });
});

test("studio settings: every reel-quality switch is on by default, turned off and on again beside the others; the platforms switch decides whether the viewer opens a platform's film and the scout looks at X and YouTube", () => {
  const fs = require("fs");
  const checkpoints = require("../lib/checkpoints");
  const filmView = require("../lib/filmView");
  const ig = "https://www.instagram.com/p/x/";
  fs.rmSync(checkpoints.SETTINGS, { force: true });
  try {
    for (const k of checkpoints.QUALITY) assert.equal(checkpoints.settings()[k], true, `${k} on by default`);
    assert.deepEqual([filmView.viewable(ig), filmView.platformsAllowed()], [true, true]);
    assert.match(checkpoints.change({ viewPlatforms: "yes" }), /true or false/);
    assert.match(checkpoints.change({ aiLabel: 0 }), /aiLabel is true or false/);
    assert.equal(checkpoints.change({ viewPlatforms: false, aiLabel: false }), "");
    assert.deepEqual([checkpoints.settings().viewPlatforms, checkpoints.settings().aiLabel, filmView.viewable(ig), filmView.platformsAllowed(), filmView.viewable("https://example.com/film")], [false, false, false, false, true]);
    assert.equal(checkpoints.change({ post: true }), "");
    assert.equal(checkpoints.settings().viewPlatforms, false, "another setting's change keeps it");
    assert.equal(checkpoints.settings().downloadFilms, true, "a switch never turned off stays on");
    assert.equal(checkpoints.change({ viewPlatforms: true }), "");
    assert.equal(filmView.platformsAllowed(), true);
    // (the Instagram account's type: one of three, or "" for not known)
    assert.equal(checkpoints.settings().igAccount, "");
    assert.match(checkpoints.change({ igAccount: "brand" }), /igAccount is one of business, creator, personal/);
    assert.equal(checkpoints.change({ igAccount: "business" }), "");
    assert.equal(checkpoints.settings().igAccount, "business");
    assert.equal(checkpoints.change({ igAccount: "" }), "");
    assert.equal(checkpoints.settings().igAccount, "");
  } finally {
    fs.rmSync(checkpoints.SETTINGS, { force: true });
  }
});
