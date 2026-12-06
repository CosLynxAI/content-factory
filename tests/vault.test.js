require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { TMP_ROOT, withConfig } = require("./_env");
const vault = require("../lib/vault");
const tool = require("../lib/vaultTool");

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const KEY = "BUYER-TEST-KEY-0001";
const ROWS = [
  { id: "leak-warm-01", kind: "lightleak", sub: "", pack: "lux", name: "LUX_7", caption: "warm orange light leak", tags: ["warm"], m: { dur: 4, w: 1080, h: 1920, loop: true }, ext: "mp4" },
  { id: "paper-tear-02", kind: "texture", sub: "paper", pack: "paperkit", name: "Element_042", caption: "torn paper edge", tags: ["paper"], m: { w: 2000, h: 1200, alpha: true }, ext: "png" },
];
const FILES = { "leak-warm-01": ["clip-bytes", ".mp4"], "paper-tear-02": ["png-bytes", ".png"] };
// A Moving Image Archive shot: its row names its own licence, credit and page; its file and thumb are at its source.
const SHOT = { id: "mia-shot-05", kind: "footage", sub: "1950s", pack: "moving-image-archive", name: "A is for Atom (1953), shot 1 of 34", caption: "explosion: black-and-white archival footage from A is for Atom (1953)", tags: ["explosion"], m: { dur: 23.66, w: 320, h: 240 }, ext: "mp4", licence: "public domain", credit: "A is for Atom (1953), Prelinger Archives (the Moving Image Archive)", page: "https://www.movingimagearchive.com/sources/a-is-for-atom-56ba7a1b?clip=x" };

/** A stand-in for the backend's /api/vault: the key, stats, search, batch, similar, row, file and thumb. */
function fakeVault() {
  const seen = [], streamed = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    seen.push(u.pathname + u.search);
    // (the shot's source: another host, which must never see the key)
    if (u.pathname.startsWith("/src/")) { seen.push(`source auth: ${req.headers.authorization || "none"}`); return res.writeHead(200, { ETag: '"0123456789abcdef0123456789abcdef"' }).end(u.pathname.endsWith(".jpg") ? "shot-thumb" : "shot-bytes"); }
    if (req.headers.authorization !== `Bearer ${KEY}`) return res.writeHead(403).end("no");
    const [, , , head, id] = u.pathname.split("/");
    const json = (o) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(o));
    if (head === "stats") return json({ total: 2, packs: 2, kinds: { lightleak: { count: 1, subs: {} }, texture: { count: 1, subs: { paper: 1 } } } });
    if (head === "search" || head === "batch" || head === "similar") return json({ rows: ROWS });
    if (head === "row") return json([...ROWS, SHOT].find((r) => r.id === id));
    if ((head === "file" || head === "thumb") && id === SHOT.id) return res.writeHead(302, { Location: `/src/${head === "file" ? "clips/x.mp4" : "thumbnails/x.jpg"}?v=2026` }).end();
    // a big file sent in two parts: the second only once the first is on disk in the cache (or after 5 s)
    if (head === "file" && id === "big-stream-03") {
      const first = Buffer.alloc(256 * 1024, 1), second = Buffer.alloc(64 * 1024, 2), dir = path.join(vault.CACHE, "files"), t0 = Date.now();
      res.writeHead(200, { ETag: `"${sha(Buffer.concat([first, second]))}"`, "Content-Disposition": `attachment; filename="${id}.mp4"` });
      res.write(first);
      const tick = setInterval(() => {
        const part = fs.readdirSync(dir).find((f) => f.startsWith(`${id}.`) && f.endsWith(".part"));
        const landed = !!part && fs.statSync(path.join(dir, part)).size >= first.length;
        if (landed || Date.now() - t0 > 5000) { clearInterval(tick); streamed.push(landed); res.end(second); }
      }, 20);
      return;
    }
    if (head === "file" && id === "liar-file-04") return res.writeHead(200, { ETag: `"${sha("other")}"`, "Content-Disposition": `attachment; filename="${id}.png"` }).end("bytes");
    if (head === "file" && !FILES[id]) return res.writeHead(404).end();
    if (head === "file" || head === "thumb") {
      const [body, ext] = head === "thumb" ? [`thumb-of-${id}`, ".jpg"] : FILES[id];
      const lie = u.searchParams.has("lie");
      return res.writeHead(200, { ETag: `"${sha(lie ? "other" : body)}"`, "Content-Disposition": `attachment; filename="${id}${ext}"` }).end(body);
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, seen, streamed, at: `http://127.0.0.1:${server.address().port}` })));
}

