/**
 * THE DOODLE BOARD (node run.js board --doodle): the cheap black-and-white storyboard of the whole film, directed before
 * a beat is built. The lead writes out/doodle.json: the film's direction, then every shot of out/board.json laid out as
 * its frame will be. Drawn here in one house style (headless Chrome, no image model): a direction card, then a panel a
 * shot: its real pictures inked (flat tones under drawn lines, a cut-out kept on the paper), type set as it will sit,
 * sketched shapes, motion arrows, hand notes pointing at what they direct, and under the frame the words said over it
 * and the shot's plan row (move, kit, type, ground, cut, sound). Three a row, six a sheet: out/doodle-<n>.png.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const board = require("./board");
const media = require("./util/media");
const { within } = require("./util/paths");

const W = 540, H = 960, GAP = 18;
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
// (gold: the films studied and what each lends; frame: how a frame is composed, layer by layer)
const DIRECTION = ["gold", "frame", "look", "moment", "eye", "motion", "grounds", "avoid"];
const LOOKS = ["ink", "grey", "bold", "mono", "hand"];
const FILLS = { paper: "#ECEBE6", grey: "#c9c8c2", dark: "#b4b3ad" };  // (an outline board: a dark scene is a darker paper, its lines still ink)
const SHAPES = ["rect", "ellipse", "line"], SHAPE_FILLS = ["none", "hatch", "grey", "dark"];
const PLAN = [["technique", "move"], ["kit", "kit"], ["type", "type"], ["ground", "ground"], ["cut", "cut"], ["sound", "sfx"]];
const CLIP = /\.(mp4|mov|webm|m4v|mkv)$/i;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]).replace(/\n/g, "<br>");
const num = (v) => typeof v === "number" && Number.isFinite(v);
const nums = (v, n) => Array.isArray(v) && v.length === n && v.every(num);
const rect = (v) => nums(v, 4) && v[2] > 0 && v[3] > 0;

/** out/doodle.json checked against the board's shots: { direction, shots: [items] }, every item one known kind. */
function check(spec, shots, ws) {
  const d = spec?.direction, missing = DIRECTION.filter((k) => !String(d?.[k] ?? "").trim());
  if (missing.length) throw refuse(`out/doodle.json needs "direction": {${DIRECTION.join(", ")}}, a short line each for the whole film (no ${missing.join(", ")}): direct, never describe`);
  const list = spec?.shots;
  if (!Array.isArray(list) || list.length !== shots.length) throw refuse(`out/doodle.json needs "shots": one {items: [...]} for each of out/board.json's ${shots.length} shots, in its order (it has ${Array.isArray(list) ? list.length : "none"})`);
  const laid = list.map((s, i) => {
    const items = s?.items;
    if (!Array.isArray(items) || !items.length) throw refuse(`out/doodle.json shot ${i + 1}: "items" is empty: lay out what the frame holds`);
    return items.map((it, k) => {
      const at = `out/doodle.json shot ${i + 1} item ${k + 1}`;
      if (it?.pic != null) {
        const file = path.resolve(ws, String(it.pic));
        if (!(within(ws, file) && fs.existsSync(file))) throw refuse(`${at}: no file ${it.pic} in the workspace`);
        if (!rect(it.box)) throw refuse(`${at}: a pic needs "box": [x, y, w, h] on the 540x960 frame`);
        return { pic: file, box: it.box, fit: it.fit === "contain" ? "contain" : "cover", plain: !!it.plain };
      }
      if (it?.frame != null) {
        if (!rect(it.frame)) throw refuse(`${at}: "frame" is [x, y, w, h] on the 540x960 frame`);
        if (it.fill != null && !FILLS[it.fill]) throw refuse(`${at}: fill is one of ${Object.keys(FILLS).join(", ")}`);
        return { frame: it.frame, label: it.label == null ? "" : String(it.label), dashed: !!it.dashed, fill: it.fill || "paper" };
      }
      if (it?.shape != null) {
        if (!SHAPES.includes(it.shape)) throw refuse(`${at}: shape is one of ${SHAPES.join(", ")}`);
        if (!(it.shape === "line" ? nums(it.box, 4) : rect(it.box))) throw refuse(`${at}: a shape needs "box": [x, y, w, h] (a line: [x1, y1, x2, y2])`);
        if (it.fill != null && !SHAPE_FILLS.includes(it.fill)) throw refuse(`${at}: a shape's fill is one of ${SHAPE_FILLS.join(", ")}`);
        return { shape: it.shape, box: it.box, fill: it.fill || "none" };
      }
      if (it?.type != null) {
        if (!nums(it.at, 2)) throw refuse(`${at}: "type" needs "at": [x, y]`);
        if (it.look != null && !LOOKS.includes(it.look)) throw refuse(`${at}: look is one of ${LOOKS.join(", ")}`);
        return { type: String(it.type), at: it.at, size: num(it.size) ? it.size : 44, look: it.look || "ink" };
      }
      if (it?.path != null) {
        if (!/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/.test(String(it.path))) throw refuse(`${at}: "path" is an SVG path's d (M, L, C, Q, A, Z and numbers)`);
        return { path: String(it.path) };
      }
      if (it?.move != null) {
        if (!nums(it.move, 4)) throw refuse(`${at}: "move" is [x1, y1, x2, y2], where the thing travels from and to`);
        return { move: it.move };
      }
      if (it?.note != null) {
        if (!nums(it.at, 2)) throw refuse(`${at}: a note needs "at": [x, y]`);
        if (it.to != null && !nums(it.to, 2)) throw refuse(`${at}: "to" is the [x, y] the note's arrow points at`);
        return { note: String(it.note), at: it.at, to: it.to || null };
      }
      throw refuse(`${at}: an item is one of pic, frame, shape, type, path, move or note`);
    });
  });
  return { direction: Object.fromEntries(DIRECTION.map((k) => [k, String(d[k]).trim()])), shots: laid };
}

