// Entry: preview player (default) or export mode (?export=1, driven by scripts/render.ts).
import { Engine, type AdaptiveSampling } from './engine/engine';
import type { EngineAPI } from './engine/api';
import { PW, PH, SCALE } from './engine/gl';
import { readRuns, reports, glyphGaps, frameType } from './engine/legible';
import { footageLoading } from './engine/media';
import { makeTimeline } from './timeline';
import { W, H, FPS } from './format';
import { drawCoverTitle, coverShift } from './engine/graphics/coverTitle';

const params = new URLSearchParams(location.search);
const EXPORT = params.has('export');
const ONLY = params.get('only'); // comma-separated scene ids to load (faster stills)
const FROM = params.get('t') ? parseFloat(params.get('t')!) : null;

const canvas = document.getElementById('c') as HTMLCanvasElement;
// physical size: W x H (src/format.ts) times ?scale= (the page CSS keeps showing it at W x H)
canvas.width = PW;
canvas.height = PH;
canvas.style.aspectRatio = `${W} / ${H}`;
if (EXPORT) { canvas.style.width = `${W}px`; canvas.style.height = `${H}px`; }

const engine = new Engine(canvas, makeTimeline);

let TIMELINE: typeof engine.timeline = [];

async function boot() {
  const onlySet = ONLY ? new Set(ONLY.split(',')) : null;
  await engine.init(onlySet ? (e) => onlySet.has(e.id) : undefined);
  TIMELINE = engine.timeline;
  if (EXPORT) setupExport();
  else setupPlayer();
}

// ------------------------------------------------------------------ export API
/** The last frame stream() rendered (a range starting right after it needs no warm-up). */
let lastStreamed = -2;
const senders = new Map<string, Promise<Sender>>();
interface Sender { send(fill: (buf: Uint8Array) => Promise<unknown>): Promise<void> }

/**
 * A WebSocket written from a worker thread: send() fills a pooled frame buffer, transfers it to the worker
 * (no copy) and returns once the buffer is on its way, waiting first while `inflight` frames are unacknowledged.
 */
function sender(url: string, inflight: number): Promise<Sender> {
  let s = senders.get(url);
  if (s) return s;
  s = new Promise<Sender>((resolve, reject) => {
    const src = `let ws;
      onmessage = (e) => {
        const m = e.data;
        if (m.open) {
          ws = new WebSocket(m.open); ws.binaryType = 'arraybuffer';
          ws.onopen = () => postMessage({ open: true });
          ws.onerror = () => postMessage({ error: 'websocket error' });
          ws.onclose = () => postMessage({ error: 'websocket closed' });
          ws.onmessage = (ev) => postMessage({ acked: +ev.data || 0 });
        } else {
          ws.send(m.buf); // (copies the frame: the buffer can go straight back)
          postMessage({ free: m.buf }, [m.buf]);
        }
      };`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    const free: ArrayBuffer[] = [];
    let sent = 0, acked = 0, failed = '', pool = 0;
    let wake: (() => void) | null = null;
    const notify = () => { const f = wake; wake = null; f?.(); };
    const wait = () => new Promise<void>((r) => { wake = r; });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.open) resolve({ send });
      else if (m.error) { failed = m.error; reject(new Error(m.error)); notify(); }
      else if (m.acked !== undefined) { acked = Math.max(acked, m.acked); notify(); }
      else if (m.free) { free.push(m.free); notify(); }
    };
    async function send(fill: (buf: Uint8Array) => Promise<unknown>) {
      while (!failed && sent - acked >= inflight) await wait();
      if (failed) throw new Error(failed);
      // two buffers: one being filled while the other is with the worker (it comes straight back)
      if (!free.length && pool < 2) { free.push(new ArrayBuffer(Engine.RGB_BYTES)); pool++; }
      while (!free.length) await wait();
      const buf = free.pop()!;
      await fill(new Uint8Array(buf));
      w.postMessage({ buf }, [buf]);
      sent++;
    }
    w.postMessage({ open: url });
  });
  senders.set(url, s);
  return s;
}

