// A render's inputs as one hash, recorded beside what it made: the render is stale exactly when the hash of what it
// would read now differs. Never by modification times: a copy keeps its source's (a cut's workspace, a restored pass),
// so an input changed by one can look older than the render. Light on purpose (fs, path, crypto): the film engine's
// renderer loads it too (lib/util/renderGuard.js).
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

// The record a HyperFrames beat's render leaves beside its frames (hfguard): { hash }.
const INPUTS = "inputs.json";
// (a still's or render's gate warnings, one a line, beside its frames (hfguard); empty: every check ran clean)
const WARNINGS = "warnings.txt";

/** sha256 of `parts` ([name, Buffer | string] each), in name order, each with its length: two orders of one set hash alike. */
function hashOf(parts) {
  const h = crypto.createHash("sha256");
  for (const [name, body] of [...parts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) h.update(`${name}\0${Buffer.byteLength(body)}\0`).update(body);
  return h.digest("hex");
}

/** A file's body as a short hash: what a stale render names a changed file by (never compared against anything else). */
const fileHash = (body) => hashOf([["", body]]).slice(0, 12);

/** The files under `root`/`rel` (a file or a folder) as [rel, absolute path]; links left out; [] when there is none. */
function filesUnder(root, rel) {
  const out = [];
  const walk = (r) => {
    let st;
    try { st = fs.lstatSync(path.join(root, r)); } catch { return; }
    if (st.isDirectory()) for (const n of fs.readdirSync(path.join(root, r))) walk(`${r}/${n}`);
    else if (st.isFile()) out.push([r, path.join(root, r)]);
  };
  walk(rel);
  return out;
}

/**
 * The engine a workspace was copied from (`dir`: the engine, or a workspace), as a short hash of the files its renderer
 * runs (package.json, bun.lock, scripts/render.ts): a resume after a factory update that changed them starts the film
 * afresh, and a film rendered by another renderer is stale.
 */
function engineSignature(dir) {
  const h = crypto.createHash("sha1");
  for (const f of ["package.json", "bun.lock", "scripts/render.ts"]) try { h.update(fs.readFileSync(path.join(dir, f))); } catch { h.update(`no ${f}`); }
  return h.digest("hex").slice(0, 16);
}

// What a film render reads besides its material, by content: the page, the agent's code (src: its scenes, timeline,
// palette in look.ts and frame in format.ts), the words and beats it plays to (public/data) and its type. Never
// out/cues.json: it is the sound plan, which the engine never reads (a beat's own cues.json rides in its INPUTS).
const FILM_CODE = ["index.html", "vite.config.ts", "src", "public/data", "public/fonts"];

/** The hash of a film's code (FILM_CODE and the engine), as it stands when a render starts. */
const filmCode = (ws) => hashOf([["engine", engineSignature(ws)], ...FILM_CODE.flatMap((rel) => filesUnder(ws, rel).map(([r, abs]) => [r, fs.readFileSync(abs)]))]);

/**
 * What a film render in workspace `ws` reads, by part: its code (`code`, filmCode) and each material it loaded (`loaded`:
 * its sidecar's media.loaded, names under public/ such as media/<file> or media/<clip>, as `public/<name>`), each by size
 * and time (gigabytes of frames, too much to read at every check), a beat's frames by the inputs its render recorded (INPUTS).
 */
function filmParts(ws, loaded = [], code = filmCode(ws)) {
  const parts = { code };
  for (const name of new Set(Array.isArray(loaded) ? loaded : [])) {
    // (a page's log names it: never a way out of public/)
    if (typeof name !== "string" || name.split("/").includes("..")) continue;
    const rel = `public/${name}`;
    const rec = path.join(ws, rel, INPUTS);
    // (whole ms: a time set back by a tool is, where the disk keeps finer)
    parts[rel] = hashOf(fs.existsSync(rec) ? [[INPUTS, fs.readFileSync(rec)]] : filesUnder(ws, rel).map(([r, abs]) => { const st = fs.statSync(abs); return [r, `${st.size}:${Math.trunc(st.mtimeMs)}`]; }));
  }
  return parts;
}

/** What a film render reads (filmParts) as one hash: the render records it in its sidecar (`inputs`). */
const filmInputs = (ws, loaded = [], code = filmCode(ws)) => hashOf(Object.entries(filmParts(ws, loaded, code)));

module.exports = { INPUTS, WARNINGS, hashOf, fileHash, filmCode, filmParts, filmInputs };