const b64 = (f) => fs.readFileSync(f).toString("base64");

/**
 * A picture drawn as a storyboard artist outlines it, a png data address: its edges as dark lines on white paper, up to
 * 1400 px wide, nothing filled (the owner, 2026-12-06: "just outlines"); a cut-out's alpha kept, a clip its typical
 * early frame. `plain` (a screen or page whose words must read) keeps it as it is, in grey.
 */
function inked(file, dir, n, plain) {
  const out = path.join(dir, `pic-${n}.png`), alpha = media.hasAlpha(file), first = CLIP.test(file) ? "thumbnail," : "";
  const ink = plain ? "format=gray,eq=contrast=1.15" : "format=gray,gblur=sigma=1.6,edgedetect=low=0.08:high=0.22,negate,erosion,format=gray";
  const graph = alpha
    ? `[0:v]${first}scale='min(1400,iw)':-2,format=rgba,split[c][m0];[m0]alphaextract[m];[c]${ink}[g];[g][m]alphamerge`
    : `[0:v]${first}scale='min(1400,iw)':-2,${ink}`;
  media.ffmpeg(["-i", file, "-filter_complex", graph, "-frames:v", "1", out], { timeoutMs: 60000 });
  return { src: `data:image/png;base64,${b64(out)}`, alpha, plain };
}

