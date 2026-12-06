#!/usr/bin/env bun
// Offline renderer (from P(doom)'s, MIT). Drives the app in headless Chrome (?export=1) and either
//   stills:  bun scripts/render.ts stills --t 1.5,23,40.2 [--only id1,id2] [--out dir] [--samples 8] [--prefix name]
//            (--prefix: files <name>-<t>.png, not f_<t>.png: a still taken as material never overwrites another)
//            [--half]   (a board's rough frame: saved at half the size, 4 samples unless --samples says)
//   cover:   bun scripts/render.ts cover --t 3.2 [--title "Four words max"] [--out out/cover-9x16.png] [--samples 8]   (the frame at t with the title set over it in
//            the film's own type, full size: the factory's cover, TYP-16; no --title is the plain frame; the frame moves as little as
//            keeps its type off the profile grid's crop edges, and <out>.json says {dy, clipped}: the move and any word still touching them)
//   sheet:   bun scripts/render.ts sheet --from 20 --to 35 [--n 12] [--cols 6] [--only ids] [--out file.png]   (or --times a,b,c)
//            (each cell is labelled with its time, its frame f = round(t * FPS) and the word being said then,
//            from public/data/lyrics.json, so notes can name a frame; one sample a cell unless --samples)
//   strip:   bun scripts/render.ts strip --t a,b,c,d[,e,f] | --seam <kind> [--from 0 --to <s>] [--out file.png]   (one row of frames, each labelled
//            like the sheet's: --t takes any times; --seam <kind> finds the first seam of that kind in the film's own log (into, pull, relook, implode, whip,
//            slide, panels, defocus, move, peel, dip, station...) and shows it as the cards' strips do: 2 frames before it, 3 through it, 1 after (a hard
//            cut: 2 before, 4 after), so a join you built yourself is judged beside its card)
//   perf:    bun scripts/render.ts perf --from 20 --to 25 [--only ids] [--samples 1] [--shutter 0.5]   (avg ms per frame incl. GPU sync and the export's pixel readback)
//   gpu:     bun scripts/render.ts gpu   (which GPU and ANGLE backend the renders run on; every mode's log starts with it)
//   model:   bun scripts/render.ts model media/<file> [--out out/model-<name>.png]   (a model in public/media: its contact
//            sheet of nine views, cut, x-ray and its parts map, and its report, printed and saved beside the sheet as .txt and .json)
//   video:   bun scripts/render.ts video [--from 0] [--to <duration>] [--crf 10] [--preset medium] [--x264 aq-mode=3] [--samples 1] [--shutter 0.5] [--out out/hero.muted.mp4] [--audio file]
//            (--shutter is the film's shutter as a share of a frame, 0.5 = 180 degrees; a timeline entry's `shutter` (degrees) replaces it while that entry is on screen and is written to the sidecar's timeline)
//            (every --out and --audio is inside this engine's folder: see the argument checks below)
//            (a draft, --samples 1, or a part of the film goes to out/draft.mp4 unless --out is given; a scene error fails the render)
//            [--workers auto] [--chunk 8] [--mem-gb 0.5] [--spool-gb 20]   (muted unless --audio is given: the factory mixes the sound)
//            --samples N averages N sub-frames per frame over shutter×(1/fps): motion blur + temporal AA;
//            --samples auto picks the count per 32x32 tile (12, 36, 108 or 324, see Engine.render; --refine frame: per frame)
//            --workers N headless Chromes render chunks of --chunk frames into one ffmpeg, in order (see video())
//   video --alpha [--out out/overlay.mov|.webm]: the film with its alpha, for an overlay composited over other footage (a sticker,
//            a logo, a callout): every entry drawn with `ground: 'none'` keeps its transparency. Rendered twice, raw, over flat
//            black and over flat white (?key=0|1), and the matte pulled from the difference in linear light (triangulation
//            matting: exact for anything composited over, glows and soft shadows too); .mov is ProRes 4444 (10-bit alpha),
//            .webm VP9 with alpha (a browser's or HyperFrames' <video>). No --audio.
//   --raw (all modes): no film-camera post (bloom, halation, aberration, grain, vignette, shake, lens distortion): a
//            render taken as material for another kit, which gets the film's post once more where it is drawn.
//   --check (all modes): check the arguments and stop, rendering nothing.
//   --scale N (all modes): render at N× the W x H layout (src/format.ts); stills are then saved
//            full-res from the pixel buffer, videos are encoded at the physical size.
// Starts a private Vite server (no live reload) unless --url names one that is running: a default port
// could belong to some other dev server on the machine. The headless Chrome reaches nothing but this
// machine (a proxy that does not exist for everything else): a scene cannot fetch() from the network.
import { chromium, type Page } from 'playwright-core';
import { mkdirSync, rmSync, writeFileSync, writeSync, renameSync, existsSync, readFileSync, realpathSync, statfsSync } from 'node:fs';
import path from 'node:path';
import { freemem, totalmem } from 'node:os';
import { createRequire } from 'node:module';
import { W, H, FPS } from '../src/format';
import type { EngineAPI, ReadRun } from '../src/engine/api';
import { checkHandoffs, handoffLine } from '../src/engine/handoffCheck';
import { readNotes, typeRowsCapped } from '../src/engine/readCheck';

// Every run, refused or rendered, ends with this machine's clock (UTC): the film agent has no other, and its
// brief says the time its run is stopped at by it. A render the disk filled under says so first (diskFullMark).
let exitMark = '';
process.on('exit', () => { try { writeSync(1, `${exitMark ? `\n${exitMark}` : ''}\nclock: ${new Date().toISOString().slice(11, 19)} UTC\n`); } catch { /* no stdout */ } });
const argv = process.argv.slice(2);
const mode = argv[0] ?? 'stills';
if (!['stills', 'cover', 'sheet', 'strip', 'perf', 'gpu', 'video', 'model'].includes(mode)) {
  console.error(`unknown mode "${mode}": stills | cover | sheet | strip | perf | gpu | video | model`);
  process.exit(2);
}
const opt = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const flag = (k: string) => argv.includes(`--${k}`);
const APP = path.resolve(import.meta.dir, '..');

