require("./_env"); // isolated even when run on its own
// The HyperFrames kit's type moves that are pure functions of time (lib/util/hf-kit/hfkit.js): a counter's steps (on
// twos, the near miss, the value), the figure's text ("2.0" stays "2.0"), and the decode's scramble (seeded: the same
// glyphs at the same time on every render).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const kit = () => { const window = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"), { window });
  // (its arrays are made in the page's realm: copied into this one to compare)
  const local = (f) => (...a) => JSON.parse(JSON.stringify(f(...a)));
  return { ...window.HF, steps: local(window.HF.steps), decodeAt: local(window.HF.decodeAt) };
};

test("a counter steps on twos, shows the near miss for two frames, then lands on its value", () => {
  const steps = kit().steps(400, { dur: 1.1 });
  const vs = steps.map((s) => s.v), ts = steps.map((s) => s.t);
  assert.equal(vs[0], 0);
  assert.deepEqual(vs.slice(-2), [399, 400]);
  assert.ok(ts.every((t, i) => !i || t > ts[i - 1]), "times rise");
  // every step but the near miss's hold is on a 12 fps grid
  assert.ok(ts.slice(0, -1).every((t) => Math.abs(t * 12 - Math.round(t * 12)) < 1e-9), "on twos");
  assert.ok(Math.abs(ts.at(-1) - ts.at(-2) - 2 / 30) < 1e-9, "the near miss holds 2 frames");
  assert.ok(vs.slice(0, -2).every((v) => v < 399), "no step reaches the near miss before it");
  assert.ok(vs.every((v, i) => !i || v !== vs[i - 1]), "each step changes the figure: one tick a step");
});

test("a counter counts down to its value too, and without a near miss when asked", () => {
  const down = kit().steps(10, { from: 100, decimals: 0 }).map((s) => s.v);
  assert.deepEqual(down.slice(-2), [11, 10]);
  const plain = kit().steps(50, { miss: 0 });
  assert.equal(plain.at(-1).v, 50);
  assert.ok(Math.abs(plain.at(-1).t - 13 / 12) < 1e-9, "the value lands on the grid, with no near miss held before it");
});

test("a decimal figure keeps its decimals: 2.0 is written 2.0, never 2", () => {
  const HF = kit();
  const steps = HF.steps(2, { decimals: 1 });
  assert.deepEqual(steps.slice(-2).map((s) => HF.fmt(s.v, 1, ",")), ["1.9", "2.0"]);
  assert.equal(HF.fmt(4000, 0, ","), "4,000");
  assert.equal(HF.fmt(1234.5, 1, "."), "1.234,5");
});

test("a decode is seeded: hidden before each glyph's turn, its own kind while it scrambles, itself after", () => {
  const HF = kit(), chars = [..."Ab 7."];
  const o = { per: 0.03, flicker: 0.1, seed: 3 };
  assert.deepEqual(HF.decodeAt(chars, -0.01, o), ["", "", " ", "", ""]);
  const mid = HF.decodeAt(chars, 0.05, o);
  assert.deepEqual(mid, HF.decodeAt(chars, 0.05, o), "the same frame twice is the same");
  assert.match(mid[0], /^[A-Z]$/);
  assert.match(mid[1], /^[a-z]$/);
  assert.equal(mid[2], " ");
  assert.deepEqual(HF.decodeAt(chars, 1, o), chars);
  const frames = new Set([0, 1, 2].map((k) => HF.decodeAt(chars, 0.005 + k / 30, o)[0]));
  assert.ok(frames.size > 1, "it changes from frame to frame");
});