async function withVault(fn) {
  const { server, seen, streamed, at } = await fakeVault();
  try {
    await withConfig({ "machine.backend": at, "keys.store": KEY }, () => fn({ seen, streamed }));
  } finally {
    server.close();
    vault._set(null);
  }
}

test("no vault (no key, nothing listening, an empty one): ready() is null and nothing changes", async () => {
  vault._set(null);
  assert.equal(await vault.ready({ force: true }), null); // the tests' config has no store and no key
  await withConfig({ "machine.backend": "http://127.0.0.1:9", "keys.store": KEY }, async () => {
    assert.equal(await vault.ready({ force: true }), null); // refused connection
    assert.notEqual(vault.reason(), "", "and it says why");
  });
});

test("with a vault: its live counts, and its command a program (never an MCP server: --safe-mode loads none)", async () => {
  await withVault(async () => {
    const s = await vault.ready({ force: true });
    assert.deepEqual([s.total, s.packs, s.kinds.lightleak.count, s.kinds.texture.count, s.kinds.texture.subs.paper], [2, 2, 1, 1, 1]);
    assert.ok(fs.existsSync(vault.TOOL));
  });
});

test("fetch: through the cache (checked against its sha256), into the folder asked, never outside it; recorded for the scout and the credits", async () => {
  await withVault(async ({ seen }) => {
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-job-"));
    const f = await vault.fetchTo("leak-warm-01", job, { to: "footage", ledger: true });
    assert.equal(f, path.join(job, "footage", "leak-warm-01.mp4"));
    assert.equal(fs.readFileSync(f, "utf8"), "clip-bytes");
    const rec = JSON.parse(fs.readFileSync(path.join(job, "grabbed.jsonl"), "utf8").trim());
    assert.equal(rec.kind, "video-clip");
    assert.equal(rec.file, "footage/leak-warm-01.mp4");
    assert.equal(rec.sheet, "footage/leak-warm-01.sheet.jpg");
    assert.equal(rec.seconds, 4);
    assert.equal(rec.url, "vault:leak-warm-01");
    assert.deepEqual(require("../lib/grab").grabbed(job).map((r) => r.file), [f]);

    // a second fetch comes from the cache
    const before = seen.filter((p) => p.includes("/file/")).length;
    await vault.fetchTo("leak-warm-01", path.join(job, "again"));
    assert.equal(seen.filter((p) => p.includes("/file/")).length, before);

    await assert.rejects(vault.fetchTo("paper-tear-02", job, { to: "../escape" }), /outside your folder/);
    await assert.rejects(vault.fetchTo("../../etc", job), /not a vault id/);
    const thumb = await vault.fetchTo("paper-tear-02", job, { thumb: true });
    assert.equal(thumb, path.join(job, "vault", "thumbs", "paper-tear-02.jpg"));
  });
});