// The film agent runs this script with arguments of its own choosing, so each one is held to what a
// render needs: every file it writes stays in this engine's folder, by real path (never through a link
// such as the node_modules junction out of a workspace); --audio is a file in the folder, opened by
// ffmpeg as a file only; --url is a server on this machine; and the encoder takes tuning values only
// (x264's stats, qpfile and dump options would read or write files anywhere).
const refuse = (why: string): never => { console.error(`render.ts: ${why}`); process.exit(2); };
/** True when p (resolved from the working directory) is inside the engine's folder by real path. */
function insideApp(p: string) {
  // the nearest part of the path that exists, with every link in it resolved, then the rest as given
  let dir = path.resolve(p), rest = '';
  while (!existsSync(dir)) {
    const up = path.dirname(dir);
    if (up === dir) return false;
    rest = path.join(path.basename(dir), rest);
    dir = up;
  }
  const rel = path.relative(realpathSync.native(APP), path.join(realpathSync.native(dir), rest));
  // (a ':' past the drive is an NTFS stream: never a file a render writes)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel) && !rel.includes(':');
}
/** A --t or --times list as seconds of the film, from 0 (an empty entry is skipped); null when an entry is no such number. */
function secondsList(v: string) {
  const xs = v.split(',').map((x) => x.trim()).filter(Boolean).map(Number);
  return xs.length && xs.every((x) => Number.isFinite(x) && x >= 0) ? xs : null;
}
const X264_KEYS = new Set(['aq-mode', 'aq-strength', 'psy-rd', 'deblock', 'bframes', 'ref', 'rc-lookahead', 'me', 'subme', 'trellis', 'keyint', 'min-keyint', 'no-fast-pskip']);
const PRESETS = new Set(['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow']);
{
  const out = opt('out');
  if (out !== undefined && !insideApp(out)) refuse(`--out ${out} is outside ${APP}: renders write inside the engine's folder (out/ by default)`);
  // (a draft or a part never replaces the film: one sample, a late start, an early end or some entries only)
  const film = out !== undefined && path.relative(APP, path.resolve(out)).split(path.sep).join('/').toLowerCase() === 'out/hero.muted.mp4';
  if (film && mode === 'video' && (Number(opt('samples', '1')) === 1 || Number(opt('from', '0')) > 0 || opt('to') !== undefined || opt('only') !== undefined)) refuse('--out out/hero.muted.mp4 is the film: a draft (--samples 1, the default) or a part (--from, --to, --only) goes to out/draft.mp4 or another --out; the film is node run.js render film');
  const audio = opt('audio');
  if (audio !== undefined && (!existsSync(audio) || !insideApp(audio))) refuse(`--audio ${audio} is not a file in ${APP}`);
  if (flag('alpha') && (mode !== 'video' || audio !== undefined || opt('samples') === 'auto' || (out !== undefined && !/\.(mov|webm)$/i.test(out)))) refuse('--alpha: video mode only, no --audio, a fixed --samples N (both passes sample alike), --out a .mov (ProRes 4444) or a .webm (VP9 with alpha)');
  const url = opt('url');
  if (url !== undefined) {
    let host = '';
    try { const u = new URL(url); host = /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { /* not a URL */ }
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) refuse(`--url ${url}: only a server on this machine (localhost)`);
  }
  const x264 = opt('x264');
  if (x264 !== undefined && !x264.split(':').every((kv) => { const [k, v] = kv.split('='); return X264_KEYS.has(k) && (v === undefined || /^-?[0-9.]+(,-?[0-9.]+)?$/.test(v)); })) refuse(`--x264 ${x264}: only tuning values (${[...X264_KEYS].join(', ')})`);
  const preset = opt('preset');
  if (preset !== undefined && !PRESETS.has(preset)) refuse(`--preset ${preset}: one of ${[...PRESETS].join(', ')}`);
  // --t and --times are seconds of the film: a still is named by its time, so each is a number from 0
  for (const k of ['t', 'times']) {
    const v = opt(k);
    if (v !== undefined && !secondsList(v)) refuse(`--${k} ${v}: seconds of the film from 0, comma-separated (0,6.5,12.25)`);
  }
  // the cover's title: at most 60 characters of text, no control characters (it is drawn, never run)
  const title = opt('title');
  if (title !== undefined && (title.length > 60 || /[\u0000-\u001f]/.test(title))) refuse(`--title: at most 60 characters, no control characters`);
  const seam = opt('seam');
  if (seam !== undefined && !/^[a-z][a-z-]{0,30}$/.test(seam)) refuse(`--seam ${seam}: a seam kind (into, pull, whip, ...)`);
  if (mode === 'strip' && !opt('t') && seam === undefined) refuse('strip needs --t <seconds,...> or --seam <kind>');
  const prefix = opt('prefix');
  if (prefix !== undefined && !/^[\w-]{1,60}$/.test(prefix)) refuse(`--prefix ${prefix}: a file name's start, letters, digits, - and _ only`);
  // model: a model file the engine serves (in public/), named as a scene loads it (media/<file>)
  if (mode === 'model') {
    const f = argv[1] ?? '';
    if (!/^[\w./ -]+\.(glb|gltf|obj|fbx|stl|ply|3mf|usdz|usda|usdc|usd)$/i.test(f) || f.split('/').includes('..') || !existsSync(path.join(APP, 'public', f)) || !insideApp(path.join(APP, 'public', f))) refuse(`model ${f}: a model file in public/ named as a scene loads it (media/<file>.glb, .gltf, .obj, .fbx, .stl, .ply, .3mf, .usdz or .usd)`);
  }
  // --check: the arguments are fine; nothing is rendered
  if (flag('check')) { console.log('render.ts: arguments accepted'); process.exit(0); }
}
const SCALE = Math.max(1, Math.round(+opt('scale', '1')!));
// (the render's degrade order lowers these: ambient occlusion's resolution, a share of the frame, and a traced hero shot's paths a sub-frame)
const AO_SCALE = opt('ao-scale'), TRACE = opt('trace-samples');
const PREFIX = opt('prefix');
const ALPHA = flag('alpha');
// (the alpha render's pass: the key the frame's stack is laid over, engine.ts KEY)
let KEY: 0 | 1 | null = null;
const OW = W * SCALE, OH = H * SCALE; // output size
// --samples N (fixed) or --samples auto [--min-samples 4] [--max-samples 324] [--tol 3] [--refine tiles|frame]
// (adaptive, see Engine.render)
// (stills default to 8: a still is judged as the film will look, edges anti-aliased and motion blurred)
// (--half, the board's rough frames: 4, enough to read the composition, half the time)
const HALF = mode === 'stills' && flag('half');
const SAMPLES_ARG = opt('samples', mode === 'stills' || mode === 'cover' ? (HALF ? '4' : '8') : '1')!;
// FACTORY_RENDER_PREVIEW=N (the factory sets it for the agent's sessions): a film renders at N sub-frames at most,
// marked preview in its sidecar, and the factory renders it once at full quality before the mix
const PREVIEW = mode === 'video' ? Math.max(0, Math.round(+(process.env.FACTORY_RENDER_PREVIEW || 0)) || 0) : 0;
// The factory's render guard (FACTORY_RENDER_GUARD, factory/lib/util/renderGuard.js, with the disk's floor in GB,
// FACTORY_MIN_FREE_GB: set for every render it starts and in the agent's sessions): a video records the hash of its
// inputs in its sidecar (the factory calls a film stale exactly when that hash differs), takes the disk only while its
// film fits over the floor, and keeps its spool to its share of the room. A render by hand goes without all three.
const GUARD: any = process.env.FACTORY_RENDER_GUARD ? createRequire(import.meta.url)(process.env.FACTORY_RENDER_GUARD) : null;
const FLOOR_GB = Math.max(0, +(process.env.FACTORY_MIN_FREE_GB || 0) || 0);
const ASKED = SAMPLES_ARG === 'auto'
  ? { min: +opt('min-samples', '4')!, max: +opt('max-samples', '324')!, tol: +opt('tol', '3')!, refine: opt('refine', 'tiles') as 'tiles' | 'frame' }
  : Math.max(1, Math.round(+SAMPLES_ARG) || 1);
const SAMPLES = PREVIEW ? Math.min(PREVIEW, typeof ASKED === 'number' ? ASKED : PREVIEW) : ASKED;
// Sub-frames span +-shutter/2 frames: Footage.prepare loads +-1 frame, so the shutter is capped at 2.
const SHUTTER = Math.min(2, Math.max(0, +opt('shutter', '0.5')!));
const hist = (h: Record<string, number>) => Object.entries(h).sort((a, b) => +a[0] - +b[0]).map(([k, v]) => `${k}:${v}`).join(' ');

// Everything to undo on the way out (Vite, ffmpeg, the spool), newest first, on a signal or any exit.
const cleanups: (() => void)[] = [];
const cleanUp = () => { for (const f of cleanups.splice(0).reverse()) try { f(); } catch { /* keep going */ } };
process.on('exit', cleanUp);
// (SIGBREAK is Windows' Ctrl+Break: listened for there only)
for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ...(process.platform === 'win32' ? [['SIGBREAK', 149]] as const : [])] as const) process.on(sig, () => { cleanUp(); process.exit(code); });
// This render's pid file: when the agent that started a render is killed (its shell gone), the factory
// stops the render through it, with its Chrome and ffmpeg (stopEngineServers, factory/lib/filmEngine.js). It names the
// session that started it (FACTORY_SESSION): a session that ends stops its own renders, never another's.
const SESSION = /^[\w-]{1,64}$/.test(process.env.FACTORY_SESSION || '') ? process.env.FACTORY_SESSION! : '';
{
  const own = path.join(APP, 'out', `.render-${process.pid}.pid`);
  try { mkdirSync(path.dirname(own), { recursive: true }); writeFileSync(own, `${process.pid} ${SESSION}`.trim()); cleanups.push(() => rmSync(own, { force: true })); } catch { /* best effort */ }
}

/** True when the engine's app answers at url (its entry module, not just any page on the port); `own`: this
 * workspace's app, asked by its absolute path, which another workspace's server refuses (outside its fs.allow). */
async function reachable(url: string, own = false) {
  try {
    const entry = own ? `/@fs/${path.join(APP, 'src', 'main.ts').replaceAll('\\', '/').replace(/^\//, '')}` : '/src/main.ts';
    const r = await fetch(`${url}${entry}`, { signal: AbortSignal.timeout(1500) });
    return r.ok && /javascript/.test(r.headers.get('content-type') ?? '');
  } catch { return false; }
}

let viteErrors = () => '';

/** The workspace's own Vite (its bin in node_modules, run by node when there is one, else by bun). */
function viteCommand(port: number) {
  const bin = path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(bin)) throw new Error(`no ${path.relative(APP, bin)} (bun install in the engine)`);
  return [Bun.which('node') ?? process.execPath, bin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
}

async function ensureServer(): Promise<{ url: string; stop: () => void }> {
  const url = opt('url');
  if (url && (await reachable(url))) return { url, stop: () => {} };
  // a random port; one some other server took between the pick and the bind is retried on another
  for (let attempt = 1; ; attempt++) {
    const port = 5300 + Math.floor(Math.random() * 500);
    try {
      return await startVite(port);
    } catch (e) {
      if (attempt < 5 && (e as { portTaken?: boolean }).portTaken) continue;
      throw e;
    }
  }
}

async function startVite(port: number): Promise<{ url: string; stop: () => void }> {
  // no live reload: a file saved mid-render must not reload the page
  const proc = Bun.spawn(viteCommand(port), { cwd: APP, stdout: 'ignore', stderr: 'pipe', env: { ...process.env, ENGINE_NO_HMR: '1' } });
  // its errors (a module that does not compile) go into ours; read as it writes so its pipe never fills
  let viteErr = '';
  void (async () => { try { for await (const c of proc.stderr as unknown as AsyncIterable<Uint8Array>) viteErr = (viteErr + new TextDecoder().decode(c)).slice(-4000); } catch { /* closed */ } })();
  viteErrors = () => viteErr.trim();
  // (on 127.0.0.1, and only our own app counts as up: another workspace's render on this port, on localhost, once
  // answered while ours was failing to bind, and its timeline rendered as our plates)
  const u = `http://127.0.0.1:${port}`;
  // kill the tree on any exit; the pid file (written before the wait) lets the factory stop it after a hard kill
  const pidFile = path.join(APP, 'out', `.vite-${process.pid}.pid`);
  try { mkdirSync(path.dirname(pidFile), { recursive: true }); writeFileSync(pidFile, `${proc.pid} ${SESSION}`.trim()); } catch { /* best effort */ }
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (process.platform === 'win32') Bun.spawnSync(['taskkill', '/pid', String(proc.pid), '/T', '/F'], { stdout: 'ignore', stderr: 'ignore' });
    else proc.kill();
    rmSync(pidFile, { force: true });
  };
  cleanups.push(stop);
  // (a server that died, or never answered in 30 s, is an error here, not a confusing page timeout later)
  let up = false;
  for (let i = 0; i < 300 && proc.exitCode === null; i++) {
    if ((up = await reachable(u, true))) break;
    await Bun.sleep(100);
  }
  if (!up) {
    stop();
    if (proc.exitCode !== null) await Bun.sleep(50); // (the last of its stderr)
    const err = new Error(`${proc.exitCode !== null ? `vite exited (code ${proc.exitCode}) before it served` : `vite did not answer on ${u} in 30 s`}${viteErr.trim() ? `:\n${viteErr.trim()}` : ''}`);
    (err as { portTaken?: boolean }).portTaken = proc.exitCode !== null && /already in use|EADDRINUSE|is in use/i.test(viteErr);
    throw err;
  }
  return { url: u, stop };
}

