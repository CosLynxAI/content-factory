#!/usr/bin/env node
/**
 * Content factory CLI (nothing is posted to Instagram unless --publish AND posting is on in the studio).
 * Settings: .env (keys, the Instagram account, the host), the studio (the run mode, posting) and config.js (everything
 * else; section 1 is the channel).
 *
 *   node run.js --make "<brief>" [--url <page>] [--app <address>] [--captures <folder>] [--form <form>]
 *               [--frame 9:16|3:4|4:5|16:9] [--seconds <n>] [--until board] [--ad] [--channel <file>|new] [--own] [--check]
 *                                             THE way to make any video (lib/make.js): its job folder (as job new
 *                                             makes one) and its sessions, Prep then Build (Claude Code, or
 *                                             config.js models.directorAgent: lib/directorSession.js), on
 *                                             this copy's channel, another channel file, or one set up for it from
 *                                             the page (new); never posted. --check prints the plan and what would
 *                                             stop it, with no call made (AGENTS.md)
 *   node run.js --resume <job folder>         goes on with a paused film (stopped, or past budgets.windowStop of
 *                                             the plan window): a fresh session of the part it stopped in (Prep,
 *                                             or Build once its brief.md is written) on its make's channel
 *   node run.js --studio [--port <n>]         the studio (npm start): a local web app at 127.0.0.1 that starts a reel
 *                                             (its own process: closing the app never stops it), stops it, and shows
 *                                             each step as it happens and every reel made (docs/STUDIO.md)
 *   node run.js --studio --background         the studio with no browser tab: what the login item starts
 *                                             (lib/autostart.js); a studio already open is left as it is
 *   node run.js --studio --demo <job folder>  the studio replaying that job's recorded steps (no run, no Claude)
 *   node run.js --studio --sandbox [<channel.json>] --port <n>  a second, real studio on a throwaway state (its own
 *                                             state, channel and brand in the temp folder, removed at exit; that
 *                                             channel or none, so the onboarding shows): filmed acting on it
 *                                             (lib/studio/sandbox.js); the owner's own state is never touched
 *   node run.js --new-studio-key              a new key for the studio (npm run new-key): every open tab, bookmark and
 *                                             media address stops working; npm start opens it with the new one
 *   node run.js --studio-call <path> [<json>] the running studio's own call (GET, or POST with the body), its key never
 *                                             printed: how the owner's Claude answers in chat (skills/content-factory)
 *   node run.js --studio-open [<route>]       the running studio in the owner's browser, at a reel's page ("#/job/<job>")
 *   node run.js --doctor                      check this machine and config.js (PASS/WARN/FAIL; exit 1 on a
 *                                             FAIL), and which sites your Chrome is logged in to
 *   node run.js --app-login [<address>]       a Chrome window on the factory's own profile for the product's running
 *                                             app (config.js channel.product.app, or the address given): sign in once
 *                                             and close it; its screens are then captured and recorded signed in
 *   node run.js --sync-library                install the film engine, have the library
 *                                             store's repositories, sound effects and models and the films a run reads
 *                                             (made from their recipes), analyse new music tracks, make the shelf's
 *                                             missing sheets and motion prints, and link .claude/, .cursor/ and
 *                                             .gemini/skills to the factory's skills (.agents/skills)
 *   node run.js --store-upload                the owner's: upload every shippable library file to the library release
 *                                             (machine.libraryStore, with the GitHub CLI) and write library/store.json
 *   node run.js <verb> ...                    the toolbox (lib/tools, TOOLS.md): the factory's stages as tools a skill
 *                                             session calls (a film's: job, research, facts, capture, vault, media, grab,
 *                                             ...; the research's market and stats; the onboarding's channel and logins;
 *                                             the post's caption), each the agent's task printed or its answer checked
 *                                             and recorded, never a model call of its own; each prints about 1 KB
 *                                             plus paths, logs itself with its cost to the workspace's calls.jsonl
 *                                             and is metered (TOOLS.md)
 *   node run.js help [<verb>] [--write]       the verbs, one line each (--write: TOOLS.md), or one verb's whole doc
 *   node run.js --shelf-sheets [--only slug,slug]
 *                                             make the 16-frame sheet and motion print of every film on the shelf
 *                                             (library/shelf.json) beside its video, and each gold film's moment
 *                                             breakdown (breakdown.json: measured; on the owner's copy named, its sound
 *                                             heard here and Claude reading its strips)
 *   node run.js --shelf-naming                the owner's daily round of the gold films' breakdowns, free (the studio
 *                                             starts it once a day)
 *   node run.js --gold <url> [--kind gold|info|both] [--note "<why>"] [--again]
 *                                             the owner's: a reel taken in (scripts/gold-intake.js): downloaded, measured,
 *                                             heard and named here, studied by Claude; gold adds it to the shelf, info
 *                                             puts its lesson in the craft cards and leaves any other change as a
 *                                             proposal in state/gold/<slug>/; --gold-apply <slug> <n> applies one;
 *                                             --again studies a gold reel again under its slug, its measure kept
 *   node run.js --gold-restudy <slug>...      the owner's: a named gold film's study written again from its breakdown
 *                                             (its "## 6. Moments" and "## 8. Sound design, in full" are the measure's)
 *   node run.js --queue                       show the ledger
 *   node run.js --hold <id> [--reason "..."]  hold a reel (never posted until released)
 *   node run.js --release <id> [--force]      release a held reel to post (a held trial needs --force)
 *   node run.js --publish [--id <id>] [--dry] post (or dry-run) the next rendered piece, or the one named (an id or a
 *                                             ledger key), through Claude in Chrome on your own Chrome
 *                                             (lib/instagramChrome.js); posting off, only --dry runs
 *   node run.js --stats                       read how the posted pieces did (config.instagram.stats: on the brand's
 *                                             profile, one session on the research skill) and show it
 *   node run.js --task <skill> [--note "..."]  one session on a skill, headless, as the studio starts them (research,
 *                                             onboard, post, gold-study: lib/directorSession.js), in its own folder
 *                                             state/tasks/<date>-<skill>-<id>/ with task.md (the note, else the skill's own job)
 */