test("fetch --line: the file becomes the job's material for that line of the plan (assets.json, as the scout's pieces), only in a reel's workspace; vaultTool logs to the job by default", async () => {
  await withVault(async () => {
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-job-"));
    const ws = path.join(job, "agent-pdoom");
    fs.mkdirSync(path.join(job, "assets"), { recursive: true });
    fs.writeFileSync(path.join(job, "assets", "assets.json"), JSON.stringify([{ id: "own1", kind: "app-video", file: "x.mp4" }]));
    const f = await vault.fetchTo("leak-warm-01", ws, { to: "footage", ledger: true, line: 3 });
    const list = JSON.parse(fs.readFileSync(path.join(job, "assets", "assets.json"), "utf8"));
    assert.deepEqual(list.map((a) => [a.id, a.line, a.file]), [["own1", undefined, "x.mp4"], ["vault-leak-warm-01", 3, f]]);
    assert.deepEqual([list[1].kind, list[1].url, list[1].sheet], ["video-clip", "vault:leak-warm-01", path.join(ws, "footage", "leak-warm-01.sheet.jpg")]);
    await vault.fetchTo("leak-warm-01", ws, { to: "footage", ledger: true, line: 4 });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(job, "assets", "assets.json"), "utf8")).map((a) => a.line), [undefined, 4], "fetched again for another line: one piece, its new line");
    await assert.rejects(vault.fetchTo("paper-tear-02", job, { line: 2 }), /a line of the plan, in a reel's workspace/);
    const tool = require("../lib/vaultTool");
    assert.deepEqual(tool.parse(["fetch", "a1", "--line", "2", "--dir", ws]).a.line, 2);
    assert.equal(tool.parse(["fetch", "a1", "--dir", ws]).log, path.join(job, "vault-calls.jsonl"), "a reel's workspace logs to its job");
    assert.equal(tool.parse(["fetch", "a1", "--dir", job]).log, "");
  });
});

test("fetch: a shot held at its source follows the vault's redirect without the key; recorded with its own licence, credit and page", async () => {
  await withVault(async ({ seen }) => {
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-job-"));
    const f = await vault.fetchTo(SHOT.id, job, { to: "footage", ledger: true });
    assert.equal(f, path.join(job, "footage", `${SHOT.id}.mp4`));
    assert.equal(fs.readFileSync(f, "utf8"), "shot-bytes");
    assert.ok(seen.includes("source auth: none") && !seen.some((x) => /^source auth: Bearer/.test(x)), "the source never saw the key");
    const rec = JSON.parse(fs.readFileSync(path.join(job, "grabbed.jsonl"), "utf8").trim());
    assert.deepEqual([rec.kind, rec.licence, rec.credit, rec.page, rec.url, rec.width], ["video-clip", "public domain", SHOT.credit, SHOT.page, `vault:${SHOT.id}`, 320]);
    assert.equal(fs.readFileSync(path.join(job, rec.sheet), "utf8"), "shot-thumb");
  });
});

test("fetch: a file streams to disk as it comes, hashed on the way; one with other bytes than its sha256 leaves nothing behind", async () => {
  await withVault(async ({ streamed }) => {
    const dir = path.join(vault.CACHE, "files");
    const f = await vault.cachedFile("big-stream-03");
    assert.deepEqual(streamed, [true], "its first part was on disk before the rest was sent");
    assert.equal(fs.statSync(f).size, 320 * 1024);
    assert.equal(sha(fs.readFileSync(f)), sha(Buffer.concat([Buffer.alloc(256 * 1024, 1), Buffer.alloc(64 * 1024, 2)])));
    await assert.rejects(vault.cachedFile("liar-file-04"), /other bytes than its sha256/);
    assert.deepEqual(fs.readdirSync(dir).filter((x) => x.startsWith("liar-file-04.") || x.endsWith(".part")), [], "no file, no part file");
  });
});

test("fetch: a download whose rename into the cache fails leaves no part file behind", async () => {
  await withVault(async () => {
    const dir = path.join(vault.CACHE, "files");
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => { if (String(from).endsWith(".part")) throw Object.assign(new Error("held"), { code: "ENOTEMPTY" }); return rename(from, to); };
    try {
      await assert.rejects(vault.cachedFile("paper-tear-02"), /held/);
    } finally {
      fs.renameSync = rename;
    }
    assert.deepEqual(fs.readdirSync(dir).filter((x) => x.endsWith(".part")), []);
  });
});