/**
 * A local port nothing listens on (bound, then closed): the render Chrome's proxy, so every request that
 * is not to this machine fails at once. WebRTC sends its UDP (STUN, a peer) around a proxy: it may use only
 * the proxy, which leaves it nothing.
 */
function deadPort() {
  const probe = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = probe.port;
  probe.stop(true);
  return port;
}
const NO_NETWORK = [`--proxy-server=http://127.0.0.1:${deadPort()}`, '--proxy-bypass-list=localhost;127.0.0.1;[::1]', '--webrtc-ip-handling-policy=disable_non_proxied_udp'];

/** A second of the film that big type owns, as the engine reports it (engine.ts, legible.ts typeOwns). */
const TYPE_OWNED = /type-owned: (\d+)$/;
/** An entry's params key its scene's header never names (engine.ts checkParams): the sidecar's `params`. */
const PARAMS = /timeline: entry \S+ params .*/;
/** A motion event the engine logged (src/engine/motionlog.ts): data for the sidecar, read by the factory. */
const MOTION = /^(?:\[\w+\] )?motion: (\{.*\})$/;
/** The most motion events a sidecar keeps (the earliest in the film; past it the sidecar says motionCapped). */
const MAX_MOTION = 3000;
/**
 * The logged motion events as objects, sorted by time and then by their line, so one film gives one sidecar
 * whichever page logged what first; the earliest MAX_MOTION (a line that is not an event is dropped).
 */
function motionEvents(lines: Set<string>) {
  const out: { e: { k: string; t: number; [key: string]: unknown }; l: string }[] = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && typeof e.k === 'string' && Number.isFinite(e.t)) out.push({ e, l });
    } catch { /* not an event */ }
  }
  out.sort((a, b) => a.e.t - b.e.t || (a.l < b.l ? -1 : a.l > b.l ? 1 : 0));
  return { events: out.slice(0, MAX_MOTION).map((x) => x.e), capped: out.length > MAX_MOTION };
}

/** The real material a scene loaded or drew (src/engine/media.ts markLoaded, markDrawn, noteGridDraw): `media-loaded: <name>`, `media-drawn: <second> <name>`, `media-grid: <second> <cells> <pieces>`, `media-box: <second> <x> <y> <w> <h> <name>`. */
const MEDIA = /^(?:\[\w+\] )?media-(loaded|drawn|grid|box): (.+)$/;
/** A frame whose tiles jumped with no motion blur (src/engine/engine.ts strobeCheck): `strobe: <frame> <tiles>`. */
const STROBE = /^(?:\[\w+\] )?strobe: (\d+) (\d+)$/;
/** The most strobe runs a sidecar keeps. */
const MAX_STROBE = 40;
/** A page's log lines that are data for the sidecar (`type-owned: <s>`, `motion: {...}`, `media-...`, `strobe: ...`), never problems to show. */
const dataLine = (l: string) => TYPE_OWNED.test(l) || MOTION.test(l) || MEDIA.test(l) || STROBE.test(l);

/** The media a render's pages logged: { loaded: [file], drawn: { file: [second] }, grids: [{ t, cells, pieces }] } (sorted; a second's grid with the most cells). */
function mediaOf(loaded: Set<string>, drawn: Map<string, Set<number>>, grids: Map<number, { cells: number; pieces: number }>, boxes: Map<string, Map<number, number[]>>) {
  const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => (a < b ? -1 : 1));
  return { loaded: [...loaded].sort(), drawn: Object.fromEntries(sorted(drawn).map(([f, s]) => [f, [...s].sort((a, b) => a - b)])), grids: [...grids].sort(([a], [b]) => a - b).map(([t, g]) => ({ t, ...g })), boxes: Object.fromEntries(sorted(boxes).map(([f, b]) => [f, [...b].sort(([a], [c]) => a - c).map(([t, r]) => [t, ...r])])) };
}

/** The strobe frames as runs ({ t: its first frame's time, frames, tiles: the most in one frame }); a gap over 2 frames starts a new one. */
function strobeRuns(frames: Map<number, number>, fps: number) {
  const runs: { t: number; frames: number; tiles: number }[] = [];
  let last = -9;
  for (const f of [...frames.keys()].sort((a, b) => a - b)) {
    const tiles = frames.get(f)!;
    if (f - last > 2) runs.push({ t: Math.round((f / fps) * 1000) / 1000, frames: 0, tiles: 0 });
    const r = runs[runs.length - 1]!;
    r.frames++; r.tiles = Math.max(r.tiles, tiles); last = f;
  }
  return runs.slice(0, MAX_STROBE);
}

/** A side of a carried cut in the motion log (src/engine/handoff.ts logHandoff). */
const HANDOFF = /"k":"handoff"/;
/**
 * The carried cuts of a render, from its motion lines (each the JSON of an event): every hand-off's two sides
 * paired and checked (handoffCheck.ts checkHandoffs), and a `handoff:` line for each that misses; nothing when no
 * scene logged one. `partial` (--only): a side whose entry was not loaded is not a miss.
 */
function handoffs(lines: Iterable<string>, partial: boolean): { verdicts: unknown[]; report: string[] } {
  const events: string[] = [];
  for (const l of lines) if (HANDOFF.test(l)) events.push(l);
  if (!events.length) return { verdicts: [], report: [] };
  const verdicts = checkHandoffs(events, { partial });
  return { verdicts, report: verdicts.filter((v) => !v.ok).map(handoffLine) };
}

/** The motion events a page logged, as their JSON (the `motion: {...}` lines). */
const motionOf = (logs: string[]) => logs.flatMap((l) => { const m = MOTION.exec(l)?.[1]; return m === undefined ? [] : [m]; });
/** A page's log as shown when it fails to boot: its problems, not its data lines. */
const problems = (logs: string[]) => logs.filter((l) => !dataLine(l)).join('\n');

/**
 * The BROWSER LOG: every legibility report, hand-off miss and scene error, then the other lines (repeats
 * counted) up to `cap`, and how many more there were; with `full` (a path) every distinct line is also written there
 * when some were left out, and the summary names it.
 */
function printLog(logs: string[], cap = 40, full?: string) {
  logs = logs.filter((l) => !dataLine(l));
  if (!logs.length) return;
  const keep = (l: string) => /legibility:|handoff:|scene .* failed|render error|world type|timeline:|footage /.test(l);
  const seen = new Map<string, number>();
  for (const l of logs) seen.set(l, (seen.get(l) ?? 0) + 1);
  const lines = [...seen].map(([l, n]) => (n > 1 ? `${l} (x${n})` : l));
  const must = lines.filter(keep), rest = lines.filter((l) => !keep(l));
  const shown = rest.slice(0, Math.max(0, cap - must.length));
  const more = rest.length - shown.length;
  let where = '';
  // (a file from an earlier run never sits beside this run's summary)
  if (full && more <= 0) { try { rmSync(full, { force: true }); } catch { /* it was never there */ } }
  if (more > 0 && full) { try { mkdirSync(path.dirname(full), { recursive: true }); writeFileSync(full, lines.join('\n') + '\n'); where = `; every line: ${path.relative(APP, full).split(path.sep).join('/')}`; } catch { /* the summary still stands */ } }
  console.error('BROWSER LOG:\n' + [...must, ...shown].join('\n') + (more > 0 ? `\n... and ${more} more distinct lines (of ${logs.length} in all)${where}` : ''));
}

/** A renderer name that is no GPU: Chrome fell back to drawing in software. */
const SOFTWARE = /swiftshader|llvmpipe|software|microsoft basic/i;
/**
 * The GPU backends to try, in order: machine.renderAngle (FACTORY_ENGINE_ANGLE) when it is set; Metal on macOS
 * (unverified: no Mac has run it), then the system's own where Metal draws on no real GPU; on Windows Vulkan (on D3D11 a Canvas2D layer upload costs ~80 ms at 1080x1920, on
 * Vulkan a whole frame ~30 ms), then D3D11 where Vulkan draws on no real GPU (a driver without it: Chrome falls back
 * to SwiftShader); the system's own elsewhere.
 */
const ANGLES = process.env.FACTORY_ENGINE_ANGLE ? [process.env.FACTORY_ENGINE_ANGLE] : process.platform === 'darwin' ? ['metal', 'default'] : process.platform === 'win32' ? ['vulkan', 'd3d11'] : ['default'];
/** The GPU this render draws on, once the first Chrome has found it (launch). */
let gpu = '';

/**
 * The render's headless Chrome (its GPU, and no network). The first one tries the backends (ANGLES) in a blank page
 * until one draws on a real GPU (or none is left), and the render log says which it is: every later one runs on it.
 */
