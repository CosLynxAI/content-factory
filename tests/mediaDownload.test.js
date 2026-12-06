require("./_env"); // isolated even when run on its own
// The video download's clean-up: a write that fails lets its connection go and leaves no partial file. Nothing here
// reaches the network.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");

// The downloads' fetch is stood in for before the module takes its copy.
const pageFetch = require("../lib/util/pageFetch");
let fetchStub = async () => { throw new Error("no network in a test"); };
pageFetch.secureFetch = (...a) => fetchStub(...a);
const media = require("../lib/mediaDownload");

test("downloads: a write that fails (a full disk) lets the connection go and leaves no partial file", async () => {
  const dir = tmp("vid-enospc");
  let cancelled = false;
  fetchStub = async () => new Response(new ReadableStream({
    pull(c) { c.enqueue(Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from("ftypisom"), Buffer.alloc(64 * 1024)])); },
    cancel() { cancelled = true; },
  }), { status: 200, headers: { "content-type": "video/mp4" } });
  const write = fs.writeSync;
  fs.writeSync = () => { throw Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" }); };
  try {
    await assert.rejects(media.downloadVideo("https://93.184.216.34/clip.mp4", path.join(dir, "clip.mp4")), /ENOSPC/);
  } finally {
    fs.writeSync = write;
  }
  assert.equal(cancelled, true, "the body is cancelled, so its socket closes now, not at the 3-minute time-out");
  assert.deepEqual(fs.readdirSync(dir), [], "no .part is left behind");
});

test("downloads: a failure that passes (a 5xx, a dropped connection) is asked again, a 404 at once; a navigation dropped on its tunnel passes too", async () => {
  const saved = pageFetch.RETRY_MS;
  pageFetch.RETRY_MS = [0, 0];
  const dir = tmp("dl-retry");
  try {
    let asks = 0;
    fetchStub = async () => {
      asks += 1;
      if (asks === 1) return new Response("busy", { status: 503 });
      if (asks === 2) throw new TypeError("fetch failed");
      return new Response("bytes", { status: 200, headers: { "content-type": "application/octet-stream" } });
    };
    await media.downloadFile("https://93.184.216.34/f.bin", path.join(dir, "f.bin"));
    assert.equal(asks, 3);
    assert.equal(fs.readFileSync(path.join(dir, "f.bin"), "utf8"), "bytes");
    asks = 0;
    fetchStub = async () => { asks += 1; return new Response("gone", { status: 404 }); };
    await assert.rejects(media.downloadFile("https://93.184.216.34/g.bin", path.join(dir, "g.bin")), /HTTP 404/);
    assert.equal(asks, 1, "a 404 is final");
    // (a capture's navigation: the bench's ERR_TUNNEL_CONNECTION_FAILED blip, then a refusal that is the page's own)
    let tries = 0;
    await assert.rejects(pageFetch.retrying(async () => { tries += 1; throw new Error(tries < 3 ? "navigation failed: net::ERR_TUNNEL_CONNECTION_FAILED" : "https://x answered with a login wall"); }), /login wall/);
    assert.equal(tries, 3);
  } finally {
    pageFetch.RETRY_MS = saved;
  }
});
