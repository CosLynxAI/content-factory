require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { TMP_ROOT } = require("./_env");
const ingest = require("../scripts/vault-ingest");
const vault = require("../lib/vault");

test("the selection's shapes: a list, {items}, or the triage's groups with their defaults; anything not kept is passed over", () => {
  const groups = { "Pack A:video": { pack: "Pack A", kind: "overlay", sub: "light-leak", folder: "video", items: [{ path: "Pack A/leak 1.mov", size: 10 }, { path: "x.mov", status: "drop" }, { size: 3 }] } };
  const items = ingest.itemsOf(groups);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], { pack: "Pack A", kind: "overlay", sub: "light-leak", folder: "video", path: "Pack A/leak 1.mov", size: 10, paths: ["Pack A/leak 1.mov"], key: "video:Pack A/leak 1.mov" });
  assert.equal(ingest.itemsOf([{ id: "1AbC", kind: "sfx" }])[0].key, "id:1AbC");
  assert.equal(ingest.itemsOf({ items: [{ paths: ["a.wav", "b.wav"], folder: "graphics" }] })[0].paths.length, 2);
});

test("an item's Drive files from the listings: a file by its path, a folder as every file under it; archives go apart", () => {
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, "listings-"));
  fs.writeFileSync(path.join(dir, "video.json"), JSON.stringify([
    { Path: "Pack/Seq", IsDir: true }, { Path: "Pack/Seq/f_0001.png", ID: "id-0001", Size: 5, IsDir: false }, { Path: "Pack/Seq/f_0002.png", ID: "id-0002", Size: 6, IsDir: false },
    { Path: "Pack/leak.mov", ID: "id-leak", Size: 100, IsDir: false }, { Path: "Pack/cutouts.zip", ID: "id-zip", Size: 50, IsDir: false },
  ]));
  const lists = ingest.listings(dir);
  const [leak, seq, zip, gone] = ingest.itemsOf([{ folder: "video", path: "Pack/leak.mov" }, { folder: "video", path: "Pack/Seq" }, { folder: "video", path: "Pack/cutouts.zip" }, { folder: "video", path: "Pack/none.mov" }]);
  assert.deepEqual(ingest.filesOf(leak, lists), [{ id: "id-leak", rel: "leak.mov", size: 100 }]);
  assert.deepEqual(ingest.filesOf(seq, lists).map((f) => f.rel), ["Seq/f_0001.png", "Seq/f_0002.png"]);
  assert.deepEqual([ingest.isArchive(zip), ingest.isArchive(leak)], [true, false]);
  assert.deepEqual(ingest.filesOf(gone, lists), []);
});

test("the final merge's items: their own id is never a Drive id; one file, a font's parts, or one member of an archive", () => {
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, "listings-"));
  fs.writeFileSync(path.join(dir, "video.json"), JSON.stringify([{ Path: "Pack/leak.mov", ID: "d-leak", Size: 100, IsDir: false }]));
  const lists = ingest.listings(dir);
  const [one, font, member] = ingest.itemsOf({ items: [
    { id: "76b680b1f9a1", kind: "overlay", pack: "P", source: { type: "drive", drive: "video", file_id: "d-leak", path: "Pack/leak.mov" } },
    { id: "f0", kind: "font", source: { type: "drive", drive: "video", file_ids: ["d-a", "d-b"], path: "F/A.ttf" }, parts: [{ file_id: "d-a", path: "F/A.ttf" }, { file_id: "d-b", path: "F/A-Bold.ttf" }] },
    { id: "z1", kind: "transition", source: { type: "archive", drive: "video", archive_file_id: "d-zip", archive_path: "T/Ink 01.zip", member: "(Footage)/Ink_01.mp4" } },
  ] });
  assert.deepEqual([one.key, one.id], ["sel:76b680b1f9a1", undefined]);
  assert.deepEqual(ingest.filesOf(one, lists), [{ id: "d-leak", rel: "leak.mov", size: 100 }]);
  assert.deepEqual(ingest.filesOf(font, lists).map((f) => [f.id, f.rel]), [["d-a", "A.ttf"], ["d-b", "A-Bold.ttf"]]);
  assert.deepEqual([ingest.isArchive(member), ingest.isArchive(one), member.member], [true, false, "(Footage)/Ink_01.mp4"]);
  assert.deepEqual(ingest.filesOf(member, lists).map((f) => f.id), ["d-zip"]);
});

