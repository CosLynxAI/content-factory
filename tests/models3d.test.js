// The model finder (lib/models3d.js): a library search kept to the models its open mirror holds as direct files, the
// open ones (CC0, CC BY) first (in an ad, only those), each credited to its author and
// licence when the media gate takes it.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const models3d = require("../lib/models3d");

const UID = (n) => String(n).padStart(32, "a");
const hit = (n, name, licence, faces = 5000) => ({ uid: UID(n), name, faceCount: faces, license: { label: licence }, user: { displayName: `maker${n}` } });

test("models3d: the mirror's models of a search, the open ones first (an ad: only CC0 and CC BY), past scans and unmirrored ones; each credited when the media gate takes it", async () => {
  const paths = { [UID(1)]: "glbs/000-001/" + UID(1) + ".glb", [UID(2)]: "glbs/000-002/" + UID(2) + ".glb", [UID(4)]: "glbs/000-004/" + UID(4) + ".glb", [UID(5)]: "glbs/000-005/" + UID(5) + ".glb" };
  const asked = [];
  const pages = [
    { results: [hit(1, "Pump NC", "CC Attribution-NonCommercial"), hit(2, "Pump", "CC Attribution"), hit(3, "Pump not mirrored", "CC0 Public Domain")], next: "https://api.sketchfab.com/v3/search?cursor=2" },
    { results: [hit(4, "Pump scan", "CC Attribution", 2_000_000), hit(5, "Pump CC0", "CC0 Public Domain")], next: "https://evil.example.org/next" },
  ];
  const get = async (u) => { asked.push(u); return { ok: true, json: async () => pages[asked.length - 1] }; };
  const got = await models3d.search("bicycle pump", { count: 3, get, paths, open: false });
  assert.match(asked[0], /^https:\/\/api\.sketchfab\.com\/v3\/search\?type=models&downloadable=true&count=24&q=bicycle%20pump$/);
  assert.equal(asked.length, 2, "a next page off the library is never followed");
  assert.deepEqual(got.map((m) => m.name), ["Pump", "Pump CC0"], "an ad: a non-commercial model is never listed");
  asked.length = 0;
  assert.deepEqual((await models3d.search("bicycle pump", { count: 3, get, paths, open: true })).map((m) => m.name), ["Pump", "Pump CC0", "Pump NC"], "no ad: the open ones first, then the rest");
  asked.length = 0;
  assert.equal(got[0].url, `${models3d.MIRROR}glbs/000-002/${UID(2)}.glb`);
  assert.equal(got[0].page, `https://sketchfab.com/3d-models/${UID(2)}`);
  assert.equal(got[0].credit, "maker2 (Sketchfab), CC Attribution");
  // the media gate's credit for a mirrored file: its author and licence on its own page, never the mirror
  assert.deepEqual(models3d.creditOf(got[1].url), { page: `https://sketchfab.com/3d-models/${UID(5)}`, credit: "maker5 (Sketchfab), CC0 Public Domain", licence: "CC0 Public Domain", name: "Pump CC0", author: "maker5" });
  assert.equal(models3d.creditOf("https://example.org/pump.glb"), null);
  await assert.rejects(models3d.search("pump", { get: async () => ({ ok: false, status: 429 }), paths }), /HTTP 429/);
});

test("models3d: never a branded model unless the reel is about that brand; in an ad, only CC0 and CC BY, never a ShareAlike, editorial, no-derivatives or non-commercial one", async () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  const paths = Object.fromEntries(ids.map((n) => [UID(n), `glbs/000-00${n}/${UID(n)}.glb`]));
  const results = [
    hit(1, "Phone SA", "CC Attribution-ShareAlike"),
    hit(2, "Phone editorial", "Editorial"),
    hit(3, "Phone ND", "CC Attribution-NoDerivs"),
    { ...hit(4, "iPhone 15 Pro", "CC Attribution") },
    { ...hit(5, "Smartphone", "CC Attribution"), tags: [{ name: "samsung" }] },
    { ...hit(6, "Smartphone", "CC0 Public Domain"), description: "a plain handset, no marks" },
    hit(7, "Phone NC", "CC Attribution-NonCommercial"),
  ];
  const get = async () => ({ ok: true, json: async () => ({ results, next: null }) });
  const got = await models3d.search("smartphone", { count: 10, get, paths, open: false });
  assert.deepEqual(got.map((m) => m.name), ["Smartphone"], "CC0 and CC BY in the library's order; no ShareAlike (it would bind the reel's own licence), editorial, no-derivatives, non-commercial or branded model");
  assert.equal(got[0].licence, "CC0 Public Domain");
  assert.deepEqual((await models3d.search("smartphone", { count: 10, get, paths, open: true })).map((m) => `${m.name} ${m.licence}`), ["Smartphone CC0 Public Domain", "Phone SA CC Attribution-ShareAlike", "Phone ND CC Attribution-NoDerivs", "Phone NC CC Attribution-NonCommercial"], "no ad: the open one first, then any licence, never branded");
  const about = await models3d.search("iphone", { count: 10, get, paths, open: false });
  assert.ok(about.some((m) => m.name === "iPhone 15 Pro"), "a brand the reel is about is nominative use");
  assert.ok(!about.some((m) => m.name === "Smartphone" && m.licence === "CC Attribution"), "another brand still is not");
  assert.equal(models3d.brandIn("Apple, a red fruit"), "", "a word that is also a mark is not one on its own");
  assert.equal(models3d.brandIn("Coca-Cola bottle"), "Coca-Cola");
});