test("the cache keeps under its cap by dropping the least recently used", () => {
  const dir = path.join(vault.CACHE, "files");
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, n] of ["old", "mid", "new"].entries()) {
    const f = path.join(dir, `${n}-x.bin`);
    fs.writeFileSync(f, Buffer.alloc(100));
    const t = new Date(Date.now() - (3 - i) * 60000);
    fs.utimesSync(f, t, t);
  }
  vault.trim(vault.cached().reduce((n, x) => n + x.bytes, 0) - 150);
  const left = fs.readdirSync(dir);
  assert.ok(!left.includes("old-x.bin") && !left.includes("mid-x.bin") && left.includes("new-x.bin"));
  // (the library store's share can leave the vault no room: the file just fetched still stays)
  vault.trim(0, path.join(dir, "new-x.bin"));
  assert.ok(fs.existsSync(path.join(dir, "new-x.bin")), "the file just fetched is never trimmed");
});

test("the vault's command: each call by its command line, rows one a line, a thumbnail's path to open, files into the folder asked", async () => {
  await withVault(async () => {
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-tool-"));
    assert.deepEqual(tool.parse(["--log", "l.jsonl", "search", "warm", "light", "--kind", "lightleak", "--n", "3"]), { name: "search", a: { kind: "lightleak", n: 3, q: "warm light" }, dir: process.cwd(), log: "l.jsonl" });
    assert.deepEqual(tool.parse(["batch", "texture,lightleak", "--diverse"]).a, { diverse: true, kinds: ["texture", "lightleak"] });
    assert.equal(tool.parse(["similar", "a", "b"]), null);
    assert.equal(tool.parse(["nope"]), null);
    assert.match(await tool.call("search", { q: "warm light", kind: "lightleak" }, job), /\nleak-warm-01 \| lightleak \| lux \| warm orange light leak \| warm \| 4s 1080x1920 loop \| mp4/);
    const thumb = await tool.call("fetch", { ids: ["paper-tear-02"], thumb: true }, job);
    const shown = /^paper-tear-02: (.+)$/m.exec(thumb)[1];
    assert.equal(fs.readFileSync(shown, "utf8"), "thumb-of-paper-tear-02");
    assert.match(thumb, /open each thumbnail with Read/);
    await tool.call("fetch", { ids: ["paper-tear-02"], to: "public/media" }, job);
    assert.ok(fs.existsSync(path.join(job, "public", "media", "paper-tear-02.png")));
    await assert.rejects(tool.call("fetch", { ids: [] }, job), /name 1 to 12 ids/);
  });
});

test("the CLI prints one line a row and fetches by id", async () => {
  await withVault(async () => {
    const out = [];
    const log = console.log;
    console.log = (s) => out.push(String(s));
    try {
      await require("../lib/vaultTool").cli(["search", "paper", "--kind", "texture", "--alpha"]);
      await require("../lib/vaultTool").cli(["fetch", "paper-tear-02", "--dir", fs.mkdtempSync(path.join(TMP_ROOT, "vault-cli-"))]);
    } finally { console.log = log; }
    // (the host's two rows tie; the one whose own caption says "paper" comes first, never the index's order)
    assert.match(out[0], /^id \| kind .*\npaper-tear-02 \| /);
    assert.match(out[out.length - 1], /paper-tear-02\.png$/);
  });
});

test("the vault's single sounds (library/sfx/vault.json) join their kind's files for every copy's key alike", async () => {
  const rows = Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, "../library/sfx/vault.json"), "utf8")));
  assert.ok(rows.length);
  const [key, row] = rows.find(([, r]) => r.kind === "whoosh");
  const fresh = () => { delete require.cache[require.resolve("../lib/sfx")]; return require("../lib/sfx"); };
  try {
    assert.deepEqual(fresh().tagsOf(key), {}, "no vault set up: none of its sounds");
    await withVault(async () => {
      const sfx = fresh();
      assert.equal(sfx.tagsOf(key).label, row.label, "a buyer's key: the vault's sounds");
    });
  } finally { fresh(); }
});

test("a key the vault refuses: ready() is null, and reason() names the refusal", async () => {
  await withVault(async () => {
    await withConfig({ "keys.store": "SOMEONE-ELSES-KEY" }, async () => {
      assert.equal(await vault.ready({ force: true }), null);
      assert.match(vault.reason(), /HTTP 403/);
    });
    assert.ok(await vault.ready({ force: true }));
    assert.equal(vault.reason(), "");
  });
});