test("frame 0: once the page is built the timeline is parked past 0, so the renderer's seek to 0 redraws HF.every's drawings", () => {
  // (a GSAP timeline as it behaves here: a seek to the time it already holds fires no onUpdate)
  const tl = { t: 0, cb: null, time() { return this.t; }, seek(t) { if (t !== this.t) { this.t = t; this.cb?.(); } return this; }, eventCallback(_, f) { this.cb = f; } };
  const loads = [], window = { addEventListener: (type, f) => type === "load" && loads.push(f) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"), { window, gsap: { timeline: () => tl }, document: { querySelector: () => null } });
  const drawn = [];
  window.HF.every((t) => drawn.push(t));
  assert.deepEqual(drawn, [0], "drawn once at registration");
  loads.forEach((f) => f());
  tl.seek(0);
  assert.equal(drawn.at(-1), 0, "the seek to frame 0 drew it again, after every tween");
  assert.ok(drawn.length >= 3, `parked and drawn back at 0: ${drawn}`);
  // (a page with no per-frame drawing is left at 0)
  const plain = { ...tl, t: 0, cb: null }, again = [];
  const w2 = { addEventListener: (type, f) => type === "load" && again.push(f) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"), { window: w2, gsap: { timeline: () => plain }, document: { querySelector: () => ({ getAttribute: () => "4" }) } });
  w2.HF.timeline(2);
  assert.equal(w2.HF.seconds, 4, "the page is as long as the root's data-duration the gate set from its shot, never its own copy");
  again.forEach((f) => f());
  assert.equal(plain.t, 0);
});

test("HF.EASE holds the engine's roles: the whip fastest at its cut with 71% of its travel there, the hand's camera monotone, a spring past its mark that settles", () => {
  const { EASE } = kit(), speed = (f, t) => (f(t + 1e-4) - f(t - 1e-4)) / 2e-4;
  assert.ok(Math.abs(EASE.WHIP_CUT - 15 / 23) < 1e-9);
  assert.ok(Math.abs(EASE.whip(EASE.WHIP_CUT) - 0.714) < 0.002, "the same whip as engine/src/engine/motion.ts");
  const ts = Array.from({ length: 461 }, (_, i) => i / 460);
  const fastest = ts.reduce((b, t) => (speed(EASE.whip, Math.min(0.9999, Math.max(1e-4, t))) > speed(EASE.whip, Math.min(0.9999, Math.max(1e-4, b))) ? t : b), 0.01);
  assert.ok(Math.abs(fastest - EASE.WHIP_CUT) < 0.01, `fastest at ${fastest}`);
  assert.equal(EASE.whip(0), 0);
  assert.equal(EASE.whip(1), 1);
  assert.ok(ts.every((t, i) => !i || EASE.cam(t) >= EASE.cam(ts[i - 1]) - 1e-9) && Math.abs(EASE.cam(1) - 1) < 1e-6);
  const sp = EASE.spring(0.6);
  assert.ok(Math.max(...ts.map(sp)) > 1.01 && sp(1) === 1 && Math.abs(sp(0.99) - 1) < 0.02, "overshoots, then settles inside its tween");
  assert.deepEqual([EASE.enter, EASE.move, EASE.snap, EASE.exit], ["power2.out", "power3.inOut", "expo.out", "expo.in"]);
});

test("HF.EASE.act gives a move weight inside its tween: from 0 it winds up back first, runs past its mark, settles onto it at 1", () => {
  const { EASE } = kit(), ts = Array.from({ length: 601 }, (_, i) => i / 600), act = EASE.act(0.8), v = ts.map(act);
  assert.ok(act(0) === 0 && act(1) === 1);
  assert.ok(Math.abs(Math.min(...v) + 0.05) < 1e-3 && v.indexOf(Math.min(...v)) < 0.2 * 600, "the wind-up: 5% back, early");
  assert.ok(Math.abs(Math.max(...v) - 1.08) < 1e-3, "8% past the mark");
  assert.ok(Math.abs(act(0.999) - 1) < 0.003, "settled onto it by the tween's end");
  assert.ok(v.every((x, i) => !i || Math.abs(x - v[i - 1]) < 0.02), "no jolt at a hand-over");
  const follower = ts.map(EASE.act(0.8, { antic: 0, over: 0.12 }));
  assert.ok(Math.min(...follower) >= 0 && Math.abs(Math.max(...follower) - 1.12) < 1e-3, "a follower: no wind-up, more overshoot");
});

test("HF.arc carries a thing on a curve, stretched by its speed with its volume kept, and squashed where it lands at speed", () => {
  const { HF, el, root, tl, at } = page(), ball = root.appendChild(el("div"));
  const fall = (k) => k * k;
  const end = HF.arc(ball, { at: 0.2, dur: 0.5, from: [0, -900], to: [0, 0], bend: 0.2, ease: fall, stretch: 0.3 });
  assert.equal(end, 0.7);
  assert.ok(tl.duration() >= 1, "the timeline holds the landing's settle");
  const read = (t) => { at(t); const m = /translate\(([-\d.]+)px, ([-\d.]+)px\).*scale\(([\d.]+), ([\d.]+)\)/.exec(ball.style.transform); return m.slice(1).map(Number); };
  assert.deepEqual(read(0.1), [0, -900, 1, 1], "waits where it starts");
  const [x, , sx, sy] = read(0.6);
  assert.ok(Math.abs(x) > 20, "bowed off the straight line");
  assert.ok(sx > 1.1 && Math.abs(sx * sy - 1) < 1e-3, "stretched along its way, its volume kept");
  const [, y, qx] = read(0.72);
  assert.ok(y === 0 && qx < 0.8, "it landed at speed: squashed");
  assert.deepEqual(read(1.2), [0, 0, 1, 1], "sprung back to rest");
  const soft = root.appendChild(el("div"));
  HF.arc(soft, { at: 0.2, dur: 0.5, from: [0, -900], ease: (k) => 1 - (1 - k) ** 3, stretch: 0.3 });
  at(0.72);
  assert.ok(Number(/scale\(([\d.]+)/.exec(soft.style.transform)[1]) > 0.99, "a soft landing never squashes");
});

// (a page as small as the gold-shelf moves need: elements with classes, style and text, a timeline that only keeps its length)
const page = () => {
  const el = (tag) => {
    const e = { tag, children: [], style: {}, dataset: {}, attrs: {}, parentNode: null, _text: "",
      classList: { set: new Set(), add(...c) { c.forEach((x) => this.set.add(x)); }, remove(...c) { c.forEach((x) => this.set.delete(x)); }, contains(c) { return this.set.has(c); } },
      setAttribute(k, v) { this.attrs[k] = String(v); }, hasAttribute(k) { return k in this.attrs; }, removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, append(t) { this.children.push(el("#text")); this.children.at(-1)._text = t; },
      prepend(c) { c.parentNode = this; this.children.unshift(c); }, insertBefore(c, ref) { const i = this.children.indexOf(ref); c.parentNode = this; this.children.splice(i < 0 ? this.children.length : i, 0, c); },
      remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); },
      get childNodes() { return this.children; }, querySelectorAll: () => [], offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 0,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1080, height: 100 }),
      cloneNode() { const c = el(tag); c._text = this._text; Object.assign(c.style, this.style); this.classList.set.forEach((x) => c.classList.add(x)); return c; },
      get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join("") : this._text; },
      set textContent(v) { this.children = []; this._text = v; },
      set className(v) { this.classList.set = new Set(v.split(" ")); } };
    return e;
  };
  const root = el("div"), tl = { d: 0, t: 0, cb: null, calls: [], duration() { return this.d; }, set(_, __, at) { this.d = Math.max(this.d, at); return this; }, fromTo(...a) { this.calls.push(a); return this; }, eventCallback(_, f) { this.cb = f; }, time() { return this.t; } };
  // (a computed colour is what a page computes it as (`_color`, color(srgb ...) for a color-mix); a canvas pixel reads it)
  const canvas = { getContext: () => ({ clearRect() {}, fillRect() {}, getImageData() { const m = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(this.fillStyle); return { data: m ? [...m.slice(1).map((v) => Math.round(v * 255)), 255] : [0, 0, 0, 255] }; } }) };
  const getComputedStyle = (e) => ({ position: "static", color: e._color || e.style.color || "rgb(0, 0, 0)", fontSize: "100px", lineHeight: "115px", getPropertyValue: () => "" });
  const window = {}, document = { createElement: (tag) => (tag === "canvas" ? canvas : el(tag)), querySelector: () => null, getElementById: () => root };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"), { window, document, getComputedStyle, gsap: { timeline: () => tl, parseEase: () => (x) => x } });
  const at = (t) => { tl.t = t; tl.cb(); };
  return { HF: window.HF, el, root, tl, at, document };
};