async function launch() {
  for (;;) {
    const browser = await chromium.launch({
      channel: 'chrome',
      headless: !flag('headed'),
      // the discrete GPU of a laptop with two: left to itself, headless Chrome picks the integrated one. With no GPU at all
      // (a Linux server, a VM) Chrome 137+ gives no WebGL unless SwiftShader is allowed: then it draws, slowly, and says so
      args: [`--use-angle=${ANGLES[0]}`, '--force_high_performance_gpu', '--enable-unsafe-swiftshader', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...NO_NETWORK],
    });
    if (gpu) return browser;
    const page = await browser.newPage();
    const name = await gpuOf(page).catch(() => 'no WebGL2');
    await page.close().catch(() => {});
    const real = !SOFTWARE.test(name) && name !== 'no WebGL2' && (ANGLES[0] !== 'vulkan' || /vulkan/i.test(name));
    if (real || ANGLES.length === 1) {
      gpu = name;
      console.log(`gpu: ${gpu} (ANGLE ${ANGLES[0]})`);
      if (!real) console.error(`WARNING: rendering on a software GPU (${gpu}): the render will be very slow`);
      return browser;
    }
    ANGLES.shift();
    void browser.close().catch(() => {});
  }
}

async function openPage(url: string) {
  const browser = await launch();
  // (a page that fails to boot closes its browser: a Chrome left open holds its GPU memory)
  try {
    return await boot(browser, url);
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}

async function boot(browser: Awaited<ReturnType<typeof chromium.launch>>, url: string) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const logs: string[] = [];
  // (the GL driver's performance notes, "GPU stall due to ReadPixels" on every export, are not problems)
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message \(OpenGL, Performance/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  // which file was missing, not only that one was (Chrome's console line has no URL)
  page.on('response', (r) => { if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url().replace(url, '')}`); });
  const only = opt('only');
  await page.goto(`${url}/?export=1${only ? `&only=${only}` : ''}${SCALE !== 1 ? `&scale=${SCALE}` : ''}${flag('raw') || ALPHA ? '&raw=1' : ''}${KEY !== null ? `&key=${KEY}` : ''}${AO_SCALE ? `&ao=${+AO_SCALE}` : ''}${TRACE ? `&trace=${Math.round(+TRACE)}` : ''}`);
  // a module that fails to load or evaluate (a syntax error, a palette that throws) never sets __engine:
  // stop on its page error or its HTTP error at once, with the reason, instead of a bare timeout (a
  // broken scene module is a SCENE ERROR instead: stills of the other scenes still work)
  let broken: (e: Error) => void = () => {};
  const failed = new Promise<never>((_, reject) => { broken = reject; });
  failed.catch(() => {});
  page.on('pageerror', (e) => broken(new Error(`app failed to boot: ${e.message}`)));
  page.on('response', (r) => { if (r.status() >= 400 && /\/src\/(?!scenes\/)/.test(r.url())) broken(new Error(`app failed to boot: HTTP ${r.status()} for ${r.url().replace(url, '')}`)); });
  try {
    await Promise.race([page.waitForFunction(() => window.__engine?.ready || (window.__engine && 'error' in window.__engine), null, { timeout: 120000 }), failed]);
  } catch (e) {
    const vite = viteErrors();
    throw new Error(`${(e as Error).message}\n${problems(logs)}${vite ? `\nVITE:\n${vite}` : ''}`);
  }
  const err = await page.evaluate(() => { const e = window.__engine; return e && 'error' in e ? e.error : ''; });
  if (err) throw new Error(`app failed to boot:\n${err}\n${problems(logs)}`);
  const size: [number, number] = await page.evaluate(() => [(window.__engine as EngineAPI).width, (window.__engine as EngineAPI).height]);
  if (size[0] !== OW || size[1] !== OH) throw new Error(`app renders ${size[0]}x${size[1]}, expected ${OW}x${OH} (--scale ${SCALE})`);
  const sceneErrors = await errorsOf(page);
  if (sceneErrors.length) console.error('SCENE ERRORS:\n' + sceneErrors.join('\n'));
  return { browser, page, logs, sceneErrors };
}

/** The page's scene errors so far (scenes that failed to load, or threw while rendering). */
const errorsOf = (page: Page) => page.evaluate(() => [...(window.__engine as EngineAPI).errors]).catch(() => [] as string[]);

async function stills(page: Page, times: number[], outDir: string) {
  mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  for (const t of times) {
    const k: number = await page.evaluate(([t, s, sh]) => (window.__engine as EngineAPI).still(t, s, sh), [t, SAMPLES, SHUTTER] as const);
    const f = path.join(outDir, `${PREFIX ? `${PREFIX}-` : 'f_'}${t.toFixed(2).padStart(7, '0')}.png`);
    if (typeof SAMPLES !== 'number') console.log(`t=${t}: ${k} sub-frames`);
    // the frame's own pixel buffer, never a page screenshot: a screenshot waits on the compositor, which a busy GPU
    // stalled past Playwright's 30 s (whole bench renders lost to "taking page screenshot"); at scale > 1 the canvas
    // is also shown downscaled on the page
    await Bun.write(f, Buffer.from(await page.evaluate((half) => (window.__engine as EngineAPI).png(half), HALF), 'base64'));
    files.push(f);
  }
  return files;
}

/** The narration's timed words (public/data/lyrics.json), or [] without them. */
function spokenWords(): { w: string; start: number; end: number }[] {
  const p = path.join(APP, 'public/data', 'lyrics.json');
  if (!existsSync(p)) return [];
  try {
    const j = JSON.parse(readFileSync(p, 'utf8'));
    return (j.lines ?? []).flatMap((l: { words?: { w: string; start: number; end: number }[] }) => l.words ?? []);
  } catch { return []; }
}

async function sheet(page: Page, times: number[], cols: number, out: string) {
  // each cell's label: its time, its frame and the word being said then (none in a pause)
  const words = spokenWords();
  const labels = times.map((t) => ({ time: `${t.toFixed(2)}s`, frame: `f${Math.round(t * FPS)}`, word: words.find((w) => t >= w.start && t < w.end)?.w ?? '' }));
  const dataUrl: string = await page.evaluate(async ({ times, labels, cols, aspect, samples, shutter }) => {
    const P = window.__engine as EngineAPI;
    const cw = aspect >= 1 ? 480 : 270, ch = Math.round(cw / aspect), pad = 4, lab = 18;
    const rows = Math.ceil(times.length / cols);
    const cv = document.createElement('canvas');
    cv.width = cols * (cw + pad) + pad; cv.height = rows * (ch + lab + pad) + pad;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#222'; c.fillRect(0, 0, cv.width, cv.height);
    const src = document.getElementById('c') as HTMLCanvasElement;
    for (let i = 0; i < times.length; i++) {
      const t = times[i]!;
      await P.still(t, samples, shutter);
      const x = pad + (i % cols) * (cw + pad), y = pad + Math.floor(i / cols) * (ch + lab + pad);
      c.drawImage(src, x, y + lab, cw, ch);
      // time, frame, then the word in amber, cut to the cell's width
      const L = labels[i]!;
      c.font = '13px CommitMono-400'; // a library face: the type guard throws on a system one
      let lx = x + 2;
      for (const [text, color] of [[L.time, '#ddd'], [L.frame, '#8cf'], [L.word, '#fc6']] as const) {
        if (!text) continue;
        let s = text;
        while (s.length > 1 && lx + c.measureText(s).width > x + cw - 2) s = `${s.slice(0, -2)}…`;
        c.fillStyle = color; c.fillText(s, lx, y + 13);
        lx += c.measureText(`${s} `).width;
      }
    }
    return cv.toDataURL('image/png');
  }, { times, labels, cols, aspect: W / H, samples: SAMPLES, shutter: SHUTTER });
  mkdirSync(path.dirname(out), { recursive: true });
  await Bun.write(out, Buffer.from(dataUrl.split(',')[1]!, 'base64'));
}

/**
 * The six times a seam of `kind` is shown at (the cards' strips): found by stepping through [from, to) (the film) on one
 * sample until the page logs a seam of that kind; 2 frames before it, 3 through it, 1 after (a seam with no span, a hard
 * cut: 2 before, 4 after).
 */
async function seamTimes(page: Page, logs: string[], kind: string, from: number, to: number) {
  let seen = 0;
  for (let t = from; t < to; t += 2 / FPS) {
    await page.evaluate(([t, sh]) => (window.__engine as EngineAPI).still(t, 1, sh), [t, SHUTTER] as const);
    for (const m of motionOf(logs.slice(seen))) {
      try {
        const e = JSON.parse(m);
        if (e.k !== 'seam' || !(e.kind === kind || String(e.kind).startsWith(`${kind} `) || String(e.kind).startsWith(`${kind}:`))) continue;
        const t0 = Number.isFinite(e.t0) ? e.t0 : e.t, t1 = Number.isFinite(e.t1) ? e.t1 : e.t, f = 1 / FPS;
        const at = t1 - t0 > 2 * f ? [t0 - 0.3, t0 - f, t0 + (t1 - t0) * 0.2, t0 + (t1 - t0) * 0.5, t0 + (t1 - t0) * 0.8, t1 + 0.2] : [t0 - 0.3, t0 - f, t0, t0 + f, t0 + 0.2, t0 + 0.5];
        return at.map((x) => Math.max(0, Math.round(x * 1000) / 1000));
      } catch { /* not an event */ }
    }
    seen = logs.length;
  }
  throw new Error(`no seam "${kind}" in ${from}-${to} s of the film: the page logged none of that kind (a hard cut, a carried cut and a flash log no seam: give --t a,b,c,d instead)`);
}

/**
 * Render [from, to) into one encoder. `--workers N` headless Chromes (default auto: 2 when the free memory holds them, else 1; each its own GPU process)
 * take chunks of `--chunk` frames in order; the server puts their frames back in order and writes them to a
 * single ffmpeg, so the file is the same as with one worker. A frame is acknowledged once it is written or
 * waiting in a bounded reorder buffer, and each page keeps at most a few frames unacknowledged, so memory stays
 * bounded at 4K. One worker already keeps the GPU busy in the heavy scenes; a second one fills the gaps in the
 * light ones (2D drawing, readback, transfer). `draft`: what the sidecar (out.json) says this film is (a
 * one-sample render, or a part of the film: never taken as the piece).
 */
async function video(url: string, from: number, to: number, fps: number, out: string, draft: boolean) {
  mkdirSync(path.dirname(out), { recursive: true });
  // (GUARD: what the render reads as it starts, and room for its film over the disk's floor, the job's superseded renders
  // cleared first; a film that will not fit is never begun, and is a full disk to the factory: the machine's failure)
  const readAtStart: string | null = GUARD ? GUARD.filmCode(APP) : null;
  const filmBytes: number = GUARD ? GUARD.filmBytes(out, Math.round(to * fps) - Math.round(from * fps), OW * OH) : 0;
  const noRoom: string = GUARD ? GUARD.makeRoom(APP, filmBytes, FLOOR_GB) : '';
  if (noRoom) throw Object.assign(new Error(`nothing was rendered: ${noRoom}`), { code: 'ENOSPC' });
  // (and a render slot: parallel sessions never start more renders than this machine's cores and memory hold; freed on any
  // exit, and by a crash, its pid gone. An alpha render's second pass holds the first's.)
  const slot = GUARD ? await GUARD.renderSlot({ say: (m: string) => console.log(m) }) : null;
  if (slot && !slot.ok) throw new Error(slot.note);
  if (slot) cleanups.push(slot.release);
  // (an intermediate, never the delivery: the factory's mix is the reel's one lossy encode, so this one keeps what the engine
  // drew: 4:4:4 chroma at CRF 10 and no grain tuning, a render about ten times the delivery's size, deleted with the workspace)
  const crf = opt('crf', '10')!;
  const audio = opt('audio');
  // (frames come as rgb24: the same YUV out of the scaler as from rgba, a quarter fewer bytes to move)
  const args = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${OW}x${OH}`, '-r', String(fps), '-i', 'pipe:0'];
  // (a file only: no protocol, however the path is spelled)
  if (audio) args.push('-protocol_whitelist', 'file', '-ss', String(from), '-t', String(to - from), '-i', audio);
  // Frames are sRGB (toSRGB in the final pass): convert with the BT.709 matrix and tag the stream,
  // otherwise ffmpeg converts with BT.601 while players and YouTube decode untagged HD as BT.709.
  // scale tags the matrix and range; primaries and transfer need setparams (the -color_* output flags don't reach the stream).
  // (an alpha render's key pass: lossless RGB, the matte is pulled from the exact pixels)
  if (KEY !== null) args.push('-vf', 'vflip', '-c:v', 'ffv1', '-pix_fmt', 'gbrp');
  else args.push('-vf', 'vflip,scale=out_color_matrix=bt709,setparams=color_primaries=bt709:color_trc=bt709', '-c:v', 'libx264', '-preset', opt('preset', 'medium')!, '-crf', crf, '-pix_fmt', 'yuv444p', '-profile:v', 'high444', '-x264-params', opt('x264', 'aq-mode=3')!);
  if (audio) args.push('-c:a', 'aac', '-b:a', '320k', '-shortest');
  // Written in out/ and renamed only when ffmpeg finishes: a render killed half-way never leaves a file
  // that looks like (or overwrites) a finished film, and what it does leave is where the factory clears
  // a killed render's leftovers (out/, whatever --out is).
  // (one per render: two renders of one workspace never write into the same file)
  const ext = path.extname(out) || '.mp4', part = path.join(APP, 'out', `.${path.basename(out, ext)}.${process.pid}.part${ext}`);
  // (set once ffmpeg has finished the film: from then on no cleanup deletes it)
  let keepPart = false;
  if (ext === '.mp4') args.push('-movflags', '+faststart');
  args.push(part);
  // ffmpeg's errors are read here as they come (and passed on): "No space left on device" is how a full disk
  // shows when the encoder is the writer that filled it
  const ff = Bun.spawn(args, { stdin: 'pipe', stdout: 'inherit', stderr: 'pipe' });
  let ffSaidFull = false;
  const ffErr = (async () => {
    const dec = new TextDecoder();
    let tail = '';
    for await (const chunk of ff.stderr) {
      process.stderr.write(chunk);
      tail = (tail + dec.decode(chunk, { stream: true })).slice(-2000);
      if (DISK_FULL.test(tail)) ffSaidFull = true;
    }
  })().catch(() => {});

  const f0 = Math.round(from * fps), f1 = Math.round(to * fps), total = f1 - f0;
  if (!Number.isFinite(total) || total <= 0) { ff.kill(9); throw new Error(`nothing to render: --from ${from} --to ${to}`); }
  const chunk = Math.max(1, +opt('chunk', '8')!);
  // Each worker is a headless Chrome on the GPU. Measured (2026-10-23, RTX 4050, samples auto): a render peaks at
  // 1.7-2.2 GB with one worker and each more adds 0.8-1.4 GB; a second worker renders a line plate 1.4x as fast, 3D
  // 1.1x, 2D the same, and a third adds under 5%. So two when the free memory holds them at PER_WORKER each beside
  // the reorder buffer (an 8 GB gate left about 55 of 60 renders on one). Frames, samples and encoding are the same.
  // (macOS counts its file cache as used, so its free memory is always low: there a quarter of all of it stands in)
  const PER_WORKER = 1.5e9, memGb = +opt('mem-gb', '0.5')!;
  const room = process.platform === 'darwin' ? totalmem() / 4 : freemem();
  const auto = Math.max(1, Math.min(2, Math.floor((room - memGb * 1e9) / PER_WORKER)));
  const asked = opt('workers', process.env.FACTORY_ENGINE_WORKERS || 'auto')!;
  const workers = Math.max(1, Math.min(asked === 'auto' ? auto : +asked || 1, Math.ceil(total / chunk)));
  // reorder buffer: frames waiting for an earlier one or for the encoder, acknowledged while under ~0.5 GB in
  // memory; past that they go to a spool on disk (up to --spool-gb, default 20), so the renderers never wait
  // for x264 in the light scenes and x264 catches up in the heavy ones, where the CPU is free
  const frameBytes = OW * OH * 3;
  const cap = Math.max(4, Math.floor((memGb * 1e9) / frameBytes));
  // In out/ (whatever --out is), not in %TEMP%: a render killed hard (a time box) cannot run its cleanup,
  // and the factory clears a killed render's spool from out/.
  const spoolDir = path.join(APP, 'out', `.spool-${process.pid}`);
  mkdirSync(spoolDir, { recursive: true });
  cleanups.push(() => { ff.kill(9); rmSync(spoolDir, { recursive: true, force: true }); if (!keepPart) rmSync(part, { force: true }); });
  const spooled = new Set<number>();
  // (the spool's cap: --spool-gb, or under GUARD the room over the disk's floor less the film's own file if that is less,
  // divided between the renders running on this machine now; looked at again as the spool fills)
  const spoolAsked = +opt('spool-gb', '20')! * 1e9;
  const renders = GUARD ? GUARD.joinRenders() : null;
  if (renders) cleanups.push(renders.release);
  const spoolCapNow = () => Math.floor((renders ? GUARD.spoolShare(spoolDir, { asked: spoolAsked, own: spooled.size * frameBytes, reserve: filmBytes, minGB: FLOOR_GB, n: renders.count() }) : spoolAsked) / frameBytes);
  let spoolCap = spoolCapNow();
  let spoolPeak = 0;
  const spoolFile = (n: number) => path.join(spoolDir, `${n}.rgb`);
  const toSpool = (n: number, buf: Uint8Array) => {
    // (written synchronously: the frame must be on disk before drain() looks for it)
    writeFileSync(spoolFile(n), buf);
    spooled.add(n);
    spoolPeak = Math.max(spoolPeak, spooled.size);
    if (spooled.size % 32 === 0) spoolCap = spoolCapNow();
  };
  const waiting = new Map<number, Uint8Array>();
  const owed = new Map<number, number>(); // frames in memory over the cap, not yet acknowledged -> their worker
  const queue: number[][] = Array.from({ length: workers }, () => []); // frame numbers each worker will send, in order
  const sockets: any[] = [];
  const ackCount = new Array(workers).fill(0);
  const ack = (k: number) => { ackCount[k]++; sockets[k]?.send(String(ackCount[k])); };
  let next = f0, written = 0, cursor = f0, ending = false;

  // any failure stops the render: closing the sockets makes every page's stream() throw
  let failure: Error | null = null, rejectFailed!: (e: Error) => void, resolveWritten!: () => void;
  const failed = new Promise<never>((_, rej) => { rejectFailed = rej; });
  failed.catch(() => {});
  const allWritten = new Promise<void>((res) => { resolveWritten = res; });
  const fail = (e: unknown) => {
    if (failure) return;
    failure = e instanceof Error ? e : new Error(String(e));
    for (const ws of sockets) ws?.close();
    rejectFailed(failure);
  };
  void ff.exited.then((code) => { if (!ending) fail(new Error(`ffmpeg exited early (code ${code})`)); });

  const t0 = performance.now();
  let draining = false;
  const drain = async () => {
    if (draining || failure) return;
    draining = true;
    try {
      while (!failure && (waiting.has(next) || spooled.has(next))) {
        let buf = waiting.get(next);
        if (buf) waiting.delete(next);
        else {
          buf = await Bun.file(spoolFile(next)).bytes();
          spooled.delete(next);
          rmSync(spoolFile(next));
        }
        ff.stdin.write(buf);
        await ff.stdin.flush();
        // a frame written is acknowledged if it was not yet; then the oldest owed while there is room
        const k = owed.get(next);
        if (k !== undefined) { owed.delete(next); ack(k); }
        next++; written++;
        for (const [m, kk] of owed) {
          if (waiting.size > cap) {
            if (spooled.size >= spoolCap) break;
            toSpool(m, waiting.get(m)!);
            waiting.delete(m);
          }
          owed.delete(m);
          ack(kk);
        }
        if (written % fps === 0 || written === total) {
          const el = (performance.now() - t0) / 1000;
          process.stdout.write(`\r${written}/${total} frames  ${(written / el).toFixed(1)} fps  eta ${((total - written) / (written / el)).toFixed(0)}s   `);
        }
        if (written === total) resolveWritten();
      }
    } catch (e) { fail(e); } finally { draining = false; }
  };
  // the frames' socket: on this machine only, and only for a page that has this render's token
  const token = crypto.randomUUID();
  const server = Bun.serve<{ k: number }>({
    hostname: '127.0.0.1',
    port: 0,
    fetch(req, srv) {
      const q = new URL(req.url).searchParams;
      if (q.get('token') !== token) return new Response('forbidden', { status: 403 });
      const k = Number(q.get('w'));
      if (!Number.isInteger(k) || k < 0 || k >= workers) return new Response('no such worker', { status: 400 });
      return srv.upgrade(req, { data: { k } }) ? undefined : new Response('ws only', { status: 400 });
    },
    websocket: {
      maxPayloadLength: Math.max(64 * 1024 * 1024, OW * OH * 3 + 1024),
      open(ws) { sockets[ws.data.k] = ws; if (failure) ws.close(); },
      message(ws, msg) {
        if (failure) return;
        try {
          const k = ws.data.k, n = queue[k]!.shift(), buf = msg as Uint8Array;
          if (n === undefined) throw new Error(`worker ${k} sent a frame it was not given`);
          if (buf.length !== frameBytes) throw new Error(`worker ${k} sent ${buf.length} bytes for frame ${n}`);
          if (waiting.size < cap || n === next) { waiting.set(n, buf); ack(k); }
          else if (spooled.size < spoolCap) { toSpool(n, buf); ack(k); }
          else { waiting.set(n, buf); owed.set(n, k); }
          void drain();
        } catch (e) { fail(e); }
      },
    },
  });
  // chunks in order from a shared cursor
  const take = () => { if (cursor >= f1) return null; const a = cursor; cursor = Math.min(f1, a + chunk); return [a, cursor] as const; };
  const pages: Awaited<ReturnType<typeof openPage>>[] = [];
  const used: Record<string, number> = {};
  // every legibility report by its key, each once whichever page made it, kept for the film's notes (the factory
  // learns from them), and the problems they are, counted once however the frames were shared out among the pages
  const legibility = new Map<string, string>(), problems = new Set<string>();
  // the whole seconds big type owns (every page renders its own chunks: the sidecar has them all, once)
  const typeOwned = new Set<number>();
  // the real material the pages loaded and drew (media.ts), and the frames whose tiles jumped unblurred (engine.ts)
  const mediaLoaded = new Set<string>(), mediaDrawn = new Map<string, Set<number>>(), mediaGrids = new Map<number, { cells: number; pieces: number }>(), mediaBoxes = new Map<string, Map<number, number[]>>(), strobed = new Map<number, number>();
  // every distinct motion event (each page logs the events of the frames it rendered, once each), and whether
  // a page stopped logging at its own cap (motionlog.ts) or there were more than a sidecar keeps
  const motion = new Set<string>();
  let motionCapped = false;
  // the params keys an entry passes that its scene's header never names (engine.ts checkParams), each once
  const paramWarnings = new Set<string>();
  // the edit as the engine runs it: which scene (its file in src/scenes) plays when
  let timeline: { id: string; start: number; end: number; medium?: string; layer?: number; scene?: string; shutter?: number }[] = [];
  const closePages = async () => {
    for (const p of pages.splice(0)) {
      for (const l of p.logs) { const s = TYPE_OWNED.exec(l)?.[1]; if (s !== undefined) typeOwned.add(Number(s)); }
      for (const l of p.logs) { const w = PARAMS.exec(l)?.[0]; if (w) paramWarnings.add(w); }
      for (const l of p.logs) {
        const m = MEDIA.exec(l), st = STROBE.exec(l);
        if (m?.[1] === 'loaded') mediaLoaded.add(m[2]!);
        else if (m?.[1] === 'box') { const [sec, x, y, w, h, ...name] = m[2]!.split(' '); const at = mediaBoxes.get(name.join(' ')) ?? new Map<number, number[]>(); if (!at.has(Number(sec))) at.set(Number(sec), [x, y, w, h].map(Number)); mediaBoxes.set(name.join(' '), at); }
        else if (m?.[1] === 'grid') { const [sec, cells, pieces] = m[2]!.split(' ').map(Number) as [number, number, number]; if (cells > (mediaGrids.get(sec)?.cells ?? 0)) mediaGrids.set(sec, { cells, pieces }); }
        else if (m) { const [sec, ...name] = m[2]!.split(' '); const at = mediaDrawn.get(name.join(' ')) ?? new Set<number>(); at.add(Number(sec)); mediaDrawn.set(name.join(' '), at); }
        else if (st) strobed.set(Number(st[1]), Math.max(strobed.get(Number(st[1])) ?? 0, Number(st[2])));
      }
      for (const l of p.logs) {
        const m = MOTION.exec(l)?.[1];
        if (m === undefined) continue;
        if (m === '{"k":"capped"}') motionCapped = true;
        // (a bounded union: the sidecar keeps the earliest MAX_MOTION of it, sorted, whatever the pages' order)
        else if (motion.size < 4 * MAX_MOTION) motion.add(m);
        else if (!motion.has(m)) motionCapped = true;
      }
      printLog(p.logs);
      await p.browser.close().catch(() => {});
    }
  };
  let ok = false;
  try {
    const opened = await Promise.allSettled(Array.from({ length: workers }, () => openPage(url)));
    for (const o of opened) if (o.status === 'fulfilled') pages.push(o.value);
    for (const o of opened) if (o.status === 'rejected') throw o.reason;
    // a scene that failed to load fails the render now, before frame 0, not after the encode
    const early = [...new Set(pages.flatMap((p) => p.sceneErrors))];
    if (early.length) throw new Error(`SCENE ERRORS (nothing was rendered):\n${early.join('\n')}`);
    const rendering = Promise.all(pages.map(async ({ page }, k) => {
      for (let r = take(); r && !failure; r = take()) {
        for (let n = r[0]; n < r[1]; n++) queue[k]!.push(n);
        const h: Record<string, number> = await page.evaluate((o) => (window.__engine as EngineAPI).stream(o), {
          from: r[0] / fps, to: r[1] / fps, fps, ws: `ws://127.0.0.1:${server.port}/?w=${k}&token=${token}`, samples: SAMPLES, shutter: SHUTTER, inflight: 4,
        }).catch((e) => { throw failure ?? new Error(`worker ${k}, frames ${r[0]}-${r[1] - 1} (${written} written): ${(e as Error).message} (machine memory free ${(freemem() / 1e9).toFixed(1)} GB)`); });
        for (const [c, m] of Object.entries(h)) used[c] = (used[c] ?? 0) + m;
      }
    }));
    rendering.catch(() => {});
    // (a page error stops the render; a failure on this side stops waiting for the pages)
    await Promise.race([rendering, failed]).catch((e) => { fail(e); throw failure; });
    await Promise.race([allWritten, failed]);
    // a scene that threw while rendering painted its frames red: never a finished film
    const errs = [...new Set((await Promise.all(pages.map((p) => errorsOf(p.page)))).flat())];
    if (errs.length) throw new Error(`SCENE ERRORS (the film was not written):\n${errs.join('\n')}`);
    timeline = await pages[0]!.page.evaluate(async () => {
      const api = window.__engine as EngineAPI, files = await api.sceneFiles();
      return api.timeline.map(({ id, start, end, medium, layer, shutter }) => ({ id, start, end, ...(typeof medium === 'string' && medium ? { medium } : {}), ...(layer ? { layer } : {}), ...(typeof shutter === 'number' ? { shutter } : {}), ...(files[id] ? { scene: files[id] } : {}) }));
    }).catch(() => []);
    // how long each key word and line stays up, every page's frames together (a run may cross two pages' chunks);
    // a word cut by this render's own range is not measured there
    const runs = (await Promise.all(pages.map((p) => p.page.evaluate(() => (window.__engine as EngineAPI).readRuns()).catch(() => [] as ReadRun[])))).flat();
    const end = Math.round((await pages[0]!.page.evaluate(() => (window.__engine as EngineAPI).duration).catch(() => to)) * fps);
    const reading = readNotes(runs, { fps, first: f0, last: f1 - 1, open: { start: f0 > 0, end: f1 < end } });
    // where each key word stood and when: the judges' and the fixer's grid names its cells (factory lib/grid.js)
    const { rows: typeCells, capped: typeCapped } = typeRowsCapped(runs, { fps, first: f0, last: f1 - 1 });
    for (const list of await Promise.all(pages.map((p) => p.page.evaluate(() => (window.__engine as EngineAPI).reports()).catch(() => [] as [string, string, string][])))) {
      for (const [key, problem, line] of list) { problems.add(problem); if (!legibility.has(key)) legibility.set(key, line); }
    }
    for (const l of reading) { problems.add(l); legibility.set(l, l); }
    // the characters each scene set in a face without their glyph, every page's together (the factory's filmCheck.glyphNotes)
    const gaps = new Map<string, { scene: string; family: string; chars: string }>();
    for (const list of await Promise.all(pages.map((p) => p.page.evaluate(() => (window.__engine as EngineAPI).glyphGaps()).catch(() => [])))) {
      for (const g of list) { const k = `${g.scene}|${g.family}`, o = gaps.get(k); gaps.set(k, { ...g, chars: [...new Set([...(o?.chars ?? ''), ...g.chars])].join('') }); }
    }
    await closePages();
    if (reading.length) printLog(reading);
    // the carried cuts, both sides of each from every page's events, checked once the pages are all in
    const carried = handoffs(motion, !!opt('only'));
    if (carried.report.length) printLog(carried.report);
    ending = true;
    ff.stdin.end();
    const code = await ff.exited;
    if (code !== 0) throw new Error(`ffmpeg exited with code ${code}`);
    keepPart = true;
    // what a render was, written whole or not at all (the factory takes only a full-length, full-quality
    // film as the piece); the old film's goes first, so a film never stands beside another render's notes
    const sidecar = `${out}.json`;
    const writeSidecar = (body: string) => { const tmp = `${sidecar}.${process.pid}.tmp`; writeFileSync(tmp, body); renameSync(tmp, sidecar); };
    const before = existsSync(sidecar) ? readFileSync(sidecar, 'utf8') : null;
    rmSync(sidecar, { force: true });
    // (on Windows a film open in a player cannot be replaced: retry, then keep the finished encode, and
    // the old film keeps its own notes)
    for (let i = 0; ; i++) {
      try { renameSync(part, out); break; } catch (e) {
        if (i >= 10) {
          ok = true;
          if (before !== null && existsSync(out)) writeSidecar(before);
          throw new Error(`could not replace ${out} (${(e as Error).message}); the finished film is ${part}`);
        }
        await Bun.sleep(500);
      }
    }
    const logged = motionEvents(motion);
    writeSidecar(JSON.stringify({ from, to, frames: total, samples: typeof SAMPLES === 'number' ? SAMPLES : 'auto', ...(typeof SAMPLES === 'number' ? {} : { maxSamples: SAMPLES.max }), shutter: SHUTTER, draft, ...(PREVIEW ? { preview: true } : {}), legibility: problems.size, legibilityNotes: [...legibility.values()], typeOwned: [...typeOwned].sort((a, b) => a - b), typeCells, handoffs: carried.verdicts, timeline, media: mediaOf(mediaLoaded, mediaDrawn, mediaGrids, mediaBoxes), strobe: strobeRuns(strobed, fps), motionEvents: logged.events, ...(typeCapped ? { typeCapped: true } : {}), ...(gaps.size ? { glyphGaps: [...gaps.values()] } : {}), ...(paramWarnings.size ? { params: [...paramWarnings] } : {}), ...(motionCapped || logged.capped ? { motionCapped: true } : {}), ...(readAtStart ? { inputs: GUARD.filmInputs(APP, [...mediaLoaded], readAtStart) } : {}) }));
    ok = true;
  } catch (e) {
    // A full disk is told here, before the cleanup below frees the spool and the part file (after it the disk
    // looks fine): ffmpeg said so, a write failed with ENOSPC, or ffmpeg or its pipe died with little free.
    if (ff.exitCode !== null) await Promise.race([ffErr, Bun.sleep(2000)]);
    if (diskFull(e, ffSaidFull, ff.exitCode !== null)) throw Object.assign(e instanceof Error ? e : new Error(String(e)), { code: 'ENOSPC' });
    throw e;
  } finally {
    ending = true;
    // (killed, ffmpeg leaves an unplayable file rather than a finished-looking truncated one)
    if (!ok) ff.kill(9);
    await closePages();
    server.stop(true);
    rmSync(spoolDir, { recursive: true, force: true });
    if (!ok && !keepPart) rmSync(part, { force: true });
  }
  console.log(`\nwrote ${out} (${written} frames in ${((performance.now() - t0) / 1000).toFixed(1)}s, ${workers} workers${spoolPeak ? `, up to ${spoolPeak} frames spooled to disk` : ''})`);
  console.log(`sub-frames per frame (count:frames): ${hist(used)}`);
}

/** The GPU a page renders on (a software renderer makes a render many times slower: worth a warning). */
async function gpuOf(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no WebGL2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  });
}