// The local index: two films the rights crawl took (their shots' files at the fake source), and a line cut by a crash.
const FILM = (slug, title, year, synopsis, ids, port) => ({ slug, licence: "public domain", film: { title, year, synopsis, metadata: { original_collection: "Prelinger Archives" } },
  clips: ids.map((id, i) => ({ id, durationSeconds: 4 + i, aspectRatio: "4:3", colorMode: "color", videoUrl: `http://127.0.0.1:${port}/src/clips/${id}.mp4?v=1`, thumbnailUrl: `http://127.0.0.1:${port}/src/thumbnails/${id}.jpg` })) });
const ARCHIVE_HITS = () => ({ clips: [{ id: "c-till-2" }, { id: "not-ours" }, { id: "c-till-1" }], hasMore: false });
async function withLocal(fn, { archive = ARCHIVE_HITS } = {}) {
  await withVault(async (ctx) => {
    const port = new URL(require("../config").machine.backend).port;
    const films = [FILM("store-counter", "The Cash Register Story", 1952, "How a store keeps its money.", ["c-till-1", "c-till-2", "c-till-3"], port), FILM("traffic-1956", "Rush Hour Traffic", 1956, "Cars in a city.", ["c-car-1"], port)];
    fs.mkdirSync(path.dirname(vault.MIA_FILE), { recursive: true });
    fs.writeFileSync(vault.MIA_FILE, `${films.map((f) => JSON.stringify(f)).join("\n")}\n{"slug":"cut-sh`);
    const asked = [];
    const real = global.fetch;
    global.fetch = async (url, init) => {
      if (!String(url).startsWith("https://www.movingimagearchive.com/api/search")) return real(url, init);
      asked.push(JSON.parse(init.body));
      const a = archive(JSON.parse(init.body).query);
      if (a instanceof Error) throw a;
      return new Response(JSON.stringify(a), { status: a.status || 200 });
    };
    try { await fn({ ...ctx, asked }); } finally { global.fetch = real; fs.rmSync(vault.MIA_FILE, { force: true }); }
  });
}

test("the local index: counted in what the vault holds, searched beside the host, the archive's own ranking first and only the shots our rights index holds", async () => {
  await withLocal(async ({ asked }) => {
    assert.deepEqual(vault.localCount(), { films: 2, shots: 4 });
    const s = await vault.ready({ force: true });
    assert.deepEqual([s.total, s.packs, s.kinds.footage], [6, 3, { count: 4, subs: { "1950s": 4 } }]);
    const rows = await vault.search("old cash register", { kind: "footage", n: 3 });
    assert.deepEqual(rows.map((r) => r.id), ["mia-c-till-2", "mia-c-till-1", "mia-c-till-3"], "the archive's order, a shot we hold no rights for left out, then ours by words");
    assert.equal(asked[0].query, "old cash register");
    assert.deepEqual([rows[0].kind, rows[0].pack, rows[0].licence, rows[0].ext, rows[0].src], ["footage", "moving-image-archive", "public domain", "mp4", undefined]);
    // (no kind asked: the host's rows, every fourth a shot)
    const mixed = await vault.search("cash register", { n: 4 });
    assert.deepEqual(mixed.map((r) => r.kind), ["lightleak", "texture", "footage", "footage"]);
    assert.ok(!(await vault.search("paper", { kind: "texture" })).some((r) => r.kind === "footage"));
    assert.deepEqual((await vault.batch(["footage"], { q: "register", n: 2, diverse: true })).filter((r) => r.kind === "footage").map((r) => r.id), ["mia-c-till-2"], "diverse: one shot a film");
    assert.deepEqual((await vault.similar("mia-c-till-2", { n: 2 })).map((r) => r.id), ["mia-c-till-1", "mia-c-till-3"], "its own film's shots, nearest first");
  });
});

