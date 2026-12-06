/**
 * Review packs: a founder, marketing lead, designer or legal cannot reach the studio (it listens on 127.0.0.1
 * only), so a finished film is shared as a zip pack the owner sends: the film, its cover and its caption, as light copies
 * (a 720 px film, a jpg cover), and an index.html that plays them and writes the reviewer's notes to a file they send
 * back (`importNotes`).
 * <job>/review.json keeps the pack, its reviewers (each `required` or not), their notes and decisions: the checkpoint it is for
 * waits for the required reviewers' approval (`state`; the studio's /api/decide and /api/approval hold the owner's approve
 * until then unless the owner overrides it, and notes that complete the approvals answer the wait the pack was shared
 * at, never a later round of that checkpoint). Nothing from .env and no path of the owner's goes into a pack.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { writeJsonAtomic } = require("./util/json");
const { ffmpeg } = require("./util/media");
const zip = require("./util/zip");
const { removeTree } = require("./cleanup");

const FILE = "review.json";
const DIR = "review";
const CHECKPOINTS = ["film"];
const REVIEWERS_MAX = 8;
const str = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

const read = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, FILE), "utf8")); } catch { return null; } };

/**
 * What the film's pack holds (the film, its cover and its caption), from the job's files: [{ kind, name, from, title }],
 * `from` the job's file, `name` the pack's (a-z, 0-9, dot, dash).
 */
function itemsOf(dir) {
  const has = (f) => fs.existsSync(path.join(dir, f));
  const out = [];
  if (has("reel.mp4")) out.push({ kind: "film", name: "film.mp4", from: "reel.mp4", title: "The film" });
  if (has("cover.jpg")) out.push({ kind: "frame", name: "cover.jpg", from: "cover.jpg", title: "The cover" });
  if (has("caption.txt")) out.push({ kind: "text", name: "caption.txt", from: "caption.txt", title: "The caption" });
  return out;
}

/**
 * Builds the pack's files in <job>/review/<checkpoint>/: the film as a 720 px copy (a master never leaves), the cover as jpg,
 * each text. Returns [{ kind, name, title, file }] with the files' paths; throws a
 * sentence when nothing is there to share.
 */
function prepare(dir, checkpoint) {
  if (!CHECKPOINTS.includes(checkpoint)) throw new Error(`a pack is of the ${CHECKPOINTS.join(" or ")}`);
  const out = path.join(dir, DIR, checkpoint);
  removeTree(out);
  fs.mkdirSync(out, { recursive: true });
  const items = itemsOf(dir);
  for (const i of items) i.file = path.join(out, i.name);
  if (!items.length) throw new Error(`there is nothing of the ${checkpoint} to share yet`);
  for (const i of items) {
    const src = i.from ? path.join(dir, i.from) : null;
    if (i.kind === "film") {
      ffmpeg(["-y", "-i", src, "-vf", "scale='if(gt(iw,ih),min(1280,iw),min(720,iw))':-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-maxrate", "2500k", "-bufsize", "5000k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", i.file], { timeoutMs: 10 * 60 * 1000 });
    } else if (i.kind === "frame") ffmpeg(["-y", "-i", src, "-vf", "scale='min(720,iw)':-2", "-q:v", "4", i.file], { timeoutMs: 60000 });
    else if (src) fs.copyFileSync(src, i.file);
  }
  return items;
}