// an 8-bit sRGB level in linear light, and linear light (0..1) back to a 16-bit sRGB level
const TO_LIN = Float64Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const toSrgb16 = (x: number) => Math.round(65535 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));

/**
 * One frame's matte: `k0` drawn over black (C0 = aF) and `k1` over white (C1 = aF + 1 - a), both rgb24, into `out` as rgba64
 * (16-bit sRGB, straight alpha). In linear light a = 1 - (C1 - C0), the three channels' mean (an over composite gives each the
 * same), and the colour is C0 / a.
 */
function pullMatte(k0: Uint8Array, k1: Uint8Array, out: Uint16Array) {
  for (let i = 0, o = 0; i < k0.length; i += 3, o += 4) {
    const r = TO_LIN[k0[i]!]!, g = TO_LIN[k0[i + 1]!]!, b = TO_LIN[k0[i + 2]!]!;
    const a = Math.min(1, Math.max(0, 1 - (TO_LIN[k1[i]!]! - r + TO_LIN[k1[i + 1]!]! - g + TO_LIN[k1[i + 2]!]! - b) / 3));
    const k = a > 1e-4 ? 1 / a : 0;
    out[o] = toSrgb16(Math.min(1, r * k)); out[o + 1] = toSrgb16(Math.min(1, g * k)); out[o + 2] = toSrgb16(Math.min(1, b * k));
    out[o + 3] = Math.round(a * 65535);
  }
  return out;
}