test("a footage row with a size says how it fits the reel's frame: a shot that cannot cover it goes after those that do, none is dropped", async () => {
  await withLocal(async () => {
    const f = FILM("store-counter", "The Cash Register Story", 1952, "How a store keeps its money.", ["c-till-1", "c-till-2", "c-till-3"], new URL(require("../config").machine.backend).port);
    Object.assign(f.clips[0], { w: 320, h: 240, fps: 24 });
    Object.assign(f.clips[1], { w: 1080, h: 1920 });
    fs.writeFileSync(vault.MIA_FILE, `${JSON.stringify(f)}\n`);
    const rows = await vault.search("old cash register", { kind: "footage", n: 3 });
    assert.deepEqual(rows.map((r) => r.id), ["mia-c-till-2", "mia-c-till-3", "mia-c-till-1"], "the archive's order, the 320x240 shot last");
    assert.deepEqual(rows.map((r) => r.fit), ["fills the frame", undefined, "needs 8.0x to fill the frame: use it small or treated, never stretched full-frame"]);
    assert.deepEqual(rows[2].m, { dur: 4, w: 320, h: 240, fps: 24 }, "its size and rate as the crawl recorded them");
    assert.match(require("../lib/vaultTool").line(rows[2]), / \| 4s 320x240 24fps \(needs 8\.0x to fill the frame: [^)]*\) \| mp4$/);
  });
});