function panel(shot, items, n, [from, to], said, pics) {
  const html = items.map((it) => {
    if (it.pic) {
      const [x, y, w, h] = it.box;
      const pic = pics.shift();
      // (outlines: their white is the paper)
      return `<img src="${pic.src}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:${it.fit}${pic.plain ? "" : ";mix-blend-mode:multiply"}">`;
    }
    if (it.frame) {
      const [x, y, w, h] = it.frame;
      return `<div class="fr" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${FILLS[it.fill]};${it.dashed ? "border-style:dashed;opacity:.88" : ""}">${it.label ? `<span class="lbl">${esc(it.label)}</span>` : ""}</div>`;
    }
    if (it.type != null) return `<div class="t ${it.look}" style="left:${it.at[0]}px;top:${it.at[1]}px;font-size:${it.size}px">${esc(it.type)}</div>`;
    if (it.note != null) return `<div class="note" data-to="${it.to ? it.to.join(",") : ""}" style="left:${it.at[0]}px;top:${it.at[1]}px">${esc(it.note)}</div>`;
    return "";
  }).join("");
  const ink = { shapes: items.filter((it) => it.shape), paths: items.filter((it) => it.path).map((it) => it.path), moves: items.filter((it) => it.move).map((it) => it.move) };
  const plan = PLAN.map(([k, label]) => [label, k === "cut" ? shot.plan.cut || shot.carry : shot.plan[k]]).filter(([, v]) => v);
  return `<div class="p"><div class="hd"><span><b>Storyboard</b> · ${String(n).padStart(2, "0")} ${esc(shot.beat.toUpperCase())} · ${esc(shot.kind)}</span><span class="tm">${from.toFixed(1)}–${to.toFixed(1)} s</span></div>`
    + `<div class="f" data-ink="${esc(JSON.stringify(ink))}"><svg class="under" width="${W}" height="${H}"></svg>${html}<svg class="over" width="${W}" height="${H}"></svg></div>`
    + `<div class="sp"><div class="vo">${said ? `“${esc(said)}”` : "(shown, not said)"}</div>${plan.map(([k, v]) => `<div class="row"><b>${k}</b><span>${esc(v)}</span></div>`).join("")}</div></div>`;
}

const directionCard = (d) => `<div class="p dir"><div class="hd"><span><b>Storyboard</b> · DIRECTION</span></div><div class="dbody"><h1>The direction</h1>${DIRECTION.map((k) => `<div class="drow"><b>${k}</b><p>${esc(d[k])}</p></div>`).join("")}</div></div>`;

// (the page's own script, seeded: shapes under the frame's pieces; over them the paths, the motion arrows (dashed, a full
// head) and every note's arrow from its nearest edge to its target)
const DRAW = `document.fonts.ready.then(() => { let seed = 1;
  const o = { stroke: '#1c1c1c', strokeWidth: 2, roughness: 1.1, bowing: 1.2 };
  const fill = { hatch: { fill: '#1c1c1c', fillStyle: 'hachure', hachureGap: 8, fillWeight: 1.2 }, grey: { fill: '#b9b8b2', fillStyle: 'solid' }, dark: { fill: '#1c1c1c', fillStyle: 'solid' }, none: {} };
  const head = (rc, svg, x, y, a, size, w) => { for (const s of [-1, 1]) svg.appendChild(rc.line(x, y, x - size * Math.cos(a + s * 0.45), y - size * Math.sin(a + s * 0.45), { ...o, strokeWidth: w, seed: seed++ })); };
  for (const el of document.querySelectorAll('.f .note, .f .t')) {
    const room = ${W} - 12;
    for (let size = parseFloat(getComputedStyle(el).fontSize); el.offsetWidth > room && size > 14; size -= 1) el.style.fontSize = size + 'px';
    if (el.offsetLeft + el.offsetWidth > room + 6) el.style.left = Math.max(6, room + 6 - el.offsetWidth) + 'px';
  }
  for (const f of document.querySelectorAll('.f')) {
    const ink = JSON.parse(f.dataset.ink), under = f.querySelector('svg.under'), over = f.querySelector('svg.over'), ru = rough.svg(under), rc = rough.svg(over), box = f.getBoundingClientRect();
    for (const s of ink.shapes) {
      const [x, y, w, h] = s.box, opt = { ...o, ...fill[s.fill], seed: seed++ };
      under.appendChild(s.shape === 'rect' ? ru.rectangle(x, y, w, h, opt) : s.shape === 'ellipse' ? ru.ellipse(x + w / 2, y + h / 2, w, h, opt) : ru.line(x, y, w, h, { ...opt, strokeWidth: 3 }));
    }
    for (const d of ink.paths) over.appendChild(rc.path(d, { ...o, strokeWidth: 2.6, seed: seed++ }));
    for (const [x1, y1, x2, y2] of ink.moves) {
      over.appendChild(rc.line(x1, y1, x2, y2, { ...o, strokeWidth: 3.2, strokeLineDash: [14, 9], roughness: 0.6, seed: seed++ }));
      head(rc, over, x2, y2, Math.atan2(y2 - y1, x2 - x1), 22, 3.2);
    }
    for (const n of f.querySelectorAll('.note')) {
      if (!n.dataset.to) continue;
      const [tx, ty] = n.dataset.to.split(',').map(Number), r = n.getBoundingClientRect();
      const x0 = r.left - box.left, y0 = r.top - box.top, sx = Math.min(Math.max(tx, x0), x0 + r.width), sy = ty < y0 ? y0 - 4 : ty > y0 + r.height ? y0 + r.height + 4 : y0 + r.height / 2;
      const dx = tx - sx, dy = ty - sy, cx = (sx + tx) / 2 - dy * 0.12, cy = (sy + ty) / 2 + dx * 0.12;
      over.appendChild(rc.curve([[sx, sy], [cx, cy], [tx, ty]], { ...o, seed: seed++ }));
      head(rc, over, tx, ty, Math.atan2(ty - cy, tx - cx), 13, 2);
    }
  } });`;