/**
 * Each timeline entry's scene file in src/scenes, found by the module whose class the entry plays (exact, where a
 * name in src/timeline.ts is only a guess): every scene module is imported for it (those the timeline plays are
 * loaded already, the rest are never constructed); an entry whose scene did not load (or that --only left out), or
 * one no module holds, has none. (A module with no class for its default, a `<piece>-kit.ts`, names no scene.)
 */
async function sceneFiles(): Promise<Record<string, string>> {
  const files = new Map<unknown, string>();
  await Promise.all(Object.entries(import.meta.glob<{ default: unknown }>('./scenes/*.ts')).map(async ([key, load]) => {
    try {
      const cls = (await load()).default;
      if (typeof cls === 'function') files.set(cls, key.slice('./scenes/'.length));
    } catch { /* a broken module: no entry plays it */ }
  }));
  const out: Record<string, string> = {};
  for (const e of TIMELINE) {
    const cls = engine.loaded.get(e.id)?.scene?.constructor;
    if (cls && files.has(cls)) out[e.id] = files.get(cls)!;
  }
  return out;
}

/** The last rendered frame as a canvas (PW x PH, top-down). */
async function frameCanvas() {
  const px = await engine.readPixelsAsync(), row = PW * 4;
  const img = new ImageData(PW, PH);
  for (let y = 0; y < PH; y++) img.data.set(px.subarray((PH - 1 - y) * row, (PH - y) * row), y * row); // bottom-up -> top-down
  const oc = new OffscreenCanvas(PW, PH);
  oc.getContext('2d')!.putImageData(img, 0, 0);
  return oc;
}