test("HF.roulette wears its looks two frames each in a seeded order that never repeats one, hidden before, then the word as set", () => {
  const { HF, el, root, tl, at } = page(), w = root.appendChild(el("span"));
  w.textContent = "a human";
  const looks = ["a", "b", "c", "d"], end = HF.roulette(w, { at: 0.3, dur: 0.8, looks });
  assert.ok(Math.abs(end - 1.1) < 1e-9 && tl.duration() >= end);
  assert.equal(root.children.length, 1 + looks.length, "an unseen twin a look, so every face loads before it is worn");
  at(0.1);
  assert.equal(w.style.visibility, "hidden");
  const worn = Array.from({ length: 12 }, (_, i) => { at(0.3 + (i + 0.5) / 15); return looks.filter((l) => w.classList.contains(l)); });
  assert.ok(worn.every((l) => l.length === 1), "one look at a time");
  assert.ok(worn.every((l, i) => !i || l[0] !== worn[i - 1][0]), `never the same look twice running: ${worn}`);
  at(1.2);
  assert.ok(looks.every((l) => !w.classList.contains(l)) && w.style.visibility === "", "settled on the word as it is set");
});

test("HF.digits builds a figure a digit at a time and hops one to its new value", () => {
  const { HF, el, root, at } = page(), n = root.appendChild(el("span"));
  n.textContent = "200";
  const when = HF.digits(n, { at: 0.5, each: 0.1, open: "pop", hop: { at: 1.2, index: 1, to: 3 } });
  assert.deepEqual([...when].map((t) => +t.toFixed(3)), [0.5, 0.6, 0.7]);
  at(0.55);
  assert.deepEqual(n.children.map((g) => g.style.display), ["", "none", "none"]);
  at(2);
  assert.equal(n.textContent, "230");
});