test("the caption queue: pictured rows only, names that say nothing first, then the kinds agents search most, captioned ones never", () => {
  const row = (id, name, kind, file = "vault/p/x.mp4", caption = "") => ({ id, name, kind, sub: "", file, caption });
  const rows = [row("music", "Calm Piano Loop", "music", "vault/p/x.opus"), row("bg", "Blue Waves", "background"), row("ovl", "Dust Scratches", "overlay"), row("blank", "Element 042", "texture", "vault/p/x.png"), row("done", "LUX 7", "overlay", "vault/p/x.mp4", "warm leak")];
  assert.deepEqual(ingest.captionQueue(rows).map((r) => r.id), ["blank", "ovl", "bg"]);
  // --recaption takes the captioned ones too
  assert.deepEqual(ingest.captionQueue(rows, true).map((r) => r.id), ["blank", "ovl", "done", "bg"]);
  // a call of 16 images at a model's prices: each image, the prompt and the output
  assert.ok(Math.abs(ingest.callCost({ prompt: 1e-7, completion: 4e-7, image: 2e-7 }) - (16 * (2e-7 + 300 * 1e-7) + 150 * 1e-7 + 480 * 4e-7)) < 1e-12);
});

test("the Moving Image Archive: a film's page payload read (a text row's synopsis too), each shot a footage row held at its source, credited", () => {
  const synopsis = "An animated film on atoms:\nfission and the chain reaction.";
  const film = { title: "A is for Atom", year: 1953, synopsis: "$1f", sourceUrl: "https://archive.org/download/x.mp4", metadata: { creator: "Sutherland Productions", original_collection: "Prelinger Archives", public_domain_status: "public_domain" },
    clips: [{ id: "0b1c2d3e-0000-5000-8000-000000000001", position: 0, durationSeconds: 23.657, aspectRatio: "4:3", colorMode: "color", videoUrl: "https://media.example.org/clips/a.mp4?v=1", thumbnailUrl: "https://media.example.org/thumbnails/a.jpg" }] };
  const payload = `0:["$","html",null,{}]\n1f:T${Buffer.byteLength(synopsis).toString(16)},${synopsis}5:["$","div",null,{"children":[["$","$L7",null,${JSON.stringify(film)}]]}]\n`;
  const got = ingest.miaFilm(payload);
  assert.equal(got.synopsis, synopsis);
  assert.equal(got.clips.length, 1);
  assert.equal(ingest.miaFilm('0:["$","html",null,{}]\n'), null);

  const row = vault.miaRow(got, "a-is-for-atom-56ba7a1b", got.clips[0], 1, 34, { emb: "e", w: 320, h: 240, grey: true, words: ["explosion", "mushroom cloud"] });
  assert.equal(row.id, "mia-0b1c2d3e-0000-5000-8000-000000000001");
  assert.deepEqual([row.kind, row.sub, row.pack, row.licence], ["footage", "1950s", "moving-image-archive", "public domain"]);
  assert.equal(row.caption, "explosion, mushroom cloud: black-and-white archival footage from A is for Atom (1953)");
  assert.deepEqual(row.tags, ["explosion", "mushroom cloud", "1950s", "black-and-white", "4:3", "archival"]);
  assert.deepEqual(row.m, { dur: 23.66, w: 320, h: 240 });
  // (the crawl's probe of the video itself wins over its thumbnail's size)
  assert.deepEqual(vault.miaRow(got, "s", { ...got.clips[0], w: 640, h: 480, fps: 29.97 }, 1, 1, { emb: "e", w: 320, h: 240, words: [] }).m, { dur: 23.66, w: 640, h: 480, fps: 29.97 });
  assert.match(row.about, /^An animated film on atoms: fission .* Sutherland Productions\. Prelinger Archives$/);
  assert.equal(row.credit, "A is for Atom (1953), Sutherland Productions, Prelinger Archives (the Moving Image Archive)");
  assert.equal(row.page, "https://www.movingimagearchive.com/sources/a-is-for-atom-56ba7a1b?clip=0b1c2d3e-0000-5000-8000-000000000001");
  assert.deepEqual([row.src, row.srcThumb], [film.clips[0].videoUrl, film.clips[0].thumbnailUrl]);
  // (no year anywhere: undated)
  assert.equal(vault.miaRow({ ...got, year: null, metadata: {} }, "s", got.clips[0], 1, 1, { emb: "e", words: [] }).sub, "undated");
});

