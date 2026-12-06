// Facts read from the web: page text breaks at its blocks, a page a plain fetch cannot read is read from the DOM
// a browser renders, and a fact whose span the model paraphrased keeps its sentence. No Claude, no network, no browser.
require("./_env");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fx = require("./_fixtures");
const pageFetch = require("../lib/util/pageFetch");
const { checkFacts } = require("../lib/facts");

const PUBLIC = "http://93.184.216.34/";
const html = (body) => new Response(`<html><head><title>Coslynx makes slop-free reels</title></head><body>${body}</body></html>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

test("page text breaks at block elements: a card's title and its body are two lines, never glued", () => {
  const { text } = pageFetch.extractHtml("<main><h1>No more AI slop</h1><ul><li><div>Judged before it posts</div><div>Scored against hand-picked reels</div></li><li><div>Checks every fact</div><div>Each number is matched to its source</div></li></ul></main>");
  assert.deepEqual(text.split("\n"), ["## No more AI slop", "Judged before it posts", "Scored against hand-picked reels", "Checks every fact", "Each number is matched to its source"]);
});

test("a page the plain fetch cannot read is read from the DOM a browser renders, through the same extraction; only when asked", async () => {
  const wall = async () => html("<p>Please enable JavaScript to run this app.</p>");
  const rendered = "<html><head><title>Coslynx</title></head><body><main><h1>No more AI slop</h1><p>" + "Every reel is judged before it posts, scored against hand-picked reels. ".repeat(8) + "</p></main></body></html>";
  const seen = [];
  const renderImpl = async (url) => { seen.push(url); return { url, html: rendered }; };
  const short = async () => html("<p>hi there</p>");
  assert.equal(await pageFetch.fetchPage(`${PUBLIC}a`, { fetchImpl: short, renderImpl }), null, "a short page is rendered only when asked");
  assert.deepEqual(seen, []);
  const got = await pageFetch.fetchPage(`${PUBLIC}a`, { fetchImpl: short, render: true, renderImpl });
  assert.ok(got.text.startsWith("## No more AI slop\nEvery reel is judged before it posts"), got?.text);
  assert.deepEqual(seen, [`${PUBLIC}a`]);
  // (a host the fetcher never reads is never rendered either; a render that gives a wall or nothing is null)
  assert.equal(await pageFetch.fetchPage("https://www.instagram.com/x", { render: true, renderImpl }), null);
  assert.equal(await pageFetch.fetchPage(`${PUBLIC}b`, { fetchImpl: wall, render: true, renderImpl: async () => null }), null);
  assert.equal(await pageFetch.fetchPage(`${PUBLIC}c`, { fetchImpl: wall, render: true, renderImpl: async (url) => ({ url, html: "<body><p>Just a moment...</p></body>" }) }), null);
});

test("a fact whose span the model paraphrased keeps the sentence that holds most of its words, logged; under 60% of them, none is attached", () => {
  const article = { ...fx.ARTICLE, text: "Coslynx judges every reel before it posts. Each number and quote is matched to its source before the voice is recorded. A reel scoring under 8 out of 10 is held." };
  const info = require("../lib/util/log").logger.info;
  const logged = [];
  require("../lib/util/log").logger.info = (m) => logged.push(m);
  try {
    const kept = checkFacts(article, [
      { say: "Each number and quote is matched to its source before the voice is recorded.", tier: "story", source: "every figure and quotation is matched to its source before recording" },
      { say: "Prices start at nine dollars for the studio plan.", tier: "story", source: "prices start at nine dollars" },
    ]);
    assert.deepEqual(kept.map((f) => f.source), ["Each number and quote is matched to its source before the voice is recorded."]);
    assert.ok(logged.some((m) => /was not in its text: the sentence "Each number and quote is matched/.test(m)), logged.join("\n"));
    assert.ok(logged.some((m) => /Prices start at nine dollars[^]*its span is not in the story/.test(m)), "a sentence holding under 60% of the words is never attached");
  } finally {
    require("../lib/util/log").logger.info = info;
  }
});