test("HF.roulette gives the word back its own class when that class is one of the looks", () => {
  const { HF, el, root, at } = page(), w = root.appendChild(el("span"));
  w.textContent = "a human";
  w.className = "serif";
  HF.roulette(w, { at: 0.3, dur: 0.4, looks: [".serif", ".mono", ".script"] });
  at(0.5);
  at(1);
  assert.ok(w.classList.contains("serif") && !w.classList.contains("mono") && !w.classList.contains("script"), "settled in its own look");
});

test("HF.strike dims the words from the colour the page computes, whatever form it takes (a color-mix is color(srgb ...))", () => {
  const { HF, el, root, tl } = page(), w = root.appendChild(el("span"));
  w.textContent = "privacy";
  w._color = "color(srgb 0.5 0.5 0.5)";
  HF.strike(w, { at: 0.3, dim: 0.5 });
  const [, from, to] = tl.calls.find(([target, f]) => target === w && f.color);
  assert.equal(from.color, "rgba(128, 128, 128, 1)", "the grey it is, never black from 0-1 channels read as 0-255");
  assert.equal(to.color, "rgba(128, 128, 128, 0.5)");
});

test("type moves mark what the page checks must pass: the handoff's next word may lie on the last, the roll's ticks and the echo's tiny copies are texture", () => {
  const { HF, el, root } = page();
  const from = root.appendChild(el("div")), to = root.appendChild(el("div")), slot = root.appendChild(el("span")), word = root.appendChild(el("span"));
  from.textContent = "knows";
  to.textContent = "work";
  HF.handoff(from, to, { at: 0.3 });
  assert.equal(to.dataset.overOk, "", "in one place: the word becomes the next where it stands");
  HF.roll(slot, ["sign in", "payments", "documents"]);
  assert.equal(slot.children[0].dataset.dwellOk, "", "a word a tick, never held to be read");
  word.textContent = "echo";
  const copies = HF.echo(word, { n: 2 });
  assert.ok(copies.every((c) => c.dataset.smallOk === "" && c.dataset.overOk === ""));
});

