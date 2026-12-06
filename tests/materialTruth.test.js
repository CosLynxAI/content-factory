// Material truth: what the film may claim (text inside placed material is that material's own; a footage file's
// name the read contradicts is flagged; a capture's live figures are marked), show (the owner's footage on the material
// sheet, the app in use, the market's posts) and ask for (the fetch ladder: a plain request, then the capture browser).
// No network, no browser, no model: each step is stood in.
const { withConfig } = require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { tmp } = require("./_fixtures");


test("a capture kind's material is marked: its words are its own, and a showcase flag counts whatever its kind", () => {
  const { ownText } = require("../lib/filmBar");
  assert.deepEqual(["app", "app-video", "page", "desktop", "card", "mobile"].map((kind) => ownText({ kind })), Array(6).fill(true));
  assert.equal(ownText({ kind: "own-photo" }), false);
  assert.equal(ownText({ kind: "own-photo", showcase: true }), true, "a showcase flag counts whatever its kind");
});

// ---- the app in use ----

test("a capture's live figures (a score, a run time, a count) are marked in its map", () => {
  const app = require("../lib/appCapture");
  for (const live of ["7 of 14 steps done, about 2 h 20 min to go", "scored 6/10", "Took 3 h", "18 min", "03:12"]) assert.ok(app.LIVE.test(live), live);
  for (const still of ["Home", "Pricing", "Q3 plan", "New reel", "Settings"]) assert.ok(!app.LIVE.test(still), still);
  const file = path.join(tmp("boxes"), "app.boxes.json");
  fs.writeFileSync(file, JSON.stringify([{ tag: "div", role: "text", text: "7 of 14 steps done", box: [10, 10, 5, 5] }, { tag: "a", role: "button", text: "Home", box: [10, 10, 5, 5] }]));
  assert.equal(app.markLive(file), 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).map((b) => b.live === true), [true, false]);
  assert.equal(app.markLive(path.join(path.dirname(file), "none.json")), 0, "a map that cannot be read is left alone");
});

// ---- the market's posts ----

test("the market's posts that match the form, none the owner gave; a pick's market reels named as foils, never the target", async () => {
  const examples = require("../lib/examples");
  const evidence = { outliers: [
    { url: "https://www.instagram.com/reel/AAA/", ratio: 5, format: "A product launch video made inside the product", why: "the product is the hero" },
    { url: "https://www.instagram.com/reel/BBB/", ratio: 40, format: "A cat on a keyboard", why: "cute" },
    { url: "https://www.instagram.com/reel/CCC/", ratio: 3, format: "Product demo of a feature", why: "shows the product working" },
    { url: "https://www.instagram.com/reel/DDD/", ratio: 9, format: "A product tour", why: "the product again" },
    { url: "not a link", ratio: 99, format: "product" },
  ] };
  await withConfig({ "channel.form": "product" }, async () => {
    const c = { dir: tmp("run"), examples: ["https://www.instagram.com/reel/DDD/"] };
    const posts = examples.marketPosts(c, { evidence });
    assert.deepEqual(posts.map((p) => p.src).sort(), ["https://www.instagram.com/reel/AAA/", "https://www.instagram.com/reel/CCC/"], "the form's best fits (at most two); none the owner gave; the cat matches nothing");
    assert.match(posts.find((p) => /AAA/.test(p.src)).why, /a competitor's reel at 5x its account's typical views: the product is the hero/);
    fs.mkdirSync(path.join(c.dir, "examples"), { recursive: true });
    fs.writeFileSync(path.join(c.dir, "examples", "examples.json"), JSON.stringify({ examples: [{ slug: "example-1", src: "x", what: "w", device: "d", story: "s" }] }));
    assert.deepEqual(examples.slugs(c), ["example-1"], "the owner's example is the target");
    assert.deepEqual(examples.foils([{ url: "https://www.instagram.com/reel/AAA/", why: "its hook: the thing everyone has seen" }, { why: "no address" }]), ["https://www.instagram.com/reel/AAA/ (its hook: the thing everyone has seen)"], "a pick's market reels as ask.md names them");
    assert.deepEqual(examples.foils(undefined), []);
  });
});

// ---- the fetch ladder ----

