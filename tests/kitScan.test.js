// A capture that knows its parts (media.ts): loadImage reads the map the factory writes beside a capture
// (<name>.boxes.json: lib/captureBrowser.js). The pure path runs under bun against a Canvas2D stand-in.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { hasBun, hasEngine } = require("./_fixtures");

const ENGINE = path.join(__dirname, "..", "engine");

const PROBE = String.raw`
const warned = [];
console.warn = (m) => warned.push(String(m));
let calls = [];
class Ctx {
  constructor() { this.font = '10px "x"'; this.T = [1, 0, 0, 1, 0, 0]; this.stack = []; this.canvas = { width: 1080, height: 1920 }; this.strokeStyle = ''; this.fillStyle = ''; }
  measureText(s) { const px = parseFloat(/([\d.]+)px/.exec(this.font)[1]); return { width: Array.from(s).length * px * 0.6, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 }; }
  save() { this.stack.push(this.T.slice()); } restore() { this.T = this.stack.pop() || [1, 0, 0, 1, 0, 0]; }
  translate() {} scale() {} rotate() {} getTransform() { const [a, b, c, d, e, f] = this.T; return { a, b, c, d, e, f }; }
  fillText(s) { calls.push(['text', s]); } strokeText() {} fillRect(x, y, w, h) { calls.push(['rect', this.fillStyle, x, y, w, h]); }
  stroke() { calls.push(['stroke', this.strokeStyle]); } fill() {} createLinearGradient() { return { addColorStop() {} }; }
  beginPath() {} moveTo(x, y) { calls.push(['moveTo', x, y]); } lineTo() {} arc() {} rect() {} clip() {} roundRect() {} setLineDash() {} closePath() {}
}
globalThis.document = { createElement: () => ({ getContext: () => new Ctx() }) };
// public/: a capture with its map (one entry malformed), and a photo whose map Vite answers with its index page
const MAP = [
  { tag: 'div', role: 'card', text: 'Step 1 Verify account Your bank', box: [40, 400, 1000, 600], bg: '#ffffff' },
  { tag: 'button', role: 'button', text: 'Verify account', box: [100, 820, 400, 100], bg: '#ff0000' },
  { tag: 'p', role: 'text', text: 'Verify account within 24 hours', box: [100, 500, 700, 50], bg: '#ffffff' },
  { tag: 'input', role: 'input', text: 'Email address', box: [100, 640, 600, 80], bg: '#fafafa' },
  { tag: 'p', role: 'text', text: 'broken', box: [1, 2, 3], bg: '#000000' },
];
const fetched = [];
globalThis.fetch = async (url) => {
  fetched.push(url);
  if (url === '/__list?dir=media') return new Response(JSON.stringify(['page1-desktop.boxes.json', 'page1-desktop.jpg', 'post-photo1.jpg']), { headers: { 'content-type': 'application/json' } });
  if (url === 'media/page1-desktop.boxes.json') return new Response(JSON.stringify(MAP), { headers: { 'content-type': 'application/json' } });
  if (url.endsWith('.boxes.json')) return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
  return new Response(new Blob(['jpg']), { headers: { 'content-type': 'image/jpeg' } });
};
globalThis.createImageBitmap = async () => ({ width: 1200, height: 2000, close() {} });
const { loadImage } = await import('./src/engine/media.ts');
const out = {};

const page = await loadImage('media/page1-desktop.jpg'), photo = await loadImage('media/post-photo1.jpg');
out.load = { boxes: page.boxes.map((b) => b.text), photo: photo.boxes === undefined, asked: fetched.filter((u) => u.endsWith('.boxes.json')), lists: fetched.filter((u) => u.startsWith('/__list')).length };

console.log(JSON.stringify(out));
`;

let probed = null;
/** The probe's results (run once; on Windows bun is often an npm .cmd shim: the bun.exe it launches, as the factory runs it). */
function probe() {
  if (probed) return probed;
  const r = spawnSync(require("../lib/opus").resolveBin("bun"), ["-e", PROBE], { cwd: ENGINE, encoding: "utf8", windowsHide: true, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  probed = JSON.parse(String(r.stdout).trim().split("\n").pop());
  return probed;
}
const needs = { skip: !(hasBun && hasEngine) && "needs bun and the engine's install (npm run engine:install)", timeout: 150000 };

test("loadImage: a capture comes with its measured parts (a malformed one left out); a picture whose map is Vite's index page has none", needs, () => {
  const { load } = probe();
  assert.deepEqual(load.boxes, ["Step 1 Verify account Your bank", "Verify account", "Verify account within 24 hours", "Email address"]);
  assert.equal(load.photo, true);
  assert.deepEqual([load.asked, load.lists], [["media/page1-desktop.boxes.json"], 1], "a photo with no map is never asked for it (no 404 in the browser log); the folder is listed once");
});
