#!/usr/bin/env node
/**
 * Where a person is on camera in a film: MediaPipe's selfie segmentation (Apache-2.0; the ONNX of
 * onnx-community/mediapipe_selfie_segmentation, library/models/selfie-segmentation.onnx, 462 KB, kept in git) run on
 * onnxruntime-node, a few milliseconds a frame. People only: an animal, a car or a hand alone in shot is not found.
 *
 *   start(file, { every, from, seconds }).wait() -> { every, size: MASK, frames: [frame numbers from `from`],
 *                             data: [Uint8Array(MASK * MASK), 1 = person] }, one mask every `every` frames of the film
 *                             (from `from` s for `seconds`, 0: to its end), none (frames: []) when no key frame shows a
 *                             person; null when onnxruntime-node or the model is missing or the read failed. start()
 *                             reads beside the caller's own work; wait() blocks until it is done.
 *   masks(file, opts)      -> start(file, opts).wait()
 *   share(m, frame, box)   -> the share of box [x0, y0, x1, y1] (shares of the frame) the mask nearest `frame` covers
 *
 * The measure (lib/breakdown.js) labels a person's own movement `subject` with it; the talking-head input reads it too.
 * It runs as a child process (`node lib/util/person.js <file> <every> <from> <seconds> <out>` writes the masks to
 * <out>), so a caller stays synchronous.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const MODEL = path.resolve(process.env.FACTORY_LIBRARY_DIR || path.join(__dirname, "../../library"), "models", "selfie-segmentation.onnx");
// the model's input side, and the side a mask is kept at
const SIDE = 256, MASK = 64;

/** Whether this machine can find people: onnxruntime-node loads and the model is here. */
function available() {
  if (!fs.existsSync(MODEL)) return false;
  try { require.resolve("onnxruntime-node"); return true; } catch { return false; }
}

/** The person masks of `file` read in a child beside the caller: { wait() } (see the header). */
function start(file, { every = 5, from = 0, seconds = 0, timeoutMs = 10 * 60 * 1000 } = {}) {
  if (!available()) return { wait: () => null };
  const out = path.join(os.tmpdir(), `person-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
  const child = spawn(process.execPath, [__filename, file, String(every), String(from), String(seconds), out], { stdio: "ignore", windowsHide: true, env: process.env });
  const alive = () => { try { process.kill(child.pid, 0); return true; } catch { return false; } };
  return {
    wait() {
      // (the caller is synchronous: it sleeps here a tick at a time until the child's file is whole or the child is gone)
      const tick = new Int32Array(new SharedArrayBuffer(4)), t0 = Date.now();
      while (!fs.existsSync(out) && alive() && Date.now() - t0 < timeoutMs) Atomics.wait(tick, 0, 0, 50);
      if (!fs.existsSync(out)) { if (alive()) child.kill(); fs.rmSync(`${out}.part`, { force: true }); return null; }
      const bytes = fs.readFileSync(out);
      fs.rmSync(out, { force: true });
      const data = [], frames = [];
      for (let k = 0; (k + 1) * MASK * MASK <= bytes.length; k++) { data.push(bytes.subarray(k * MASK * MASK, (k + 1) * MASK * MASK)); frames.push(k * every); }
      return { every, size: MASK, frames, data };
    },
  };
}

const masks = (file, opts) => start(file, opts).wait();

/** The share of `box` (shares of the frame) that the mask nearest film frame `frame` covers; 0 with no masks. */
function share(m, frame, box) {
  if (!m || !m.data.length) return 0;
  const d = m.data[Math.max(0, Math.min(m.data.length - 1, Math.round(frame / m.every)))];
  const [x0, y0, x1, y1] = box.map((v) => Math.max(0, Math.min(m.size - 1, Math.floor(v * m.size))));
  let on = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { on += d[y * m.size + x]; n++; }
  return n ? on / n : 0;
}

/** Every `every`-th frame of `file` (`keys`: its key frames) at SIDE x SIDE through `session`: their masks (MASK x MASK bytes each). */
async function read(ort, session, file, every, from, seconds, keys) {
  const ff = spawn("ffmpeg", ["-v", "error", ...(keys ? ["-discard", "nokey"] : []), ...(from > 0 ? ["-ss", String(from)] : []), "-i", file, ...(seconds > 0 ? ["-t", String(seconds)] : []), "-vf", keys ? `scale=${SIDE}:${SIDE}` : `select=not(mod(n\\,${every})),scale=${SIDE}:${SIDE}`, "-vsync", "0", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { windowsHide: true });
  const frame = SIDE * SIDE * 3, x = new Float32Array(frame);
  let buf = Buffer.alloc(0);
  const queue = [], masks = [];
  ff.stdout.on("data", (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= frame) { queue.push(buf.subarray(0, frame)); buf = buf.subarray(frame); } });
  const done = new Promise((res, rej) => { ff.on("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`)))); ff.on("error", rej); });
  const step = SIDE / MASK;
  for (let finished = false; ;) {
    while (queue.length) {
      const px = queue.shift();
      // (planar RGB in 0..1: the model's own preprocessing, a plain resize and a rescale)
      for (let i = 0; i < SIDE * SIDE; i++) for (let c = 0; c < 3; c++) x[c * SIDE * SIDE + i] = px[i * 3 + c] / 255;
      const a = (await session.run({ pixel_values: new ort.Tensor("float32", x, [1, 3, SIDE, SIDE]) })).alphas.data;
      const out = Buffer.alloc(MASK * MASK);
      for (let r = 0; r < MASK; r++) for (let c = 0; c < MASK; c++) {
        let s = 0;
        for (let y = 0; y < step; y++) for (let q = 0; q < step; q++) s += a[(r * step + y) * SIDE + c * step + q];
        out[r * MASK + c] = s / (step * step) > 0.5 ? 1 : 0;
      }
      masks.push(out);
    }
    if (finished) break;
    finished = await Promise.race([done.then(() => true), new Promise((res) => setTimeout(() => res(false), 5))]);
  }
  return masks;
}

/** The child: the masks of `file` to `out` (written whole, then moved into place), none when no key frame shows a person. */
async function main(file, every, from, seconds, out) {
  const ort = require("onnxruntime-node");
  const session = await ort.InferenceSession.create(MODEL);
  // (a drawn film is read on its key frames alone, a second's work: an encoder puts one on nearly every new shot, so a
  // film with a person on camera shows one on a key frame)
  // shortcut: a person only inside a shot with no key frame of its own goes unseen; read every film whole if that bites
  const keys = await read(ort, session, file, every, from, seconds, true);
  const all = keys.some((m) => m.some((v) => v)) ? await read(ort, session, file, every, from, seconds, false) : [];
  fs.writeFileSync(`${out}.part`, Buffer.concat(all));
  fs.renameSync(`${out}.part`, out);
}

if (require.main === module) main(process.argv[2], Math.max(1, Number(process.argv[3]) || 5), Number(process.argv[4]) || 0, Number(process.argv[5]) || 0, process.argv[6]).catch((e) => { process.stderr.write(String(e?.message || e)); process.exit(1); });

module.exports = { start, masks, share, available, MODEL };