test("models3d: a hit is kept only when the noun its title ends on is the thing searched: never the machine round the part, another mechanism, a chart", async () => {
  const w = (q) => models3d.modelStems(q);
  assert.match(models3d.notTheThing("ATM Machine", w("cash cassette; ATM cassette")), /names a machine, not the thing searched/);
  assert.match(models3d.notTheThing("Intermittent Drive With Cylindrical Lock", w("pin tumbler lock")), /names a drive/);
  assert.match(models3d.notTheThing("Mandala Pie chart", w("pie chart")), /no physical thing to open/);
  assert.match(models3d.notTheThing("Sourdough Bread", w("sourdough starter jar")), /names a bread/);
  assert.equal(models3d.notTheThing("3December 2020 - Cylinder Lock", w("pin tumbler lock")), "");
  assert.equal(models3d.notTheThing("Weathered Water Towers", w("water tower")), "");
  assert.equal(models3d.notTheThing("Button Key Card Reader SCP (V1 & V2)", w("card reader")), "", "a maker's code after the noun is no name");
  assert.equal(models3d.notTheThing("iPhone 15 Pro", w("iphone")), "", "nor a short suffix the search never says");
  assert.equal(models3d.notTheThing("Desk Fan", w("fan")), "", "a short noun the search says is the thing");
  assert.equal(models3d.notTheThing("Phone SA", w("smartphone")), "", "a word of the search ending on it");
  assert.equal(models3d.notTheThing("", w("water tower")), "", "no title: nothing to judge by");
  assert.match(models3d.notTheThing("Drilonereis caulleryi: Middle Section 1", w("cable cross section")), /names a caulleryi/, "a view word shared with the search is not the thing");
  assert.equal(models3d.notTheThing("Submarine cable: cross section", w("cable cross section")), "");
  const paths = { [UID(1)]: `glbs/000-001/${UID(1)}.glb`, [UID(2)]: `glbs/000-002/${UID(2)}.glb`, [UID(3)]: `glbs/000-003/${UID(3)}.glb` };
  const results = [hit(1, "ATM Machine", "CC Attribution"), hit(2, "Brass plaque scan", "CC0 Public Domain"), hit(3, "ATM Cash Cassette", "CC Attribution")];
  const got = await models3d.search("ATM cassette", { count: 5, get: async () => ({ ok: true, json: async () => ({ results, next: null }) }), paths });
  assert.deepEqual(got.map((m) => m.name), ["ATM Cash Cassette"]);
});

test("models3d: the Smithsonian's models of a search, one build a package, only those its open record marks CC0", async () => {
  const crypto = require("crypto");
  const real = models3d.io.get;
  const pkg = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-${String(n).repeat(4)}-${String(n).repeat(4)}-${String(n).repeat(12)}`;
  const row = (n, title, quality) => ({ title, content: { quality, uri: `https://3d-api.si.edu/content/document/3d_package:${pkg(n)}/m${n}-${quality.toLowerCase()}.glb` } });
  const usage = { 1: "CC0", 2: "Usage conditions apply", 3: undefined };
  const asked = [];
  models3d.io.get = async (u) => {
    asked.push(u);
    if (/file\/search/.test(u)) return { rows: [row(1, "Telegraph Key", "Thumb"), row(1, "Telegraph Key", "High"), row(1, "Telegraph Key", "Medium"), row(2, "Telegraph Key", "Medium"), row(3, "Telegraph Key", "Medium"), row(4, "Telegraph Office Desk", "Medium")] };
    if (/index\.txt$/.test(u)) return "https://x/metadata/edan/nmah/index.txt";
    const n = /3d_package:(\d)/.exec(u)?.[1];
    if (n) return { edanRecordId: `edanmdm:nmah_${n}` };
    // (every record in one shard here: a record whose package says another usage, or none, is passed over)
    return [1, 2, 3].map((k) => JSON.stringify({ url: `edanmdm:nmah_${k}`, content: { descriptiveNonRepeating: { title: { content: "Morse Key" }, data_source: "NMAH", online_media: { media: [{ content: `3d_package:${pkg(k)}`, ...(usage[k] ? { usage: { access: usage[k] } } : {}) }] } } } })).join("\n");
  };
  try {
    const got = await models3d.smithsonian("telegraph key", { count: 5 });
    assert.deepEqual(got.map((m) => [m.url.split("/").pop(), m.licence, m.credit]), [["m1-medium.glb", "CC0", "NMAH (Smithsonian Open Access), CC0"]], "its medium build; never 'usage conditions apply' nor an unstated usage; never a desk for a key");
    assert.ok(asked.some((u) => u.includes(crypto.createHash("sha1").update("edanmdm:nmah_1").digest("hex").slice(0, 2))), "the record read from its shard of the open data");
    assert.equal(await models3d.smithsonianOf("https://example.org/m1.glb"), null);
  } finally {
    models3d.io.get = real;
  }
});
