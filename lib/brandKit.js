/**
 * The brand kit: a brand's palette, faces, logo files and pictures, read from its own site into channel.json's `brand`
 * (its files in brand/ beside it, git-ignored) for every stage to read (lib/brand.js: kit, owns, accent; lib/channel.js
 * brandBlock). The kit replaces the channel's one accent colour: the accent is the palette's "accent" role.
 *
 *   read(url, opts)   captures the brand at `url`: one headless Chrome visit in both colour schemes and on a phone,
 *                     the site's own CSS read for its colour tokens and @font-face rules, the font and logo files fetched
 *                     (WOFF2 made into the TrueType inside it), the colours given roles by code (an agent may name them
 *                     again from the screenshots: lookOf, the onboard skill), and its motion language (its own films
 *                     measured, else how its UI moves). { kit, notes, shots }
 *   save(kit)         the kit into channel.json (the doctor's rules check it first): { problems }
 *   upload(file, kind) one brand file the owner sent added to the kit, routed by what it is (a motion export: its curves are the kit's motion)
 *   fromFigma(link)   a Figma file's logos, colour styles and faces through its REST API with your own FIGMA_TOKEN (lib/figma.js)
 *   roles(kit)        { accent, dark, light } as the film's look reads them
 *   filmRoles(kit)    the film's colour roles a HyperFrames page is set in (ground, page, deep, tints, accent, grade)
 *   engineRoles(kit)  the engine's palette roles (ink, bone, signal, ...) cast from the kit
 *   cast(kit, base)   every palette and type role a kit clip is drawn in (node run.js kit), never the kit's own preview cast
 *   tokens(kit, base, out) tokens.css and the face files for a HyperFrames page, the same colours and faces as the kit clips
 *   stage(kit, ws, base) the kit's faces (its files in `base`, the brand/ folder: brand.dir() by default), logos and pictures copied into an engine workspace's public/, its EXTRA_FONTS
 *   sheet(kit, file)  the brand sheet (palette chips, faces in a sample line, logos, the hero) as one PNG for the judges
 *   motionKit, mergeMotion, exportMotion, uiMotion, motionOf  the kit's motion language (3b below): films, an export, the CSS
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");
const brand = require("./brand");
const { logger } = require("./util/log");
const woff = require("./util/woff2");

const { HEX, ROLES } = brand;
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const rgbOf = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** #RRGGBB -> [h 0-360, s 0-1, l 0-1]. */
function hslOf(h) {
  const [r, g, b] = rgbOf(h.startsWith("#") ? h : `#${h}`).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hue * 60 + 360) % 360, s, l];
}