/** A raw video stream cut into frames of `size` bytes. */
async function* rawFrames(stream: ReadableStream<Uint8Array>, size: number) {
  let buf = new Uint8Array(size), at = 0;
  for await (const chunk of stream) {
    let i = 0;
    while (i < chunk.length) {
      const n = Math.min(size - at, chunk.length - i);
      buf.set(chunk.subarray(i, i + n), at); at += n; i += n;
      if (at === size) { yield buf; buf = new Uint8Array(size); at = 0; }
    }
  }
}

/**
 * The film with its alpha: rendered twice, raw and losslessly, over black and over white (?key=0|1), and the matte pulled from
 * each pair of frames (pullMatte) into the encoder: ProRes 4444 for .mov, VP9 with alpha for .webm.
 */
async function alphaVideo(url: string, from: number, to: number, fps: number, out: string, draft: boolean) {
  const keys = [0, 1].map((k) => path.join(APP, 'out', `.alpha-${process.pid}-k${k}.mkv`));
  const part = path.join(APP, 'out', `.${path.basename(out)}.${process.pid}.part${path.extname(out)}`);
  const drop = () => { for (const f of [...keys, `${keys[0]}.json`, `${keys[1]}.json`, part]) rmSync(f, { force: true }); };
  cleanups.push(drop);
  try {
    for (const k of [0, 1] as const) { KEY = k; await video(url, from, to, fps, keys[k]!, draft); }
    KEY = null;
    const webm = /\.webm$/i.test(out);
    const dec = keys.map((f) => Bun.spawn(['ffmpeg', '-loglevel', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { stdout: 'pipe', stderr: 'inherit' }));
    const enc = Bun.spawn(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba64le', '-s', `${OW}x${OH}`, '-r', String(fps), '-i', 'pipe:0',
      '-vf', `scale=out_color_matrix=bt709,format=${webm ? 'yuva420p' : 'yuva444p10le'},setparams=color_primaries=bt709:color_trc=bt709`,
      ...(webm ? ['-c:v', 'libvpx-vp9', '-crf', '12', '-b:v', '0', '-row-mt', '1', '-auto-alt-ref', '0'] : ['-c:v', 'prores_ks', '-profile:v', '4444', '-vendor', 'apl0']), part], { stdin: 'pipe', stdout: 'inherit', stderr: 'inherit' });
    const size = OW * OH * 3, rgba = new Uint16Array(OW * OH * 4);
    const [a, b] = dec.map((d) => rawFrames(d.stdout, size)[Symbol.asyncIterator]());
    let n = 0;
    for (;;) {
      const [x, y] = await Promise.all([a!.next(), b!.next()]);
      if (x.done || y.done) { if (x.done !== y.done) throw new Error('the two key passes differ in length'); break; }
      enc.stdin.write(new Uint8Array(pullMatte(x.value, y.value, rgba).buffer));
      await enc.stdin.flush();
      n++;
    }
    enc.stdin.end();
    if ((await enc.exited) !== 0 || n === 0) throw new Error(`ffmpeg could not encode the matte (code ${enc.exitCode}, ${n} frames)`);
    renameSync(part, out);
    // (the sidecar is the black pass's: the same film, timeline, media and checks)
    renameSync(`${keys[0]}.json`, `${out}.json`);
    console.log(`wrote ${out} (${n} frames with alpha)`);
  } finally { KEY = null; drop(); }
}