test("HF.keys passes a chain of poses at speed, never stopping or overshooting a key; an eased key is rest to rest", () => {
  const { gsap } = require("gsap");
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"), { window, gsap, document: { querySelector: () => null } });
  const { HF } = window, tl = HF.timeline(3), body = { x: 0, r: 0 };
  assert.equal(HF.keys(body, { x: [[0.2, 0], [0.6, 40], [1.2, 100], [1.6, 100], [2, 60, "power2.inOut"]], r: [[0, 5]] }), 2);
  const at = (t) => { tl.seek(t, false); return body.x; };
  const speed = (t) => (at(t + 1e-3) - at(t - 1e-3)) / 2e-3;
  assert.equal(at(0.1), 0, "waits on its first key");
  assert.ok(speed(0.6) > 50, `through the pose at 0.6 s at speed: ${speed(0.6)}`);
  const xs = Array.from({ length: 101 }, (_, i) => at(0.2 + i / 100));
  assert.ok(xs.every((v, i) => !i || v >= xs[i - 1] - 1e-9) && Math.max(...xs) <= 100 + 1e-9, "monotone between rising keys, never past 100");
  assert.ok(Math.abs(at(1.4) - 100) < 1e-9 && Math.abs(speed(1.2)) < 1, "a repeated value holds: rest at its key");
  assert.ok(Math.abs(at(1.8) - 80) < 1e-9 && Math.abs(at(2.5) - 60) < 1e-9, "the eased segment is its curve");
  at(0.9);
  assert.equal(at(0), 0, "a seek back lands on the first key's value");
  assert.equal(body.r, 5);
});

test("HF.edge: a world's default ground is its picture's own border colour (a page rests on its own paper, never a dark desk)", () => {
  const w = 6, h = 4, d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([250, 248, 244, 255], i * 4);
  // dark type inside, and one dark pixel on the border: the median keeps the paper
  for (const i of [8, 9, 15, 0]) d.set([12, 12, 14, 255], i * 4);
  assert.equal(kit().edge(d, w, h), "#faf8f4");
});

test("captions: a word the voice stresses (timeline key) is set as .hf-cw.key; the rest stay .hf-cw", () => {
  const { HF, root, document } = page();
  document.querySelector = () => ({ getAttribute: () => "2" });
  document.getElementById = (id) => (id === "root" ? root : null);
  document.querySelectorAll = () => [];
  const words = [["a", 0.1, false], ["whole", 0.4, true], ["run.", 0.8, true], ["done", 1.3, false]].map(([w, start, key]) => ({ w, start, end: start + 0.3, line: "one", key }));
  HF.film("b1", { timeline: { fps: 30, beats: [{ id: "b1", start: 0, end: 2, frames: 60 }], words } });
  HF.done();
  const spans = [];
  const walk = (e) => { if (e.classList?.contains("hf-cw")) spans.push(e); (e.children || []).forEach(walk); };
  walk(root);
  assert.deepEqual(spans.map((s) => `${s.textContent}${s.classList.contains("key") ? "*" : ""}`), ["a", "whole*", "run.*", "done"]);
});

