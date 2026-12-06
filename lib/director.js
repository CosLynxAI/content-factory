/**
 * The film's measures and its plan, as the film brief prints them: how long the film runs against its
 * recorded narration (filmSeconds, with VOICE_TAIL and END_SLACK; an unnarrated film runs its lines' bars), the
 * shortest film that is not a render cut short (minFilmSeconds), the spoken timeline or an unnarrated film's cut
 * to its music (voiceBlock), the
 * treatment line by line with each line's material resolved to the files the agent has and the technique
 * cards its job may take (treatmentPlan), the reveal step by step (revealLines), and the reference films a
 * reel's agent gets from the shelf (shelfReferences).
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const mediums = require("./mediums");
/** Seconds a film runs past the end of its narration, so the last spoken word lands before the loop. */
const VOICE_TAIL = 1.2;
// How far past VOICE_TAIL a reel may run: the factory cuts it there (a tail after the last line is
// where a viewer swipes away instead of watching it loop).
const END_SLACK = 0.5;

/**
 * How long the film runs: its lines' beats (an unnarrated film's length), or longer when the recorded voice
 * needs it; never past the cut a narrated reel gets (agentFinish.reelEnd cuts it at the voice + VOICE_TAIL + END_SLACK).
 */
function filmSeconds(storyboard, voice = null) {
  // Fixed once the music is planned: switching to the track's tempo must not re-read
  // the beats at a new bpm and stretch the film past its narration and its music window.
  if (Number(storyboard.seconds) > 0) return Number(storyboard.seconds);
  const beats = Math.round(((storyboard.scenes || []).reduce((a, s) => a + (Number(s?.beats) || 0), 0) * 60) / (Number(storyboard.bpm) || 120));
  if (!(Number(voice?.seconds) > 0)) return beats;
  // Beats planned past the cut would be built, scored and cued for seconds nobody sees. The cut is
  // computed as agentFinish.reelEnd computes it, and kept to a whole tenth of a second at or under it (25.9 s
  // of voice is cut at 27.599999999999998 in floating point: the film is planned at 27.5, never a hair
  // past the cut).
  const end = voice.seconds + VOICE_TAIL + END_SLACK;
  let tenths = Math.floor(end * 10);
  if (tenths / 10 > end) tenths -= 1;
  return Math.min(Math.max(beats, Math.ceil(voice.seconds + VOICE_TAIL)), tenths / 10);
}

/** Whether line `n` (from 1) has real material of its own: the asset its visual names, or what the scout kept for it. */
const ownMaterial = (sb, assets, n) => {
  const use = String(sb?.scenes?.[n - 1]?.visual?.use || "").trim();
  return (assets || []).some((a) => a && (a.id === use || a.line === n));
};

/**
 * A real 3D model the scout took for a line, as the film's workspace serves it ('media/<id><ext>': public/media,
 * agentWorkspace.assetPath), or null for any other asset.
 */
const modelAt = (a) => (/\.(glb|gltf|obj|fbx|stl|ply|3mf|usdz|usda|usdc|usd|spz|splat|ksplat|sog)$/i.test(a?.file || "") ? `media/${a.id}${path.extname(a.file)}` : null);

/**
 * The product's own screens a line shows, with the page snapshot their capture saved (lib/domSnapshot.js): a line whose medium
 * is a page or a screen and whose material is a capture of the product's app, or of a page of the product's own site, that
 * has one. [{ line, id (its folder, public/dom/<id>/), components: [{ id, role, text }] }]. THE PLAN hands these lines to
 * HyperFrames by default, and the journey holds each to it.
 */
function productDoms(sb, assets = []) {
  const { domFolder } = require("./domSnapshot");
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const home = new Set([config.channel.product?.url, ...(config.channel.product?.pages || [])].map(host).filter(Boolean));
  const own = (a) => /^app(-video)?$/.test(a?.kind) || home.has(host(a?.url));
  const out = [];
  (sb?.scenes || []).forEach((s, i) => {
    if (!/^(screen|page)$/.test(mediums.mediumOf(sb.treatment?.script?.[i]))) return;
    const use = String(s?.visual?.use || "").trim();
    for (const a of assets.filter((x) => x && own(x) && x.file && (x.id === use || x.line === i + 1))) {
      let meta;
      try { meta = JSON.parse(fs.readFileSync(path.join(domFolder(a.file), "components.json"), "utf8")); } catch { continue; }
      if (Array.isArray(meta.components) && meta.components.length) { out.push({ line: i + 1, id: a.id, components: meta.components.map(({ id, role, text }) => ({ id, role, text: String(text || "").slice(0, 60) })) }); break; }
    }
  });
  return out;
}

module.exports = { VOICE_TAIL, END_SLACK, filmSeconds, productDoms, ownMaterial, modelAt };