const fs = require("fs");
// (before config.js reads its channel and anything reads the state folder: lib/studio/sandbox.js)
if (process.argv.includes("--sandbox")) {
  const at = process.argv[process.argv.indexOf("--sandbox") + 1];
  require("./lib/studio/sandbox").enter({ channel: at && !at.startsWith("--") ? at : null });
}
// (config.js is code you edit: one that cannot load is named in one line, never a stack trace)
let config;
try { config = require("./config"); } catch (e) {
  const at = String(e.stack || "").match(/config\.js:(\d+)/);
  console.error(`config.js cannot be loaded${at ? ` (line ${at[1]})` : ""}: ${String(e.message).split("\n")[0]}. Undo your last edit to it, or restore it with git checkout -- config.js.`);
  process.exit(1);
}
const { logger } = require("./lib/util/log");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};

/** --doctor: every check, its report, and exit 1 on a FAIL. */
async function doctor() {
  const { runDoctor, report, saveRun } = require("./lib/doctor");
  const results = await runDoctor({ logins: true, measure: true });
  saveRun(results);
  console.log(report(results));
  if (results.some((r) => r.level === "FAIL")) process.exitCode = 1;
}

// (the problems a command prints before it stops: the doctor lists them all)
const SHOWN = 8;

/**
 * Every other command but the studio first checks config.js: a wrong value stops the run before it starts. `channel`
 * false lets a copy with no channel yet through (the library sync: setup runs it before the onboarding).
 */
function configOk({ channel = true } = {}) {
  const { configProblems, inChannelFile, FILE_FIX, noChannel, NO_CHANNEL } = require("./lib/doctor");
  // (a fresh copy: no channel yet, so one line sends you to the onboarding in place of every empty channel value)
  const none = noChannel(config);
  const bad = configProblems(config).filter((p) => p.level === "FAIL" && !(none && /^channel(\.|$)/.test(p.path)));
  if (none && channel) console.error(`No channel yet (a fresh copy has no channel.json): ${NO_CHANNEL.fix.replace(/^run/, "Run")}, then come back.`);
  if (!bad.length && !(none && channel)) return true;
  const inFile = (p) => inChannelFile(config, p.path);
  for (const p of bad.slice(0, SHOWN)) console.error(`${p.env ? `.env ${p.env} (config.js ${p.path})` : p.path === "channel.json" ? "channel.json" : inFile(p) ? `channel.json ${p.path}` : `config.js ${p.path}`} ${p.problem}`);
  if (bad.length > SHOWN) console.error(`...and ${bad.length - SHOWN} more.`);
  if (bad.some((p) => p.path === "channel.json")) console.error(`To fix channel.json: ${FILE_FIX}.`);
  else if (bad.length) console.error(`Fix ${[bad.some(inFile) && "channel.json (or the studio's Channel page)", bad.some((p) => !inFile(p)) && "config.js (each value's comment lists what it takes)"].filter(Boolean).join(" and ")}, or run npm run doctor.`);
  process.exitCode = 1;
  return false;
}

