/**
 * Downloads of real images, videos and any other file (a page's og:image and demo, a post's photos and clips, what an agent grabs):
 * every redirect hop checked against the egress rules, sizes capped, formats pinned by their bytes, a video
 * played back by ffprobe.
 */
const fs = require("fs");
const { secureFetch, discardBody, retrying } = require("./util/pageFetch");
const { ffmpeg, probe } = require("./util/media");
const { userAgent } = require("./util/paths");
const { retryBusy } = require("./util/json");
const { assertCapturable } = require("./captureProxy");

const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";
// Full-size photos from the open archives run past 8 MB; they are scaled down on arrival.
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
// A small file can declare a huge picture (a 34 KB PNG decodes to 3000x3000): the decoder refuses more than
// this many pixels (50 MP, about 200 MB as RGBA), so an image can never decode to gigabytes.
const MAX_DECODE_PIXELS = 50 * 1000 * 1000;
// The long side a still is kept at, and a photo is asked for at: a 1080x1920 frame fills from a 2880 px landscape without going soft.
const SIDE = 2880;

// ---------------------------------------------------------------- og:image

const IMAGE_MAGIC = [
  { demux: "png_pipe", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { demux: "jpeg_pipe", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { demux: "gif", test: (b) => b.subarray(0, 4).toString("latin1") === "GIF8" },
  { demux: "webp_pipe", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

/** An image's bytes, refused past MAX_IMAGE_BYTES (declared or counted). */
async function readImageBytes(res) {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > MAX_IMAGE_BYTES) { discardBody(res); throw new Error(`image is ${declared} bytes`); }
  const reader = res.body?.getReader?.();
  if (!reader) throw new Error("no body");
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_IMAGE_BYTES) { await reader.cancel().catch(() => {}); throw new Error(`image over ${MAX_IMAGE_BYTES / 1048576} MB`); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

/**
 * GET with the redirects followed by hand, so every hop is checked (scheme, port, public address;
 * `hosts`, when given, narrows them to known hosts). Returns the final response, its body unread. A failure that
 * passes (no answer, a 5xx, a 429) is asked again (retrying).
 */
function fetchChecked(start, { headers, timeoutMs, hops, hosts = null }) {
  return retrying(async () => {
    let res, url = start;
    for (let hop = 0; hop < hops; hop++) {
      const u = await assertCapturable(url);
      if (hosts && !hosts.test(u.hostname.replace(/\.+$/, ""))) throw new Error(`${u.hostname} is not an allowed host for this download`);
      res = await secureFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
      if (!next) break;
      discardBody(res);
      url = new URL(next, url).toString();
    }
    if (!res.ok) { discardBody(res); throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status }); }
    return res;
  });
}

/**
 * og:image: every hop checked, size capped, format pinned by magic bytes. `agent` replaces the factory's own User-Agent;
 * `hosts`, when given, narrows every hop to known hosts.
 */
async function downloadImage(url, file, { agent = "", hosts = null } = {}) {
  // A descriptive agent: Wikimedia refuses anonymous clients.
  const res = await fetchChecked(url, { headers: { Accept: "image/*", "User-Agent": agent || userAgent("Mozilla/5.0 (compatible; ") }, timeoutMs: 20000, hops: 4, hosts });
  const buf = await readImageBytes(res);
  if (buf.length < 2000) throw new Error(`image is only ${buf.length} bytes`);
  const kind = IMAGE_MAGIC.find((m) => m.test(buf));
  if (!kind) throw new Error("not a PNG/JPEG/GIF/WebP image");
  const tmp = `${file}.src`;
  try {
    fs.writeFileSync(tmp, buf);
    // The demuxer is pinned and only local files may be opened, so the bytes can never steer ffmpeg elsewhere.
    // Fit inside a 2880 px box (aspect kept, never enlarged): a landscape photo stays tall enough to fill
    // a 1080x1920 frame without going soft (a 1600 px box leaves a 16:9 photo 900 px tall, enlarged 2.1x).
    ffmpeg(["-max_pixels", String(MAX_DECODE_PIXELS), "-protocol_whitelist", "file", "-f", kind.demux, "-i", tmp, "-frames:v", "1", "-vf", `scale='min(${SIDE},iw)':'min(${SIDE},ih)':force_original_aspect_ratio=decrease`, "-q:v", "2", file], { timeoutMs: 30000 });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// ---------------------------------------------------------------- video

/** The largest video downloaded: a post's clip, a page's demo, a clip off the web. */
const MAX_VIDEO_BYTES = 400 * 1024 * 1024;

/**
 * Whatever a public address serves, streamed to `file` (through file.part, renamed into place): every hop checked
 * (`hosts` narrows them), size capped. `skip(type)`, given the answer's content type, lets an answer go unread (a
 * page to capture rather than keep). Returns { type, saved, bytes, head } (head: its first 12 bytes).
 */
async function downloadFile(url, file, { hosts = null, maxBytes = MAX_VIDEO_BYTES, timeoutMs = 180000, accept = "*/*", skip = () => false, what = "file", referer = "" } = {}) {
  // (a browser's own agent: many hosts refuse a bare one; it names no one. A referer: a CDN that serves only its own pages)
  const res = await fetchChecked(url, { headers: { "User-Agent": BROWSER_UA, Accept: accept, ...(referer ? { Referer: referer } : {}) }, timeoutMs, hops: 5, hosts });
  const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (skip(type)) { discardBody(res); return { type, saved: false, bytes: 0, head: Buffer.alloc(0) }; }
  if (Number(res.headers.get("content-length") || 0) > maxBytes) { discardBody(res); throw new Error(`${what} over ${Math.round(maxBytes / 1048576)} MB`); }
  const reader = res.body?.getReader?.();
  if (!reader) throw new Error("no body");
  const tmp = `${file}.part`;
  let fd = null;
  let total = 0;
  let head = Buffer.alloc(0);
  try {
    fd = fs.openSync(tmp, "w");
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) throw new Error(`${what} over ${Math.round(maxBytes / 1048576)} MB`);
      if (head.length < 12) head = Buffer.concat([head, Buffer.from(value.subarray(0, 12))]);
      fs.writeSync(fd, value);
    }
    fs.closeSync(fd);
    fd = null;
    if (!total) throw new Error("an empty answer");
    retryBusy(() => fs.renameSync(tmp, file));
    return { type, saved: true, bytes: total, head };
  } catch (e) {
    // (a failed write, a full disk, leaves the connection open until its time-out unless it is let go here)
    await reader.cancel().catch(() => {});
    throw e;
  } finally {
    if (fd !== null) fs.closeSync(fd);
    fs.rmSync(tmp, { force: true });
  }
}

/**
 * Streams an MP4 to `file` (downloadFile): the bytes must be an MP4/MOV container that ffprobe reads as a video: a
 * picture stream with a size, and a duration. Returns that probe ({width, height, seconds}).
 */
async function downloadVideo(url, file, { hosts = null, maxBytes = MAX_VIDEO_BYTES, timeoutMs = 180000 } = {}) {
  const { head } = await downloadFile(url, file, { hosts, maxBytes, timeoutMs, accept: "video/mp4,video/*;q=0.9,*/*;q=0.5", what: "video" });
  try {
    // (four header bytes say ISO media or QuickTime; only a real stream says video: an audio-only file or a broken one is not.
    // QuickTime files may open on moov, wide, free or mdat instead of ftyp.)
    if (!["ftyp", "moov", "wide", "free", "mdat"].includes(head.subarray(4, 8).toString("latin1"))) throw new Error("not an MP4 file");
    const meta = probe(file);
    if (!meta.width || !meta.height || !meta.seconds) throw new Error("not a playable video (ffprobe finds no picture stream or no duration)");
    return meta;
  } catch (e) {
    fs.rmSync(file, { force: true });
    throw e;
  }
}

module.exports = { MAX_DECODE_PIXELS, SIDE, downloadImage, MAX_VIDEO_BYTES, downloadVideo, downloadFile };