// (a page for the picture moves: elements with layout, a canvas that records its draws, a timeline whose tweens are redrawn by hand)
const picPage = () => {
  const draws = [], tl = { t: 0, cb: null, ups: [], time() { return this.t; }, to(st, v) { this.ups.push(() => { st.t = this.t; v.onUpdate(); }); return this; }, eventCallback(_, f) { this.cb = f; }, duration: () => 6 };
  const ctx = { clearRect() {}, beginPath() {}, arc() {}, fill() {}, drawImage: (...a) => draws.push({ a, alpha: ctx.globalAlpha }) };
  const el = (tag, box = {}) => ({ tag, style: {}, dataset: {}, children: [], appendChild(c) { this.children.push(c); return c; }, clientWidth: 1000, clientHeight: 400, offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 0, ...box, getContext: () => ctx });
  const window = { addEventListener() {} }, document = { createElement: (tag) => el(tag), querySelector: () => null };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../lib/util/hf-kit/hfkit.js"), "utf8"), { window, document, getComputedStyle: (e) => ({ objectFit: e.style.objectFit || "cover", getPropertyValue: () => "" }), gsap: { timeline: () => tl, parseEase: () => (x) => x } });
  window.HF.timeline(6);
  const at = (t) => { tl.t = t; tl.ups.forEach((f) => f()); tl.cb?.(); };
  return { HF: window.HF, el, at, draws, window };
};

test("HF.quad lays a box's corners on a quad, and HF.plane rides a lift --track surface through its clip's cover fit at the clip's own time", () => {
  const { HF, el, at, window } = picPage();
  const apply = (m, [x, y]) => { const X = m[0] * x + m[4] * y + m[12], Y = m[1] * x + m[5] * y + m[13], W = m[3] * x + m[7] * y + m[15]; return [X / W, Y / W]; };
  const quad = [[120, 80], [610, 140], [590, 460], [100, 400]], m = HF.quad(quad, 400, 300);
  [[0, 0], [400, 0], [400, 300], [0, 300]].forEach((c, i) => apply(m, c).forEach((v, k) => assert.ok(Math.abs(v - quad[i][k]) < 1e-6, `corner ${i}: ${apply(m, c)}`)));
  // (a 2000x1000 clip at 10 fps, its screen moving 100 source px right a frame, shown cover in a 1080x1080 box from beat 1 s, media from 0.5 s)
  const frames = Array.from({ length: 30 }, (_, i) => ({ quad: [[200 + 100 * i, 200], [600 + 100 * i, 200], [600 + 100 * i, 500], [200 + 100 * i, 500]], held: false }));
  window.__hfData = { "media/laptop.track.json": { fps: 10, width: 2000, height: 1000, frames } };
  const video = el("video", { offsetWidth: 1080, offsetHeight: 1080, dataset: { start: "1", mediaStart: "0.5" } }), word = el("div", { offsetLeft: 40, offsetTop: 0, offsetWidth: 200, offsetHeight: 100 });
  HF.plane(word, "media/laptop", { on: video });
  // (cover: scale 1.08, the clip's 2160 px centred in 1080: x - 540)
  for (const [t, i] of [[1, 5], [1.5, 10], [9, 29]]) {
    at(t);
    const mm = /matrix3d\(([^)]+)\)/.exec(word.style.transform)[1].split(",").map(Number);
    const want = frames[i].quad.map(([x, y]) => [x * 1.08 - 540 - 40, y * 1.08]);
    [[0, 0], [200, 0], [200, 100], [0, 100]].forEach((c, k) => apply(mm, c).forEach((v, d) => assert.ok(Math.abs(v - want[k][d]) < 1, `t ${t} corner ${k}: ${apply(mm, c)} vs ${want[k]}`)));
  }
});

test("HF.dots with o.unit: each unit the counted thing's own picture, cropped square, the lit share whole and the rest dimmed; none drawn before it decodes", () => {
  const { HF, el, at, draws } = picPage();
  const host = el("div");
  HF.dots(host, { n: 10, cols: 5, lit: 4, unit: "media/reel.png", at: 0, dur: 0.1, litAt: 0, litDur: 0.1 });
  const img = host.children.find((c) => c.tag === "img");
  assert.ok(img && img.src === "media/reel.png" && img.style === "display:none", "a hidden <img> in the page, so its load waits for it");
  at(2);
  assert.equal(draws.length, 0, "not decoded yet: nothing drawn");
  Object.assign(img, { naturalWidth: 400, naturalHeight: 600 });
  at(2);
  assert.equal(draws.length, 10);
  assert.ok(draws.every((d) => d.a[0] === img && d.a[1] === 0 && d.a[2] === 100 && d.a[3] === 400 && d.a[4] === 400), "the picture's centre square");
  assert.deepEqual(draws.map((d) => d.alpha === 1), [false, false, false, false, false, false, true, true, true, true], "the last four lit, the rest dimmed");
});