/** One line per shelf film: its sheet made, skipped (with why: it has one, or the film has no video) or failed (with why). */
const printSheets = (results) => { for (const r of results) console.log(`${r.ok ? "ok    " : "FAILED"} sheet and motion print ${r.slug}${r.skipped ? ` (skipped: ${r.skipped})` : ""}${r.error ? `: ${r.error}` : ""}`); };

async function main() {
  // (once a copy: a studio key an older release saved under state/ is stripped before anything reads it, BUG-2)
  require("./lib/channelFile").sweepTokens();
  // (the toolbox: a verb first, never a flag)
  if (args[0] && !args[0].startsWith("-")) return void (process.exitCode = await require("./lib/tools").cli(args));
  if (flag("doctor")) return doctor();
  if (flag("new-studio-key")) {
    require("./lib/studio/control").newStudioKey();
    return console.log("A new studio key is set: every open tab, bookmark and media address of the studio stops working now. npm start opens the studio with it (a studio already running reads it at once).");
  }
  // (the owner's own Claude Code drives the running studio through these, skills/content-factory: the page's own calls)
  if (flag("studio-call") || flag("studio-open")) {
    const client = require("./lib/studio/client");
    const what = opt(flag("studio-call") ? "studio-call" : "studio-open", "");
    try {
      if (flag("studio-open")) return void console.log(`The studio is open in your browser: ${await client.open(what, { port: opt("port") })}`);
      const raw = args[args.indexOf("--studio-call") + 2];
      const r = await client.call(what, raw && !raw.startsWith("--") ? JSON.parse(raw) : undefined, { port: opt("port") });
      console.log(JSON.stringify(r.body, null, 2));
      if (r.status >= 400) process.exitCode = 1;
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
    return;
  }
  // (before the channel check: a make brings its own channel, and a fresh copy has none yet)
  if (flag("make")) return void (process.exitCode = await require("./lib/make").make(args));
  if (flag("resume")) return void (process.exitCode = await require("./lib/make").resume(opt("resume", "")));
  // (the owner's alone: scripts/ never ships, so a copy says so; no channel needed, and no factory lock: it only
  // adds files a run reads at its start)
  if (flag("gold") || flag("gold-apply") || flag("gold-restudy")) {
    const intake = require("./lib/util/paths").ownerScript("gold-intake");
    if (!intake) return void console.log("--gold is the owner's gold intake: it is not part of this copy.");
    return void (await intake.cli(args));
  }
  if (flag("app-login")) {
    const url = opt("app-login") || String(config.channel.product?.app || "");
    if (!/^https?:\/\/[^\s/@]+(\/\S*)?$/i.test(url)) throw new Error("--app-login takes the app's address, http or https (or set config.js channel.product.app)");
    console.log(`A Chrome window is open on ${url}: sign in, then close the window.`);
    await require("./lib/appCapture").login(url);
    return void console.log("Signed in: the app's screens are captured with this session from now on.");
  }
  // (the studio opens whatever config.js and channel.json hold: its Channel page is where channel.json is fixed, and the
  // make it starts checks them; it never returns: the app serves until Ctrl+C)
  if (flag("studio")) return require("./lib/studio/server").serve({ port: opt("port"), host: opt("host"), demo: opt("demo"), sandbox: flag("sandbox"), background: flag("background") });
  if (!configOk({ channel: !flag("sync-library") })) return;
  const factory = require("./lib");
  const queue = require("./lib/queue");
  const { withFactoryLock } = require("./lib/lock");
  // (a command another run holds the lock against does nothing and exits 1: npm run update reads a skipped sync as failed)
  const locked = async (label, fn) => { if ((await withFactoryLock(label, async () => { await fn(); return true; }, { logger })) === null) process.exitCode = 1; };

  if (flag("sync-library")) {
    // Under the factory lock like every other command: a running director session reads the engine and the
    // music catalog this rewrites.
    await locked("sync-library", async () => {
      const library = require("./lib/library");
      const filmEngine = require("./lib/filmEngine");
      console.log(filmEngine.installEngine() ? "ok     film engine (factory/engine)" : "FAILED film engine: install bun (https://bun.sh), then run this again");
      console.log(require("./lib/util/hfguard").ensureChrome() ? "ok     HyperFrames' Chrome (~/.cache/hyperframes)" : "FAILED HyperFrames' Chrome: check the network, then run this again");
      // (the core pack only: every other file of the store, and every film's frames, come the first time a run needs them)
      await require("./lib/store").ensureCore();
      for (const link of require("./lib/directorSession").linkSkills()) console.log(`ok     ${require("path").relative(__dirname, link)} -> .agents/skills (the factory's skills, where that agent looks)`);
      const music = require("./lib/music").catalog({ refresh: true, log: (m) => console.log(m) });
      // (sheets that cannot be made, with no ffprobe or a broken video, never stop the rest of the sync)
      try { printSheets(require("./lib/shelf").makeSheets()); } catch (e) { console.log(`FAILED shelf sheets: ${e.message}`); }
      const repos = fs.existsSync(library.REPOS) ? fs.readdirSync(library.REPOS, { withFileTypes: true }).filter((d) => d.isDirectory()).length : 0;
      console.log(`${library.videos().length} library films, ${repos} repos, ${music.length} music tracks.`);
    });
    return;
  }

  if (flag("store-upload")) {
    await locked("store-upload", async () => {
      const r = await require("./lib/store").upload();
      console.log(`${r.uploaded} sent, ${r.skipped} the release held already, ${r.failed} failed; library/store.json lists what it serves.`);
      if (r.failed) process.exitCode = 1;
    });
    return;
  }

  // (no factory lock: it only reads the video named)
  if (flag("shelf-sheets")) {
    await locked("shelf-sheets", async () => {
      printSheets(require("./lib/shelf").makeSheets());
      // (the gold films' breakdowns are the maintainer's to make: a copy has them from the craft pack)
      const naming = require("./lib/util/paths").ownerScript("gold-naming");
      if (!naming) return;
      const rows = await naming.makeBreakdowns({ slugs: opt("only", "") ? opt("only").split(",") : null });
      for (const r of rows) console.log(`${r.ok ? "ok    " : "FAILED"} breakdown ${r.slug}${r.skipped ? ` (skipped: ${r.skipped})` : ""}${r.made ? ` (${r.heard ? "named" : "measured only"})` : ""}${r.restudy ? "; its study's moments moved: node run.js --gold-restudy " + r.slug : ""}${r.error ? `: ${r.error}` : ""}`);
    });
    return;
  }

  // (the studio starts it once a day on the owner's copy; it takes the factory lock itself)
  if (flag("shelf-naming")) {
    const naming = require("./lib/util/paths").ownerScript("gold-naming");
    if (!naming) return void console.log("--shelf-naming is the owner's gold naming: it is not part of this copy.");
    const r = await naming.dailyNaming();
    if (r.skipped) return void console.log(`Gold naming skipped: ${r.skipped}.`);
    const made = r.rows.filter((x) => x.made);
    return void console.log(`Gold naming: ${made.filter((x) => x.heard).length} named, ${made.length} made${r.rows.some((x) => !x.ok) ? `; not ok: ${r.rows.filter((x) => !x.ok).map((x) => `${x.slug} (${x.error})`).join(", ")}` : ""}.`);
  }

  if (flag("queue")) {
    // (a held reel says who holds it and why: the send judge, a trial, or you)
    const items = queue.load().items;
    if (!items.length) console.log("No reels yet: the ledger is empty.");
    for (const it of items) console.log(`${String(it.status).padEnd(9)} ${String(it.format).padEnd(6)} ${it.id || it.key}${it.heldBy ? ` (held: ${it.heldBy})` : ""}${it.dir ? `\n          ${it.dir}` : ""}${it.reason ? `\n          ${it.reason}` : ""}${it.error ? `\n          ${it.error}` : ""}`);
    return;
  }

  // The owner's word on one entry, by its id: written through queue.js under the ledger's own lock (never the factory
  // lock), so a hold reaches a reel a running post is uploading (publishNow reads the entry again before its Share click).
  const byHand = ["hold", "release"].find(flag);
  if (byHand) {
    const id = opt(byHand);
    try {
      if (!id) throw new Error(`--${byHand} takes the id of a ledger entry (node run.js --queue lists them)`);
      const it = byHand === "hold" ? queue.hold(id, opt("reason", "")) : queue.release(id, { force: flag("force") });
      console.log(`${it.status} ${it.id || it.key}${it.status === "rejected" ? ` (held: ${it.heldBy})` : ""}${it.reason ? `: ${it.reason}` : ""}`);
    } catch (e) {
      console.error(`--${byHand}: ${e.message}`);
      process.exitCode = 1;
    }
    return;
  }

  if (flag("stats")) {
    const insights = require("./lib/insights");
    // (read on the brand's own profile: a research-skill session reads them and records them, node run.js stats record)
    if (insights.readerKind() === "web") {
      const ds = require("./lib/directorSession");
      await ds.direct(ds.newTask("research", "The posted reels' numbers only (the research skill's The posted reels' numbers): node run.js stats prints them."), { skill: "research" });
    } else await withFactoryLock("stats", () => insights.refresh(), { logger });
    for (const it of queue.load().items.filter((x) => queue.LIVE.has(x.status))) {
      const s = it.stats || {};
      const nums = ["views", "reach", "likes", "comments", "shares", "saves", "avgWatchS", "skipRate"].filter((k) => Number.isFinite(s[k])).map((k) => `${k} ${s[k]}`);
      const said = it.missingAt ? `not on the account (seen missing ${it.missingAt.slice(0, 10)})` : nums.length ? `${nums.join(", ")} (read ${String(s.readAt).slice(0, 16)}, ${s.source})` : "no numbers yet";
      console.log(`${String(it.postedAt || it.shareClickedAt || "").slice(0, 10)} ${it.id || it.key}${it.permalink ? `\n          ${it.permalink}` : ""}\n          ${said}`);
    }
    const block = insights.statsBlock();
    if (block) console.log(`\n${block}`);
    return;
  }

  if (flag("task")) {
    const ds = require("./lib/directorSession");
    const skill = opt("task", "");
    let dir;
    try { dir = ds.newTask(skill, opt("note", "")); } catch (e) { console.error(e.message); return void (process.exitCode = 2); }
    console.log(`task: ${dir}`);
    return void (process.exitCode = await ds.direct(dir, { skill }));
  }

  if (flag("publish")) {
    if (!flag("dry") && !require("./lib/checkpoints").settings().post) return void logger.info("Instagram: posting is off in the studio (Home's Posting to Instagram tile): nothing is posted and no browser is opened. node run.js --publish --dry rehearses a post.");
    return void (await factory.publishDue({ dryRun: flag("dry"), id: opt("id") }));
  }

  console.log(fs.readFileSync(__filename, "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*?/, "").replace(/^ \* ?/gm, ""));
}

// Windows does not pass Ctrl+C to hidden children: stop them (and release the lock) on the way out. (SIGHUP
// is the console window closing: Windows ends the process about 10 s later, time enough to stop them)
// A run that was stopped exits 130 however it ended, so a script or scheduler never reads it as done.
let signalled = false;
for (const sig of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) {
  process.once(sig, () => {
    signalled = true;
    logger.warn(`Factory: ${sig}; stopping the agent and its renders.`);
    try { require("./lib").stop(); } catch { /* exiting anyway */ }
    setTimeout(() => process.exit(130), 1500).unref();
  });
}

main().then(() => process.exit(signalled ? 130 : process.exitCode || 0)).catch(async (e) => {
  // (one line on the screen; the stack goes to the log file only, for a bug report)
  console.error(`Factory run failed: ${String(e?.message || e).split("\n")[0]}`);
  for (const t of logger.transports) if (t.name === "console") t.silent = true;
  logger.error(`Factory run failed: ${e?.stack || e}`);
  process.exit(signalled ? 130 : 1);
});
