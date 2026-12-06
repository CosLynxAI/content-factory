/**
 * The brand kit as every stage reads it: what config.js channel.brand holds (lib/brandKit.js captures and saves it) and
 * the one helper that says what the brand owns. A brand's own look (its colours, faces, logo files) is never a ban's
 * target and never a repeat: every exemption asks `owns`, so no check names a brand and none guesses.
 *
 *   style(file, cwd)      the brand style kit clips and pages are drawn in: { kit, base (its files' folder), file }, a workspace's brand/style.json (the kit's shape) or the channel's
 *   kit()                 channel.brand as given: { source, palette: [{hex, role}], faces: {display, text, mono: {family, file, licence}}, logo: {full, mark, onDark, onLight}, shots, files, motion,
 *                         voice: {narrator, own, clone: {voiceId, consent}, local}, music: {likes, bpm, avoid}, sonic } (the brand's sound)
 *                         (motion: how the brand moves: { source: "films" | "export" | "css", curves: { enter, exit, move, pop: { ease, bezier } }, pace, durations, stagger, mix, ui: { eases, ms } ... }, {} when unread)
 *   accent()              the palette's "accent" colour (#RRGGBB), else null: a channel with no kit leaves the film's own accent
 *   faces()               [{ key, family, file (absolute), weight, licence }] of the kit's faces whose file is in brand/
 *   staged()              the faces as a workspace is staged with them: [{ family, file (its name), weight }]
 *   owns({face,hex,file}) true for a kit face family, a colour within ΔE 6 of a palette colour, or a file under brand/
 *   displayAddress(url)   an address as it is shown and written on a frame: host and path, no protocol, no trailing slash
 *   dir(), fileOf(rel)    the brand/ folder beside channel.json, and a kit path inside it (null for one that is not)
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");

const HEX = /^#[0-9a-f]{6}$/i;
// The roles the kit's colours take (a colour with another role is the owner's own word for it; the code reads only these).
const ROLES = ["ground", "ground-alt", "ink", "accent", "accent-alt", "surface", "muted"];
const FACE_KEYS = ["display", "text", "mono"];
const LOGO_KEYS = ["full", "mark", "onDark", "onLight"];
// The distance (CIE76 ΔE) within which a colour is the brand's own colour.
const OWN_DE = 6;

const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const squash = (s) => String(s ?? "").toLowerCase().replace(/[\s_-]/g, "");
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** channel.brand as an object with every part present (a missing or wrong-kind part is empty: the doctor says which). */
function kit(brand = config.channel?.brand) {
  const b = plain(brand) ? brand : {};
  return {
    source: typeof b.source === "string" ? b.source : "",
    palette: (Array.isArray(b.palette) ? b.palette : []).filter((p) => HEX.test(String(p?.hex)) && typeof p.role === "string"),
    faces: plain(b.faces) ? b.faces : {},
    logo: plain(b.logo) ? b.logo : {},
    shots: (Array.isArray(b.shots) ? b.shots : []).filter((s) => typeof s === "string" && s),
    files: (Array.isArray(b.files) ? b.files : []).filter((f) => typeof f?.file === "string" && f.file),
    motion: plain(b.motion) ? b.motion : {},
    voice: { narrator: "", own: false, clone: { voiceId: "", consent: false }, local: "", ...(plain(b.voice) ? b.voice : {}) },
    music: { likes: [], bpm: null, avoid: [], ...(plain(b.music) ? b.music : {}) },
    sonic: typeof b.sonic === "string" ? b.sonic : "",
  };
}

/** The first colour of `role` (#RRGGBB, upper case), or null. */
const colourOf = (role, k = kit()) => k.palette.find((p) => p.role === role)?.hex.toUpperCase() || null;
/** The brand's accent colour: the palette's "accent", else null. */
const accent = (k = kit()) => colourOf("accent", k);

/**
 * The brand style a workspace's kit clips and HyperFrames pages are drawn in: { kit, base, file }. `file` (the kit's own shape,
 * its files named from the folder it sits in), else brand/style.json in `cwd`, else the channel's kit in brand/. A file that is
 * named but missing or not JSON throws.
 */