test("a shot's words: the nearest SHOT_WORDS, the best and those close behind it, at most 6", () => {
  const unit = (i) => { const v = new Int8Array(512); v[i] = 127; return v; };
  const vecs = ingest.SHOT_WORDS.map((_, i) => unit(i % 512));
  const emb = new Int8Array(512);
  emb[3] = 100; emb[7] = 99; emb[9] = 40;
  assert.deepEqual(ingest.nearestWords(Buffer.from(emb.buffer).toString("base64"), vecs).slice(0, 2), [ingest.SHOT_WORDS[3], ingest.SHOT_WORDS[7]]);
  assert.ok(!ingest.nearestWords(Buffer.from(emb.buffer).toString("base64"), vecs).includes(ingest.SHOT_WORDS[9]));
});

test("rows go to the index in bodies under 1 MB (the host's front refuses more)", async () => {
  const http = require("http");
  const bodies = [];
  const server = http.createServer((req, res) => { let n = 0; req.on("data", (c) => (n += c.length)); req.on("end", () => { bodies.push(n); res.writeHead(200, { "Content-Type": "application/json" }).end('{"added":1,"refused":[]}'); }); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const rows = Array.from({ length: 900 }, (_, i) => ({ id: `r-${i}`, about: "x".repeat(2000) }));
    await ingest.postRows(`http://127.0.0.1:${server.address().port}/api/vault`, rows);
    assert.ok(bodies.length >= 2 && bodies.every((n) => n < 1024 * 1024), JSON.stringify(bodies));
  } finally { server.close(); }
});

test("a film's licence is its own source's, read by the media gate: free ones named as the vault takes them, others refused or unread", async () => {
  const web = require("../lib/webMaterial");
  const saved = web.io.getJson;
  const items = { prelinger1: { licenseurl: "http://creativecommons.org/licenses/publicdomain/", collection: ["prelinger"] }, fedflix2: { licenseurl: "http://creativecommons.org/publicdomain/zero/1.0/" },
    byfilm3: { licenseurl: "https://creativecommons.org/licenses/by/4.0/" }, sharealike4: { licenseurl: "https://creativecommons.org/licenses/by-sa/4.0/" }, none5: {} };
  web.io.getJson = async (url) => ({ metadata: items[/\/metadata\/([^/?]+)/.exec(url)[1]] });
  try {
    const of = (id) => ingest.miaLicence(`https://archive.org/details/${id}`);
    assert.deepEqual([await of("prelinger1"), await of("fedflix2"), await of("byfilm3")], ["public domain", "CC0", "CC BY 4.0"]);
    await assert.rejects(of("sharealike4"), /not marked public domain, CC0 or CC BY/);
    await assert.rejects(of("none5"), /none stated/);
    assert.equal(await ingest.miaLicence("https://example.com/films/1"), null);
    assert.equal(await ingest.miaLicence(""), null);
  } finally { web.io.getJson = saved; }
});

test("a film whose maker is unknown is credited without one", () => {
  const film = { title: "Flood", year: 1936, metadata: { creator: "unknown", original_collection: "Prelinger Archives" }, clips: [] };
  const clip = { id: "c", durationSeconds: 5, aspectRatio: "4:3", videoUrl: "https://m.example.org/c.mp4", thumbnailUrl: "https://m.example.org/c.jpg" };
  const row = vault.miaRow(film, "flood", clip, 1, 1, { emb: "e", words: [] });
  assert.equal(row.credit, "Flood (1936), Prelinger Archives (the Moving Image Archive)");
  assert.doesNotMatch(row.about, /unknown/);
  assert.equal(film.metadata.creator, "unknown", "the film itself is left as it was");
});

test("--mia writes the local index, one line a film it may serve; a film whose rights fail is left out with why; a run again reads only the rest", async () => {
  const { withConfig } = require("./_env");
  const web = require("../lib/webMaterial");
  const films = [{ slug: "free-film", shotCount: 2 }, { slug: "sharealike-film", shotCount: 1 }, { slug: "broken-film", shotCount: 1 }];
  const page = (slug, item) => {
    const film = { title: slug, year: 1950, synopsis: "A film.", sourceUrl: "x", metadata: { source_url: `https://archive.org/details/${item}`, public_domain_status: "public_domain" },
      clips: [{ id: `${slug}-b`, position: 1, durationSeconds: 3, aspectRatio: "4:3", colorMode: "color", videoUrl: "https://m.example.org/b.mp4", thumbnailUrl: "https://m.example.org/b.jpg" }, { id: `${slug}-a`, position: 0, durationSeconds: 2, aspectRatio: "4:3", colorMode: "color", videoUrl: "https://m.example.org/a.mp4", thumbnailUrl: "https://m.example.org/a.jpg" }] };
    return `0:["$","html",null,{}]\n5:["$","div",null,{"children":[["$","$L7",null,${JSON.stringify(film)}]]}]\n`;
  };
  let broken = true;
  const real = global.fetch, getJson = web.io.getJson, probe = ingest.io.probe;
  // (each shot's size and rate read off its video: one that does not read has none)
  ingest.io.probe = async (url) => (/a\.mp4/.test(url) ? { w: 640, h: 480, fps: 29.97 } : null);
  global.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname === "/api/sources") return new Response(JSON.stringify({ sources: films, hasMore: false }));
    const slug = u.pathname.replace("/sources/", "");
    if (slug === "broken-film" && broken) return new Response("no", { status: 404 });
    return new Response(page(slug, slug === "sharealike-film" ? "sa1" : "pd1"));
  };
  web.io.getJson = async (url) => ({ metadata: { licenseurl: /\/sa1/.test(url) ? "https://creativecommons.org/licenses/by-sa/4.0/" : "http://creativecommons.org/licenses/publicdomain/" } });
  const log = console.log;
  console.log = () => {};
  try {
    await withConfig({ "keys.owner": "o".repeat(40) }, async () => {
      await ingest.main(["--mia", "--at", "http://127.0.0.1:9/api/vault"]);
      let got = vault.localFilms();
      assert.deepEqual(got.map((f) => f.slug), ["free-film"]);
      assert.deepEqual(got[0].clips.map((c) => c.id), ["free-film-a", "free-film-b"], "its shots in their order in the film");
      assert.equal(got[0].licence, "public domain");
      assert.deepEqual(got[0].clips.map((c) => [c.w, c.h, c.fps]), [[640, 480, 29.97], [undefined, undefined, undefined]], "the crawl records each shot's size and rate where it could read them");
      const m = JSON.parse(fs.readFileSync(path.join(require("../lib/util/paths").STATE_DIR, "vault-ingest.json"), "utf8")).mia;
      assert.match(m.skipped["sharealike-film"], /not marked public domain, CC0 or CC BY/);
      assert.match(m.failed["broken-film"], /HTTP 404/);
      // (a line cut by a crash is ended before the next is written; the films done are never read again)
      fs.appendFileSync(vault.MIA_FILE, '{"slug":"cut');
      broken = false;
      await ingest.main(["--mia", "--at", "http://127.0.0.1:9/api/vault"]);
      got = vault.localFilms();
      assert.deepEqual(got.map((f) => f.slug), ["free-film", "broken-film"]);
      assert.deepEqual(vault.localCount(), { films: 2, shots: 4 });
    });
  } finally {
    console.log = log;
    global.fetch = real;
    web.io.getJson = getJson;
    ingest.io.probe = probe;
    fs.rmSync(vault.MIA_FILE, { force: true });
  }
});
