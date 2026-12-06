/**
 * The agent's workspace: a fresh copy of the film engine for each piece with its real material in place,
 * checked intact before anything in it is trusted or run, and trimmed once the piece is out; the concept
 * stills the agent renders into it; the guard that keeps the reference library read-only while the agent
 * runs, and what is cleared when one of its sessions ends.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const filmEngine = require("./filmEngine");
const cleanup = require("./cleanup");
const policy = require("./util/agentPolicy");
const { FRAMES } = require("./frame");
/** The agent's workspace in a job folder: its own copy of the film engine (P(doom)'s renderer). */
const workspaceOf = (jobDir) => path.join(jobDir, "agent-pdoom");

/** The file name an asset gets in the agent's workspace (its own extension: the post is a PNG, a clip off the web is MP4). */
const assetName = (a) => `${a.id}${path.extname(a.file || "") || ".jpg"}`;
// Clips stay out of the engine's public folder (the dev server would serve every one): the agent cuts in what it uses.
const isClip = (a) => /\.(mp4|mov|webm)$/i.test(a.file || "");
/** Where an asset sits in the agent's workspace: a clip in footage/, an image in public/media/. */
const assetPath = (a) => (isClip(a) ? `footage/${assetName(a)}` : `public/media/${assetName(a)}`);
/** Where a clip's numbered contact sheet sits in the workspace (beside it, <id>.sheet.jpg), or "" for an asset with none. */
const sheetPath = (a) => (a?.sheet ? assetPath(a).replace(/\.[^./]+$/, ".sheet.jpg") : "");

/** Each asset's file in the workspace at its assetPath (a capture's map of its parts and a clip's contact sheet beside it). */
function placeAssets(workDir, assets) {
  const { boxesFile, domFolder } = require("./captureBrowser");
  for (const a of assets) {
    if (!a.file || !fs.existsSync(a.file)) continue;
    const dest = path.join(workDir, assetPath(a));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // Hard links are free on the same disk; a copy otherwise. A capture's map of its parts goes beside it (loadImage reads it).
    // (and a clip's contact sheet, sheetPath)
    for (const [from, to] of [[a.file, dest], [boxesFile(a.file), boxesFile(dest)], ...(a.sheet ? [[a.sheet, path.join(workDir, sheetPath(a))]] : [])]) {
      if (from !== a.file && !fs.existsSync(from)) continue;
      try { fs.linkSync(from, to); } catch { fs.copyFileSync(from, to); }
    }
    // (a capture's page as HTML, CSS, tokens and fonts, public/dom/<id>/: a HyperFrames beat rebuilds the real interface from it)
    const dom = domFolder(a.file);
    if (/^[\w-][\w.-]{0,80}$/.test(a.id || "") && fs.existsSync(dom)) fs.cpSync(dom, path.join(workDir, "public/dom", a.id), { recursive: true });
  }
}

/**
 * A fresh copy of the film engine in `workDir`. A same-day retry reuses the job dir: the workspace an
 * earlier attempt left is removed whole first (its links unlinked, never followed), so nothing of it (its
 * scenes, renders, material, notes, fonts, caches, a config file bun or vite would run) reaches this one. `look`: the
 * film's { frame, kit, brandDir } (filmEngine.prepareEngine's; the channel's by default). Its type starts uncast but
 * for the brand's faces (filmEngine.uncastType): the director casts it from the film's content.
 */
function prepareWorkspace(workDir, look) {
  cleanup.removeTree(workDir);
  filmEngine.prepareEngine(workDir, look);
  filmEngine.uncastType(path.join(workDir, "src/look.ts"));
  fs.mkdirSync(path.join(workDir, "out"), { recursive: true });
}

/**
 * The film is trusted only from an intact workspace: the files its renderer executes or loads as config
 * are byte-identical to the engine's, nothing shadows them, node_modules is still the shared install.
 * A workspace made from the engine (its package.json there) first takes the engine's own files as they are now
 * (filmEngine.refreshEngine: a factory update between a make's start and its resume, never a tamper), so what runs is
 * always the engine's. Throws (WORKSPACE_TAMPERED) otherwise, before any render or use of the film.
 */
function assertWorkspaceIntact(workDir) {
  if (fs.existsSync(path.join(workDir, "package.json"))) filmEngine.refreshEngine(workDir);
  const problems = policy.verifyWorkspace(workDir, filmEngine.ENGINE_DIR, { formats: Object.keys(FRAMES).map((f) => filmEngine.framedFormat(f)) });
  if (!problems.length) return;
  const msg = `the agent's workspace was tampered with (${problems.join("; ")}): its film is not used, and nothing in it is run again`;
  logger.error(`Factory agent: ${msg}.`);
  throw Object.assign(new Error(msg), { code: "WORKSPACE_TAMPERED" });
}

/** The piece is in the job folder now: the workspace keeps its code and notes, not its media (its project export is kept first: lib/project.js). */
function trim(workDir) {
  if (path.basename(workDir) === path.basename(workspaceOf(path.dirname(workDir)))) require("./project").save(path.dirname(workDir), workDir);
  try {
    const freed = cleanup.trimWorkspace(workDir);
    if (freed > 1e6) logger.info(`Factory: workspace trimmed (${Math.round(freed / 1e6)} MB of material, frames and intermediate renders).`);
  } catch (e) { logger.warn(`Factory: workspace trim skipped (${e.message}).`); }
}

module.exports = { workspaceOf, assetPath, sheetPath, placeAssets, prepareWorkspace, assertWorkspaceIntact, trim };