/** [h, s, l] -> #RRGGBB. */
function hexOf([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return hex([r, g, b].map((v) => (v + m) * 255));
}

/** How far a colour is from grey (HSL saturation weighted by how mid its lightness is), 0-1: 0.15 and more is a colour a brand means. */
const chroma = (h) => { const [, s, l] = hslOf(h); return s * (1 - Math.abs(2 * l - 1)); };
const light = (h) => hslOf(h)[2];
const deltaE = (a, b) => require("./finish").deltaE(rgbOf(a), rgbOf(b));
const hueGap = (a, b) => { const d = Math.abs(hslOf(a)[0] - hslOf(b)[0]); return Math.min(d, 360 - d); };
const mix = (a, b, t) => { const [p, q] = [rgbOf(a), rgbOf(b)]; return hex(p.map((v, i) => v + (q[i] - v) * t)); };

// ---- 1. what the kit gives the film ---------------------------------------------------------------------------------

/**
 * The kit's colours as the film's look reads them: { accent, dark, light } as #RRGGBB, or null with no accent
 * and no ground. `dark` is the darkest of the grounds and the ink, `light` the lightest ground (never past lightness 0.95:
 * a pure white would glow under the grade); a kit with no ground of that tone takes the accent's own hue, deep or pale.
 */
function roles(kit = brand.kit()) {
  const accent = brand.accent(kit);
  const grounds = kit.palette.filter((p) => ["ground", "ground-alt", "ink"].includes(p.role)).map((p) => p.hex.toUpperCase());
  if (!accent && !grounds.length) return null;
  const [h, s] = accent ? hslOf(accent) : [0, 0];
  const darkest = grounds.filter((g) => light(g) < 0.5).sort((a, b) => light(a) - light(b))[0];
  const lightest = kit.palette.filter((p) => ["ground", "ground-alt"].includes(p.role) && light(p.hex) >= 0.5).map((p) => p.hex.toUpperCase()).sort((a, b) => light(b) - light(a))[0];
  // (deep and pale in the accent's hue, its saturation held low: a near-black and a near-white with the brand in them)
  const soft = (c) => { const [ch, cs, cl] = hslOf(c); return hexOf([ch, cs, Math.min(cl, 0.95)]); };
  return { accent, dark: darkest || hexOf([h, Math.min(s, 0.35), 0.07]), light: lightest ? soft(lightest) : hexOf([h, Math.min(s, 0.25), 0.95]) };
}

/**
 * The engine's palette roles (src/look.ts PALETTE) cast from the kit, or null with no colour: ink the deepest ground, bone
 * the lightest, signal the accent (ember its tint, blood its shade, acid the kit's second accent or the accent again), the
 * raised surface and the greys between the two grounds (a muted or surface colour of the kit's own wins).
 */
function engineRoles(kit = brand.kit()) {
  const r = roles(kit);
  if (!r?.accent) return null;
  const at = (role) => brand.colourOf(role, kit);
  return {
    ink: r.dark, bone: r.light, signal: r.accent, ember: mix(r.accent, "#FFFFFF", 0.35), blood: mix(r.accent, "#000000", 0.3), acid: at("accent-alt") || r.accent,
    ink2: at("surface") && light(at("surface")) < 0.5 ? at("surface") : mix(r.dark, r.light, 0.06), graphite: at("muted") && light(at("muted")) < 0.7 ? at("muted") : mix(r.dark, r.light, 0.36), ash: mix(r.dark, r.light, 0.62),
  };
}

/**
 * A brand style's whole cast, every role of the engine's src/look.ts PALETTE and TYPE, so a kit drawn in it keeps none of its
 * preview cast: { palette (engineRoles), type: { key, claim, label, tag, ghost }, faces (brand.faces) }. key and tag take the
 * display face, claim and label the text face (each the other's when the style has one), ghost the second accent. A style
 * with no accent or no face with its file throws, naming what it lacks.
 */
function cast(kit, base = brand.dir()) {
  const palette = engineRoles(kit), faces = brand.faces(kit, base);
  const display = faces.find((f) => f.key === "display") || faces.find((f) => f.key === "text");
  const text = faces.find((f) => f.key === "text") || display;
  const lacks = [!palette && "an accent colour (a palette entry of role accent)", !display && "a face with its file (faces.display or faces.text, its file in the style's folder)"].filter(Boolean);
  if (lacks.length) throw new Error(`the brand style has no ${lacks.join(" and no ")}`);
  return { palette, type: { key: display.family, claim: text.family, label: text.family, tag: display.family, ghost: brand.colourOf("accent-alt", kit) || palette.ember }, faces };
}

/**
 * The film's colour roles (the look starter, lib/util/hf-kit), or null with no accent: the two tones a film cuts between,
 * `ink` the dark and `bone` the light (hfkit.css's grounds .ink and .paper, the same as engineRoles'); `ground` the home
 * tone (the brand's own ground's: a light site makes light films), `page` the other; `deep` the accent shaded near black (the
 * ground of staged scenes, always dark); `tint` three steps from the accent to near white (drawn fills, the marker);
 * `accent` the one stressed thing; `grade` the one filter on every real picture.
 */
function filmRoles(kit = brand.kit()) {
  const r = roles(kit);
  if (!r?.accent) return null;
  const own = brand.colourOf("ground", kit), [h, s] = hslOf(r.accent);
  const lightHome = !!own && light(own) >= 0.5;
  return {
    ink: r.dark, bone: r.light, ground: lightHome ? r.light : r.dark, page: lightHome ? r.dark : r.light,
    deep: hexOf([h, Math.min(s, 0.7), 0.14]), tint: [0.35, 0.55, 0.85].map((t) => mix(r.accent, "#FFFFFF", t)),
    accent: r.accent, grade: "contrast(1.05) saturate(.92)",
  };
}

/**
 * The brand style as a HyperFrames page reads it, into `out`: tokens.css (the film's colour roles, filmRoles, as --ink, --bone,
 * --ash, --ground, --page, --deep, --tint-1..3, --accent and --grade, over hfkit.css's own; the cast the kit clips are drawn in
 * as --cast-<role>; each face as --font-<key> and --type-<role>, with its @font-face) and the face files in fonts/ beside it.
 * Returns the files written.
 */
function tokens(kit, base, out) {
  const c = cast(kit, base), r = filmRoles(kit);
  fs.mkdirSync(path.join(out, "fonts"), { recursive: true });
  for (const f of c.faces) fs.copyFileSync(f.file, path.join(out, "fonts", path.basename(f.file)));
  const faces = brand.staged(kit, base).map((f) => `@font-face { font-family: "${f.family}"; src: url(fonts/${f.file}); font-weight: ${f.weight}; }`);
  const roleVars = { ink: r.ink, bone: r.bone, ash: mix(r.ink, r.bone, 0.62), ground: r.ground, page: r.page, deep: r.deep, "tint-1": r.tint[0], "tint-2": r.tint[1], "tint-3": r.tint[2], accent: r.accent, grade: r.grade };
  const colours = Object.entries(roleVars).map(([role, v]) => `  --${role}: ${v};`);
  const vars = [
    ...colours,
    ...Object.entries(c.palette).map(([role, hex]) => `  --cast-${role}: ${hex};`),
    ...c.faces.map((f) => `  --font-${f.key}: "${f.family}";`),
    ...["key", "claim", "label", "tag"].map((role) => `  --type-${role}: "${c.type[role]}";`),
    `  --cast-ghost: ${c.type.ghost};`,
  ];
  const css = path.join(out, "tokens.css");
  // (the source without its scheme: the render gate refuses any URL in a page's files, a comment's too)
  fs.writeFileSync(css, `/* The brand style${kit.source ? ` of ${String(kit.source).replace(/^[a-z]+:\/\//i, "")}` : ""}, as the kit clips are drawn in it (node run.js brand tokens). */\n${faces.join("\n")}\n:root {\n${vars.join("\n")}\n}\n`);
  return [css, ...c.faces.map((f) => path.join(out, "fonts", path.basename(f.file)))];
}

// ---- 2. the files the kit names -------------------------------------------------------------------------------------

/**
 * Copies the kit's faces (public/fonts/brand/), logos and pictures (public/media/brand/) into the engine workspace `ws`, and
 * returns what src/look.ts is cast with: { roles, fonts, type }. `kit` null: the engine's own look (the plates' cast).
 */
function stage(kit, ws, base = brand.dir()) {
  if (!kit) return { roles: null, fonts: [], type: null };
  const faces = brand.faces(kit, base);
  const named = brand.staged(kit, base);
  if (faces.length) {
    fs.mkdirSync(path.join(ws, "public/fonts/brand"), { recursive: true });
    for (const f of faces) fs.copyFileSync(f.file, path.join(ws, "public/fonts/brand", path.basename(f.file)));
    fs.writeFileSync(path.join(ws, "public/fonts/brand/faces.json"), JSON.stringify(named));
  }
  const pictures = [...Object.values(kit.logo), ...kit.shots, ...kit.files.map((f) => f.file)].map((rel) => brand.fileOf(rel, base)).filter((f) => f && fs.existsSync(f));
  if (pictures.length) fs.mkdirSync(path.join(ws, "public/media/brand"), { recursive: true });
  for (const f of new Set(pictures)) fs.copyFileSync(f, path.join(ws, "public/media/brand", path.basename(f)));
  const text = faces.find((f) => f.key === "text") || faces.find((f) => f.key === "display");
  // (EXTRA_FONTS' files are named from public/fonts/)
  return { roles: engineRoles(kit), fonts: named.map((f) => ({ family: f.family, file: `brand/${f.file}`, weight: f.weight })), type: text ? { claim: text.family, label: text.family } : null };
}

// ---- 3. the capture -------------------------------------------------------------------------------------------------

// CSS's own keywords are no face. The OS and generic faces the type library bans (its fonts.json is the one place they are
// named) are no brand's face either, unless the page ships a file for the name (the brand's own is then the brand's).
const KEYWORD = /^(serif|monospace|cursive|fantasy|ui-[\w-]+|-apple-system|blinkmacsystemfont|sans|emoji|math|fangsong|inherit|initial)$/i;
const LIBRARY_BANNED = require("../engine/fonts/fonts.json").banned.families.map((f) => f.toLowerCase().replace(/[\s_-]/g, ""));
const MAX_FONT_BYTES = 4 * 1024 * 1024;

/** The licence a font file states, as the kit records it: OFL, Apache, UFL, MIT, or "the brand's own" (it states none, or one we do not know). */
function licenceOf(text) {
  const t = String(text || "");
  if (/open\s*font\s*licen[sc]e|\bOFL\b/i.test(t)) return "OFL-1.1";
  if (/apache licen[sc]e/i.test(t)) return "Apache-2.0";
  if (/ubuntu font licen/i.test(t)) return "UFL-1.0";
  if (/permission is hereby granted|\bMIT licen[sc]e/i.test(t)) return "MIT";
  return "the brand's own";
}

/** The @font-face rules of a stylesheet's text: [{ family, weight, style, latin, src: [{ url, format }] }], urls made absolute against `base`. */
function fontFaces(css, base) {
  const out = [];
  for (const [, body] of String(css || "").matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const get = (p) => new RegExp(`(?:^|[;\\s])${p}\\s*:\\s*([^;]+)`, "i").exec(body)?.[1]?.trim() || "";
    const family = get("font-family").replace(/^["']|["']$/g, "").trim();
    if (!family) continue;
    const w = get("font-weight").toLowerCase();
    const nums = (w.match(/\d+/g) || []).map(Number);
    const weight = nums.length ? [nums[0], nums[nums.length - 1]] : w === "bold" ? [700, 700] : [400, 400];
    const range = get("unicode-range");
    const src = [...get("src").matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)(?:\s*format\(\s*["']?([\w-]+)["']?\s*\))?/gi)]
      .map((m) => { let url = ""; try { url = new URL(m[1], base).href; } catch { /* a bad address */ } return { url, format: (m[2] || /\.(woff2|woff|ttf|otf)(?:[?#]|$)/i.exec(m[1])?.[1] || "").toLowerCase() }; }).filter((s) => /^https?:/.test(s.url));
    if (src.length) out.push({ family, weight, style: /italic|oblique/i.test(get("font-style")) ? "italic" : "normal", latin: !range || /U\+0*(?:0{1,4}|20|41|61)\b|U\+0000-00FF|U\+0020/i.test(range), src });
  }
  return out;
}

/** The first family of a CSS font-family value that is a face (not a keyword, not a banned system face the page ships no file for: `declared` are the squashed names it does), or "". */
const firstFamily = (value, declared = []) => String(value || "").split(",").map((f) => f.trim().replace(/^["']|["']$/g, "")).find((f) => {
  const s = f.toLowerCase().replace(/[\s_-]/g, "");
  return f && !KEYWORD.test(f) && (declared.includes(s) || !LIBRARY_BANNED.some((b) => s.startsWith(b)));
}) || "";

/** The rule of `rules` for `family` that best serves `weight`: Latin, upright, a woff2 or TrueType source, the nearest weight (a range holding it is exact). */
function pickRule(rules, family, weight) {
  const mine = rules.filter((r) => r.family.toLowerCase() === family.toLowerCase() && r.style === "normal");
  const pool = mine.some((r) => r.latin) ? mine.filter((r) => r.latin) : mine;
  const far = (r) => (weight >= r.weight[0] && weight <= r.weight[1] ? 0 : Math.min(Math.abs(weight - r.weight[0]), Math.abs(weight - r.weight[1])));
  return pool.sort((a, b) => far(a) - far(b))[0] || null;
}
const FORMATS = ["woff2", "ttf", "otf", "woff", "truetype", "opentype"];
const bestSource = (rule) => [...rule.src].sort((a, b) => FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format) || 0).find((s) => s.format !== "svg" && s.format !== "eot") || null;

/** WOFF or WOFF2 bytes as TrueType/OpenType; sfnt bytes as they are; null for anything else. */
function sfntOf(buf) {
  if (woff.isWoff2(buf) || (buf.length > 44 && buf.toString("latin1", 0, 4) === "wOFF")) return woff.toSfnt(buf);
  const sig = buf.readUInt32BE(0);
  return sig === 0x00010000 || sig === 0x4f54544f || sig === 0x74727565 ? buf : null;
}

/** A name safe to keep a file under: lower-case letters, digits and dashes. */
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "font";
const WEIGHTS = { 100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black" };

/**
 * The brand's faces from what the page says it sets type in (`fonts`: the computed families and weights of h1, h2, body,
 * button and code) and its stylesheets' @font-face rules (`rules`): display, text and mono, each a file in `out`/fonts. A
 * family the page does not declare (a system face) is left out: the owner sends that file. `get` fetches one font's bytes.
 */
async function facesOf({ fonts, rules, out, get, referer }) {
  const declared = rules.map((r) => r.family.toLowerCase().replace(/[\s_-]/g, ""));
  const want = {
    display: { family: firstFamily(fonts?.h1?.family, declared) || firstFamily(fonts?.h2?.family, declared), weight: Number(fonts?.h1?.weight) || Number(fonts?.h2?.weight) || 700 },
    text: { family: firstFamily(fonts?.body?.family, declared) || firstFamily(fonts?.button?.family, declared), weight: 400 },
    mono: { family: firstFamily(fonts?.code?.family, declared), weight: 400 },
  };
  const made = {}, notes = [], cache = new Map();
  for (const [key, w] of Object.entries(want)) {
    if (!w.family) continue;
    const rule = pickRule(rules, w.family, w.weight);
    const src = rule && bestSource(rule);
    if (!src) { notes.push(`the ${key} face "${w.family}" is not one the page declares (a system face): send its file`); continue; }
    try {
      let entry = cache.get(src.url);
      if (!entry) {
        const raw = await get(src.url, referer);
        const sfnt = sfntOf(raw);
        if (!sfnt) throw new Error("not a font file");
        const info = require("./util/sfnt");
        const ext = sfnt.readUInt32BE(0) === 0x4f54544f ? "otf" : "ttf";
        const file = path.join(out, "fonts", `${slug(w.family)}-${crypto.createHash("sha1").update(src.url).digest("hex").slice(0, 6)}.${ext}`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, sfnt);
        const meta = info.fontInfo(file);
        entry = { file, name: meta.family, licence: licenceOf(meta.licence), variable: rule.weight[0] !== rule.weight[1] };
        cache.set(src.url, entry);
      }
      // (a family the page serves mangled, "__Inter_a1b2c3", is named by its file: the name the owner and the prompts use)
      const named = (/^__.*_[0-9a-f]{6,}$/i.test(w.family) || entry.name?.toLowerCase() === w.family.toLowerCase()) && entry.name ? entry.name : w.family;
      made[key] = { family: named, file: `brand/fonts/${path.basename(entry.file)}`, weight: entry.variable ? Math.round(Math.min(Math.max(w.weight, rule.weight[0]), rule.weight[1])) : Math.round(rule.weight[0]), licence: entry.licence };
    } catch (e) {
      notes.push(`the ${key} face "${w.family}" was not read (${String(e.message).slice(0, 100)}): send its file`);
    }
  }
  // (two faces of one family in two files, or two weights of one variable file, are two keys: "Brand Sans" and "Brand Sans Bold")
  for (const [a, b] of [["display", "text"], ["display", "mono"], ["text", "mono"]]) {
    if (made[a] && made[b] && made[a].family === made[b].family && (made[a].file !== made[b].file || made[a].weight !== made[b].weight)) {
      const heavier = made[a].weight >= made[b].weight ? made[a] : made[b];
      heavier.family = `${heavier.family} ${WEIGHTS[Math.round(heavier.weight / 100) * 100] || heavier.weight}`;
    }
  }
  return { faces: made, notes };
}

/**
 * The palette roles of a captured page by code: the accent is the brand's own declared colour, else its primary
 * button's or link's; the grounds are the body's in each colour scheme, the ink the body's text, the surface the header's
 * or a card token, the muted a grey token, the second accent another colour token in another hue. Each role once, the
 * accent first. `page`: { own, flipped } as lib/captureBrowser.js brandPage reads them. `hints`: the colours the logo's
 * own SVG fills carry (`marked`) and the hero screenshot's most common ones (`seen`): a page that ships a whole framework
 * palette as tokens (every Tailwind hue) says which colour is the brand's by its logo and by what it draws.
 */
function paletteFrom(page, hints = {}) {
  const own = page?.own || {}, flipped = page?.flipped || {};
  const vars = (own.vars || []).filter((v) => HEX.test(v.hex)).map((v) => ({ ...v, hex: v.hex.toUpperCase() }));
  const named = (re, list = vars) => list.filter((v) => re.test(v.name));
  const vivid = (h) => HEX.test(h) && chroma(h) >= 0.15;
  const accentOf = () => {
    const declared = named(/accent|brand|primary|highlight/i).filter((v) => vivid(v.hex)).sort((a, b) => chroma(b.hex) - chroma(a.hex))[0]?.hex;
    const button = (own.buttons || []).filter((b) => vivid(b.bg)).sort((a, b) => (b.hero ? 1 : 0) - (a.hero ? 1 : 0) || b.area - a.area)[0]?.bg;
    const link = (own.links || []).find(vivid);
    const marked = (hints.marked || []).find(vivid);
    const seen = (hints.seen || []).filter(vivid);
    const nearSeen = vars.filter((v) => vivid(v.hex)).map((v) => [v.hex, Math.min(...seen.map((s) => deltaE(v.hex, s)))]).filter(([, d]) => d <= 40).sort((a, b) => a[1] - b[1])[0]?.[0];
    const any = vars.filter((v) => vivid(v.hex)).sort((a, b) => chroma(b.hex) - chroma(a.hex))[0]?.hex;
    return declared || marked || button || link || nearSeen || seen[0] || (any && chroma(any) >= 0.2 ? any : "");
  };
  const out = [];
  const add = (h, role, apart = 4) => {
    const c = String(h || "").toUpperCase();
    if (!HEX.test(c) || out.some((p) => p.role === role) || out.some((p) => deltaE(p.hex, c) < apart)) return;
    out.push({ hex: c, role });
  };
  const body = own.computed?.body || {};
  add(accentOf(), "accent");
  add(body.bg, "ground");
  if (body.bg && flipped.computed?.body?.bg) add(flipped.computed.body.bg, "ground-alt", 10);
  if (body.color && body.bg && deltaE(body.color.toUpperCase(), body.bg.toUpperCase()) >= 30) add(body.color, "ink");
  const ground = brand.colourOf("ground", { palette: out });
  add(own.computed?.header?.bg, "surface");
  if (!out.some((p) => p.role === "surface")) add(named(/surface|card|panel|elevat|raised/i).map((v) => v.hex).find((h) => ground && deltaE(h, ground) >= 4), "surface");
  add(named(/muted|secondary|subtle|gr[ae]y|neutral|dim/i).map((v) => v.hex).find((h) => !vivid(h)), "muted");
  const accent = brand.colourOf("accent", { palette: out });
  add(named(/accent|brand|secondary|tertiary|highlight|second/i).map((v) => v.hex).find((h) => accent && vivid(h) && hueGap(h, accent) >= 30), "accent-alt");
  return out;
}

/** The logo files of a captured page: { full, mark } as { file, ext } written under `out`, from its inline SVGs, images and icons. `get` fetches one picture's bytes. */
async function logosOf({ logos = [], icons = [], out, get, referer }) {
  const made = {};
  const write = (name, ext, data) => { const file = path.join(out, `${name}.${ext}`); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(file, data); return `brand/${name}.${ext}`; };
  const rank = (l) => (l.named ? 4 : 0) + (l.inHeader ? 2 : 0) + (l.home ? 2 : 0) + (l.kind === "svg" ? 1 : 0);
  for (const l of [...logos].sort((a, b) => rank(b) - rank(a))) {
    if (made.full) break;
    try {
      if (l.kind === "svg") made.full = write("logo-full", "svg", cleanSvg(l.svg));
      else {
        const raw = await get(l.url, referer);
        const ext = /^<(?:\?xml|svg)/i.test(raw.subarray(0, 200).toString("utf8").trimStart()) ? "svg" : imageExt(raw);
        if (ext) made.full = write("logo-full", ext, ext === "svg" ? cleanSvg(raw.toString("utf8")) : raw);
      }
      if (made.full) made.tone = l.dark === true ? "onLight" : l.dark === false ? "onDark" : "";
    } catch { /* the next candidate */ }
  }
  for (const i of [...icons].sort((a, b) => (b.svg ? 1 : 0) - (a.svg ? 1 : 0) || (b.size || 0) - (a.size || 0))) {
    try {
      const raw = await get(i.url, referer);
      const ext = /^<(?:\?xml|svg)/i.test(raw.subarray(0, 200).toString("utf8").trimStart()) ? "svg" : imageExt(raw);
      if (!ext) continue;
      made.mark = write("logo-mark", ext, ext === "svg" ? cleanSvg(raw.toString("utf8")) : raw);
      break;
    } catch { /* the next icon */ }
  }
  return made;
}

/**
 * The page's own small SVG icons (captureBrowser.js uiIcons) written as brand/icons.json, and the kit file that names it ({ kind: "icons",
 * file, note }); null when the page drew fewer than 3 worth keeping. Each icon is path data on its own grid with its stroke, caps and
 * joins, so the engine draws the brand's UI in the brand's own glyphs (graphics/icons.ts). The page is not trusted: only path data, numbers
 * and the three caps and joins are kept.
 */
function iconsOf({ icons = [], skipped = [], out, notes = null }) {
  for (const s of Array.isArray(skipped) ? skipped.slice(0, 8) : []) {
    const line = `the page's ${s.name ? `'${s.name}' ` : ""}icon was left out (${s.why || "too complex"}): send it as a file to use the brand's own glyph`;
    if (notes) notes.push(line);
  }
  const have = new Map();
  for (const i of Array.isArray(icons) ? icons : []) {
    const paths = (Array.isArray(i?.paths) ? i.paths : []).filter((p) => typeof p === "string" && p.length < 4000 && /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,eE+-]+$/.test(p)).slice(0, 8);
    const vb = Array.isArray(i?.viewBox) && i.viewBox.length === 4 && i.viewBox.every((n) => Number.isFinite(n)) && i.viewBox[2] > 0 && i.viewBox[3] > 0 ? i.viewBox.map((n) => Math.round(n * 100) / 100) : null;
    if (!paths.length || !vb) continue;
    const base = String(i.name || "").trim() ? slug(i.name) : "icon";
    let name = base;
    for (let n = 2; have.has(name); n++) name = `${base}-${n}`;
    have.set(name, {
      name, viewBox: vb, paths,
      stroke: Number.isFinite(i.stroke) && i.stroke > 0 && i.stroke < vb[2] ? Math.round(i.stroke * 100) / 100 : null, fill: i.fill === true,
      ...(["butt", "round", "square"].includes(i.cap) ? { cap: i.cap } : {}), ...(["miter", "round", "bevel"].includes(i.join) ? { join: i.join } : {}),
    });
  }
  if (have.size < 3) return null;
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "icons.json"), JSON.stringify({ icons: [...have.values()] }));
  return { kind: "icons", file: "brand/icons.json", note: `its ${have.size} own icons as path data (${[...have.keys()].slice(0, 12).join(", ")}): icon(c, '<name>') in the engine draws the brand's glyph; one it lacks falls to the film's icon set` };
}

/** The extension of an image's bytes the engine loads (png, jpg), "" for anything else (a WebP is converted by the caller). */
const imageExt = (b) => (b[0] === 0x89 && b[1] === 0x50 ? "png" : b[0] === 0xff && b[1] === 0xd8 ? "jpg" : "");

/** An SVG as text with nothing that runs or reaches off the file: scripts, event handlers and external references go. */
function cleanSvg(text) {
  const s = String(text).replace(/<script[\s\S]*?<\/script\s*>/gi, "").replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, "").replace(/(xlink:)?href\s*=\s*("|')(?!#|data:image\/(?:png|jpe?g|svg))[^"']*\2/gi, "");
  if (!/<svg[\s>]/i.test(s)) throw new Error("not an svg");
  return s;
}

/** The dominant colours of a screenshot, beyond the page's own tokens: up to `n` of the most common (4 bits a channel), as #RRGGBB, grey and near-ground ones last. */
async function seenIn(file, n = 6) {
  try {
    const sharp = require("sharp");
    const { data } = await sharp(file).resize(64, 40, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const bins = new Map();
    for (let i = 0; i < data.length; i += 3) {
      const k = (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4);
      const b = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      b.n++; b.r += data[i]; b.g += data[i + 1]; b.b += data[i + 2];
      bins.set(k, b);
    }
    return [...bins.values()].sort((a, b) => b.n - a.n).slice(0, n * 2).map((b) => hex([b.r / b.n, b.g / b.n, b.b / b.n])).slice(0, n);
  } catch {
    return [];
  }
}

/**
 * Colour roles an agent named for a kit (`reply.palette`, the onboard skill), checked at the trust boundary: colours of
 * `held` (or within ΔE 6 of one), a role of at most 40 characters, each colour and each of the kit's roles once, at most
 * 10, an accent among them or none. `base`, the roles by code, stand when the reply names none that holds (or no accent
 * where the code found one).
 */
function lookOf(reply, held, base) {
  const known = held.map((h) => h.hex.toUpperCase());
  const out = [];
  for (const p of Array.isArray(reply?.palette) ? reply.palette : []) {
    let h = String(p?.hex || "").trim().toUpperCase();
    const role = String(p?.role || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40);
    if (!HEX.test(h) || !role || out.length >= 10) continue;
    const near = known.find((k) => k === h) || known.find((k) => deltaE(k, h) <= brand.OWN_DE);
    if (!near) continue;
    h = near;
    if (out.some((q) => q.hex === h || (ROLES.includes(role) && q.role === role))) continue;
    out.push({ hex: h, role });
  }
  // (a one-colour kit takes its one role; a reply with no `accent` while the code found one keeps the code's roles: the renderer reads no other name for it)
  const noAccent = !out.some((q) => q.role === "accent") && base.some((q) => q.role === "accent");
  return out.length && out.length >= Math.min(2, held.length) && !noAccent ? out : base;
}

/**
 * Captures the brand at `url`. Writes its files under `dir` (brand/ by default): fonts/, logo-full, logo-mark,
 * hero-desktop.jpg, hero-mobile.jpg. Returns { kit, notes }: `kit` the channel.brand it makes (never throws for a page that
 * gives little: an empty part says why in `notes`), or throws PAGE_REFUSED for an error page or a bot wall. `product`
 * adds nothing: the running app's own screens are the material scout's (lib/appCapture.js).
 * `browser`, `get` (a file's bytes) and `text` (a stylesheet's text) are what a test replaces.
 */
async function read(url, { dir = brand.dir(), browser = null, get = null, text = null, films = [], have = undefined, measure = null } = {}) {
  const captureBrowser = require("./captureBrowser");
  const out = dir;
  fs.mkdirSync(path.join(out, "fonts"), { recursive: true });
  const shots = path.join(out, "shots");
  fs.mkdirSync(shots, { recursive: true });
  const page = await (browser || captureBrowser.brandPage)(url, shots);
  const dl = require("./mediaDownload");
  const util = require("./util/pageFetch");
  get ||= async (u, referer) => {
    const tmp = path.join(out, `.dl-${crypto.randomBytes(4).toString("hex")}`);
    try { await dl.downloadFile(u, tmp, { maxBytes: MAX_FONT_BYTES, timeoutMs: 30000, what: "a brand file", referer }); return fs.readFileSync(tmp); } finally { fs.rmSync(tmp, { force: true }); }
  };
  text ||= async (u) => (await util.getRaw(u, { accept: "text/css,*/*", maxBytes: 1_500_000 }))?.text || "";
  const notes = [];
  const base = page.url || url;
  // the CSS: every stylesheet the page links (and an @import of each, once), and its inline <style>
  const sheets = [...new Set(page.own?.sheets || [])].slice(0, 12);
  const css = [{ text: page.own?.css || "", base }];
  for (const s of sheets) {
    const t = await text(s).catch(() => "");
    css.push({ text: t, base: s });
    for (const [, imp] of t.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi)) {
      try { css.push({ text: await text(new URL(imp, s).href).catch(() => ""), base: new URL(imp, s).href }); } catch { /* a bad import */ }
    }
  }
  const rules = css.flatMap((c) => fontFaces(c.text, c.base));
  const { faces, notes: faceNotes } = await facesOf({ fonts: page.own?.fonts, rules, out, get, referer: base });
  notes.push(...faceNotes);
  const logo = {};
  const made = await logosOf({ logos: page.own?.logos, icons: page.own?.icons, out, get, referer: base });
  if (made.full) { logo.full = made.full; if (made.tone) logo[made.tone] = made.full; } else notes.push("no logo was found on the page: send its file");
  if (made.mark) logo.mark = made.mark;
  // (the colours the logos' own fills carry, and the hero's most common ones, say which vivid colour is the brand's)
  const marked = [made.full, made.mark].filter(Boolean).flatMap((rel) => /\.svg$/.test(rel) ? [...fs.readFileSync(brand.fileOf(rel, out), "utf8").matchAll(/(?:fill|stroke)\s*[=:]\s*["']?(#[0-9a-f]{6})\b/gi)].map((m) => m[1].toUpperCase()) : []);
  const heroNow = page.shots?.desktop && fs.existsSync(page.shots.desktop) ? page.shots.desktop : null;
  const seen = heroNow ? await seenIn(heroNow) : [];
  const palette = paletteFrom(page, { marked, seen });
  if (!brand.colourOf("accent", { palette })) notes.push("no brand colour was found on the page: pick the accent");
  const shotFiles = [];
  for (const [name, from] of [["hero-desktop.jpg", page.shots?.desktop], ["hero-mobile.jpg", page.shots?.mobile]]) {
    if (from && fs.existsSync(from)) { fs.copyFileSync(from, path.join(out, name)); shotFiles.push(`brand/${name}`); }
  }
  require("./cleanup").removeTree(shots);
  // (its motion language: its own films measured, else its UI's CSS; a more trusted one the kit already holds stays)
  const motion = mergeMotion(brand.kit().motion, await motionOf({ page, links: films, dir: out, notes, have, measure }));
  const iconFile = iconsOf({ icons: page.own?.uiIcons, skipped: page.own?.uiIconsSkipped, out, notes });
  const kit = { source: base, palette, faces, logo, shots: shotFiles, files: iconFile ? [iconFile] : [], ...(motion ? { motion } : {}) };
  return { kit, notes };
}

// ---- 3b. the motion language --------------------------------------------------------------------------------

// Where the brand's curves come from, in the order of trust: its own published films, measured like any reference (lib/motionPrint.js
// brandFilms); a motion export its owner sends (Figma Motion's curves and durations as CSS or JSON); and its site's CSS, which
// is how its UI moves (a hover, a panel slide) and so drives recreated UI moves only, never the film's camera or its cuts: site
// eases are 150-300 ms micro-interactions, and a film that moved on them would move like a button.
const MOTION_RANK = { films: 3, export: 2, css: 1 };
const MOTION_ROLES = ["enter", "exit", "move", "pop"];
const MAX_FILMS = 2;
const FILM_BYTES = 120 * 1024 * 1024;
const CSS_EASE = { ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] };

/** A CSS timing function as [x1, y1, x2, y2] (the keywords' own, a cubic-bezier()), or null for linear, steps(), linear(...) and the rest. */
function cssBezier(v) {
  const s = String(v ?? "").trim().toLowerCase();
  if (CSS_EASE[s]) return CSS_EASE[s];
  const m = /^cubic-bezier\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(s);
  const b = m && m.slice(1).map(Number);
  return b && b.every(Number.isFinite) && b[0] >= 0 && b[0] <= 1 && b[2] >= 0 && b[2] <= 1 ? b.map((x) => Math.round(x * 1000) / 1000) : null;
}

/** How the page's UI moves (captureBrowser brandInPage motion.ui: [{ ease, ms, n }]): { eases: [bezier, up to 4, most used first], ms: [up to 4, most used first] }, or null with none. */
function uiMotion(rows) {
  const eases = new Map(), ms = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const b = cssBezier(r?.ease);
    if (!b || !(r.ms > 0)) continue;
    eases.set(b.join(","), (eases.get(b.join(",")) || 0) + r.n);
    ms.set(r.ms, (ms.get(r.ms) || 0) + r.n);
  }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k);
  return eases.size ? { eases: top(eases).map((k) => k.split(",").map(Number)), ms: top(ms) } : null;
}

// A token's name says its role: a pop, an entrance, an exit or a move between rests; "ease-out" alone says none (it is an
// entrance in one system and an exit in another), so it is left out.
const ROLE_OF_NAME = [["pop", /pop|bounce|spring|overshoot|emphasi|back/], ["enter", /enter|entrance|appear|reveal|show|decelerat/], ["exit", /exit|leave|dismiss|hide|close|accelerat/], ["move", /move|standard|transition|travel|slide|camera|default/]];
const roleOfName = (name) => ROLE_OF_NAME.find(([, re]) => re.test(String(name).toLowerCase()))?.[0] || "";

/**
 * Figma Motion's Dev Mode JSON ({ nodes: [{ fields: [{ field: "opacity@-1:-1", keyframes: [{ timeMs, value, easingToNext:
 * { bezierValues: { p1x, p1y, p2x, p2y } } | { hold: true } }] }] }] }): it names no role, so each eased segment takes the one the
 * film measure gives a move of its curve (lib/motionPrint.js roleOf), a fade or a shrink that settles being an exit. A role's curve
 * is its most used, its time the median of its segments. A spring segment (no bezier) says no curve and is left out.
 */
function figmaMotion(json) {
  const by = {}, secs = {};
  for (const n of json.nodes) for (const f of Array.isArray(n?.fields) ? n.fields : []) {
    const kf = Array.isArray(f?.keyframes) ? f.keyframes : [];
    for (let i = 0; i + 1 < kf.length; i++) {
      const v = kf[i].easingToNext?.bezierValues, b = v && cssBezier(`cubic-bezier(${v.p1x}, ${v.p1y}, ${v.p2x}, ${v.p2y})`);
      if (!b) continue;
      const mp = require("./motionPrint"), ease = mp.nearestEase(b);
      let role = mp.roleOf({ part: "element", ease, overshoot: b[1] > 1 || b[3] > 1 || b[1] < 0 || b[3] < 0 ? 9 : 0 });
      if (role === "enter" && /^(?:opacity|motionScale)/.test(f.field) && kf[i + 1].value < kf[i].value) role = "exit";
      if (!role) continue;
      const s = (kf[i + 1].timeMs - kf[i].timeMs) / 1000;
      ((by[role] ||= new Map()).set(b.join(","), (by[role].get(b.join(",")) || 0) + 1));
      if (s > 0 && role !== "pop") (secs[role] ||= []).push(s);
    }
  }
  const curves = Object.fromEntries(MOTION_ROLES.filter((r) => by[r]).map((r) => {
    const bezier = [...by[r]].sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number);
    return [r, { ease: require("./motionPrint").nearestEase(bezier), bezier }];
  }));
  const durations = Object.fromEntries(Object.entries(secs).map(([r, a]) => [r, Math.round(a.sort((x, y) => x - y)[a.length >> 1] * 100) / 100]));
  return Object.keys(curves).length ? { source: "export", curves, ...(Object.keys(durations).length ? { durations, pace: paceOf(durations) } : {}) } : null;
}

/** The pace a set of role durations make: their mean over the house's 0.35 s, kept within 0.6-1.5. */
const paceOf = (durs) => Math.min(1.5, Math.max(0.6, Math.round((Object.values(durs).reduce((a, b) => a + b, 0) / Object.keys(durs).length / 0.35) * 100) / 100));

/**
 * The motion a motion export holds (the owner sends Figma Motion's Dev Mode JSON, or a design system's tokens, as CSS or JSON):
 * as { source: "export", curves, durations?, pace? }, or null with none. Figma Motion's JSON is read by its keyframes (figmaMotion);
 * anything else by names and values: each name that says a role (enter, exit, move, pop) and holds a cubic-bezier, so a CSS
 * file ("--ease-enter: cubic-bezier(...)"), a token JSON and a JSON of { enter: { bezier: [...] } } all read; a role named twice
 * keeps its first.
 */
function exportMotion(text) {
  const curves = {}, seconds = {};
  const take = (name, value) => {
    const role = roleOfName(name);
    if (!role) return;
    const b = Array.isArray(value) ? (value.length === 4 && value.every((x) => typeof x === "number") ? cssBezier(`cubic-bezier(${value.join(",")})`) : null) : cssBezier(typeof value === "string" ? value.trim() : "");
    if (b && !curves[role]) curves[role] = { ease: require("./motionPrint").nearestEase(b), bezier: b };
    const t = typeof value === "string" ? /^\s*([\d.]+)\s*(ms|s)\s*$/.exec(value) : null;
    if (t && !seconds[role] && role !== "pop") seconds[role] = Number(t[1]) / (t[2] === "ms" ? 1000 : 1);
  };
  let json = null;
  try { json = JSON.parse(text); } catch { /* CSS or text */ }
  if (Array.isArray(json?.nodes) && json.nodes.some((n) => Array.isArray(n?.fields))) return figmaMotion(json);
  if (json && typeof json === "object") {
    const four = (v) => Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number");
    // (a token's own `name` and a generic key's value (easing, duration...) belong to the role its parent names)
    const walk = (node, name, depth) => {
      if (depth > 8 || node === null || typeof node !== "object") return;
      if (Array.isArray(node)) { if (four(node)) take(name, node); else node.forEach((v) => walk(v, name, depth + 1)); return; }
      const own = typeof node.name === "string" ? node.name : name;
      for (const [k, v] of Object.entries(node)) {
        if (k === "name") continue;
        const at = /^(?:bezier|easing|curve|cubicBezier|value|\$value|values|duration|controlPoints)$/i.test(k) ? own : k;
        if (typeof v === "string" || four(v)) take(at, v); else walk(v, at, depth + 1);
      }
    };
    walk(json, "", 0);
  } else {
    for (const m of String(text).matchAll(/(--?[\w-]+|"[\w .-]+")\s*[:=]\s*"?\s*(cubic-bezier\([^)]*\)|[\d.]+\s*m?s\b)/gi)) take(m[1], m[2]);
  }
  if (!Object.keys(curves).length) return null;
  const out = { source: "export", curves };
  const durs = Object.fromEntries(Object.entries(seconds).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  if (Object.keys(durs).length) {
    out.durations = durs;
    out.pace = paceOf(durs);
  }
  return out;
}

/** What the film measure and the CSS read make the kit's motion: films first, else nothing but the UI (`ui`). null with neither. */
function motionKit({ films = null, ui = null }) {
  const round = (x) => Math.round(x * 100) / 100;
  if (!films?.language) return ui ? { source: "css", ui } : null;
  const { curves, moves, ...rest } = films.language;
  const mix = require("./filmMeasure").mixOf(films.moves || []);
  return {
    source: "films", ...rest,
    curves: Object.fromEntries(Object.entries(curves).map(([k, c]) => [k, { ease: c.ease, bezier: c.bezier }])),
    moves,
    mix: { n: mix.n, top: round(mix.top), family: round(mix.family), fade: round(mix.fade), up: round(mix.up), dir: round(mix.dir), stops: round(mix.stops) },
    ...(ui ? { ui } : {}),
  };
}

/** Two motions of a kit as one: the curves of the more trusted source (films, an export, the CSS), the UI of the fresher. */
function mergeMotion(held, fresh) {
  const a = fresh && Object.keys(fresh).length ? fresh : null, b = held && Object.keys(held).length ? held : null;
  if (!a || !b) return a || b || null;
  const [hi] = (MOTION_RANK[a.source] || 0) >= (MOTION_RANK[b.source] || 0) ? [a, b] : [b, a];
  const ui = a.ui || b.ui;
  return { ...hi, ...(ui ? { ui } : {}) };
}

/** A brand film as a file in `dir`: a file the owner gave as it is, a direct MP4 link downloaded, any other link through yt-dlp (examples.download). Throws the plain reason. */
async function haveFilm(src, dir, i) {
  if (!/^https?:\/\//i.test(src)) {
    const { files, skipped } = require("./inputs").filesOf([src]);
    if (!files.length || files[0].kind !== "video") throw new Error(skipped[0] || "not a video (MP4, MOV, WebM, MKV)");
    return src;
  }
  if (/\.(?:mp4|mov|m4v)(?:[?#]|$)/i.test(src)) {
    const file = path.join(dir, `film-${i}.mp4`);
    await require("./mediaDownload").downloadVideo(src, file, { maxBytes: FILM_BYTES });
    return file;
  }
  const sub = path.join(dir, `film-${i}`);
  fs.mkdirSync(sub, { recursive: true });
  return require("./examples").download(src, sub);
}

/**
 * The kit's motion from a brand page's read: its films (`links` the owner gave first, then the page's own, at most
 * MAX_FILMS) fetched and measured (lib/motionPrint.js brandFilms), and how its UI moves from the page's CSS. A film that cannot
 * be had or measured is said in `notes`, never a stop. `have` (a film as a file) and `measure` (the films measured) are what a
 * test replaces.
 */
async function motionOf({ page, links = [], dir, notes, have = haveFilm, measure = null }) {
  const own = page.own?.motion || {};
  const all = [...new Set([...links, ...(own.films || [])])];
  const want = all.slice(0, MAX_FILMS);
  if (all.length > want.length) notes.push(`its motion is read from ${want.length} of its ${all.length} films (${want.join(", ")}): the rest are left out`);
  let films = null;
  if (want.length) {
    const tmp = path.join(dir, `.motion-${crypto.randomBytes(4).toString("hex")}`);
    fs.mkdirSync(tmp, { recursive: true });
    try {
      const files = [];
      for (const [i, src] of want.entries()) {
        try { files.push(await have(src, tmp, i)); } catch (e) { notes.push(`its film ${src} could not be had (${String(e.message).slice(0, 120)}): send the file, or its motion is read from its page's CSS`); }
      }
      if (files.length) {
        const r = (measure || require("./motionPrint").brandFilms)(files);
        if (r.language) films = r; else notes.push(`its films' motion was not read: ${r.why}`);
      }
    } finally {
      require("./cleanup").removeTree(tmp);
    }
  } else notes.push("no film of the brand's own was found on its page: send a link or a file, or its motion is the house's");
  return motionKit({ films, ui: uiMotion(own.ui) });
}

// ---- 4. saving it ---------------------------------------------------------------------------------------------------

/** The channel.json parts: `kit` as the channel's brand, laid on the channel as it is now, checked by the doctor's rules: { problems } (empty when saved). */
function save(kit) {
  const channelFile = require("./channelFile");
  const motion = kit.motion ?? brand.kit().motion;
  const next = { ...kit, files: kit.files ?? brand.kit().files, ...(Object.keys(motion || {}).length ? { motion } : {}) };
  // (a channel with no series format gets the kit's proposal, the owner's to edit before the first film)
  const sf = require("./seriesFormat");
  const format = sf.has() ? {} : { format: sf.propose(brand.kit(next)) || {} };
  return channelFile.save(config, { channel: { ...structuredClone(config.channel), brand: next, ...format }, topics: {} }, require("./doctor").configProblems);
}

// The words of a guide kept for the film agent (a 60-page guide is a few tens of KB), and the words that name a colour's role in it.
const GUIDE_CHARS = 60000;
const GUIDE_ROLES = [
  [/\bsecondary\b|\baccent[\s-]*(?:2|two|alt\w*)\b/i, "accent-alt"],
  [/\bprimary\b|\baccent\b|\bbrand colou?r\b/i, "accent"],
  [/\bbackground\b|\bground\b|\bcanvas\b|\bpaper\b/i, "ground"],
  [/\bsurface\b|\bcard\b|\bpanel\b/i, "surface"],
  [/\btext\b|\bink\b|\bforeground\b|\bbody\b/i, "ink"],
  [/\bmuted\b|\bneutral\b|\bgr[ae]y\b|\bsubtle\b/i, "muted"],
];

/**
 * The colours a guide's words give by role: a #RRGGBB (or #RGB) with a role word beside it, on its line before the next
 * hex, else on the line before or after ("Primary #FF5A1F"). Each role once, the first; a colour with no role word is left
 * in the guide's text for the film agent. [{ hex, role }]
 */
function guideColours(text) {
  const lines = String(text).split("\n"), out = [];
  const roleOf = (s) => (s ? GUIDE_ROLES.find(([re]) => re.test(s))?.[1] : undefined);
  lines.forEach((line, i) => {
    const found = [...line.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)];
    found.forEach((m, k) => {
      const hex = `#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1]}`.toUpperCase();
      const before = line.slice(k ? found[k - 1].index + found[k - 1][0].length : 0, m.index), after = line.slice(m.index + m[0].length, found[k + 1]?.index);
      const role = roleOf(before) || roleOf(after) || roleOf(lines[i - 1]) || roleOf(lines[i + 1]);
      if (role && !out.some((o) => o.role === role)) out.push({ hex, role });
    });
  });
  return out;
}

/**
 * One brand file the owner sent: kept under `dir` (brand/) and added to `kit` by what its first bytes say it is,
 * never by its name. A font (TrueType, OpenType, WOFF, WOFF2) becomes a face, an SVG (cleaned) or PNG/JPEG a logo when
 * `key` names a logo slot (full, mark, onDark, onLight) and else a brand picture, a WebP, HEIC or TIFF is made a PNG
 * first, a PDF a guide (kept, with its words read into a text file beside it and the colours it names by role added to the
 * palette's free roles), a Lottie, Rive, GLB, FBX or USDZ file a model or animation the film agent is handed as it is (a STEP, IGES or FreeCAD
 * file made a GLB first by FreeCAD when the machine has it: `freecad` its program, tests only), and a
 * video its motif clip (a clip with an alpha channel is marked: its alpha is kept where it plays). `key` also
 * names a face slot (display, text, mono); a font with none takes the first free one.
 * { kit, note } (`kit` a copy, not saved: the Channel page saves it), or throws the plain reason the file is refused.
 */
function upload(file, { key = "", name = "", kit = brand.kit(), dir = brand.dir(), freecad } = {}) {
  const buf = fs.readFileSync(file);
  const label = path.basename(String(name || file));
  const stem = slug(path.basename(label, path.extname(label)));
  const ext = path.extname(label).toLowerCase();
  const next = { ...kit, faces: { ...kit.faces }, logo: { ...kit.logo }, shots: [...kit.shots], files: [...kit.files] };
  const put = (rel, data) => { const f = brand.fileOf(rel, dir); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return rel; };
  const keep = (kind, rel, note) => { next.files = [...next.files.filter((f) => f.file !== rel), { kind, file: rel, note }]; };
  const head = buf.subarray(0, 64).toString("latin1");
  // (a USDZ, Apple's product format, is a zip the engine's loadModel reads as it is; a CAD file is made a GLB by FreeCAD
  // when this machine has it, else the owner is asked for a GLB)
  if (ext === ".usdz" && head.startsWith("PK\x03\x04")) { keep("model", put(`brand/${stem}.usdz`, buf), "a 3D model of the brand (USDZ)"); return { kit: next, note: "a 3D model (USDZ), handed to the film agent" }; }
  const cad = require("./util/cad");
  if (cad.CAD_FILE.test(label)) {
    const rel = `brand/${stem}.glb`;
    const src = path.join(dir, `.cad-${crypto.randomBytes(4).toString("hex")}${ext}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(src, buf);
    try { cad.cadToGlb(src, brand.fileOf(rel, dir), freecad === undefined ? {} : { bin: freecad }); } finally { fs.rmSync(src, { force: true }); }
    keep("model", rel, "a 3D model of the brand, made from its CAD file by FreeCAD");
    return { kit: next, note: `a 3D model (GLB, from the CAD file ${label}), handed to the film agent` };
  }
  // (the sonic logo: any sound ffmpeg reads, kept as one 48 kHz stereo wav the mix lays under the close's logo)
  if (key === "sonic") {
    const rel = "brand/sonic.wav";
    const out = brand.fileOf(rel, dir);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const media = require("./util/media");
    try { media.ffmpeg(["-y", "-i", file, "-vn", "-t", "8", "-ar", "48000", "-ac", "2", out]); } catch (e) { throw new Error(`this is not a sound the factory can read (${String(e.message).slice(0, 100)}): send a WAV, MP3, M4A or OGG`); }
    const { seconds } = media.probe(out);
    return { kit: { ...next, sonic: rel }, note: `the sonic logo (${seconds.toFixed(1)} s${seconds >= 7.9 ? ", cut to its first 8 s" : ""})` };
  }
  const sfnt = buf.length > 12 ? sfntOf(buf) : null;
  if (sfnt) {
    const tmp = path.join(dir, "fonts", `.new-${crypto.randomBytes(4).toString("hex")}.${sfnt.readUInt32BE(0) === 0x4f54544f ? "otf" : "ttf"}`);
    fs.mkdirSync(path.dirname(tmp), { recursive: true });
    fs.writeFileSync(tmp, sfnt);
    try {
      const meta = require("./util/sfnt").fontInfo(tmp);
      const slot = brand.FACE_KEYS.includes(key) ? key : brand.FACE_KEYS.find((k) => !next.faces[k]);
      if (!slot) throw new Error("the brand has its three faces already: send this one from the row of the face it replaces");
      const weight = Math.min(900, Math.max(100, Math.round(meta.weight / 100) * 100)) || 400;
      const rel = `brand/fonts/${slug(meta.family)}-${weight}${path.extname(tmp)}`;
      fs.renameSync(tmp, brand.fileOf(rel, dir));
      next.faces[slot] = { family: meta.family, file: rel, weight, licence: licenceOf(meta.licence) };
      return { kit: next, note: `${meta.family} is the ${slot} face` };
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  const text = head.trimStart();
  if (/^<(?:\?xml|svg)/i.test(text) || /<svg[\s>]/i.test(buf.subarray(0, 400).toString("utf8"))) {
    const slot = brand.LOGO_KEYS.includes(key) ? key : "full";
    next.logo[slot] = put(`brand/logo-${slot}.svg`, cleanSvg(buf.toString("utf8")));
    return { kit: next, note: `the ${slot} logo (an SVG, scripts and outside links taken out)` };
  }
  let picture = imageExt(buf) ? { data: buf, ext: imageExt(buf) } : null;
  // (WebP, HEIC and TIFF: the engine loads PNG and JPEG, so one frame of it is made a PNG)
  if (!picture && (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP" || /^(heic|heix|mif1|hevc)/.test(head.slice(8, 12)) && head.slice(4, 8) === "ftyp" || /^(II\*\0|MM\0\*)/.test(head))) {
    const tmp = path.join(dir, `.conv-${crypto.randomBytes(4).toString("hex")}.png`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      require("./util/media").ffmpeg(["-y", "-i", file, "-frames:v", "1", tmp]);
      picture = { data: fs.readFileSync(tmp), ext: "png" };
    } catch (e) {
      throw new Error(`this picture could not be made a PNG (${String(e.message).slice(0, 100)}): send a PNG or JPEG`);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  if (picture) {
    if (brand.LOGO_KEYS.includes(key)) { next.logo[key] = put(`brand/logo-${key}.${picture.ext}`, picture.data); return { kit: next, note: `the ${key} logo` }; }
    // (a second picture under the same name is a second shot, never an overwrite: identical bytes reuse the path)
    let rel = `brand/${stem}.${picture.ext}`;
    try {
      if (fs.existsSync(brand.fileOf(rel, dir)) && !fs.readFileSync(brand.fileOf(rel, dir)).equals(picture.data)) {
        let i = 2;
        while (fs.existsSync(brand.fileOf(`brand/${stem}-${i}.${picture.ext}`, dir))) i++;
        rel = `brand/${stem}-${i}.${picture.ext}`;
      }
    } catch { /* an unreadable earlier shot is replaced */ }
    put(rel, picture.data);
    if (!next.shots.includes(rel)) next.shots.push(rel);
    return { kit: next, note: "a brand picture" };
  }
  if (/%PDF-/.test(buf.subarray(0, 1024).toString("latin1"))) {
    // (its words are read here, so the film agent opens a text file and the colours the guide names join the kit)
    let words = "", partial = "";
    try { const got = require("./util/pdfText").pdfText(buf, { maxChars: GUIDE_CHARS }); words = got.text; if (got.unsupported?.length) partial = ` (streams with ${got.unsupported.join(", ")} could not be read: send those pages another way)`; else if (got.truncated) partial = ` (pages ${got.read + 1}-${got.pages} not read: send the rest or its colours and faces as files)`; } catch (e) { if (/protected/.test(e.message)) throw new Error("this PDF is protected: send it unlocked"); }
    keep("guide", put(`brand/${stem}.pdf`, buf), "the brand's guide as the owner sent it");
    if (!words) return { kit: next, note: "the brand guide (a scan or pictures: it has no words to read, so send its colours and faces as files)" };
    keep("guide", put(`brand/${stem}.txt`, words), "the guide's words, read from the PDF: its colours, faces and rules as it writes them");
    const added = guideColours(words).filter((c) => next.palette.length < 12 && !next.palette.some((p) => p.role === c.role) && !brand.owns({ hex: c.hex }, next));
    next.palette = [...next.palette, ...added];
    return { kit: next, note: `the brand guide, its ${words.split(/\s+/).length} words read${partial}${added.length ? `; its ${added.map((c) => `${c.role} ${c.hex}`).join(", ")} joined the palette` : ""}` };
  }
  if (head.startsWith("glTF")) { keep("model", put(`brand/${stem}.glb`, buf), "a 3D model of the brand"); return { kit: next, note: "a 3D model (GLB), handed to the film agent" }; }
  if (head.startsWith("Kaydara FBX Binary")) { keep("model", put(`brand/${stem}.fbx`, buf), "a 3D model of the brand"); return { kit: next, note: "a 3D model (FBX), handed to the film agent" }; }
  if (head.startsWith("RIVE")) { keep("rive", put(`brand/${stem}.riv`, buf), "a Rive animation of the brand"); return { kit: next, note: "a Rive animation, handed to the film agent" }; }
  if (text.startsWith("{") && (() => { try { const j = JSON.parse(buf.toString("utf8")); return Array.isArray(j.layers) && "v" in j; } catch { return false; } })()) {
    keep("lottie", put(`brand/${stem}.json`, buf), "a Lottie animation of the brand");
    return { kit: next, note: "a Lottie animation, handed to the film agent" };
  }
  // (a motion export: Figma Motion's curves and durations, or a design system's tokens, as CSS or JSON)
  const exported = buf.length < 2_000_000 && !buf.includes(0) && /cubic-bezier\(|"(?:bezier|easing|curve|bezierValues)"/i.test(buf.toString("utf8")) ? exportMotion(buf.toString("utf8")) : null;
  if (exported) {
    keep("guide", put(`brand/${stem}${ext === ".css" ? ".css" : ".json"}`, buf), "the brand's motion export as the owner sent it: its curves and durations");
    next.motion = mergeMotion(next.motion, exported);
    return { kit: next, note: `the brand's motion: ${Object.entries(exported.curves).map(([k, c]) => `${k} on ${c.ease}`).join(", ")}${exported.pace ? `, pace ${exported.pace}` : ""}` };
  }
  if (require("./inputs").kindOf(buf.subarray(0, 16)) === "video") {
    const rel = put(`brand/${stem}${ext === ".mov" ? ".mov" : ext === ".webm" ? ".webm" : ".mp4"}`, buf);
    // (a JPEG frame has no alpha: a clip that has one is never cut to JPEG frames)
    const alpha = require("./util/media").hasAlpha(brand.fileOf(rel, dir));
    keep("clip", rel, alpha ? "the brand's own motif clip with its alpha: play it with its alpha kept (a page's <video>, or PNG frames), never JPEG frames" : "the brand's own motif clip: place it as footage");
    return { kit: next, note: alpha ? "the brand's motif clip, its alpha kept (the film agent cuts it to PNG frames)" : "the brand's motif clip, handed to the film agent as footage" };
  }
  throw new Error("this file is not one the factory reads: send a font (TTF, OTF, WOFF, WOFF2), a logo (SVG, PNG, JPEG, WebP), a PDF guide, a GLB, FBX, USDZ or CAD (STEP, IGES) model, a Lottie or Rive animation, or a video clip");
}

/** The logo slot a Figma node's name says: "On dark" and "white" the on-dark one, "On light" and "black" the on-light one, "mark" and "icon" the mark, else the full logo. */
function logoSlot(name) {
  if (/\bon[\s_-]*dark\b|\b(white|reversed|negative)\b/i.test(name)) return "onDark";
  if (/\bon[\s_-]*light\b|\b(black|positive)\b/i.test(name)) return "onLight";
  return /\b(mark|icon|symbol|glyph|monogram|emblem)\b/i.test(name) && !/\bwordmark\b/i.test(name) ? "mark" : "full";
}

/**
 * A Figma file's brand, read through its REST API with your own token (lib/figma.js: refused with the way to
 * make one when FIGMA_TOKEN is unset): the logos it holds exported as SVG into the kit's free logo slots, the palette's
 * free roles cast from its colour styles, its artboards and its text the way a site's tokens are (paletteFrom), and one text
 * file of its styles and faces beside them for the film agent (its font files are not in the API: send them, the note says
 * which). { kit, note }: `kit` a copy of the kit given, never saved here.
 */
async function fromFigma(link, { kit = brand.kit(), dir = brand.dir(), token, fetch, host } = {}) {
  const figma = require("./figma");
  const got = await figma.read(link, { token, fetch, host });
  const exported = await figma.exportLogos(got.key, got.logos.map((l) => l.id), { token, fetch, host });
  const next = { ...kit, faces: { ...kit.faces }, logo: { ...kit.logo }, shots: [...kit.shots], files: [...kit.files] };
  const put = (rel, data) => { const f = brand.fileOf(rel, dir); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return rel; };
  const logos = [];
  for (const e of exported) {
    const l = got.logos.find((x) => x.id === e.id), slot = logoSlot(l.name);
    if (next.logo[slot]) continue;
    const svg = cleanSvg(e.svg);
    next.logo[slot] = put(`brand/logo-${slot}.svg`, svg);
    logos.push({ slot, svg });
  }
  const marked = logos.flatMap((l) => [...l.svg.matchAll(/(?:fill|stroke)\s*[=:]\s*["']?(#[0-9a-f]{6})\b/gi)].map((m) => m[1].toUpperCase()));
  // (a colour style named for the ground or the text says it; else the artboards' commonest fill and the text layers')
  const styled = (re) => got.fills.find((f) => re.test(f.name))?.hex;
  const cast = paletteFrom({ own: { vars: got.fills, computed: { body: { bg: styled(/\b(bg|background|ground|canvas)\b/i) || got.bg, color: styled(/\b(text|ink|foreground)\b/i) || got.ink } } } }, { marked });
  const added = cast.filter((c) => next.palette.length < 12 && !next.palette.some((p) => p.role === c.role) && !brand.owns({ hex: c.hex }, next));
  next.palette = [...next.palette, ...added];
  const text = [
    `The Figma file "${got.name}" (${got.pages.length} page${got.pages.length === 1 ? "" : "s"}${got.pages.length ? `: ${got.pages.slice(0, 8).join(", ")}` : ""}), read for the brand kit.${got.truncated ? `\n\nINCOMPLETE IMPORT: ${got.truncated}.` : ""}`,
    got.fills.length && `Colour styles:\n${got.fills.map((f) => `- ${f.name}: ${f.hex}`).join("\n")}`,
    got.texts.length && `Text styles:\n${got.texts.map((t) => `- ${t.name}: ${t.family}, weight ${t.weight}${t.size ? `, ${t.size} px` : ""}`).join("\n")}`,
    got.families.length && `Faces the file sets (its font files are not in Figma's API: send them to use them as faces):\n${got.families.slice(0, 8).map(([f, n]) => `- ${f}: ${n} text layer${n === 1 ? "" : "s"}`).join("\n")}`,
    got.logos.length && `Logo nodes: ${got.logos.map((l) => `${l.name} (${l.type}${logos.some((x) => x.slot === logoSlot(l.name)) ? `, exported as the ${logoSlot(l.name)} logo` : ""})`).join("; ")}.`,
  ].filter(Boolean).join("\n\n");
  const rel = put(`brand/${slug(got.name)}-figma.txt`, text);
  next.files = [...next.files.filter((f) => f.file !== rel), { kind: "guide", file: rel, note: "the Figma file's colour and text styles, faces and logos, as it names them" }];
  const faces = got.families.slice(0, 3).map(([f]) => f);
  return { kit: next, note: `read ${got.name}: ${logos.length ? `${logos.map((l) => l.slot).join(", ")} logo${logos.length === 1 ? "" : "s"} exported` : "no logo node found"}${added.length ? `; ${added.map((c) => c.role).join(", ")} colour${added.length === 1 ? "" : "s"} joined the palette` : ""}${faces.length ? `; it sets ${faces.join(", ")} (send the font files to use them)` : ""}` };
}

// ---- 5. the brand sheet ---------------------------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dataUri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString("base64")}`;
const mime = (f) => ({ ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ttf": "font/ttf", ".otf": "font/otf" })[path.extname(f).toLowerCase()] || "application/octet-stream";

/** The brand sheet as an HTML page (1600 px wide): the palette as chips with their roles, each face set in a sample line, the logo files and the hero. */
function sheetHtml(kit = brand.kit()) {
  const faces = brand.faces(kit);
  const css = faces.map((f) => `@font-face{font-family:"${f.family}";src:url(${dataUri(f.file, mime(f.file))});${f.weight ? `font-weight:${f.weight};` : ""}}`).join("");
  const grounds = kit.palette.filter((p) => ["ground", "ground-alt"].includes(p.role));
  const chips = kit.palette.map((p) => `<div class="chip" style="background:${p.hex};color:${light(p.hex) > 0.55 ? "#111" : "#fff"}"><b>${esc(p.role)}</b><span>${p.hex.toUpperCase()}</span></div>`).join("");
  const samples = faces.map((f) => `<div class="face"><span>${f.key}</span><p style="font-family:'${f.family}';font-weight:${f.weight || 400}">${esc(f.family)} Aa Bb Cc 0123 Show, never tell</p></div>`).join("");
  const logos = ["full", "mark", "onDark", "onLight"].filter((k) => kit.logo[k]).map((k) => ({ k, f: brand.fileOf(kit.logo[k]) })).filter((l) => l.f && fs.existsSync(l.f));
  const logoHtml = [...new Map(logos.map((l) => [l.f, l])).values()].map((l) => `<div class="logo" style="background:${light(grounds[0]?.hex || "#808080") > 0.5 ? "#fff" : "#111"}"><img src="${dataUri(l.f, mime(l.f))}"><i>${l.k}</i></div>`).join("");
  const hero = kit.shots.map((s) => brand.fileOf(s)).find((f) => f && fs.existsSync(f));
  return `<!doctype html><meta charset="utf-8"><style>${css}body{margin:0;width:1600px;background:#222;color:#eee;font-size:14px;padding:24px;box-sizing:border-box}h1{font-size:18px;font-weight:600;margin:0 0 14px}.chips{display:flex;gap:0}.chip{flex:1;height:120px;padding:10px;display:flex;flex-direction:column;justify-content:flex-end}.chip b{font-size:13px;font-weight:600}.chip span{font:12px monospace}.faces{margin:18px 0}.face{display:flex;gap:16px;align-items:baseline;border-bottom:1px solid #444;padding:8px 0}.face span{width:70px;color:#999}.face p{margin:0;font-size:38px}.row{display:flex;gap:16px;align-items:stretch}.logo{position:relative;height:150px;min-width:200px;padding:20px;box-sizing:border-box;display:flex;align-items:center}.logo img{max-height:110px;max-width:340px}.logo i{position:absolute;left:8px;bottom:4px;font-size:11px;color:#888}.hero{height:260px;border-radius:6px}</style>
<h1>${esc(kit.source || "the brand")}: the brand sheet (colours by role, faces, logo files, the hero)</h1><div class="chips">${chips || "<p>no colours</p>"}</div><div class="faces">${samples || "<p>no faces</p>"}</div><div class="row">${logoHtml}${hero ? `<img class="hero" src="${dataUri(hero, mime(hero))}">` : ""}</div>`;
}

/** The brand sheet as a PNG at `file` (headless Chrome draws the page): `file`, or null when there is nothing to show or Chrome cannot run. */
async function sheet(kit = brand.kit(), file) {
  if (!kit.palette.length && !brand.faces(kit).length && !Object.values(kit.logo).some(Boolean)) return null;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await require("./captureBrowser").htmlShot(sheetHtml(kit), file, { width: 1648 });
    return file;
  } catch (e) {
    logger.warn(`Factory: the brand sheet was not drawn (${String(e.message).slice(0, 160)}).`);
    return null;
  }
}

module.exports = { iconsOf, cssBezier, uiMotion, exportMotion, motionKit, mergeMotion, motionOf, read, save, upload, fromFigma, guideColours, roles, filmRoles, engineRoles, cast, tokens, stage, sheet, fontFaces, facesOf, lookOf, hslOf, hexOf, chroma };