const manifestOf = ({ title, checkpoint, note, pack }, items) => ({ v: 1, title, checkpoint, pack, ...(note ? { note } : {}), items: items.map((i) => ({ kind: i.kind, file: i.name, title: str(i.title, 120) || i.name })) });

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** The zip's index.html: the pack's items, and a form whose notes are saved as one file the reviewer sends back (importNotes). */
function pageOf(manifest, texts) {
  const item = (i) => `<section><h2>${esc(i.title)}</h2>${i.kind === "film" ? `<video controls playsinline preload="metadata" src="${esc(i.file)}"></video>` : i.kind === "text" ? `<pre>${esc(texts[i.file] || "")}</pre>` : `<img src="${esc(i.file)}" alt="${esc(i.title)}">`}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(manifest.title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:0 auto;padding:16px;background:#111;color:#eee}video,img{max-width:100%;max-height:70vh;border-radius:8px}pre{white-space:pre-wrap}input,select,textarea,button{font:inherit;padding:8px;margin:4px 0;width:100%;box-sizing:border-box}button{width:auto;cursor:pointer}</style></head><body>
<h1>${esc(manifest.title)}</h1>${manifest.note ? `<p>${esc(manifest.note)}</p>` : ""}${manifest.items.map(item).join("")}
<section><h2>Your notes</h2><p>Pause the film where something is off, write what should change, and add the note with its second. Save the file and send it back. These notes count for pack <code>${esc(manifest.pack || "?")}</code> only: a file from an older share is refused.</p>
<input id="name" placeholder="Your name" aria-label="Your name"><input id="role" placeholder="Your role (founder, legal, design)" aria-label="Your role">
<input id="at" type="number" min="0" step="0.1" placeholder="At second (optional)" aria-label="At second"><textarea id="text" rows="3" placeholder="What should change?" aria-label="The note"></textarea>
<button id="add">Add the note</button><ul id="list"></ul><select id="decision" aria-label="Your decision"><option value="">No decision yet</option><option value="approve">Approve</option><option value="changes">Changes needed</option></select><button id="save">Save my notes</button></section>
<script>const notes=[];const PACK=${JSON.stringify(manifest.pack || null)};const $=(i)=>document.getElementById(i);$("add").onclick=()=>{const t=$("text").value.trim();if(!t)return;const v=document.querySelector("video");const a=$("at").value!==""?Number($("at").value):v?Math.round(v.currentTime*10)/10:null;notes.push({at:a,text:t});$("text").value="";$("at").value="";$("list").innerHTML=notes.map(n=>"<li>"+(n.at!=null?n.at+" s: ":"")+n.text.replace(/[<>&]/g,"")+"</li>").join("")};
$("save").onclick=()=>{const b=new Blob([JSON.stringify({pack:PACK,name:$("name").value.trim(),role:$("role").value.trim(),decision:$("decision").value||null,notes})],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download="review-notes-"+($("name").value.trim().replace(/\\W+/g,"-")||"reviewer")+".json";a.click()};</script></body></html>`;
}

/** The pack as a zip (<job>/review/pack-<checkpoint>.zip): its files, its manifest and the page that plays them. Returns the zip's job-relative name. */
function zipOf(dir, { checkpoint, title, note = "", pack }, items = prepare(dir, checkpoint)) {
  const manifest = manifestOf({ title: str(title, 120) || "A film to review", checkpoint, note: str(note, 600), pack }, items);
  const texts = Object.fromEntries(items.filter((i) => i.kind === "text").map((i) => [i.name, fs.readFileSync(i.file, "utf8").slice(0, 20000)]));
  const rel = `${DIR}/pack-${checkpoint}.zip`;
  zip.write(path.join(dir, rel), [...items.map((i) => ({ name: i.name, file: i.file })), { name: "manifest.json", data: JSON.stringify(manifest, null, 2) }, { name: "index.html", data: pageOf(manifest, texts) }]);
  return rel;
}

/** The reviewers of a request, as the pack keeps them: { name, role, required }, 1-8, each named. */
function reviewersOf(raw) {
  const out = (Array.isArray(raw) ? raw : []).map((r) => ({ name: str(r?.name, 60), role: str(r?.role, 40) || "reviewer", required: r?.required === true })).filter((r) => r.name).slice(0, REVIEWERS_MAX);
  if (!out.length) throw new Error("name at least one reviewer");
  if (new Set(out.map((r) => r.name.toLowerCase())).size !== out.length) throw new Error("each reviewer needs a name of their own");
  return out;
}

/**
 * Makes a pack for `checkpoint` ("film") of job `dir`, at its open wait `wait` (lib/checkpoints.js: null when none),
 * with `reviewers` ([{ name, role, required }]): the zip. review.json takes the pack, replacing an earlier one.
 * Returns state(dir).
 */