/** What ffmpeg says when the disk under its output fills. */
const DISK_FULL = /No space left|not enough space|disk (?:is )?full/i;
/** Free space under out/ below this, when the encoder or its pipe dies, is a full disk. */
const LOW_DISK = 512 * 1024 * 1024;

/**
 * Whether a failed video render ran out of disk, decided while its spool and part file still hold the space
 * they took: a write that failed with ENOSPC, ffmpeg saying so, or ffmpeg (or the pipe into it) dying while
 * the disk under out/ has under LOW_DISK free.
 */
function diskFull(e: unknown, ffSaid: boolean, ffGone: boolean) {
  const code = (e as NodeJS.ErrnoException)?.code, msg = (e as Error)?.message ?? '';
  if (code === 'ENOSPC' || ffSaid) return true;
  if (!(ffGone || code === 'EPIPE' || /^ffmpeg exited|EPIPE|broken pipe/i.test(msg))) return false;
  try { const s = statfsSync(path.join(APP, 'out')); return Number(s.bavail) * Number(s.bsize) < LOW_DISK; } catch { return false; }
}

/** A video render the disk filled under (video() tags its error ENOSPC: diskFull) says so in its last lines, which a kit clip's refusal quotes. */
function diskFullMark(e: unknown) {
  if ((e as NodeJS.ErrnoException)?.code === 'ENOSPC') exitMark = 'render-failed: the disk is full (ENOSPC): free space, then render again';
}