function style(file, cwd = process.cwd()) {
  const own = path.resolve(cwd, file || path.join("brand", "style.json"));
  if (!file && !fs.existsSync(own)) return { kit: kit(), base: dir(), file: null };
  let raw;
  try { raw = JSON.parse(fs.readFileSync(own, "utf8")); } catch (e) { throw new Error(`the brand style ${own} does not read (${e.code === "ENOENT" ? "no such file" : e.message})`); }
  return { kit: kit(raw), base: path.dirname(own), file: own };
}

/** The brand/ folder: beside channel.json (FACTORY_BRAND_DIR names another, for a test). */
function dir() {
  if (process.env.FACTORY_BRAND_DIR) return path.resolve(process.env.FACTORY_BRAND_DIR);
  return path.join(path.dirname(config.channelFile?.file || path.join(__dirname, "..", "channel.json")), "brand");
}

/** A kit path ("brand/fonts/x.ttf") as a file under brand/, or null for a path that leaves it (the kit is the owner's file, never trusted). */
function fileOf(rel, base = dir()) {
  if (typeof rel !== "string" || !rel || path.isAbsolute(rel)) return null;
  base = path.resolve(base);
  const p = path.resolve(base, rel.replace(/^brand[\\/]/, ""));
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

/** The kit's faces that have their file in brand/ (`base`: another channel's brand/ folder): [{ key, family, file, weight, licence }]. */
function faces(k = kit(), base = dir()) {
  return FACE_KEYS.map((key) => {
    const f = k.faces[key];
    const file = plain(f) && typeof f.family === "string" && f.family ? fileOf(f.file, base) : null;
    return file && fs.existsSync(file) ? { key, family: f.family, file, weight: Number.isInteger(f.weight) ? f.weight : 0, licence: typeof f.licence === "string" ? f.licence : "" } : null;
  }).filter(Boolean);
}

/** The kit's faces as a workspace is staged with them (public/fonts/brand/faces.json, the engine's EXTRA_FONTS, the HyperFrames pages' @font-face): [{ family, file (its name in fonts/brand/), weight }], one entry a file (two slots sharing a family keep both weights). */
const staged = (k = kit(), base = dir()) => [...new Map(faces(k, base).map((f) => [`${f.family}\n${f.weight || 400}\n${path.basename(f.file)}`, { family: f.family, file: path.basename(f.file), weight: f.weight || 400 }])).values()];

/**
 * Whether the brand owns a thing: a face family (any case and spacing), a colour within ΔE 6 of a palette colour, or a
 * file under brand/. `face`, `hex` and `file` are each optional; the brand owns one it is asked of, and a call that asks
 * of none owns nothing.
 */
function owns({ face, hex, file } = {}, k = kit()) {
  if (typeof face === "string" && face.trim()) {
    const want = squash(face);
    if (FACE_KEYS.some((key) => plain(k.faces[key]) && squash(k.faces[key].family) === want)) return true;
  }
  if (typeof hex === "string" && HEX.test(hex.trim()) && k.palette.length) {
    const { deltaE } = require("./finish");
    const c = rgb(hex.trim());
    if (k.palette.some((p) => deltaE(rgb(p.hex), c) <= OWN_DE)) return true;
  }
  if (typeof file === "string" && file) {
    const base = dir();
    const p = path.resolve(file);
    if (p.startsWith(base + path.sep)) return true;
  }
  return false;
}

/**
 * An address as a frame shows it and a caption writes it: its host and path, no protocol, no trailing slash, and "www."
 * only when the address itself writes it ("https://coslynx.com/" is "coslynx.com"). A handle ("@name") or text that is
 * not an address stays as it is.
 */
function displayAddress(url) {
  const s = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(s)) return s;
  try {
    const u = new URL(s);
    return `${u.host}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return s.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  }
}

module.exports = { HEX, ROLES, FACE_KEYS, LOGO_KEYS, OWN_DE, kit, style, colourOf, accent, dir, fileOf, faces, staged, owns, displayAddress, squash };