function share(dir, { checkpoint, wait = null, title, note = "", reviewers }) {
  const people = reviewersOf(reviewers);
  const name = str(title, 120) || "A film to review";
  withdraw(dir);
  const at = new Date().toISOString();
  const items = prepare(dir, checkpoint);
  // (the pack's identity binds the share's time to what it shows: notes from another share never count here)
  const pack = crypto.createHash("sha256").update(JSON.stringify([checkpoint, name, at, items.map((i) => [i.kind, i.name])])).digest("hex").slice(0, 16);
  const zipped = zipOf(dir, { checkpoint, title: name, note, pack }, items);
  writeJsonAtomic(path.join(dir, FILE), { checkpoint, wait, title: name, at, pack, zip: zipped, reviewers: people, decisions: {}, pulled: [] });
  return state(dir);
}

/** Forgets the pack: review.json and its files go. */
function withdraw(dir) {
  fs.rmSync(path.join(dir, FILE), { force: true });
  removeTree(path.join(dir, DIR));
}

/** What the studio shows of the job's pack, or null: its checkpoint and wait, reviewers with their decision, who is still awaited. */
function state(dir) {
  const r = read(dir);
  if (!r) return null;
  const decided = (n) => r.decisions?.[n]?.decision || null;
  const missing = r.reviewers.filter((x) => x.required && decided(x.name) !== "approve").map((x) => `${x.name} (${x.role})`);
  return { checkpoint: r.checkpoint, wait: r.wait || null, title: r.title, at: r.at, pack: r.pack || null, zip: r.zip || null, missing, ok: !missing.length, reviewers: r.reviewers.map((x) => ({ name: x.name, role: x.role, required: x.required, decision: decided(x.name) })), notes: r.notes || [] };
}

/** Whether the owner's approval of `checkpoint` (at wait `wait`, when it is one) waits for stakeholders: the names still awaited ([] when none or all have approved). */
const awaited = (dir, checkpoint, wait = null) => { const s = state(dir); return s && s.checkpoint === checkpoint && (!wait || s.wait === wait) ? s.missing : []; };

/** A reviewer's notes taken in: the pack keeps the notes, attributed, and each reviewer's last decision. */
function take(dir, r, got) {
  let added = 0;
  r.notes ||= [];
  for (const n of got.notes) {
    if (r.pulled.includes(n.key)) continue;
    r.pulled.push(n.key);
    if (n.text) { r.notes.push({ by: n.by, role: n.role, at: Number.isFinite(n.at) ? n.at : null, text: n.text }); added++; }
  }
  for (const [name, decision] of Object.entries(got.decisions)) if (decision && r.decisions[name]?.decision !== decision) r.decisions[name] = { decision, at: new Date().toISOString() };
  writeJsonAtomic(path.join(dir, FILE), r);
  return added;
}

/**
 * A reviewer's notes file (the zip page's "Save my notes": { name, role, decision, notes: [{ at, text }] }) taken in.
 * The reviewer must be one the pack names. Returns the number of notes new to the pack.
 */
function importNotes(dir, file) {
  const r = read(dir);
  if (!r) throw new Error("share a pack first: a notes file is read against its reviewers");
  const f = file && typeof file === "object" ? file : {};
  const who = r.reviewers.find((x) => x.name.toLowerCase() === str(f.name, 60).toLowerCase());
  if (!who) throw new Error(`"${str(f.name, 60)}" is not one of the pack's reviewers (${r.reviewers.map((x) => x.name).join(", ")})`);
  if (r.pack && str(f.pack) !== r.pack) throw new Error(`these notes are for another share (pack ${str(f.pack) || "none"}), not this pack (${r.pack}): have ${who.name} review the current film and send those notes`);
  const stamp = crypto.createHash("sha256").update(JSON.stringify(f)).digest("hex").slice(0, 16);
  return take(dir, r, {
    notes: (Array.isArray(f.notes) ? f.notes : []).slice(0, 100).map((n, i) => ({ key: `${stamp}-${i}`, by: who.name, role: who.role, at: Number.isFinite(n?.at) && n.at >= 0 ? Math.round(n.at * 10) / 10 : null, text: str(n?.text, 500) })),
    decisions: { [who.name]: f.decision === "approve" || f.decision === "changes" ? f.decision : null },
  });
}

module.exports = { share, withdraw, importNotes, state, awaited, prepare, itemsOf, CHECKPOINTS };