function page(panels, fonts, rough) {
  const face = (name, file) => `@font-face{font-family:${name};src:url(data:font/ttf;base64,${b64(path.join(fonts, file))})}`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${face("Hand", "Caveat-VF.ttf")}${face("Mono", "CommitMono-400.ttf")}${face("MonoB", "CommitMono-700.ttf")}${face("Grot", "Anybody-w750-700.ttf")}${face("GrotB", "Anybody-w1000-900.ttf")}
body{margin:0;background:#1a1a1a;display:flex;flex-wrap:wrap;align-items:stretch;gap:${GAP}px;padding:${GAP}px;width:${3 * W + 2 * GAP}px;font-family:Mono;color:#1c1c1c}
.p{width:${W}px;background:#d8d7d1;display:flex;flex-direction:column}
.hd{display:flex;justify-content:space-between;padding:12px 16px;font:15px Mono;background:#ECEBE6;border-bottom:1.5px solid #1c1c1c}.hd b{font-family:MonoB}.tm{color:#555}
.f{position:relative;width:${W}px;height:${H}px;background:#ECEBE6;overflow:hidden;flex:none}.f>*{position:absolute}
svg.under,svg.over{left:0;top:0;overflow:visible;pointer-events:none}svg.over{filter:drop-shadow(0 0 1.5px #ECEBE6) drop-shadow(0 0 1.5px #ECEBE6)}
.note{font:30px/1.02 Hand;white-space:nowrap;text-shadow:0 0 3px #ECEBE6,0 0 3px #ECEBE6,0 0 5px #ECEBE6,0 0 7px #ECEBE6,0 0 9px #ECEBE6}

.fr{border:2.5px solid #1c1c1c;box-sizing:border-box}.lbl{position:absolute;left:16px;top:14px;font:15px Mono;color:#444}
.t{white-space:nowrap;line-height:1.1}.t.ink{background:#1c1c1c;color:#ECEBE6;font-family:MonoB;padding:4px 12px}
.t.grey{background:#b9b8b2;font-family:Grot;padding:2px 12px}.t.bold{font-family:GrotB;letter-spacing:-.01em}.t.mono{font-family:Mono;color:#333}.t.hand{font-family:Hand}
.sp{padding:12px 16px 14px;border-top:1.5px solid #1c1c1c;font:14px/1.35 Mono;flex:1}.vo{font:15px/1.35 MonoB;margin-bottom:8px}
.row{display:flex;gap:10px}.row b{flex:none;width:58px;font:12px/1.6 MonoB;text-transform:uppercase;color:#555}
.dir{background:#ECEBE6}.dbody{padding:26px 26px}.dbody h1{font:56px/1 Hand;margin:6px 0 20px}
.drow{margin-bottom:18px}.drow b{font:13px MonoB;text-transform:uppercase;letter-spacing:.08em;color:#555}.drow p{font:27px/1.06 Hand;margin:3px 0 0}
</style><script>${rough}</script></head><body>${panels.join("")}<script>${DRAW}</script></body></html>`;
}

/** board --doodle in workspace `ws` (the board already checked): the sheets drawn, { text, files }. */
async function draw(ws, shots, tl) {
  let raw;
  try { raw = JSON.parse(fs.readFileSync(path.join(ws, "out/doodle.json"), "utf8")); } catch (e) { throw refuse(`out/doodle.json does not read (the direction, then one {items} a shot of out/board.json: node run.js help board): ${e.message}`); }
  const spec = check(raw, shots, ws);
  const fonts = require("./filmEngine").ENGINE_FONTS, spans = board.shotSpans(shots, tl), words = tl.words || [];
  const rough = fs.readFileSync(path.join(__dirname, "..", "engine/src/engine/vendor/roughjs/rough.js"), "utf8").replace(/export\s*\{\s*(\w+) as default\s*\};?\s*$/, "window.rough=$1;");
  const files = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-doodle-"));
  try {
    const panels = [directionCard(spec.direction), ...shots.map((s, i) => {
      const [from, to] = spans[i], last = i === shots.length - 1;
      const said = words.filter((w) => w.start >= from && (w.start < to || last)).map((w) => w.w).join(" ");
      return panel(s, spec.shots[i], i + 1, [from, to], said, spec.shots[i].filter((it) => it.pic).map((it, k) => inked(it.pic, dir, `${i}-${k}`, it.plain)));
    })];
    for (let k = 0; k < panels.length; k += 6) {
      const file = path.join(ws, `out/doodle-${k / 6 + 1}.png`);
      await require("./captureBrowser").htmlShot(page(panels.slice(k, k + 6), fonts, rough), file, { width: 3 * W + 4 * GAP });
      files.push(file);
    }
  } finally {
    require("./cleanup").removeTree(dir);
  }
  // (the owner on boards of one capture a frame: "just barely one picture or subject and that's it"; his best-rated films
  // are a composed scene every 2 s: a subject, a ground, a prop that acts, type)
  const pieces = (items) => new Set(items.filter((it) => it.pic).map((it) => it.pic)).size + items.filter((it) => it.shape).length;
  const bare = spec.shots.map((items, i) => (pieces(items) < 2 ? i + 1 : 0)).filter(Boolean);
  // (board 2026-12-06, owner bar: one ad frame in 8 panels and the seats pasted as a strip under 15: a layout, not a scene)
  const uses = new Map();
  spec.shots.forEach((items, i) => new Set(items.filter((it) => it.pic).map((it) => it.pic)).forEach((p) => uses.set(p, [...(uses.get(p) || []), i + 1])));
  const repeat = [...uses].filter(([, at]) => at.length > Math.max(3, shots.length / 4)).map(([p, at]) => `${path.basename(p)} in ${at.length}`);
  const meets = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  const stacked = spec.shots.map((items, i) => {
    const boxes = items.filter((it) => it.pic && it.box).map((it) => it.box);
    return boxes.length > 1 && !boxes.some((a, k) => boxes.slice(k + 1).some((b) => meets(a, b))) ? i + 1 : 0;
  }).filter(Boolean);
  const seconds = tl.seconds || spans.at(-1)?.[1] || 0, rate = seconds ? (shots.length * 30) / seconds : 0;
  const lines = [
    bare.length ? `BARE ${bare.join(", ")}: one picture alone in the frame (a flat ground and copies of one file add nothing): compose the scene, its subject on a ground with a prop that acts and its type` : "",
    repeat.length ? `REPEAT ${repeat.join(", ")} frames: one picture again and again reads as the same frame; each scene is staged anew (another part, crop, angle or scale) from the material you have` : "",
    stacked.length ? `STACKED ${stacked.join(", ")}: pictures side by side in bands, none over another: a layout, not a scene; layer them in depth (the ground fills behind, the subject on it, a prop over it), never a ground pasted as a strip` : "",
    rate && rate < 12 ? `SLOW ${rate.toFixed(1)} scenes a 30 s: the owner's best-rated films change scene every 2 s (15 a 30 s); give each phrase its own scene` : "",
  ].filter(Boolean);
  return { text: `DOODLE ${files.map((f) => `out/${path.basename(f)}`).join(", ")}: the direction card and ${shots.length} panels from out/doodle.json, 3 a row. Read each beside a gold sheet: is every frame a composed scene that fills, does every line land on its picture, and does the film tell its story in pictures alone?${lines.map((l) => `\n${l}`).join("")}`, files };
}

module.exports = { DIRECTION, check, draw };
