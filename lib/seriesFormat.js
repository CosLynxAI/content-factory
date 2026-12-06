/**
 * The channel's series format: what a brand holds constant film after film, so its feed
 * reads as one channel while each idea is new. It lives in the channel file (channel.format), never in code, and the signature comes only from the channel file, after onboarding.
 *
 *   signature  { faces: [family], captions: {caption plan fields}, emphasis: "<the one emphasis move>", accent: "#hex",
 *                neutrals: ["#hex"], grade: "<words>", opener: "<words>", sfx: [names], joins: [cards] }
 *   parts      [{ name, file: "format/<name>.ts" (under brand/), what }]   the fixed parts as code components (the film is code)
 *   motion     the brand's motion
 *
 * Onboarding proposes it from the brand kit (propose); the owner edits or resets it on the studio's Channel page. Every new
 * job gets it: the parts staged into its workspace (stage copies them into src/series/: src/format* is the engine's) and THE
 * SERIES FORMAT block in references/format.md, which the director reads. The novelty and look-variety rules never count the
 * signature as a repeat (owns), measuring variety on story, idea and middle beats only. channel.house (the owner's
 * binding rules) sits above it.
 *
 *   get() / block() / owns({face, hex, card, sfx})   the format, its prompt block, and what of a film it holds constant
 *   propose(kit) / save(f)
 *   stage(workDir)                                   the parts copied into the workspace's src/series/
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const brand = require("./brand");

const HEX = /^#[0-9a-f]{6}$/i;
const PARTS_DIR = "series";
const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
const isStr = (v) => typeof v === "string" && v.trim() !== "";
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const strs = (v, max = 12) => (Array.isArray(v) ? v.filter(isStr).map((x) => x.trim()).slice(0, max) : []);
/** channel.format with every part present (a missing or wrong-kind part empty: the doctor says which). */
function get(f = config.channel?.format) {
  const v = plain(f) ? f : {};
  const s = plain(v.signature) ? v.signature : {};
  return {
    signature: {
      faces: strs(s.faces, 3), captions: plain(s.captions) ? s.captions : {}, emphasis: isStr(s.emphasis) ? s.emphasis : "",
      accent: HEX.test(String(s.accent)) ? s.accent.toUpperCase() : "", neutrals: strs(s.neutrals, 4).filter((x) => HEX.test(x)).map((x) => x.toUpperCase()),
      grade: isStr(s.grade) ? s.grade : "", opener: isStr(s.opener) ? s.opener : "", sfx: strs(s.sfx), joins: strs(s.joins, 6),
    },
    parts: (Array.isArray(v.parts) ? v.parts : []).filter((p) => NAME.test(String(p?.name)) && isStr(p?.file)),
    motion: plain(v.motion) ? v.motion : null,
  };
}

/** Whether the channel holds a format at all (a proposal or a drawn one). */
const has = (raw = config.channel?.format) => { const f = get(raw); return Boolean(f.signature.faces.length || f.signature.accent || f.signature.emphasis || f.parts.length || Object.keys(f.signature.captions).length); };

/**
 * Onboarding's proposal from the brand kit (before the first film): its display and text faces, its accent and its
 * neutrals (ground and ink). Null with no kit palette or face.
 */
function propose(kit = brand.kit()) {
  const faces = ["display", "text"].map((k) => kit.faces?.[k]?.family).filter(isStr);
  const accent = kit.palette.find((p) => p.role === "accent")?.hex;
  const neutrals = kit.palette.filter((p) => /^(ground|ink|surface)/.test(p.role)).map((p) => p.hex.toUpperCase()).slice(0, 4);
  if (!faces.length && !accent && !neutrals.length) return null;
  return { signature: { faces, ...(accent ? { accent: accent.toUpperCase() } : {}), neutrals } };
}

/** Saves `f` as channel.format through the channel file (the doctor checks it); { problems }. */
function save(f) {
  const channelFile = require("./channelFile");
  return channelFile.save(config, { channel: { ...structuredClone(config.channel), format: f }, topics: {} }, require("./doctor").configProblems);
}
/** The fixed parts copied into the workspace's src/series/ (a part whose file is gone is left out); their names. `base`: the channel's brand/ folder. */
function stage(workDir, raw = config.channel?.format, base = brand.dir()) {
  const f = get(raw);
  return f.parts.map((p) => {
    const src = brand.fileOf(p.file, base);
    if (!src || !fs.existsSync(src)) return null;
    fs.mkdirSync(path.join(workDir, "src", PARTS_DIR), { recursive: true });
    fs.copyFileSync(src, path.join(workDir, "src", PARTS_DIR, path.basename(src)));
    return p.name;
  }).filter(Boolean);
}

/** Whether the format holds a thing constant: a signature face, a signature colour (within the brand's ΔE), a join card or an effect. */
function owns({ face, hex, card, sfx } = {}, raw = config.channel?.format) {
  const s = get(raw).signature;
  const squash = (x) => String(x).toLowerCase().replace(/[\s_-]/g, "");
  if (isStr(face) && s.faces.some((x) => squash(x) === squash(face))) return true;
  if (isStr(hex) && HEX.test(hex)) {
    const colours = [s.accent, ...s.neutrals].filter(Boolean);
    if (colours.length && brand.owns({ hex }, { ...brand.kit(), palette: colours.map((c) => ({ hex: c, role: "format" })) })) return true;
  }
  if (isStr(card) && s.joins.includes(card)) return true;
  return isStr(sfx) && s.sfx.includes(sfx);
}

/** THE SERIES FORMAT block for the director and the writers; "" with none. */
function block(raw = config.channel?.format) {
  const f = get(raw);
  if (!has(f)) return "";
  const s = f.signature;
  const lines = [
    s.faces.length && `faces: ${s.faces.join(", ")}`, Object.keys(s.captions).length && `captions: ${JSON.stringify(s.captions)}`,
    s.emphasis && `emphasis: ${s.emphasis}`, s.accent && `accent: ${s.accent}`, s.neutrals.length && `neutrals: ${s.neutrals.join(", ")}`,
    s.grade && `grade: ${s.grade}`, s.opener && `opener: ${s.opener}`, s.sfx.length && `sound set: ${s.sfx.join(", ")}`, s.joins.length && `joins: ${s.joins.join(", ")}`,
    ...f.parts.map((p) => `part ${p.name}: src/${PARTS_DIR}/${path.basename(p.file)}${p.what ? `, ${p.what}` : ""}`),
  ].filter(Boolean);
  return `THE SERIES FORMAT (the channel's signature, kept by its owner: what every reel of this channel holds, so the feed reads as one channel. Hold it, and make everything else new: the story, the idea, the middle beats. A part is imported from src/${PARTS_DIR}/, never redrawn; break one only with a reason in out/treatment.md) ${require("./util/fence").fence("FORMAT", lines.join("\n"))}`;
}

module.exports = { get, has, propose, save, stage, owns, block };
