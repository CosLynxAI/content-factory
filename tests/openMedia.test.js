require("./_env"); // isolated even when run on its own
// The open media search (lib/openMedia.js): each collection's items kept only by their own licence field, credited,
// ranked by relevance across all collections, a collection that fails passed over, a passing failure asked again. The
// network is stubbed.
const test = require("node:test");
const assert = require("node:assert/strict");
const web = require("../lib/webMaterial");
const M = require("../lib/openMedia");

/** A JSON reader answering by host (or a host and path prefix), recording each address asked. */
const reader = (answers, asked = []) => async (url) => {
  asked.push(url);
  const u = new URL(url);
  const hit = Object.keys(answers).find((k) => `${u.host}${u.pathname}`.startsWith(k));
  if (!hit) return {};
  const a = answers[hit];
  if (a instanceof Error) throw a;
  return typeof a === "function" ? a(u) : a;
};
const ov = (id, license, title, more = {}) => ({ id: `0000000${id}-0000-0000-0000-000000000000`, license, license_version: "4.0", title, creator: `Maker ${id}`, source: "flickr", url: `https://live.staticflickr.com/${id}.jpg`, foreign_landing_url: `https://www.flickr.com/photos/${id}`, tags: [], ...more });

test("open media: Openverse items are kept only under CC0, CC BY or the public domain mark by their own licence code, credited as the media gate credits them", async () => {
  const asked = [];
  const get = reader({ "api.openverse.org/v1/images": { results: [ov(1, "by", "Lighthouse at dusk"), ov(2, "by-sa", "Lighthouse ShareAlike"), ov(3, "by-nc", "Lighthouse NC"), ov(4, "by-nd", "Lighthouse ND"), ov(5, "cc0", "Lighthouse lamp"), ov(6, "pdm", "Old lighthouse"), ov(7, "", "Lighthouse with no licence")] } }, asked);
  const got = await M.search("lighthouse", { sources: ["openverse"], get });
  assert.match(asked[0], /^https:\/\/api\.openverse\.org\/v1\/images\/\?q=lighthouse&license=cc0,pdm,by&page_size=20$/);
  assert.deepEqual(got.map((x) => x.licence), ["CC BY 4.0", "CC0", "PDM"]);
  assert.deepEqual(got[0], { source: "openverse", kind: "image", url: "https://openverse.org/image/00000001-0000-0000-0000-000000000000", file: "https://live.staticflickr.com/1.jpg", page: "https://www.flickr.com/photos/1", title: "Lighthouse at dusk", author: "Maker 1", licence: "CC BY 4.0", credit: "Maker 1, CC BY 4.0 (flickr)", about: "" });
  // (its sounds the same way, by their Openverse page)
  const sounds = await M.search("typewriter bell", { kind: "audio", get: reader({ "api.openverse.org/v1/audio": { results: [ov(8, "cc0", "Typewriter bell", { source: "freesound" }), ov(9, "by-nc", "Typewriter bell NC")] } }) });
  assert.deepEqual(sounds.map((x) => [x.url, x.credit]), [["https://openverse.org/audio/00000008-0000-0000-0000-000000000000", "Maker 8, CC0 (freesound)"]]);
});

test("open media: NASA's photos are its large rendition, never one it credits to someone else; Commons photos only under a free licence of their own", async () => {
  const nasaItem = (id, title, description, links) => ({ data: [{ nasa_id: id, title, description, keywords: ["Solar sail"] }], links });
  const link = (id, k, width) => ({ href: `https://images-assets.nasa.gov/image/${id}/${id}~${k}`, render: "image", width });
  const get = reader({
    "images-api.nasa.gov/search": { collection: { items: [
      nasaItem("a", "Solar sail unfurls", "Courtesy of a university", [link("a", "large.jpg", 1920)]),
      nasaItem("b c", "Solar sail in orbit", "", [link("b c", "thumb.jpg", 640), link("b c", "large.jpg", 1920), link("b c", "orig.png", 2560)]),
    ] } },
    "commons.wikimedia.org": { query: { pages: {
      1: { index: 1, title: "File:Solar sail model.jpg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/x/1280px-Solar_sail_model.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Solar_sail_model.jpg", extmetadata: { LicenseShortName: { value: "CC BY 4.0" }, Artist: { value: "<a href='x'>Ann</a>" } } }] },
      2: { index: 2, title: "File:Solar sail SA.jpg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/x/sa.jpg", extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" } } }] },
    } } },
  });
  const asked = [];
  const got = await M.search("solar sail", { sources: ["nasa", "commons"], get: (u) => { asked.push(u); return get(u); } });
  assert.ok(asked.some((u) => /commons\.wikimedia\.org.*iiurlwidth=2880(&|$)/.test(u)), "a Commons photo is asked for at the gate's 2880 px, never 1280");
  assert.deepEqual(got.map((x) => [x.source, x.file, x.credit]), [
    ["commons", "https://upload.wikimedia.org/x/1280px-Solar_sail_model.jpg", "Ann, CC BY 4.0 (Wikimedia Commons)"],
    ["nasa", "https://images-assets.nasa.gov/image/b c/b c~large.jpg", "NASA (Solar sail in orbit), public domain"],
  ]);
  assert.equal(got[1].url, "https://images-assets.nasa.gov/image/b%20c/b%20c~large.jpg", "the gate's address is one shell word");
});