const PUBLIC = "http://93.184.216.34/page";
const html = (body, scripts = "") => new Response(`<html><head><title>A real page about cards</title>${scripts}</head><body>${body}</body></html>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
const ARTICLE = `<article><h1>How a contactless card pays</h1>${Array.from({ length: 6 }, (_, i) => `<p>Step ${i + 1}: the terminal asks the chip for a one-time code and the bank answers in a moment, so the card never shows its number.</p>`).join("")}</article>`;

/** pageFetch with its rung stood in: records what ran and what was logged. */
function ladder({ render }) {
  const pf = require("../lib/util/pageFetch");
  const ran = [], notes = [];
  const saved = { ...pf.io };
  pf.io.render = async (url) => { ran.push("headless"); return render(url); };
  pf.io.note = (d) => notes.push(d);
  return { pf, ran, notes, restore: () => Object.assign(pf.io, saved) };
}

test("the ladder: a plain read that works climbs nothing; a 404 or a refused address is no block", async () => {
  const L = ladder({ render: () => { throw new Error("no"); } });
  try {
    const page = await L.pf.fetchPage(PUBLIC, { steps: ["headless"], fetchImpl: async () => html(ARTICLE) });
    assert.match(page.text, /one-time code/);
    assert.equal(await L.pf.fetchPage(PUBLIC, { steps: ["headless"], fetchImpl: async () => new Response("gone", { status: 404 }) }), null);
    assert.equal(await L.pf.fetchPage("http://127.0.0.1/admin", { steps: ["headless"] }), null);
    assert.deepEqual(L.ran, [], "no rung above the plain request ran");
    assert.deepEqual(L.notes, []);
  } finally { L.restore(); }
});

test("the ladder: a 403, a wall or an empty JavaScript-only page climbs to the capture browser, each step logged in the run's events", async () => {
  for (const [name, fetchImpl] of [
    ["403", async () => new Response("denied", { status: 403 })],
    ["429", async () => new Response("slow down", { status: 429 })],
    ["captcha", async () => html("<p>Please verify you are human to continue.</p>")],
    ["js-only", async () => html("<div id=root></div><noscript>enable javascript</noscript>", "<script src=a.js></script>")],
  ]) {
    const L = ladder({ render: async (url) => ({ url, html: `<html><head><title>Real</title></head><body>${ARTICLE}</body></html>` }) });
    try {
      const page = await L.pf.fetchPage(PUBLIC, { steps: ["headless"], fetchImpl });
      assert.match(page?.text || "", /one-time code/, name);
      assert.deepEqual(L.ran, ["headless"], name);
      assert.ok(L.notes.some((n) => n.step === "headless browser" && /read \d+ characters/.test(n.outcome)), `${name}: logged`);
    } finally { L.restore(); }
  }
});

test("the ladder: a headless render that is blocked too gives nothing, said; a page that is merely short, rendered on request, stops", async () => {
  let L = ladder({ render: async (url) => ({ url, html: "<html><body><p>Access denied</p></body></html>" }) });
  try {
    assert.equal(await L.pf.fetchPage(PUBLIC, { steps: ["headless"], fetchImpl: async () => new Response("no", { status: 403 }) }), null);
    assert.deepEqual(L.ran, ["headless"]);
    assert.deepEqual(L.notes.map((n) => n.outcome.replace(/ \(.*/, "")), ["the plain request gave nothing", "blocked too, or nothing to read"]);
  } finally { L.restore(); }
  L = ladder({ render: async (url) => ({ url, html: "<html><body><p>hi</p></body></html>" }) });
  try {
    assert.equal(await L.pf.fetchPage(PUBLIC, { steps: ["headless"], render: true, fetchImpl: async () => html("<p>hello there</p>") }), null);
    assert.deepEqual(L.ran, ["headless"]);
  } finally { L.restore(); }
});

test("the ladder: a walled site (and a login page) gives nothing, with no request at all: an agent with a browser of its own reads it there", async () => {
  const L = ladder({ render: async (url) => ({ url, html: `<html><body>${ARTICLE}</body></html>` }) });
  try {
    let asked = 0;
    const fetchImpl = async () => { asked++; return html(ARTICLE); };
    for (const url of ["https://www.instagram.com/reel/Abc123/", "https://x.com/someone/status/1234567", "https://www.tiktok.com/@a/video/1", "https://www.linkedin.com/posts/a", "https://shop.example.com/login"]) {
      assert.equal(await L.pf.fetchPage(url, { steps: ["headless"], render: true, fetchImpl }), null, url);
    }
    assert.deepEqual([asked, L.ran], [0, []], "no plain request and no render of a walled site");
    // (a video or forum host that never yields article text is still skipped)
    assert.equal(await L.pf.fetchPage("https://www.youtube.com/watch?v=abc", { steps: ["headless"], fetchImpl }), null);
  } finally { L.restore(); }
});