test("the local index: the archive's search not answering leaves the words, and the list says so", async () => {
  await withLocal(async () => {
    const rows = await vault.search("cash register", { kind: "footage", n: 3 });
    // (its middle shot before its first and last, its titles and credits as often as not; two a film at most)
    assert.deepEqual(rows.map((r) => r.id), ["mia-c-till-2", "mia-c-till-1", "leak-warm-01"]);
    assert.match(rows.why, /HTTP 503: the archive's shots ranked by their films. words alone/);
  }, { archive: () => ({ status: 503 }) });
});

test("a local shot is fetched from its own address without the key, straight into the job (never the shared cache), and credited", async () => {
  await withLocal(async ({ seen }) => {
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-local-"));
    const f = await vault.fetchTo("mia-c-till-1", job, { to: "footage", ledger: true });
    assert.equal(f, path.join(job, "footage", "mia-c-till-1.mp4"));
    assert.equal(fs.readFileSync(f, "utf8"), "shot-bytes");
    assert.ok(!fs.readdirSync(path.join(vault.CACHE, "files")).some((x) => x.startsWith("mia-c-till-1.")), "not in the cache");
    assert.ok(seen.includes("source auth: none") && !seen.some((x) => /^source auth: Bearer/.test(x)), "the source never saw the key");
    assert.ok(!seen.some((x) => x.includes("/row/mia-c-till-1")), "its row is our own: the host is not asked");
    const rec = JSON.parse(fs.readFileSync(path.join(job, "grabbed.jsonl"), "utf8").trim());
    assert.deepEqual([rec.licence, rec.credit, rec.page], ["public domain", "The Cash Register Story (1952), Prelinger Archives (the Moving Image Archive)", "https://www.movingimagearchive.com/sources/store-counter?clip=c-till-1"]);
    assert.equal(fs.readFileSync(path.join(job, rec.sheet), "utf8"), "shot-thumb");
    // (asked again: the one in the job is used)
    assert.equal(await vault.fetchTo("mia-c-till-1", job, { to: "footage" }), f);
  });
});

test("the vault's command logs each call in the job's vault-calls.jsonl: what was asked, the ids answered or fetched, a fallback", async () => {
  await withLocal(async () => {
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-log-"));
    const log = path.join(job, "vault-calls.jsonl");
    await tool.call("search", { q: "cash register", kind: "footage", n: 2 }, job, log);
    await tool.call("fetch", { ids: ["mia-c-till-1", "no-such-row-9"], to: "footage" }, job, log);
    const [searched, fetched] = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual([searched.tool, searched.asked, searched.ids], ["vault_search", { q: "cash register", kind: "footage", n: 2 }, ["mia-c-till-2", "mia-c-till-1"]]);
    assert.match(searched.fallback, /offline: the archive's shots ranked by their films. words alone/);
    assert.deepEqual(fetched.fetched, ["mia-c-till-1"]);
    assert.match(fetched.failed[0], /^no-such-row-9: /);
  }, { archive: () => new Error("offline") });
  // (the factory names the log in the job folder it is making)
  await withVault(async () => {
    await vault.ready({ force: true });
    const events = require("../lib/events");
    const job = fs.mkdtempSync(path.join(TMP_ROOT, "vault-job-"));
    events.job(job);
    try {
      assert.ok(vault.command().endsWith(` --log ${path.join(job, "vault-calls.jsonl").split(path.sep).join("/")}`), vault.command());
    } finally { events.job(null); }
  });
});

test("clip coverage: a wipe's cover per frame, its peak, the way it travels and its colour, measured from a real clip; byFit ranks by travel and hue; the gate carries the peak into the frames, moved by the cut's -ss", () => {
  const { ffmpeg } = require("../lib/util/media");
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, "cover-"));
  // an orange bar sweeping in from the left, covering the frame at 1.5 s, gone again after 2.5 s (30 fps, on black)
  const clip = path.join(dir, "wipe.mp4");
  ffmpeg(["-f", "lavfi", "-i", "color=c=black:s=320x180:r=30:d=3", "-f", "lavfi", "-i", "color=c=0xff8020:s=320x180:r=30:d=3",
    "-filter_complex", "[0][1]overlay=x='if(lt(t,1.5),-320+t*320/1.5,if(lt(t,2.5),0,(t-2.5)*640))':y=0", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip]);
  const c = vault.clipCoverage(clip);
  assert.ok(Math.abs(c.peak - 1.5) <= 0.1, `peak ${c.peak}`);
  assert.equal(c.dir, 0, "it travels to the right");
  assert.ok(c.cover[0] < 0.05 && Math.max(...c.cover) > 0.95, "from nothing to the whole frame");
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.hue.slice(i, i + 2), 16));
  assert.ok(r > 200 && g > 90 && g < 160 && b < 70, `its colour ${c.hue}`);
  assert.equal(vault.clipCoverage(path.join(dir, "none.mp4")), null, "a file it cannot read");
  // byFit: the clip travelling the pair's way in the brand's hue first; an unmeasured row last, ties kept
  const rows = [{ id: "a", m: {} }, { id: "b", m: { peak: 0.4, dir: 180, hue: "#2040ff" } }, { id: "c", m: { peak: 0.5, dir: 0, hue: "#ff8020" } }, { id: "d", m: { peak: 0.5, dir: null, hue: "#ff8020" } }];
  assert.deepEqual(vault.byFit(rows, { travel: 0, hue: "#ff7f1f" }).map((x) => x.id), ["c", "d", "b", "a"]);
  assert.deepEqual(vault.byFit(rows, {}).map((x) => x.id), ["b", "c", "d", "a"], "measured first, in their order");
  // the gate: the sidecar beside the clip, carried into a frames folder cut 0.5 s in
  fs.writeFileSync(`${clip}.cover.json`, JSON.stringify(c));
  const frames = path.join(dir, "public", "media", "wipe");
  fs.mkdirSync(frames, { recursive: true });
  require("../lib/util/ffguard").coverInto(["-ss", "0.5", "-i", "wipe.mp4", "public/media/wipe/%04d.jpg"], frames, dir);
  assert.equal(JSON.parse(fs.readFileSync(path.join(frames, "cover.json"), "utf8")).peak, Math.round((c.peak - 0.5) * 1000) / 1000);
  assert.match(tool.line({ id: "x", kind: "transition", m: { dur: 3, peak: 1.5, dir: 0, hue: "#ff8020" } }), /peak 1\.5s dir 0deg #ff8020/);
  assert.deepEqual(tool.parse(["search", "ink", "--travel", "90", "--hue", "#ffffff"]).a, { travel: 90, hue: "#ffffff", q: "ink" });
});