test("open media: the finds are ranked by relevance across all collections, the off-subject ones dropped, and a collection that fails is passed over", async () => {
  const get = reader({
    "api.openverse.org": { results: [ov(1, "cc0", "Harbour at night"), ov(2, "by", "Lighthouse beam over a harbour")] },
    "commons.wikimedia.org": { query: { pages: { 1: { index: 1, title: "File:Lighthouse beam.jpg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/x/beam.jpg", extmetadata: { LicenseShortName: { value: "Public domain" } } }] } } } },
    "images-api.nasa.gov": new Error("https://images-api.nasa.gov/search did not answer (HTTP 503)"),
  });
  const got = await M.search("lighthouse beam", { sources: ["openverse", "commons", "nasa"], get });
  assert.deepEqual(got.map((x) => x.title), ["Lighthouse beam over a harbour", "Lighthouse beam.jpg"], "an equal match keeps the collections' order; one with none of its words is dropped");
  const score = M.relevance("lighthouse beam");
  assert.ok(score({ title: "Lighthouse beam" }) > score({ title: "Lighthouse", about: "beam" }));
  assert.equal(score({ title: "Harbour" }), 0);
  // (a caller's own test of what is about its subject replaces the default)
  assert.deepEqual((await M.search("lighthouse beam", { sources: ["openverse"], get, keep: (x) => /night/.test(x.title) })).map((x) => x.title), ["Harbour at night"]);
});

test("open media: a museum's work is taken by its page, only when the museum marks it public domain", async () => {
  const get = reader({
    "collectionapi.metmuseum.org/public/collection/v1.1/search": { objectIDs: [1, 2] },
    "collectionapi.metmuseum.org/public/collection/v1/objects/1": { objectID: 1, isPublicDomain: true, primaryImage: "https://images.metmuseum.org/1.jpg", title: "Lighthouse at Honfleur", artistDisplayName: "Ann Etcher" },
    "collectionapi.metmuseum.org/public/collection/v1/objects/2": { objectID: 2, isPublicDomain: false, primaryImage: "https://images.metmuseum.org/2.jpg", title: "Lighthouse, in copyright" },
  });
  const got = await M.search("lighthouse", { sources: ["museums"], get });
  assert.deepEqual(got.map((x) => [x.url, x.file, x.credit]), [["https://www.metmuseum.org/art/collection/search/1", "https://images.metmuseum.org/1.jpg", "Ann Etcher, CC0 (The Met)"]]);
});

test("open media: by default every request is the product's JSON reader, so a failure that passes is asked again", async () => {
  const pageFetch = require("../lib/util/pageFetch");
  const saved = { RETRY_MS: pageFetch.RETRY_MS, getRaw: pageFetch.getRaw, secureFetch: pageFetch.secureFetch };
  let asks = 0;
  const agents = [];
  Object.assign(pageFetch, {
    RETRY_MS: [0, 0],
    secureFetch: async () => ({ status: asks === 1 ? 503 : 200 }),
    getRaw: async (url, o) => { asks += 1; agents.push(o.userAgent); await o.fetchImpl(url, {}); return asks === 1 ? null : { text: JSON.stringify({ results: [ov(1, "cc0", "Lighthouse")] }) }; },
  });
  try {
    assert.equal((await M.search("lighthouse", { sources: ["openverse"] })).length, 1);
    assert.equal(asks, 2, "the 503 was asked again");
    assert.ok(agents.every((a) => a === web.AGENT && !/@/.test(a)), "the product's own agent, never an e-mail");
  } finally {
    Object.assign(pageFetch, saved);
  }
});