/** A model's contact sheet and report (src/engine/modelSheet.ts): the sheet to `out`, the report beside it as .json and printed. */
async function modelSheet(url: string, file: string, out: string) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    const logs: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
    page.on('pageerror', (e) => logs.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url().replace(url, '')}`); });
    await page.goto(`${url}/?model=${encodeURIComponent(file)}`);
    type Got = { png: string; text: string; report: unknown } | { error: string };
    await page.waitForFunction(() => (window as unknown as { __model?: unknown }).__model, null, { timeout: 300000 });
    const m: Got = await page.evaluate(() => (window as unknown as { __model: Got }).__model);
    if ('error' in m) throw new Error(`model ${file} could not be read: ${m.error}${logs.length ? `\n${logs.slice(0, 20).join('\n')}` : ''}`);
    mkdirSync(path.dirname(out), { recursive: true });
    await Bun.write(out, Buffer.from(m.png.split(',')[1]!, 'base64'));
    await Bun.write(`${out.replace(/\.png$/i, '')}.json`, JSON.stringify(m.report, null, 1));
    await Bun.write(`${out.replace(/\.png$/i, '')}.txt`, m.text);
    console.log(`${out}\n${m.text}`);
  } finally {
    await Promise.race([browser.close().catch(() => {}), Bun.sleep(15000)]);
  }
}

// (`gpu`: launch() says which GPU and backend a render runs on; no app to serve)
if (mode === 'gpu') {
  const browser = await launch();
  await Promise.race([browser.close().catch(() => {}), Bun.sleep(15000)]);
  process.exit(0);
}
const { url, stop } = await ensureServer();
if (mode === 'model') {
  const file = argv[1]!;
  try { await modelSheet(url, file, path.resolve(opt('out', path.join(APP, `out/model-${path.basename(file).replace(/\.[^.]+$/, '')}.png`))!)); } finally { stop(); }
  process.exit(0);
}
if (mode === 'video') {
  try {
    // Every timing in the engine (footage frames, frameIdx, beats) is on src/format.ts's FPS: a film
    // encoded at another rate would drift from them.
    const fps = +opt('fps', String(FPS))!;
    if (fps !== FPS) throw new Error(`--fps ${fps}: the engine runs at ${FPS} fps (src/format.ts); change FPS there instead`);
    // (the duration comes from data/audio.json, the same in every page)
    const { browser, page, logs, sceneErrors } = await openPage(url);
    let dur: number;
    try {
      // (a scene that failed to load: stop before ffmpeg starts)
      if (sceneErrors.length) { printLog(logs); throw new Error(`SCENE ERRORS (nothing was rendered):\n${sceneErrors.join('\n')}`); }
      dur = await page.evaluate(() => (window.__engine as EngineAPI).duration);
    } finally { await browser.close().catch(() => {}); }
    const from = +opt('from', '0')!, to = +opt('to', String(dur))!;
    // (a draft or a part of the film never lands on the film's name unless --out asks for it, and its
    // sidecar says it is one whatever its name: one sample, a late start, an early end, or some entries only: --only
    // leaves the others dark red)
    const partial = SAMPLES === 1 || from > 0 || to < dur - 1 / FPS || opt('only') !== undefined;
    if (ALPHA) await alphaVideo(url, from, to, fps, path.resolve(opt('out', path.join(APP, 'out/overlay.mov'))!), partial);
    else await video(url, from, to, fps, path.resolve(opt('out', path.join(APP, partial ? 'out/draft.mp4' : 'out/hero.muted.mp4'))!), partial);
  } catch (e) {
    diskFullMark(e);
    throw e;
  } finally { stop(); }
  process.exit(0);
}
const { browser, page, logs } = await openPage(url);
try {
  if (mode === 'stills') {
    const times = secondsList(opt('t') ?? '0')!;
    const files = await stills(page, times, opt('out', path.join(APP, 'out/stills'))!);
    console.log(files.join('\n'));
  } else if (mode === 'cover') {
    const t = secondsList(opt('t') ?? '0')![0]!, out = opt('out', path.join(APP, 'out/cover.png'))!;
    await page.evaluate(([t, s, sh]) => (window.__engine as EngineAPI).still(t, s, sh), [t, SAMPLES, SHUTTER] as const);
    const { png, dy, clipped } = await page.evaluate((title) => (window.__engine as EngineAPI).cover(title), opt('title', '')!);
    mkdirSync(path.dirname(out), { recursive: true });
    await Bun.write(out, Buffer.from(png, 'base64'));
    // (beside it: how far the frame moved to keep its type off the grid crop's edges, and any word still touching them)
    await Bun.write(`${out}.json`, JSON.stringify({ dy, clipped }));
    console.log(out);
  } else if (mode === 'sheet') {
    const from = +opt('from', '0')!, to = +opt('to', '10')!, n = +opt('n', '12')!;
    let times = Array.from({ length: n }, (_, i) => from + ((to - from) * i) / Math.max(1, n - 1));
    if (opt('times')) times = secondsList(opt('times')!)!;
    const out = opt('out', path.join(APP, `out/sheets/sheet_${from}-${to}.png`))!;
    await sheet(page, times, +opt('cols', W >= H ? '4' : '6')!, out);
    console.log(out);
  } else if (mode === 'strip') {
    const times = opt('t') ? secondsList(opt('t')!)! : await seamTimes(page, logs, opt('seam')!, +opt('from', '0')!, +opt('to', String(await page.evaluate(() => (window.__engine as EngineAPI).duration)))!);
    const out = opt('out', path.join(APP, `out/strips/strip_${opt('seam') ?? 'times'}.png`))!;
    await sheet(page, times, times.length, out);
    console.log(`${out}
${times.join(',')}`);
  } else if (mode === 'perf') {
    const from = +opt('from', '0')!, to = +opt('to', '5')!;
    const r = await page.evaluate(async ({ from, to, samples, shutter, fps }) => {
      const P = window.__engine as EngineAPI;
      const ms: number[] = [];
      const buf = new Uint8Array(P.width * P.height * 4);
      await P.still(from);
      const used: Record<number, number> = {};
      for (let t = from; t < to; t += 1 / fps) {
        const a = performance.now();
        const k = await P.engine.renderReady(t, 1 / fps, false, samples, shutter);
        used[k] = (used[k] ?? 0) + 1;
        await P.engine.readPixelsAsync(buf);
        ms.push(performance.now() - a);
      }
      ms.sort((a, b) => a - b);
      return { n: ms.length, avg: ms.reduce((a, b) => a + b, 0) / ms.length, p50: ms[ms.length >> 1]!, p95: ms[Math.floor(ms.length * 0.95)]!, max: ms[ms.length - 1]!, used };
    }, { from, to, samples: SAMPLES, shutter: SHUTTER, fps: FPS });
    console.log(`frames ${r.n}  avg ${r.avg.toFixed(1)}ms  p50 ${r.p50.toFixed(1)}  p95 ${r.p95.toFixed(1)}  max ${r.max.toFixed(1)}  sub-frames ${hist(r.used)}`);
  }
  // (each side of a carried cut is logged as its entry loads, so every render pairs them, whatever it drew)
  printLog([...logs, ...handoffs(motionOf(logs), !!opt('only')).report], 40, path.join(APP, 'out/render-log.full.txt'));
} finally {
  // (a Chrome that crashed or stalled late in a long run never answers close(): bounded, then the server
  // and this process stop instead of idling until the factory's time box)
  await Promise.race([browser.close().catch(() => {}), Bun.sleep(15000)]);
  stop();
}
process.exit(0);
