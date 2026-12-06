#!/usr/bin/env node
/**
 * Which kits lay over other pictures (node run.js kit --alpha): each engine scene's kit rendered with ground 'none' through
 * the kit verb itself, over black and over white, and what came out kept in bench/plates/alpha.json ({ at, scenes: { scene:
 * "alpha" | "opaque" } }), which the verb reads to refuse an opaque-only kit before rendering it. A scene whose kit cannot be
 * drawn here (its media is a recipe clip not yet made, its render fails) is said and keeps its line. Written after each
 * scene, so a stopped run goes on.
 * shortcut: one kit a scene (the one named as the scene, else its first), so a variant that draws its own ground where that
 * one does not reads as its scene's; record kits one by one when a scene's variants differ.
 *
 *   node scripts/kit-alpha.js --brand <style.json> [<scene> ...]   (with no scenes, every scene with a kit)
 */
const fs = require("fs");
const path = require("path");
const kits = require("../lib/kits");
const kitClip = require("../lib/kitClip");
const { MEDIA } = require("../lib/bench/plates");
const { STATE_DIR } = require("../lib/util/paths");

// (long enough for a scene's ground to be up, short enough for some 70 scenes in an hour)
const SECONDS = 0.6;

const readRecord = () => { try { return JSON.parse(fs.readFileSync(kitClip.ALPHA_FILE, "utf8")).scenes || {}; } catch { return {}; } };
const writeRecord = (scenes) => fs.writeFileSync(kitClip.ALPHA_FILE, `${JSON.stringify({ at: new Date().toISOString().slice(0, 10), scenes: Object.fromEntries(Object.entries(scenes).sort(([a], [b]) => a.localeCompare(b))) }, null, 1)}\n`);

async function main(args = process.argv.slice(2)) {
  const at = args.indexOf("--brand");
  if (at < 0 || !args[at + 1]) throw new Error("--brand <style.json>: the kits are drawn in a brand style (node run.js help kit)");
  const style = path.resolve(args[at + 1]), named = args.filter((a, i) => i !== at && i !== at + 1);
  const byScene = new Map();
  for (const k of kits.catalog("9:16")) {
    const recipe = kits.isPage(k.id) ? null : kits.recipeOf(k.id), scene = recipe && kits.sceneOf(recipe);
    if (scene && (!byScene.has(scene) || scene === `example-${k.id}`)) byScene.set(scene, k.id);
  }
  const unknown = named.filter((s) => !byScene.has(s));
  if (unknown.length) throw new Error(`no kit plays ${unknown.join(", ")}`);
  const out = path.join(STATE_DIR, `kit-alpha-${process.pid}.webm`), failed = [];
  for (const [scene, id] of [...byScene].filter(([s]) => !named.length || named.includes(s))) {
    // (its line is left out while it is tried: the verb refuses a scene recorded opaque before rendering it)
    const scenes = readRecord(), was = scenes[scene];
    delete scenes[scene];
    writeRecord(scenes);
    try {
      await kitClip.render(kitClip.plan(id, { out, alpha: true, seconds: SECONDS, media: MEDIA, brand: style }));
      scenes[scene] = "alpha";
    } catch (e) {
      if (/opaque-only/.test(e.message)) scenes[scene] = "opaque";
      else if (was) scenes[scene] = was;
      if (!/opaque-only/.test(e.message)) failed.push(`${scene} (${id}): ${String(e.message).split("\n")[0].slice(0, 200)}`);
    } finally {
      fs.rmSync(out, { force: true });
    }
    writeRecord(scenes);
    if (scenes[scene]) console.log(`${scene} (${id}): ${scenes[scene]}`);
  }
  if (failed.length) throw new Error(`${failed.length} scenes were not tried:\n${failed.join("\n")}`);
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { main };