test("HF.depth: layers at their depths, registered at rest, the near travelling farther, the frame's edges never bared", () => {
  const { HF, el, at } = picPage();
  assert.deepEqual(JSON.parse(JSON.stringify(HF.depthAt(0, { x: 0, y: 0, z: 0 }))), { s: 1, x: 0, y: 0 }, "at rest a layer is where it was put");
  assert.equal(HF.depthAt(0, { x: 100 }).x, -100, "the focal plane moves with the camera");
  assert.ok(Math.abs(HF.depthAt(2000, { x: 100 }, 2000).x + 50) < 1e-9, "a layer as far again behind it, half as far");
  assert.ok(HF.depthAt(0, { z: 400 }).s > HF.depthAt(2000, { z: 400 }).s, "a push grows the near more");
  assert.throws(() => HF.depthAt(-500, { z: 1600 }, 2000), /passed the layer/);
  // (a full-frame layer panned 100 px: its right edge 440 px from the centre, so the picture zooms 540/440)
  assert.ok(Math.abs(HF.depthCover([{ x0: 0, y0: 0, x1: 1080, y1: 1920, z: 0 }], [{ x: 0 }, { x: 100 }]) - 540 / 440) < 1e-9);
  assert.equal(HF.depthCover([{ x0: -200, y0: -200, x1: 1280, y1: 2120, z: 0 }], [{ x: 100 }]), 1, "overscan enough already: no zoom");
  const box = (z, b) => el("div", { dataset: { z: String(z) }, offsetLeft: b[0], offsetTop: b[1], offsetWidth: b[2], offsetHeight: b[3] });
  const plate = box(1500, [0, 0, 1080, 1920]), cut = box(0, [0, 0, 1080, 1920]), word = box(-400, [200, 300, 600, 200]);
  const stage = el("div", { children: [plate, cut, word] });
  HF.depth(stage, [{ t: 0, x: 0 }, { t: 2, x: 120, y: -40 }]);
  const tf = (e) => { const [, x, y, s] = /translate\(([-\d.e]+)px, ([-\d.e]+)px\) scale\(([-\d.e]+)\)/.exec(e.style.transform).map(Number); return { x, y, s }; };
  at(0);
  const rest = [plate, cut, word].map(tf);
  assert.ok(rest.every((r) => r.x === 0 && r.y === 0 && Math.abs(r.s - rest[0].s) < 1e-12) && rest[0].s > 1, "at rest all take one zoom: registered");
  assert.equal(word.style.transformOrigin, "340px 660px", "each about the frame's centre");
  at(2);
  const [p, c, w] = [plate, cut, word].map(tf);
  assert.ok(Math.abs(w.x) > Math.abs(c.x) && Math.abs(c.x) > Math.abs(p.x) && p.x < 0, "the near travels farther, all against the camera");
  assert.ok(540 + (-540 * p.s + p.x) <= 1e-6 && 540 + (540 * p.s + p.x) >= 1080 - 1e-6, "the plate's left and right edges stay out");
  assert.ok(960 + (-960 * p.s + p.y) <= 1e-6 && 960 + (960 * p.s + p.y) >= 1920 - 1e-6, "its top and bottom too");
  // (the zoom is the backmost plate's, 540 / (540 - 120 x 2000/3500): the cut in front is clear round its subject)
  assert.ok(Math.abs(rest[0].s - 540 / (540 - (120 * 2000) / 3500)) < 1e-9, `zoom ${rest[0].s}`);
});