/** A canvas as a PNG, base64 (half: at half its width and height, a rough frame). */
async function encode(oc: OffscreenCanvas, half: boolean) {
  if (half) {
    const small = new OffscreenCanvas(Math.round(PW / 2), Math.round(PH / 2));
    small.getContext('2d')!.drawImage(oc, 0, 0, small.width, small.height);
    oc = small;
  }
  const b = new Uint8Array(await (await oc.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

function setupExport() {
  document.body.classList.add('export');
  const api: EngineAPI = {
    ready: true,
    engine,
    duration: engine.duration,
    errors: engine.errors,
    /** Output size in px (W x H times scale); stream() sends frames of width*height*3 bytes (rgb24). */
    scale: SCALE,
    width: PW,
    height: PH,
    timeline: TIMELINE.map(({ id, start, end, medium, layer, shutter }) => ({ id, start, end, ...(medium ? { medium } : {}), ...(layer ? { layer } : {}), ...(typeof shutter === 'number' ? { shutter } : {}) })),
    sceneFiles,
    readRuns,
    reports,
    glyphGaps,
    /** Render a single frame at t (seeks as needed). */
    async still(t: number, samples: number | AdaptiveSampling = 1, shutter = 0.5) { return engine.renderReady(t, 1 / FPS, true, samples, shutter); },
    /** The last rendered frame as a full-resolution (PW x PH) PNG, base64 (every still is saved from it); half: at half its size, a board's rough frame. */
    async png(half = false) { return encode(await frameCanvas(), half); },
    /**
     * The last rendered frame with `title` set over it in the film's own type (the cover), as a full-resolution PNG, base64.
     * The frame moves (dy, logical px) as little as keeps its type clear of the profile grid's crop edges (coverShift), the band it
     * leaves filled with the frame's own edge mirrored; `clipped`: the words still touching the crop (the factory's check).
     */
    async cover(title: string) {
      const oc = await frameCanvas(), c = oc.getContext('2d')!, type = frameType();
      const { dy, clipped } = coverShift(type.map((m) => m.box));
      if (dy) {
        const copy = new OffscreenCanvas(PW, PH), d = (dy * PH) / H, edge = d > 0 ? d : PH + d;
        copy.getContext('2d')!.drawImage(oc, 0, 0);
        c.clearRect(0, 0, PW, PH);
        c.drawImage(copy, 0, d);
        c.save();
        c.beginPath(); c.rect(0, d > 0 ? 0 : edge, PW, Math.abs(d)); c.clip();
        c.translate(0, 2 * edge); c.scale(1, -1); c.drawImage(copy, 0, d);
        c.restore();
      }
      c.save();
      c.scale(PW / W, PH / H);
      drawCoverTitle(c as unknown as CanvasRenderingContext2D, title);
      c.restore();
      return { png: await encode(oc, false), dy, clipped: clipped.map((i) => type[i]!.text) };
    },
    /**
     * Render [from, to) at fps and stream raw rgb24 frames (bottom-up) over a WebSocket, in order.
     * Returns when all frames were handed to the socket, with a histogram of sub-frames per frame. The
     * receiver acknowledges each frame it has taken (a text message with its running count) and at most
     * `inflight` frames are unacknowledged: backpressure from the encoder, so a slow encode (4K) cannot
     * pile frames up in memory. Pipelined: frame n's readback is collected while n+1 renders, and the
     * socket is written from a worker thread. Calls with the same `ws` reuse its connection, so a
     * renderer can be handed several ranges; a range that goes on where the last one ended skips the warm-up.
     */
    async stream(opts: { from: number; to: number; fps: number; ws: string; samples?: number | AdaptiveSampling; shutter?: number; inflight?: number }) {
      const snd = await sender(opts.ws, opts.inflight ?? 4);
      const dt = 1 / opts.fps;
      const n0 = Math.round(opts.from * opts.fps), n1 = Math.round(opts.to * opts.fps);
      const S = opts.samples ?? 1, SH = opts.shutter ?? 0.5;
      // warm-up: render one frame before the range so the first frame is sequential for stateful scenes
      // (adaptive sampling only runs stateless scenes: one sample is enough for the warm-up)
      if (n0 > 0 && lastStreamed !== n0 - 1) await engine.renderReady((n0 - 1) * dt, dt, false, typeof S === 'number' ? S : 1, SH);
      const used: Record<number, number> = {}; // sub-frames per frame -> frames
      let pending = -1;
      for (let n = n0; n < n1; n++) {
        const k = await engine.renderReady(n * dt, dt, false, S, SH);
        used[k] = (used[k] ?? 0) + 1;
        engine.readStart(n & 1);
        if (pending >= 0) await snd.send((buf) => engine.readFinish(pending & 1, buf));
        pending = n;
      }
      if (pending >= 0) await snd.send((buf) => engine.readFinish(pending & 1, buf));
      lastStreamed = n1 - 1;
      return used;
    },
  };
  window.__engine = api;
}

// ------------------------------------------------------------------ preview player
function setupPlayer() {
  // the preview plays the narration (the film is rendered muted; music and voice are mixed afterwards)
  const audio = new Audio('data/voice.wav');
  audio.preload = 'auto';
  const ui = document.getElementById('ui')!;
  const scrub = document.getElementById('scrub') as HTMLInputElement;
  const info = document.getElementById('info')!;
  const marks = document.getElementById('marks')!;
  const errs = document.getElementById('errs')!;
  scrub.max = String(engine.duration);
  scrub.step = '0.001';
  if (engine.errors.length) { errs.textContent = engine.errors.join('\n\n'); errs.style.display = 'block'; }

  for (const e of TIMELINE) {
    const m = document.createElement('div');
    m.className = 'mark';
    m.style.left = `${(e.start / engine.duration) * 100}%`;
    m.style.width = `${((e.end - e.start) / engine.duration) * 100}%`;
    m.title = `${e.id} ${e.start.toFixed(2)}–${e.end.toFixed(2)}`;
    m.textContent = e.id;
    m.onclick = () => seek(e.start);
    marks.appendChild(m);
  }

  let t = FROM ?? 0;
  let playing = false;
  let loop: [number, number] | null = null;
  let lastAudioT = 0, lastPerf = 0;
  const seek = (x: number) => { t = Math.max(0, Math.min(engine.duration - 0.001, x)); audio.currentTime = t; };
  seek(t);

  const toggle = () => { playing = !playing; if (playing) { audio.currentTime = t; audio.play(); } else audio.pause(); };
  canvas.onclick = toggle;
  scrub.oninput = () => seek(parseFloat(scrub.value));
  window.addEventListener('keydown', (ev) => {
    if (ev.key === ' ') { ev.preventDefault(); toggle(); }
    if (ev.key === 'ArrowRight') seek(t + (ev.shiftKey ? 5 : 1));
    if (ev.key === 'ArrowLeft') seek(t - (ev.shiftKey ? 5 : 1));
    if (ev.key === '.') seek(t + 1 / FPS);
    if (ev.key === ',') seek(t - 1 / FPS);
    if (ev.key === 'l') {
      const e = TIMELINE.find((x) => t >= x.start && t < x.end);
      loop = loop ? null : e ? [e.start, e.end] : null;
    }
    if (ev.key === 'h') document.body.classList.toggle('noui', ui.classList.toggle('hidden'));
    if (ev.key === ']') { const e = TIMELINE.find((x) => x.start > t + 0.01); if (e) seek(e.start); }
    if (ev.key === '[') { const es = TIMELINE.filter((x) => x.start < t - 0.3); const e = es[es.length - 1]; if (e) seek(e.start); }
  });

  let frames = 0, fpsT = performance.now(), fps = 0;
  const tick = () => {
    if (playing) {
      // smooth the coarse audio clock with performance.now()
      const now = performance.now();
      if (audio.currentTime !== lastAudioT) { lastAudioT = audio.currentTime; lastPerf = now; }
      t = lastAudioT + (audio.paused ? 0 : (now - lastPerf) / 1000);
      if (loop && t >= loop[1]) seek(loop[0]);
      if (audio.ended) playing = false;
    }
    void engine.prepare(t); // (the preview may show a footage frame late, and says so below; the export never does)
    engine.render(t, 1 / FPS);
    scrub.value = String(t);
    frames++;
    const now = performance.now();
    if (now - fpsT > 500) { fps = (frames * 1000) / (now - fpsT); frames = 0; fpsT = now; }
    const e = TIMELINE.find((x) => t >= x.start && t < x.end);
    const l = engine.lyrics.lineAt(t);
    info.textContent = `${t.toFixed(2)}s  beat ${engine.audio.beatAt(t).toFixed(2)}  bar ${engine.audio.barAt(t).toFixed(2)}  [${e?.id ?? '—'}]  ${fps.toFixed(0)}fps   ${l ? '“' + l.text + '”' : ''}${loop ? '  LOOP' : ''}${footageLoading() ? '  FOOTAGE LOADING (a neighbour frame stands in)' : ''}`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  // Vite HMR: re-instantiate scenes whose module changed
  if (import.meta.hot) {
    import.meta.hot.on('vite:afterUpdate', (payload: any) => {
      for (const u of payload.updates ?? []) {
        const m = /scenes\/([\w-]+)\.ts/.exec(u.path ?? '');
        if (m) for (const e of TIMELINE) if (e.id === m[1]) engine.reload(e.id);
      }
    });
  }
}

// ?model=media/<file>: a model's contact sheet and report (scripts/render.ts model), not the film
const MODEL = params.get('model');
if (MODEL) void import('./engine/modelSheet').then((m) => m.sheetPage(MODEL));
else boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f55;position:fixed;top:0;left:0">${String(e?.stack ?? e)}</pre>`);
  window.__engine = { error: String(e?.stack ?? e) };
});
