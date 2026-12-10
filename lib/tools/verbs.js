/**
 * The toolbox's verbs (lib/tools/index.js runs them). A verb is
 * { usage, line (TOOLS.md), doc (help <verb>), meter ("calls" | a unit, metered by config.js budgets.tools), units
 * (args, ctx) -> the units this call needs, run(args, { ws }) -> { text, files, units, code } }. The job's files (the
 * storyboard, the voice, the brief) are read beside the workspace (<job>/agent-pdoom), as every stage reads them.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const config = require("../../config");
const { within } = require("../util/paths");

const LIB = path.resolve(__dirname, "..");
const jobOf = (ws) => (path.basename(ws) === "agent-pdoom" ? path.dirname(ws) : ws);
const readText = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const slash = (f) => path.resolve(f).split(path.sep).join("/");
/** An RSS or Atom feed's text as { title, items: one line an item, its title, day and address }, newest 30; null for no feed. */
function feedOf(xml) {
  const s = String(xml ?? "");
  const tag = (x, t) => (new RegExp(`<${t}\\b[^>]*>(?:\\s*<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>\\s*)?</${t}>`).exec(x)?.[1] || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const items = [...s.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/g)].slice(0, 30).map(([it]) => {
    const day = tag(it, "pubDate") || tag(it, "updated") || tag(it, "published"), link = tag(it, "link") || /<link\b[^>]*href="([^"]+)"/.exec(it)?.[1] || "";
    return `- ${tag(it, "title") || "untitled"}${day ? ` (${day})` : ""}${link ? `: ${link}` : ""}`;
  });
  return items.length ? { title: tag(s.replace(/<(item|entry)\b[\s\S]*$/, ""), "title"), items: items.join("\n") } : null;
}
const refuse = (msg) => Object.assign(new Error(msg), { refused: true });
const MEDIA_HEAD = "The page's pictures and videos";
const opt = (args, name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const words = (args) => args.filter((a, i) => !a.startsWith("--") && !(i && args[i - 1].startsWith("--"))).join(" ").trim();
function answerOf(args, ws) {
  const file = path.resolve(ws, args[1] || "");
  if (!args[1] || !fs.existsSync(file)) throw refuse("record takes the JSON file you wrote the answer in");
  try { return require("../util/json").parseJson(fs.readFileSync(file, "utf8")); } catch (e) { throw refuse(`the answer does not read: ${e.message}`); }
}
/** Whether a capture of workspace `ws` recorded address `u` (as any piece, else as a piece of `kind`) in its grabbed.jsonl, as it stands now. */
function capturedIn(ws) {
  const rows = readText(path.join(ws, "grabbed.jsonl")).split("\n").filter((l) => l.startsWith('{"by":"capture"')).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  return (u, kind) => rows.some((r) => (r.url === u || (!kind && r.page === u)) && (!kind || r.kind === kind));
}
const storyboard = (ws) => readJson(path.join(jobOf(ws), "storyboard.json")) || refuse("no storyboard.json in the job yet (<job>/storyboard.json, the folder above this workspace): write it as node run.js help voice shows");
/** The job's story as the stages read it: source.md's title and text, brief.json, its links. */
function article(ws) {
  const job = jobOf(ws);
  let src = "";
  try { src = fs.readFileSync(path.join(job, "source.md"), "utf8"); } catch { /* none yet */ }
  const own = readJson(path.join(job, "own.json"));
  const brief = { ...(readJson(path.join(job, "brief.json")) || {}), ...(Array.isArray(own) ? { own } : {}) };
  return { slug: path.basename(job), title: (src.match(/^# (.*)/) || [])[1] || "", text: src.replace(/^# .*\n+/, ""), brief, links: [] };
}
function filmOf(args, ws) {
  const f = path.resolve(ws, words(args) || "out/reel.mp4");
  if (!within(ws, f)) throw refuse("name a film inside this workspace");
  if (!fs.existsSync(f)) throw refuse(`no film at ${path.relative(ws, f)}: node run.js film join makes out/film-silent.mp4, then sound out/reel.mp4`);
  return f;
}

/**
 * The job a verb works on: --job's (a path, or its name in state/jobs), else the workspace's. Refused for one not there,
 * and for the factory folder itself (a chat's command with no FACTORY_WORKSPACE: a caption kept there reaches no job).
 */
function jobArg(args, ws) {
  const named = opt(args, "job");
  if (!named && path.resolve(jobOf(ws)) === path.resolve(LIB, "..")) throw refuse("no job here: put FACTORY_WORKSPACE=<the job's workspace> in front of the command (job new printed it), or name the job with --job <job>");
  if (!named) return jobOf(ws);
  const { JOBS, TASKS } = require("../directorSession");
  const job = path.join(JOBS, path.basename(path.resolve(named)));
  // (a session reaches its own job only: a film's workspace names no other job, and of the tasks only a post's names one)
  if (within(JOBS, ws) && path.relative(JOBS, ws).split(path.sep)[0] !== path.basename(job)) throw refuse("--job names another job: a film's verbs work on its own job only (leave --job out)");
  if (within(TASKS, ws) && !/^\d{4}-\d{2}-\d{2}-post-/.test(path.basename(ws))) throw refuse("--job: only a post task names a job");
  if (!fs.existsSync(job)) throw refuse(`no job "${named}" in state/jobs: name it as job new printed it, or leave --job out for this workspace's`);
  return job;
}

// The job's (or task's) note that no browser was connected to Claude in Chrome (the chrome verb), read by job status.
const CHROME_NOTE = "chrome.md";

const notesOf = (space, beat) => (beat ? readText(path.join(space, "out", "beats", beat, "notes.md")) : "");

/** The id of the beat (`beats`: [{ id, from, to }]) second `t` falls in, else the nearest (a tail past the last: the last), "" with none. */
const beatAt = (beats, t) => {
  const gap = (b) => (t < b.from ? b.from - t : t >= b.to ? t - b.to : 0);
  return beats.reduce((a, b) => (!a || gap(b) < gap(a) ? b : a), null)?.id || "";
};

/**
 * The near-empty still holds of a film (filmCheck.filmHolds; its close held still spared), each on the beat (`beats`: [{ id, from, to }]) its middle falls in, with its accepted reason.
 */
function filmHolds(video, beats, job, space) {
  const fc = require("../filmCheck"), ctx = fc.holdContext(job);
  const spare = { closeFrom: fc.closeFrom(job, require("../util/media").probe(video).seconds) };
  return fc.unspared(fc.filmHolds(video), spare).map((h) => {
    const mid = (h.from + h.to) / 2, beat = beatAt(beats, mid);
    return { beat, ...h, ...(fc.holdReason(notesOf(space, beat), ctx) || {}) };
  });
}

const holdLine = (h) => `${h.beat ? `${h.beat} ` : ""}${h.from.toFixed(1)}-${h.to.toFixed(1)} s${Number.isFinite(h.at) ? ` (film ${(h.at + h.from).toFixed(1)}-${(h.at + h.to).toFixed(1)} s)` : ""}`;
const standingLine = (h) => `NEAR-EMPTY STILL HOLD ${holdLine(h)}: at most ${Math.round(h.ink * 100)}% of the read zone carries strong detail, and nothing in it moves, for ${(h.to - h.from).toFixed(1)} s, with no accepted reason (fill the beat, or excuse the hold in its out/beats/<beat>/notes.md: held on purpose: "<a clause of ask.md or out/chosen.md, quoted>": why)`;

/**
 * A factory command run as the session would run it, in the workspace: its stdout, its exit (2 a refusal). A node tool
 * reads the keys it needs from .env itself; any other program (bun, running the film's own scene code) gets none.
 */
function exec(file, args, ws, { bin = process.execPath, env = {} } = {}) {
  const base = bin === process.execPath ? process.env : require("../util/proc").childEnv();
  const r = spawnSync(bin, [file, ...args], { cwd: ws, env: { ...base, FACTORY_WORKSPACE: ws, ...env }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  if (r.error) throw r.error;
  const code = r.status === 0 ? 0 : r.status === 2 ? 2 : 1;
  return { text: [r.stdout, code ? String(r.stderr || "").trim().split("\n").slice(-3).join("\n") : ""].filter((s) => s && s.trim()).join("\n"), code };
}
/** What the looks of a gate run on (the configured agent, else Claude Code's judge model): their fresh sessions share the maker's agent, so a pass is not an independent reviewer's. */
function judgeIdentity() {
  const agent = String(config.models.directorAgent || "").trim();
  return { agent: agent || "Claude Code", model: agent ? "" : require("../opus").stage("judge").model || config.models.model || "", fresh: true, independent: false };
}

/** Where job `job` stands (job status): a line each, then the latest film pass's defects and the files to re-read. */
function jobStatus(job) {
  const ws = path.join(job, "agent-pdoom"), has = (f) => fs.existsSync(path.join(job, f));
  const brief = readJson(path.join(job, "brief.json")) || {};
  const beats = readJson(path.join(ws, "out", "beats.json"));
  const stillsOf = (id) => { try { return fs.readdirSync(path.join(ws, "out", "hf", id)).filter((f) => /\.(png|jpe?g)$/i.test(f)).length; } catch { return 0; } };
  const round = (v) => `pass ${v.round}: ${(v.root_causes || []).length} defect(s), overall ${v.overall}, ai_look ${v.ai_look} (a record)`;
  const c4 = require("../filmJudge").verdicts(path.join(job, "out", "c4")).filter(Boolean);
  const last = c4.at(-1);
  // (the owner's checkpoint answers: a resumed session must reconcile these before continuing, not repeat a rejected choice)
  const decisions = (() => {
    try {
      return fs.readdirSync(path.join(job, "decisions")).filter((f) => f.endsWith(".json")).map((f) => {
        try {
          const id = f.replace(/\.json$/, ""), d = JSON.parse(fs.readFileSync(path.join(job, "decisions", f), "utf8"));
          const when = Date.parse(d.at);
          const bits = [`${id}${Number.isFinite(when) ? ` (${new Date(when).toISOString().slice(0, 16).replace("T", " ")} UTC)` : ""}: ${d.choice || d.by || "undecided"}`];
          if (d.note) { const n = String(d.note); bits.push(n.length > 400 ? `note: ${n.slice(0, 400)}… (+${n.length - 400} more: open ${slash(path.join(job, "decisions", f))})` : `note: ${n}`); }
          if (d.edit && typeof d.edit === "object") { const ks = Object.keys(d.edit); if (ks.length) bits.push(`treatment edits: ${ks.slice(0, 10).join(", ")}${ks.length > 10 ? ", …" : ""} (open ${slash(path.join(job, "decisions", f))} for values)`); }
          return { when: Number.isFinite(when) ? when : Infinity, line: bits.join(" — ") };
        } catch { return null; }
      }).filter(Boolean).sort((a, b) => a.when - b.when).map((x) => x.line);
    } catch { return []; }
  })();
  // (the window is the whole plan's, other sessions included: the reel's own sessions' spend is told beside it)
  const win = (() => {
    const { calls, window: w } = require("../directorSession").readStream(job);
    const own = calls.reduce((n, c) => n + c.costUsd, 0);
    return [w && `plan window: ${Math.round(w.used * 100)}% of the 5-hour window, account-wide, used while this reel ran (paused at ${Math.round(config.budgets.windowStop * 100)}% of the window)`, own > 0 && `this reel's own sessions: $${own.toFixed(2)}`].filter(Boolean).join("; ");
  })();
  const parked = (() => { try { return require("../queue").load().items.find((it) => it.dir && path.resolve(it.dir) === path.resolve(job))?.parked?.note || ""; } catch { return ""; } })();
  // (every grabbed piece in one picture, used or not: a director who opened a few never sees the rest otherwise; a sheet that fails never fails the status)
  const material = (() => {
    try {
      const s = require("../materialLedger").sheet(ws);
      if (!s) return "";
      const p = s.parts, built = p["cut-out"] + p.ground;
      const thin = p.page > built || p["cut-out"] < 4 ? `\nPARTS: ${p.page} page(s) or screen(s) against ${p["cut-out"]} cut-out(s) and ${p.ground} ground(s): a scene is built, never a screenshot: its subject cut out (lift), a ground, a prop that acts, type on a surface; a page proves a fact and is on screen only when it is the news (prep step 3)` : "";
      return `material: ${slash(s.file)}: ${s.pieces} piece(s), ${s.used} loaded by a beat's page; parts: ${Object.entries(p).map(([k, n]) => `${n} ${k}`).join(", ")}; ${s.moving} moving, ${s.movingUsed} of them loaded${thin}`;
    } catch (e) { return `material: the sheet was not made (${String(e.message).slice(0, 160)})`; }
  })();
  // (the brand's own mark and covers are staged in the workspace at job new: nobody grabs them, a builder loads them from public/media)
  const own = (() => { try { return fs.readdirSync(path.join(ws, "public", "media", "brand")); } catch { return []; } })();
  const walls = require("../grab").walls(ws);
  const stepsLine = (() => {
    try {
      const st = require("../directorSession").step(job), mark = { done: "done", now: "NOW", next: "next" };
      return `${st.steps.map((x) => `${x.title} ${mark[x.state]}`).join(" > ")}${st.now === null ? "" : `; a resumed session goes on in: ${st.next}`}`;
    } catch { return "unknown"; }
  })();
  return [
    `job: ${slash(job)}`,
    `steps: ${stepsLine}`,
    `brief: ${["form", "frame", "seconds", "voice", "music"].filter((k) => brief[k]).map((k) => `${k} ${brief[k]}`).join(", ") || "as source.md says"}${brief.footage?.length ? `; ${brief.footage.length} footage file(s)` : ""}${brief.examples?.length ? `; ${brief.examples.length} example(s)` : ""}`,
    `beats: ${Array.isArray(beats) ? `${beats.length} (${beats.map((b) => `${b?.id}: ${stillsOf(b?.id)} still(s)`).join(", ")})` : "no out/beats.json yet"}`,
    ...(material ? [material] : []),
    ...(own.length ? [`the brand's own mark and covers, already in the workspace (never grab them from its site): ${own.map((f) => slash(path.join(ws, "public", "media", "brand", f))).join(", ")}`] : []),
    ...(has(CHROME_NOTE) ? [readText(path.join(job, CHROME_NOTE)).trim()] : []),
    ...(walls.length ? ["walls this job already met (a grab of that site is refused until the owner signs in, but a page under a logged-out wall, a post under a walled profile, is tried; do not scout the rest again):", ...walls.map((w) => `- ${w.host} (${w.mode}, ${w.at.slice(0, 16).replace("T", " ")} UTC): ${w.why}`)] : []),
    `film judge (optional): ${c4.map(round).join("; ") || "no pass"}`,
    `decisions: ${decisions.length ? decisions.join("; ") : "none yet (no checkpoint answered)"} — reconcile each before continuing`,
    ...(parked ? [parked] : []),
    ...(win ? [win] : []),
    `end: ${has("failed.md") ? "failed (failed.md)" : has("reel.mp4") ? (has("caption.txt") ? "reel.mp4 and caption.txt" : "reel.mp4 mixed, no caption yet") : "no reel yet"}`,
    ...(last?.root_causes?.length ? [`the latest film pass's defects (pass ${last.round}):`, ...(last.root_causes || []).map((c) => `- ${c.beat || "the whole film"}${c.at ? ` (${c.at})` : ""}: ${c.cause}${c.fix ? ` FIX: ${c.fix}` : ""}`)] : []),
    ...["agent-pdoom/out/beats.json"].map((f) => `${has(f) ? "file" : "none yet"}: ${slash(path.join(job, f))}`),
  ].join("\n");
}

// (a wrapped tool's usage is its own USAGE, read when printed: the verb's doc never drifts from the tool's real flags)
const command = (file, line, doc = "") => ({ get usage() { return String(require(path.join(LIB, file)).USAGE).replace(/^node \S+ /, ""); }, line, doc, run: (args, { ws }) => exec(path.join(LIB, file), args, ws) });

/** The characters a hook's audition spends (`script`: voice.scriptOf's): config.voice.hookTakes takes of the hook lines. */
const hookUnits = (script) => {
  const voice = require("../voice"), n = require("../voiceAudition").hookCount(script.map((s) => voice.stripTags(s.text)));
  return script.slice(0, n).reduce((a, s) => a + s.text.length, 0) * config.voice.hookTakes;
};

// (the opening of a page research prints, enough to tell what it holds)
const RESEARCH_GIST = 400;

/** The smallest valid input of each format a verb's doc shows (tests/tools.test.js runs each through the reader that takes it). */
const EXAMPLES = {
  storyboard: { scenes: [
    { beat: "hook", voiceover: "Your cache lies", perform: { feel: "dry", intensity: 4, stress: ["lies"] } },
    { beat: "hook", voiceover: "to every visitor.", perform: { feel: "a held doubt", intensity: 3, stress: ["every"] } },
    { beat: "fix", voiceover: "One header ends it.", perform: { feel: "a plain correction", intensity: 3, stress: ["One"] }, what: "the header in the docs", hero: "material/docs.png" },
  ] },
  doodle: { direction: { gold: "gold-villain-numbers: every number an object on paper; gold-noun-collage: a cut-out a noun", frame: "a cut-out subject on a felt or paper ground, a hand or prop acting on it, the figure set big into it", look: "black ink on warm paper, one grey; real things cut out, big", moment: "2.1 s: 45% lands alone, then nothing moves", eye: "the darkest shape, always", motion: "heavy things slam and settle", grounds: "paper, dark for the proof", avoid: "glow, rounded cards, centred type" }, shots: [{ items: [{ pic: "material/demo.mp4", box: [0, 180, 540, 620] }, { type: "WATCH THE CURSOR", at: [28, 40], size: 46, look: "bold" }, { move: [120, 700, 330, 460] }, { note: "push in as it clicks", at: [40, 840], to: [330, 470] }] }, { items: [{ frame: [0, 0, 540, 960], fill: "dark" }, { type: "45%", at: [40, 300], size: 230, look: "ink" }, { note: "slams on 'forty-five',\n4 f shake", at: [60, 620], to: [200, 560] }] }, { items: [{ pic: "material/post.png", box: [40, 220, 460, 520], plain: true }, { shape: "rect", box: [60, 760, 440, 60], fill: "hatch" }, { note: "racks into focus,\nsaid words lit", at: [60, 110], to: [220, 240] }] }] },
  board: { shots: [{ beat: "hook", picture: "material/demo.mp4", kind: "footage", carry: "the cursor's motion" }, { beat: "hook", picture: "type: 45%", kind: "type", carry: "cut" }, { beat: "proof", picture: "material/post.png", kind: "post", carry: "" }] },
  bed: { parts: [{ from: 0, to: 12.95, at: 0, under: 10 }, { from: 13.8, to: 27.5, at: 70.59, under: 9 }, { from: 27.5, to: 39.7, at: 100.2, under: 7 }] },
  look: { overall: 7, axes: { hook: { score: 6, evidence: "a title card first, the product at 2.4 s", fix: "open on the product" }, story: 7, motion: 7, "brand-world": 7, material: 6, "frame-fill": 7, craft: 7, type: 7, sound: 7, legibility: 7, authenticity: 6, ai_look: 6 }, ask: [{ clause: 1, delivered: true, evidence: "the app is on screen at 4 s" }], root_causes: [{ rank: 1, beat: "b1-hook", at: "0-2.4 s", cause: "no real material in the first 2 s", fix: "open on the app" }] },
};
/** A doc's closing example: `what` it is the format of, `x` one valid value of it. */
const example = (what, x) => `

Example ${what}: ${JSON.stringify(x)}`;

const VERBS = {
  job: {
    skills: ["prep", "build"],
    usage: "new --request <request.json> | status [--job <job>]",
    line: "new makes a film's job folder from a make request, state/jobs/<date>-reel-<slug>-<id>/: source.md, brief.json, ask.md and the film engine's workspace (agent-pdoom), listed in the studio, and prints both paths; status prints where a film stands (its steps, Idea to Done, and where a resumed session goes on; its brief, beats and stills, its material sheet out/material.jpg: each grabbed piece with its pixels, used or unused, the film verdicts, the render, the reel or its held or failed note), the latest root causes and the path of out/beats.json",
    doc: "new: the request is the JSON --make --request reads (lib/make.js requestOf, checked the same): `brief` the owner's own words verbatim, `idea` your own idea only where they gave none (with picks.idea: why), any of url, app, form, frame, frames, seconds, voice, music, goal, audience, creative, ad, footage, examples, market (up to 2 other accounts' reels the film takes after, [{url, why}]: the owner's as their why says; one you pick, named in picks, its subject, story and structure retold, never their words, footage or look), and `picks`: { <field>: \"<why>\" } for every field you chose yourself (the owner's fields carry none). Every field left empty is filled from the channel and named in picks; one with no idea is refused (node run.js idea prints what to pick from). source.md is `# <title>` then the idea and the page; brief.json holds the request; ask.md the owner's ask, then the system's pick, each with why. With `ad: true` the film is an ad (a paid placement), so its material and music are licence-clean only (lib/campaign.js ad); without it, any web material and music. The workspace is a fresh copy of the film engine in the request's frame, with the channel's brand kit: run every other verb with FACTORY_WORKSPACE set to it (a session the launcher starts has it set). The job is in the ledger as being made, so the studio lists it. node run.js --make --request <file> makes its job the same way, then starts its director session. status: read it first after a compaction or a resume. --job names the job (a path, or its name in state/jobs; default the workspace's).",
    run: async (args, { ws }) => {
      if (args[0] === "status") {
        const job = jobArg(args, ws), ds = require("../directorSession");
        // (where the film stands first: a long ask past the print cap then moves only the orientation's tail to a file)
        return { text: typeof ds.orientation === "function" ? [jobStatus(job), ds.orientation(job)].join("\n\n") : jobStatus(job) };
      }
      if (args[0] !== "new" || !opt(args, "request")) throw refuse("job takes `new --request <request.json>` or `status`");
      const director = require("../directorSession"), make = require("../make");
      // (the first job on a copy whose setup never linked them: every agent finds the skills where it looks)
      director.linkSkills();
      let made;
      try {
        const r = make.requestOf(make.rawOf(["--request", path.resolve(ws, opt(args, "request"))]), { channel: config.channel });
        if (r.channel) throw new Error("job new makes the job on this copy's channel: a request for another channel is --make's");
        made = director.newJob(make.jobOf(r));
      } catch (e) { throw refuse(e.message); }
      const none = require("../doctor").noChannel(config) ? "\nthis copy has no channel yet (no channel.json): the film has no brand, persona or house rules. Tell the owner: the studio's onboarding sets it up (npm start), or node run.js --make \"<brief>\" --url <page> sets one up from the page" : "";
      return { text: `job: ${made.dir}\nworkspace: ${made.ws}${none}`, files: [path.join(made.dir, "source.md"), path.join(made.dir, "brief.json"), path.join(made.dir, "ask.md")], ws: made.ws };
    },
  },
  research: {
    skills: ["prep", "research", "onboard"],
    usage: "<url> [<url> ...]",
    line: "reads public pages as text into research/, a YouTube video as its Most Replayed moments with the words said there (a page read once is never fetched again in this make)",
    doc: "Each page through the factory's page reader (public addresses only), written to research/<key>.md with its title and address, the site's menus left out (said so), an FAQ's folded answers kept, and at its end the page's pictures and videos by file address (grab <address> <out> --from <the page>); a page already there is read from it. Each prints its title, its opening and its file: Grep the file for a claim's words, or Read a window of it. An RSS or Atom feed gives its newest items, each its title, day and address. A YouTube video gives its views, its top 3 Most Replayed moments (its first and last 5% skipped, heat relative to its own top, none under too few views) with the words its captions say there, and under 3 minutes its lines with their seconds, to map its beats: idea evidence, never material. Search the web yourself for what to read.",
    run: async (args, { ws }) => {
      const urls = args.filter((a) => /^https?:\/\//i.test(a));
      if (!urls.length) throw refuse("research takes one or more page addresses");
      const { researchFile } = require("../research");
      const out = [], files = [];
      for (const url of urls) {
        const file = researchFile(ws, url);
        if (!fs.existsSync(file)) {
          // (a video: its Most Replayed and the words said there, else the page as text)
          const video = require("../webMaterial").youtubeOf(url) ? await require("../replayed").videoPage(url).catch(() => null) : null;
          const page = video ? null : await require("../util/pageFetch").fetchPage(url).catch(() => null);
          // (a feed is no page to the page reader: its items read instead)
          const feed = video || page?.text ? null : feedOf((await require("../util/pageFetch").getRaw(url, { accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.1" }))?.text);
          if (!video && !page?.text && !feed) { out.push(`- ${url}: nothing worth reading there (walled: a pick's demand on it is read to its judge as unread)`); continue; }
          fs.mkdirSync(path.dirname(file), { recursive: true });
          if (video) fs.writeFileSync(file, video);
          else if (feed) fs.writeFileSync(file, `# ${feed.title || url}\n\n${url}\n\n${feed.items}\n`);
          else fs.writeFileSync(file, `# ${page.title || url}\n\n${page.url || url}${page.publishedAt ? ` (${page.publishedAt.slice(0, 10)})` : ""}\n${page.cut ? `[${page.cut}]\n` : ""}\n${page.text}\n${page.truncated ? "\n[PARTIAL: the page continues past 6,000 characters — this file is not the whole source. Narrow the read (an anchor or section address) and fetch the rest before treating the page as fully reviewed.]\n" : ""}${page.media ? `\n## ${MEDIA_HEAD}: grab <file address> <out> --from ${page.url || url}\n${page.media.map((m) => `- ${m.kind} ${m.src}${m.w ? ` ${m.w}${m.h ? `x${m.h}` : ""} px as the page states` : ""}${m.alt ? ` "${m.alt}"` : ""}`).join("\n")}\n` : ""}`);
        }
        const saved = fs.readFileSync(file, "utf8"), lines = saved.split("\n"), [text, media = ""] = saved.split(`## ${MEDIA_HEAD}`);
        const body = text.split("\n").slice(3).join(" ").replace(/\s+/g, " ").trim(), listed = media.split("\n- ").length - 1;
        // (a gist and the file: a page Read whole fills the context and rides back into every compaction)
        out.push(`- ${url}: ${lines[0].slice(2, 100)}${/\[PARTIAL:/.test(saved) ? " (partial: the page continues past 6,000 chars)" : ""}${listed ? ` (${listed} picture/video file address(es) at its end)` : ""}\n  ${body.length > RESEARCH_GIST ? `${body.slice(0, RESEARCH_GIST).trimEnd()}...` : body}\n  (${lines.length} lines in its file below: Grep it for a claim's words, or Read a window of it by offset)`);
        files.push(file);
      }
      return { text: out.join("\n"), files };
    },
  },
  facts: {
    skills: ["prep"],
    usage: "[facts.json]",
    line: "checks each fact's span against the story and the pages read: facts.checked.json keeps the ones that hold",
    doc: "facts.json: [{ say, tier: \"story\"|\"known\", source, ref? }]. A story fact must quote source.md or a page in research/; a known fact names its page in ref (the research file's name without .md) and must quote that page. Every number it says must be in its own span. Dropped facts are named with why. Only these facts reach the screen and the voice, as written. Words inside placed material (a capture, a page, footage) are that material's, a claim of this film only where it points at them. \"I\" or \"we\" is the form's (lib/forms.js firstPerson): the owner telling their own story, the brand of its own product; any other film names who did it.",
    run: (args, { ws }) => {
      const raw = readJson(path.resolve(ws, words(args) || "facts.json"));
      const facts = Array.isArray(raw) ? raw : raw?.facts;
      if (!Array.isArray(facts)) throw refuse("facts takes a JSON file of [{ say, tier, source }] (facts.json)");
      const a = article(ws);
      const dir = path.join(ws, "research");
      const saved = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      const pages = saved.map((f) => fs.readFileSync(path.join(dir, f), "utf8"));
      // (a known fact quotes the research page its ref names: each research markdown file is a reference record)
      const reference = saved.filter((f) => f.endsWith(".md")).map((f) => ({ title: path.basename(f, ".md"), text: fs.readFileSync(path.join(dir, f), "utf8") }));
      const kept = require("../facts").checkFacts({ ...a, text: [a.text, ...pages].join("\n\n"), reference }, facts);
      fs.writeFileSync(path.join(ws, "facts.checked.json"), JSON.stringify(kept, null, 2));
      const held = new Set(kept.map((f) => f.say));
      return { text: `${kept.length} of ${facts.length} facts hold.${facts.filter((f) => !held.has(f?.say)).map((f) => `\n- dropped: ${String(f?.say).slice(0, 120)}`).join("")}`, files: ["facts.checked.json"] };
    },
  },
  capture: {
    skills: ["prep"],
    usage: "--page <url> [<url> ...] | --app [<address>]",
    line: "captures pages (desktop, card and mobile shots, share image, page video, the article's own largest pictures at native size) or the product's running app",
    doc: "Pages are captured as a logged-out visitor sees them, each page once, into capture/<n>/; each piece's line gives its pixels against the film's frame; the channel's configured product pages (config.js channel.product.pages) ride along when the product is the film's subject (a product or release form); a page's own pictures are its article's (never a sidebar, a footer or related posts), none under the frame's short side on its long side; --app captures the running app (config.js channel.product.app, or the address given) signed in, its parts in app.boxes.json; every email address on it and channel.product.hide's words are blurred in the frames; a test account (channel.product.demo true) lets grab --app --do steps change it (never pay, delete the account, sign out).",
    run: async (args, { ws }) => {
      const out = path.join(ws, "capture", String(Date.now()));
      const job = jobOf(ws);
      // (page and app captures share one handoff: the engine's load paths, the job material manifest and the ledger.
      // A handoff failure fails the capture: a success-shaped result with nothing staged is worse than a retry.)
      // (under one lock, the ledger read again: scouts capturing at once never record a page twice; the app, a new state each time, always is)
      // shortcut: two scouts that start one page's capture at once both still capture it; the second records nothing.
      const stage = (got) => require("../util/disk").withLock(path.join(ws, "tools", ".capture.lock"), () => {
        const mdir = path.join(job, "assets"), mfile = path.join(mdir, "assets.json");
        let cur = [];
        try { cur = JSON.parse(fs.readFileSync(mfile, "utf8")); if (!Array.isArray(cur)) cur = []; } catch { /* none yet */ }
        // (an id names one file in the workspace: a capture of another address under a staged id would show its pixels under the first one's url, title and credit)
        const clash = got.find((a) => a?.id && cur.some((c) => c?.id === a.id && c.url !== a.url));
        if (clash) throw refuse(`${clash.id} is already staged for ${cur.find((c) => c?.id === clash.id).url}: ${clash.url} was not staged under it`);
        try {
          require("../agentWorkspace").placeAssets(ws, got.filter((a) => a?.file));
          fs.mkdirSync(mdir, { recursive: true });
          const ids = new Set(cur.map((a) => a?.id));
          const add = got.filter((a) => a?.id && !ids.has(a.id));
          if (add.length) fs.writeFileSync(mfile, JSON.stringify([...cur, ...add], null, 2));
        } catch (e) { throw new Error(`the capture was not staged into the render workspace (${e.message}): free disk space or fix permissions, then capture again`); }
        const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./i, ""); } catch { return ""; } };
        const at = new Date().toISOString();
        // (its native pixels ride along: the material sheet and the fill line read them; an ad's share image keeps the licence it was checked under)
        const recorded = capturedIn(ws);
        for (const a of got.filter((x) => x.file && (/^app/.test(x.kind) || !recorded(x.url, x.kind)))) fs.appendFileSync(path.join(ws, "grabbed.jsonl"), `${JSON.stringify({ by: "capture", kind: a.kind, file: path.relative(ws, a.file).split(path.sep).join("/"), url: a.url, page: a.page || a.url, credit: a.credit || hostOf(a.page || a.url), ...(a.width && a.height ? { width: a.width, height: a.height } : {}), ...(a.licence ? { licence: a.licence } : ["desktop", "card", "mobile", "post"].includes(a.kind) ? { licence: "a capture of a public page or post, as commentary on it" } : a.kind === "app" || a.kind === "app-video" ? { licence: "the product's own app, captured from its owner's session" } : {}), grabbedAt: at })}\n`);
      });
      const fill = (a) => require("../frame").fillLine(a.width, a.height, require("../frame").jobFrame(ws));
      if (args.includes("--app")) {
        const url = opt(args, "app") || require("../appCapture").appUrl();
        if (!/^https?:\/\//i.test(url)) throw refuse("--app takes the app's address: --app <url>");
        const got = await require("../appCapture").captureApp(url, path.join(out, "app"));
        const assets = [{ id: "app", kind: got.kind, url, title: `the product's running app at ${url}`, file: got.file, width: got.width, height: got.height }];
        stage(assets);
        return { text: `the app at ${url}: ${fill(got) || `${got.width}x${got.height}`}`, files: [got.file] };
      }
      const links = args.filter((a) => /^https?:\/\//i.test(a));
      // (the channel's configured product pages ride along only when the product is the film's subject: the doctor
      // requires them for product-form claims, and page-rebuild evidence needs their DOM snapshots)
      // (once a job: a page this workspace already captured is never captured again on a later call)
      const done = capturedIn(ws);
      const ownForm = ["product", "release"].includes(require("../forms").FORMS[article(ws).brief.form]?.subject);
      const productPages = ownForm ? (config.channel.product?.pages || []).filter((u) => /^https?:\/\//i.test(u) && !links.includes(u)) : [];
      if (!links.length && !productPages.length) throw refuse("capture takes --page <url> ... or --app");
      const all = [...links, ...productPages].filter((u) => !done(u));
      if (!all.length) return { text: `already captured in this job: ${links.join(", ")} (job status draws every piece in its material sheet)` };
      const { FRAMES, jobFrame } = require("../frame");
      const got = await require("../assets").gatherAssets({ slug: "capture", title: "", text: "", links: all }, out, { maxPages: all.length, minImage: Math.min(...FRAMES[jobFrame(ws)]) });
      stage(got);
      // (skips are stdout, not just the log: a success-shaped result still says what it lacks)
      const skipped = (got.skipped || []).map((s) => `\n- skipped ${s.what}: ${s.why}`).join("");
      return { text: `${got.map((a) => `- ${a.id} (${a.kind}) ${a.title || a.url}${fill(a) ? `\n  ${fill(a)}` : ""}`).join("\n") || "nothing could be captured"}${skipped}`, files: got.map((a) => a.file).filter(Boolean) };
    },
  },
  vault: Object.assign(command("vaultTool.js", "the asset vault: footage, music, sound effects, transition clips and pictures by words or likeness, fetched into the workspace", "search: --sub and --pack narrow a kind; --travel <deg> and --hue #RRGGBB rank the transition clips whose travel and colour fit a cut first; --alpha, --loop, --minDur and --maxDur filter. batch: several kinds at once (--diverse spreads them). similar: the files most like one. fetch: into the workspace (--thumb: its preview only)."), { skills: ["prep"] }),
  media: Object.assign(command("openMedia.js", "searches the open collections (Openverse, Commons, NASA, archive.org, museums) at once"), { skills: ["prep"] }),
  // (the idea step grabs its pick's heroes too)
  grab: Object.assign(command("grab.js", "the media gate: any public file, page, clip or sound into the workspace, with its credit (the licence gate is inside)", "A picture's or clip's last line is its pixels against the film's frame. --at and --seconds take a clip's stretch of a video file or any video page; --audio its sound instead; --whole keeps every shot, move and its sound (never cut to one shot); --logo a brand's mark by its image file's address (SVG, PNG, JPEG, WebP), never a site's; --page and --quote capture a page (--light its light theme); --tz <IANA zone> (\"Asia/Kolkata\", \"America/Los_Angeles\") draws a post or a --record page's dates in that zone, so a captured post shows its own day, not the computer's; --record and --do record any public page logged out (scroll, wait, a click on a link or button; never typing, a form or a sign-in); --app the product's running app (any step; --dark or --light its theme); --from <url> brings in a capture Claude in Chrome saved of that page in the owner's own Chrome (a page behind a site's sign-in: its computer tool's zoom or screenshot with save_to_disk, the file under the temp folder's claude-chrome-screenshots-*; JPEG or PNG only; the saved file is deleted; a capture the capture verb made in your capture/ folder is taken the same way and kept; never blurred, so frame it past personal data)."), { skills: ["prep", "research"] }),
  lift: Object.assign(command("util/liftguard.js", "the lift gate: cuts a subject from a photo or clip (cut-out, matte per frame, the plate behind it, depth), or tracks one", "A photo: --box narrows the automatic cut to one subject of several (it fails where the subject and its background are alike), --point the thing under a point, --part the thing in its box (Segment Anything: an object on a background like it, a component), --poly your own outline in source px. A clip folder: the same on the frame at --at, written as --as <name>; --track follows four corners for a pinned plane, --follow a box, --camera the camera's own move. A video file directly in public/media/ (the speaker's media/aroll.mp4, any clip): --at <s> --seconds <n> (at most 8) cuts that stretch into frames, public/media/<clip>-<its first frame>/, and mattes its subject per frame; HF.cutout(host, 'media/<clip>-<frame>') plays it in front of a page's layers, words between standing behind the person. ENGINE.md section 7.1."), { skills: ["prep", "build"] }),
  models3d: Object.assign(command("models3d.js", "finds real 3D models (the open mirror, the Smithsonian's scans) as direct files for grab"), { skills: ["prep"] }),
  // (a gold study reads the shelf and watches its films too: read-only, nothing of a make)
  watch: Object.assign(command("watch.js", "watches any window of a library film or your render frame by frame, with its measured motion; --box crops a picture 1:1 at its native px, to see whether its words are sharp; --fill shows the film's frame as it fills from the picture (or its box), enlarged as the viewer sees it"), { skills: ["prep", "build", "gold-study"] }),
  transcribe: {
    skills: ["prep"],
    meter: "calls",
    usage: "<clip in the workspace> [--out <file>]",
    line: "what a clip says, as timed words: the speech of a talking head or any clip with sound heard (ElevenLabs Scribe with an OpenRouter key, else Whisper on this machine, free) into <clip>.words.json, so it can be cut on its words",
    doc: "Writes <clip>.words.json beside the clip (or --out <file>.json, inside the workspace): { file, seconds, language, tier, speech_share, words: [{ w, start, end }] }, the words in seconds from the clip's start, speech_share the fraction of the clip with speech (words under 0.3 s apart count as one run). Prints the speech share, the first 200 characters and the file. A clip with no sound or no speech, or a machine with no transcriber (no OpenRouter key and config.voice.local.hear empty), says so and still writes the file with empty words: cut such a clip as picture. A transcriber that fails (the local model's first download with no network) is a failure and writes nothing. A clip is heard whole (a cent or so with Scribe, free with Whisper). Cut on the words: take a line's run of words, start the cut a breath (about 0.08 s) before its first word's start and end it about 0.15 s after its last word's end, never into the neighbouring word, with node lib/util/ffguard.js ffmpeg -ss <from> -i <clip> -t <length>.",
    run: async (args, { ws }) => {
      const named = words(args), rel = (f) => path.relative(ws, f).split(path.sep).join("/");
      if (!named) throw refuse("transcribe takes a clip inside the workspace: node run.js transcribe footage/owner/<clip>");
      const clip = path.resolve(ws, named);
      if (!within(ws, clip)) throw refuse("name a clip inside this workspace");
      if (!fs.existsSync(clip) || !fs.statSync(clip).isFile()) throw refuse(`no clip at ${rel(clip)}`);
      // (a link out of the workspace is no clip inside it)
      if (!within(fs.realpathSync(ws), fs.realpathSync(clip))) throw refuse("name a clip inside this workspace");
      const asked = opt(args, "out");
      if (args.includes("--out") && !asked) throw refuse("--out takes a file");
      const out = path.resolve(ws, asked || `${named}.words.json`);
      if (!within(ws, out) || !/\.json$/i.test(out)) throw refuse("--out names a .json file inside this workspace");
      let got;
      try { got = await require("../transcribe").clipWords(clip); } catch (e) { if (e?.code === "NOT_MEDIA") throw refuse(e.message); throw e; }
      const { why, ...manifest } = got;
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, `${JSON.stringify({ file: rel(clip), ...manifest }, null, 2)}\n`);
      const text = got.words.map((x) => x.w).join(" ");
      return { text: why ? `${rel(clip)}: ${why}; ${rel(out)} written with no words` : `${rel(clip)}: speech on ${Math.round(got.speech_share * 100)}% of ${got.seconds} s (${got.language || "language unknown"}, ${got.tier}), ${got.words.length} words\nfirst words: ${text.slice(0, 200)}${text.length > 200 ? "..." : ""}\nwritten: ${rel(out)}`, files: [out] };
    },
  },
  shelf: {
    skills: ["gold-study", "prep", "build"],
    usage: "search [<words>] | open <slug> [--at <from>-<to>] | moments \"<words>\" [--n <count>]",
    line: "the gold shelf: every film ranked by how well its move, forms, story and study match the words (any word counts; none: the whole shelf); one film's study (its sound read in it; --at adds the rows of its beat sheet, moments and type tables in that window), sheet, hook strip, motion strip and video; or the gold moments (slug@from-to) whose breakdowns match words",
    doc: "`moments` ranks every named moment of every shelf film's breakdown (and its study's beat sheet where none is named), with its film's story, against the words: search by what the beat must make the viewer feel, never a device's name; watch one with `node run.js watch <slug> --at <from>-<to>`. `open` writes the study without its tables of rows (a row a moment: most of its words); `open <slug> --at <from>-<to>` prints the rows that fall in that window.",
    run: (args, { ws }) => {
      const shelf = require("../shelf");
      if (args[0] === "open") {
        const slug = args[1];
        const f = require("../library").film(slug);
        if (!f || !shelf.has(slug)) throw refuse(`no shelf film "${slug || ""}": node run.js shelf search <words> lists the slugs`);
        const gm = require("../goldMoments"), span = args.includes("--at") ? gm.spanOf(opt(args, "at")) : null;
        if (args.includes("--at") && !span) throw refuse("--at takes seconds: --at <from>-<to>");
        // (its study with its sound read, and its motion print drawn, written where the session can read them)
        const dir = path.join(ws, "out", "shelf");
        fs.mkdirSync(dir, { recursive: true });
        const study = require("../library").studyOf(f);
        if (study) fs.writeFileSync(path.join(dir, `${slug}-study.md`), `# ${slug}: ${f.title || ""}\n\n${study}\n\nIts beat sheet, moments and type rows are not here: shelf open ${slug} --at <from>-<to> prints a window's.\n`);
        const print = shelf.ensureMotion(slug);
        if (print) { try { require("../motionPrint").strip(print, path.join(dir, `${slug}-motion.png`)); } catch { /* no strip: the study still says how it moves */ } }
        const here = [`${slug}-study.md`, `${slug}-motion.png`].map((n) => path.join(dir, n)).filter((x) => fs.existsSync(x)).map((x) => path.relative(ws, x).split(path.sep).join("/"));
        return { text: `${slug}: ${f.why || f.title || ""}${span ? `\n${gm.studyRows(slug, span[0], span[1]) || `no row of its tables falls in ${opt(args, "at")} s`}` : ""}`, files: [...here, shelf.sheetPath(slug), shelf.hookPath(slug), f.video].filter(Boolean) };
      }
      if (args[0] === "moments") {
        const at = args.indexOf("--n");
        const n = at > 0 ? Math.max(1, Number(args[at + 1]) || 20) : 20;
        const want = words(args.slice(1));
        if (!want) throw refuse("name the words a moment should match");
        const found = require("../goldMoments").search(want, { n });
        return { text: found.length ? found.map((m) => `${m.slug}@${m.from}-${m.to}`).join("\n") : "no gold moment matches those words" };
      }
      const want = words(args.slice(args[0] === "search" ? 1 : 0));
      const library = require("../library");
      const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
      const rows = shelf.load().films.map((f) => {
        const v = library.film(f.slug), story = shelf.storyOf(f.slug);
        const line = `- ${f.slug} [${f.group}${f.forms.length ? `; ${f.forms.join(", ")}` : ""}]: ${f.device}${story ? ` Story: ${story}` : ""}`;
        // (the study's whole text is searched, never printed: open it)
        return { line, text: `${line} ${v?.title || ""} ${v?.why || ""} ${v?.promptFile ? read(v.promptFile) : ""}` };
      });
      const hits = want ? require("../goldMoments").rank(want, rows, (r) => r.text) : rows;
      return { text: hits.map((r) => r.line).join("\n") || "no shelf film matches those words" };
    },
  },
  kits: {
    skills: ["build"],
    usage: "[boards | motion | recipe <kit id> [--max] | parts <kit> | parts --kind <kind> | parts --move <move>]",
    line: "the film engine's kits the owner selected, one a line: id | medium | the owner's mark (keep, merge or upgrade) and the kit it belongs to | cost a frame | what it does (its card's DOES line: the material it takes, then what it does); or the lettered boards that show them all, the motion kits' strips (four to a page), a kit's plate as a ready shot (recipe: {kit, params}; --max each ranged dial at its top), or kits' parts, a line each (parts: a kit's own, every kit's that takes a kind of picture, or that does a move): kit.part | move | takes | job | fails | code (an HF move, a file and its function to port, a kit as one --alpha element) | composes",
    run: (args) => {
      const kits = require("../kits");
      if (args[0] === "parts") {
        const [a, v] = args.slice(1), vocab = `kinds: ${kits.KINDS.join(", ")}; moves: ${kits.MOVES.join(", ")}; kits: ${[...kits.moveIndex().kits].sort().join(", ")}`;
        // (a kit id and a kind can be one word, footage or type: the flag says which list it is)
        const ok = a === "--kind" ? kits.KINDS.includes(v) : a === "--move" ? kits.MOVES.includes(v) : !!a && !a.startsWith("--") && kits.moveIndex().kits.has(a);
        if (!ok) throw refuse(`parts <kit> | --kind <kind> | --move <move> (${vocab})`);
        const found = kits.partsBy([a, v]);
        if (!found.length) return { text: a.startsWith("--") ? `no studied part ${a === "--kind" ? "takes" : "does"} ${v} yet` : `${a} is not studied yet: ${kits.choiceOf(kits.cardsOf(a)[0])?.does || ""}` };
        return { text: [...new Set(found.map((x) => kits.staleLine(x.kit)).filter(Boolean)), ...found.map((x) => kits.partLine(x.kit, x.part))].join("\n") };
      }
      if (args[0] === "boards") return { text: "", files: kits.boards().map((b) => b.file) };
      if (args[0] === "motion") return { text: "", files: kits.motionBoards().map((b) => b.file) };
      if (args[0] === "recipe") {
        const id = args[1], shot = id && !id.startsWith("--") ? kits.recipeOf(id, { at: args.includes("--max") ? "max" : null }) : null;
        if (!shot) throw refuse(`no kit ${id || "named"} with a recipe: node run.js kits lists them`);
        // (what the card says after its JSON: the params left out as the plate's own drawing, a page's HF calls)
        const line = /^RECIPE \([^)]*\): (.*)$/m.exec(kits.cardText(id))[1], tail = line.slice(line.indexOf("{") + JSON.stringify(kits.recipeOf(id)).length).trim();
        return { text: `${JSON.stringify(shot)}${tail ? `\n${tail}` : ""}` };
      }
      const ms = (id) => (kits.costText(id) ? ` | ${kits.costText(id)}` : ""), score = (id) => (kits.scoreOf(id) ? ` | bench ${kits.scoreOf(id).overall}` : "");
      // (a card with no owner's mark is no selected kit: never listed)
      const rows = kits.catalog().map((k) => [k, kits.choiceOf(k.id)]).filter(([, c]) => c), first = new Map();
      // (a scene's later cards repeat its first card's DOES: said once, then only what their plate adds)
      const does = (k, c) => {
        const head = first.get(k.example);
        if (head && c.does.startsWith(head.does)) return `as ${head.id}${c.does.slice(head.does.length).replace(/^[.\s]*/, "; ")}`;
        if (!head) first.set(k.example, { id: k.id, does: c.does.replace(/ (Its plate: .*|\(its id sets .*\))$/, "") });
        return c.does;
      };
      return { text: rows.map(([k, c]) => `${k.id} | ${k.medium} | ${c.mark} (${c.kit})${ms(k.id)}${score(k.id)} | ${does(k, c)}`).join("\n") || "no plates here: node run.js --sync-library" };
    },
  },
  kit: Object.assign(command("kitClip.js", "one kit rendered alone as a clip for your timeline, in the brand style's colours and faces (never the kit's preview cast), its card's recipe with your params over it", "--params (a file or inline JSON) lies over the recipe (node run.js kits recipe <kit>): an object merged key by key, a list or a value replacing, null leaving a recipe param out (its demo picture or word). Files a param names (media/<file>) are read from --media (default ./material), the brand's own from its style (media/brand/<file>). --words is a voice take (voice.json) and --at the film second the clip starts at, so a param naming a spoken word lands on it; a word the take does not say in the clip's window is refused. --seconds defaults to the kit's plate's length (4 s when it has none). --frame takes a channel frame (default 9:16) or an element's box in px, <W>x<H> (1080x700 a band, 600x600 a corner): the kit is laid out for that box, never cropped from a frame; with --alpha it is an element to lay beside, over or under a face or footage. --brand: the brand style, default ./brand/style.json (the brand kit's shape: palette [{hex, role}], faces {display, text, mono: {family, file, weight}}, logo; files named from its folder), else the channel's brand kit; a style with no accent or no face with its file is refused. --alpha: a transparent ground (.mov ProRes 4444, .webm VP9 with alpha) for a kit whose scene draws none under ground 'none'; an opaque-only kit (bench/plates/alpha.json, or an alpha render that came out opaque) is refused. Prints the clip, its seconds, frame and render time."), { skills: ["build"] }),
  timeline: Object.assign(command("timeline.js", "the film's clock from the voice take: pauses closed, the read stretched into the pace band, beats cut at whole frames; timeline/timeline.json and timeline/guide.wav; it prints how the script talks (talk: a report)", "Reads the job's voice.json and voice.wav (node run.js voice take) and storyboard.json, where every voiced scene names its beat: \"beat\": \"<id>\", consecutive lines sharing an id; a beat that starts inside its line gives that line \"beatFrom\": \"<the word it starts on>\" (its words before stay in the beat before), and \"tail\" (top level, seconds, default 1) is how long the film runs past the last word, shown not spoken. Each pause of 0.18 s or more is closed from its middle, the cut inside the silence with every kept stretch faded: to 0.25 s between lines and after a sentence's end, 0.11 s inside a sentence; a pause is never opened. The read is then time-stretched, pitch kept, into the middle half of its kind's pace band (config.js voice.pace: faceless narration, or on camera when the form's voice is a speaker in the footage), at most 0.9-1.12; a read that needs more says PACE: take it again. A speaker's own read (the owner's footage: voice.json aroll) is never stretched and keeps its breaths: a pause closes only where it takes 0.3 s or more out, on whole frames, and its picture is cut with it onto the film's clock as public/media/aroll.mp4 (in a beat: <video id=\"aroll\" class=\"clip\" src=\"media/aroll.mp4\" data-media-start=\"<the beat's start>\">), timeline.json aroll.jumps the film seconds where it jumps (a cut to cover, or kept). Each beat is cut on a whole frame in the pause before its first word. Writes timeline/timeline.json, {fps, seconds, narrator, tempo, beats: [{id, start, end, frames, lines}], lines: [{id, text, start, end, beat}], words: [{w, start, end, line}]} in film seconds (a beat's start and end are its first and past-last frame over fps, its frames sum to the film's), and timeline/guide.wav, the read as the film plays it, exactly the film's length. Run it again after every take or a change to the beats: pages, the film and the sound read these two files, never voice.json. Refused: a take whose word times are estimated, a voiced scene with no beat, a beat id other than letters, digits and dashes (or film), a beat that comes back after another, a beatFrom its line does not say."), { skills: ["prep"] }),
  film: Object.assign(command("film.js", "the Build session's pages to the film on the timeline's clock: a beat's page to an mp4 at exactly its frames (footage and sound allowed), the captured posts baked into page data, the beats joined with frame checks, contact sheet, cues and media log", "render <beat>: hf/<beat>/index.html (the timeline's beat id in lower case) to out/film/<beat>.mp4 at exactly the frames timeline/timeline.json gives it, the film's frame at the timeline's fps; render film: hf/film/index.html, one page for the whole film, at the timeline's total frames. The page is staged as every beat is (no network: its policy blocks every request off the page; the house fonts, the brand's faces and palette, hf-kit and GSAP in vendor/; telemetry off), and may play <video> (class \"clip\", an id, data-start, data-duration, data-media-start; muted: the reel's sound is the sound verb's): its files come from public/media when the page names them media/<file>. Its root composition's data-duration is set to frames / fps (never set it by hand). A render whose frame count or size differs from the timeline's is deleted and refused. The page is read after: its window.__cues ([{t, kind, label, weight?, seconds?}], beat seconds, kinds the sfx kinds) and the gate's legibility lines go to out/film/<beat>.json, the lines printed; a cue outside the beat's length is dropped and said. bake: out/beats/shared/data.js, loaded as <script src=\"shared/data.js\">: window.FILMDATA = the timeline (fps, beats, lines, words) plus posts {<key>: {html, css}}, each captured post (public/media/<key>.dom/ or public/dom/<key>/ with a card component) as its own markup, its CSS scoped under .post-<key>; render bakes it again first. join: the beats in timeline order (join film: the whole page) into out/film-silent.mp4 with each beat's frames and their sum checked (a beat whose page or a file it loads changed since its render is refused: render it again; so is a film while a beat's SAME-WORDS, TEXT-CUT, CROP-WORDS, EDGE-WORDS, or TEXT-CLIP line stands, unless its out/beats/<beat>/notes.md keeps it: kept <CODE>: \"<20+ characters quoted from ask.md or out/chosen.md>\": why), out/contact.jpg (24 stills), out/cues.json (every cue in film seconds, with its beat) and out/film-silent.mp4.json (the media the pages named, which caption credits)."), { skills: ["build"] }),
  sound: Object.assign(command("sound.js", "the film's sound: the voice, the picked track cut by your bed plan and carved under the voice, an effect on each cue, at -14 LUFS, onto out/film-silent.mp4 as out/reel.mp4 and the job's reel.mp4 (the finished film the judge, caption and finish read)", "Reads timeline/timeline.json and timeline/guide.wav (node run.js timeline: the voice, never moved), out/film-silent.mp4 (node run.js film join: its frames set the length, within half a frame of the timeline's seconds), the job's picked track (node run.js music pick), sound/bed.json and out/cues.json. The bed plan, sound/bed.json, is yours: {\"parts\": [{from, to, at, under?, in?, out?}]}, each part the track from its second `at` played from film second `from` to `to`, `under` dB under the voice (12 when not given; gold sits 7-15 under, a smaller number is a lift), faded in over `in` and out over `out` seconds (0.01 and 0.03 when not given). Where no part plays the bed is out: a drop-out (gold's breaths before a turn run 0.85-1.1 s, the next line in dry); the last part's end is where it stops. Parts may overlap a few hundredths for a crossfade. Cut on the track's own bars (its beats and sections are in music.json): a drop on the turn, the drums in on a word; a part that comes back within a bar of the one before is held against the beat the bed was keeping (where the part before would be), and check.txt says the track second that keeps it. A part that reaches the last frame ends at full level (its fade is held to 0.03 s): to let the music go, play the track's own ending there (check.txt gives its second). No bed.json: no music. Two keys more, both optional: \"sfx\": {\"<kind>\": [names]}, the film's own cast for a kind (catalogue names from `sound list`, or @thump, @wood, @slap, @marker, or sonic: the channel's sonic logo when its brand has one, played whole at its pitch where the film gives it a job, check.txt saying where), played in turn before the house's (a kind left uncast plays the house's, said in check.txt), the first of \"thump\" also the low body under each hit; \"quiet\": [[from, to], ...] film seconds where no effect plays (a run of small moves made one accent, a chosen quiet beat; it survives every re-join, as out/cues.json does not), each moment it drops listed. Refused, the entry named: an unknown name, a part from at or past the film's end (one running past it is cut there), a quiet span outside the film. `sound list`: the catalogue by kind (name, label, family, texture, seconds, intensity) and the four made sounds. The bed is carved, not ducked: only its 300 Hz-4 kHz band gives way while a word sounds. Each cue of out/cues.json ({t (film s), kind, beat, label, weight? 0-1, seconds? (a move's length), sound? (a library sound by name, or @thump, @marker, @wood, @slap, or sonic)}) is a moment; cues within 150 ms are one, the strongest kind carrying it; a whoosh over a second or on a rack focus plays nothing. The kinds: whoosh (a move), impact (a landing), thump (a push), tick (a counted step), pen (a marker stroke), shutter (a screenshot), or any library sfx kind; a kind with no sound here plays nothing, said. Each sound's hit lands on its frame, its level under the words it overlaps; a file's repeats play a semitone up or down in turn. Then a static gain and an oversampled limiter to -14 LUFS (within 0.3) and -1.5 dBTP or under on the delivered file, muxed with the AI mark; with a licence key the picture is re-encoded once with the key's invisible mark over every frame (without one it is copied as it is). Prints and writes sound/check.txt: loudness, true peak, range, samples against the film, the voice over the bed per beat, words masked, each drop-out's level, the loudest effect, the end against the start and after the last word, the effects a 10 s (gold 4.3-13.9), the beat joins a hit lands on, the clicks, the repeats, the parts off the beat, a sheet a beat a row (its bed, its words with the stressed in capitals, its sounds) and every sound placed; and sound/strip.jpg, the reel's frames over its spectrogram, each placed sound a line. Exits 1 when the mix is out of spec, 2 when an input is missing or wrong (the line says which)." + example("of sound/bed.json (low under the first line, out for a breath before the turn, a lift after it, to the last frame)", EXAMPLES.bed)), { skills: ["build"] }),
  brand: {
    skills: ["build"],
    usage: "tokens --out <dir> [--brand <style.json>]",
    line: "the brand style as a HyperFrames page reads it: tokens.css (the film's colour roles --ground, --page, --deep, --tint-1..3, --accent, --grade and the two tones --ink and --bone, from any palette; the kit clips' cast as --cast-<role>; the faces as --font-<key> and --type-<role> with their @font-face) and the face files beside it, the same colours and faces as node run.js kit draws in",
    doc: "--brand: the brand style, default ./brand/style.json, else the channel's brand kit (as node run.js kit reads it). Write it into the film's shared folder (--out out/beats/shared) and link shared/tokens.css after vendor/hfkit.css: the look starter's grounds, lit type, rack focus, captions and grade then wear the brand (lib/util/hf-kit/hfkit.js header). ground is the brand's own tone (a light site makes light films), page the other, deep the accent near black, the tints the accent toward white.",
    run: (args, { ws }) => {
      const out = opt(args, "out");
      if (args[0] !== "tokens" || !out || out.startsWith("--")) throw refuse("brand tokens --out <dir>");
      let style, files;
      try {
        style = require("../brand").style(opt(args, "brand"), ws);
        files = require("../brandKit").tokens(style.kit, style.base, path.resolve(ws, out));
      } catch (e) { throw refuse(`${e.message}${style ? ` (${style.file || "the channel's brand kit"})` : ""}`); }
      return { text: `${slash(files[0])}: ${files.length - 1} face file(s) beside it`, files };
    },
  },
  plates: {
    skills: ["build"],
    usage: "<kit id> [<kit id> ...]",
    line: "the card of each kit named (its params, how it fails, its floors) with its plate and, where its point is time, its motion strip",
    run: (args) => {
      const K = require("../kits"), all = new Map(K.catalog().map((k) => [k.id, k]));
      const missing = args.filter((id) => !all.has(id));
      if (!args.length || missing.length) throw refuse(`no kit ${missing.join(", ") || "named"}: node run.js kits lists them`);
      return { text: args.map((id) => K.cardText(id)).filter(Boolean).join("\n"), files: args.flatMap((id) => [all.get(id).plate, K.stripOf(id)]).filter(Boolean) };
    },
  },
  check: {
    skills: ["build"],
    usage: "[<film in out/>]",
    line: "runs the film's self-check before the judge looks: what it measures as wrong, and what it measured",
    doc: "A film (default out/reel.mp4): the self-check (lib/filmMeasure.js: motion, legibility, sound cues, hook, holds), the notes to fix first.",
    run: (args, { ws }) => {
      const film = filmOf(args, ws);
      const proof = path.join(path.dirname(film), "type-proof.jpg");
      return { text: require("../filmMeasure").selfCheck(film), files: fs.existsSync(proof) ? [proof] : [] };
    },
  },
  cuts: {
    skills: ["build"],
    usage: "[<film in out/> | board | card <id> ... [--travel <deg>]]",
    line: "THE CUT SHEET: every join of the film as a row of its frames (2 before to 2 after) with the measured verdict (kind, carry, motion, sound), where it sits (a seam between two beats and the carry out/board.json promised there, or inside a beat) and the music and voice there. `cuts board` is THE CUT BOARD: each transition card's six frames in rows lettered by id; `cuts card <id>` one card in words",
    doc: "With a film (default out/film-silent.mp4, film join's): out/cuts/sheet-<n>.jpg, one row a join, every frame from 2 before the join to 2 after (at most 12, every 2nd on a long join), Read it; under each join the cut print (its kind from the pixels, what carries across, whether the motion continues, whether a sound lands on it: unread on the silent film). Prove each join in its row: a join fails by its pair, never by its kind (a flash or a whip is never wrong as such): nothing carried and nothing motivated (no shape, motion, ground, word or music across), a crossfade between two different pictures (a dissolve is one subject changing), a bar or label held on one spot as the only carry, both pictures at rest while only their opacity changes, a swap outside the blur or before the cover has covered, a direction reversed against the last move, a mover past about 80 px a frame drawn as stepped copies, or the incoming empty at the swap. With timeline/timeline.json, each join says where it sits: the seam between two beats (the two builders it goes back to) with the carry out/board.json promised there and, when the pixels show nothing carried and no motion across, that they do not; or the beat it is inside; then the music and the voice there (stressed words in capitals). TEMPO lines close the sheet: each beat's shots, their median, its joins at rest both sides and carrying nothing; how many joins fall in a pause between words or inside a word; the pace, picture changes a 30 s, beside the owner-rated films'; \"one pace\" when every beat's median shot is within 20% of the film's: a report to read, never a rule (gold carries nothing across many joins too). `cuts board`: out/cuts-board/cut-board-<n>.jpg, the transition cards of craft/cuts.json that the engine draws as rows of six frames (2 before the join, 3 through it, 1 after), each under its id, then every card in one line; Read the boards before you pick a card for a join. `cuts card <id> [<id> ...]`: what the card needs of the pair, where the picture swaps, its curve, sound and failure modes, how the engine and HyperFrames build it and the library films that show it (open them with `watch`).",
    run: async (args, { ws }) => {
      const cuts = require("../cuts");
      if (args[0] === "board") {
        const all = cuts.cards();
        if (!all.length) throw refuse("no cut cards in this copy's library (library/craft/cuts.json): cuts on a film still reads every join");
        const boards = cuts.cutBoards(path.join(ws, "out/cuts-board"), require("../frame").jobFrame(ws));
        const text = [
          boards.length ? `THE CUT BOARD: ${boards.map((b, n) => `image ${n + 1} (${b.cards.join(", ")})`).join("; ")}. A row is one card: 2 frames before the join, 3 through it (the seconds from its start over each), 1 after.` : "THE CUT BOARD: no card strips in this library (node run.js --sync-library): the cards in words only.",
          "THE CARDS (id, family: what it is; `cuts card <id>` for the rest):",
          ...all.map((c) => `- ${c.id} (${c.family}${c.strip ? "" : ", no strip"}): ${c.is}`),
        ].join("\n");
        return { text, files: boards.map((b) => b.file) };
      }
      if (args[0] === "card") {
        const want = args.slice(1).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--travel");
        if (!want.length) throw refuse("cuts card <id> [<id> ...]: the ids are in `cuts board`");
        const got = want.map((id) => cuts.cardOf(id)), bad = want.filter((_, i) => !got[i]);
        if (bad.length) throw refuse(`no card ${bad.join(", ")}: the ids are in \`cuts board\`; a join no card names is "custom: <how>"`);
        const travel = opt(args, "travel") === undefined ? undefined : Number(opt(args, "travel"));
        const clips = await Promise.all(got.map((c) => cuts.vaultClips(c, { travel }).catch(() => "")));
        return { text: got.map((c, i) => [cuts.cardText(c), clips[i]].filter(Boolean).join("\n")).join("\n\n"), files: got.map((c) => cuts.cardStrip(c.id)).filter(Boolean) };
      }
      const r = cuts.sheet(ws, { film: args.length ? filmOf(args, ws) : null });
      if (r.problem) throw refuse(r.problem);
      fs.mkdirSync(path.join(ws, "out"), { recursive: true });
      fs.writeFileSync(path.join(ws, "out/cuts.txt"), `${r.text}
`);
      return { text: r.text, files: [path.join(ws, "out/cuts.txt"), ...(r.files || [])] };
    },
  },
  board: {
    skills: ["build"],
    usage: "[--workprint] [--doodle]",
    line: "THE BOARD: out/board.json, every shot of the film in order before a beat is built, checked and reported (a run of one kind, a picture twice, page and post shots, the joins that carry nothing), with out/board.jpg, each shot's first frame in film order",
    doc: "out/board.json is yours: {\"shots\": [{beat, picture, kind, carry}]} in film order. beat: a beat id of timeline/timeline.json (Prep's), the beats in the timeline's order (a beat may have several shots). picture: a file in the workspace (Prep's material), \"drawn: <what>\" or \"type: <words>\". kind: footage, person, screen, post, page, photo, object, drawn or type. carry: what the join into the next shot hands across: cut, or a motion, shape, subject, word or colour (may be empty). No timings, scales or positions: those are the builders'. Refused, the row named: a beat not the timeline's or out of order, no picture or a file not there, a kind not in the list. Then printed, never held: each shot; RUN <i>-<j> for 3 or more shots of one kind running; TWICE <file> for a picture shown twice; PAGES <n> for 2 or more page or post shots; the count of each kind; the joins whose carry is cut or empty; the pace, the shots as picture changes a 30 s, beside the owner-rated films' (a picture turned into the next inside a shot counts in the band too: the cut sheet's TEMPO pace after the join is the comparable number). A run kept on purpose (a comparison, a strobe) stays: say why in the beat's brief. out/board.jpg: each shot's first frame (a clip's typical early frame, a picture scaled; a drawn or type shot a flat card with its words), 270x480, 6 a row, numbered, its beat under it: Read it as one image. --workprint also cuts out/workprint.mp4: every shot's picture (a still, a clip from its start, a drawn or type shot its card) held for its share of its beat's frames, at 540x960 on the timeline's clock, with the read (timeline/guide.wav) under it; refused while a beat has no shot. Point a shot's picture at its storyboard still to cut the film before a beat is built; keep the file as the baseline a later pass is held against. --doodle also draws the doodle board, the cheap black-and-white storyboard of the whole film, directed before a beat is built: out/doodle-<n>.png, 3 panels a row, 6 a sheet, from out/doodle.json, which you write: {\"direction\": {gold, frame, look, moment, eye, motion, grounds, avoid}, \"shots\": [{\"items\": [...]}]}. direction: written first, a short line each for the whole film (the gold films studied and what each lends; how a frame is composed, layer by layer: subject, ground, prop, type; its one object language and palette; the one moment and when it hits; where the eye goes; how things move; three grounds or more and where each plays; what to avoid), drawn as the first card. shots: one entry a board shot in its order, its 540x960 frame laid out as the film's frame will be, top left 0,0: fill it (the subject big, type at the size it will have, the ground's tone), never small pieces on empty paper. An item is one of: {\"pic\": \"<file>\", \"box\": [x, y, w, h], \"fit\"?: cover|contain, \"plain\"?: true} a real picture of the workspace inked as an artist draws it (flat tones under drawn lines; a cut-out's alpha kept; a clip its typical early frame; plain keeps a screen or page whose words must read as it is, in grey); {\"frame\": [x, y, w, h], \"label\"?, \"dashed\"?, \"fill\"?: paper|grey|dark} a card, a placeholder or a ground; {\"shape\": rect|ellipse|line, \"box\": [x, y, w, h] (a line: [x1, y1, x2, y2]), \"fill\"?: none|hatch|grey|dark} a sketched shape under the pieces (a floor, a shadow, a prop); {\"type\": \"<words>\", \"at\": [x, y], \"size\"?, \"look\"?: ink|grey|bold|mono|hand} the words on screen where and how big they will sit (ink: a black bar; grey: a grey bar; bold: heavy grotesque); {\"path\": \"<svg d>\"} a line sketched over the pieces; {\"move\": [x1, y1, x2, y2]} a dashed motion arrow, where a thing travels from and to; {\"note\": \"<direction>\", \"at\": [x, y], \"to\"?: [x, y]} a hand note, its arrow pointing at what it directs. Every effect, move and timing of the shot is a note or a move on the frame (what slams, wipes, counts, smears, racks focus, on which word), as an editor would brief it; \"\\n\" breaks a line. Above each frame: its number, beat, kind and film seconds (its share of its beat, as the workprint cuts it). Under it: the words said over it (timeline.json words) and its plan row from out/board.json (move: technique, kit, type, ground, cut, sfx: sound). Refused: no direction, a shot without items, an item of no known kind, a pic not in the workspace. Printed, never held: BARE <shots> for a frame of one picture alone (a flat ground and copies of one file add nothing), REPEAT for one picture in more than a quarter of the frames, STACKED for frames whose pictures sit in bands with none over another (a layout, not layers in depth), SLOW for under 12 scenes a 30 s. Read each sheet: does every frame fill, does every line land on its picture, and does the film tell its story in pictures alone?" + example("of out/board.json", EXAMPLES.board) + example("of out/doodle.json for that board", EXAMPLES.doodle),
    run: (args, { ws }) => {
      const cut = args.includes("--workprint"), sketch = args.includes("--doodle");
      if (args.some((a) => a !== "--workprint" && a !== "--doodle")) throw refuse("board takes only --workprint and --doodle: it reads out/board.json");
      const r = require("../board").make(ws, { cut });
      if (!sketch) return { text: r.text, files: r.files };
      return require("../doodle").draw(ws, r.shots, r.tl).then((d) => ({ text: `${r.text}
${d.text}`, files: [...r.files, ...d.files] }));
    },
  },
  voice: {
    skills: ["prep"],
    usage: "voices [<words>] | audition [--pick <n>] | take",
    line: "the narration: voices lists the narrators this machine can cast (by name, or by ElevenLabs id with a direct key); audition records the hook lines across the cast and measures each take; take speaks the script (the voice fallback order: ElevenLabs, OpenRouter, the local voice), comped from config.voice.takes takes, into voice.wav and voice.json and times the film to it",
    doc: "audition and take read the job's storyboard.json (<job>/storyboard.json, the folder above this workspace; you write it): {\"scenes\": [{voiceover, perform?, beat, beatFrom?, what?, hero?, from?}], \"voice\"?, \"voiceAsked\"?}. A scene whose `voiceover` (a string, the words said) has words is a script line, in scene order. perform: the line's direction, an object {feel, intensity 1-5, stress: the 1-2 words it leans on, as said in the line}, never a string. beat: the line's beat id (letters, digits, dashes, never film; a beat is one run of lines; beatFrom: the words inside the line a new beat starts on): node run.js timeline refuses a line without one. what: the line's picture; hero: the piece that proves it (its path in the workspace, or a drawn thing as its out/chosen.md line says \"<thing>: a scout could not get it (<why>)\"): audition names each scene with both whose hero is not in hand. from: a speaker's own clip the line is cut from (then nothing to audition). voice: the narrator, a name or \"id:<id>\" (voice voices), or a list best first, at most 3; the series' narrator reads unless voiceAsked quotes the ask's words naming another; none: the series' narrator, else config.voice.cast.\n\nThe hook lines: the script's lines from the first through the first that ends a sentence (. ? ! or …, a closing quote or bracket after it), at most 3, and only with a line left after them; else there are none and audition refuses (in the example, lines 1 and 2). audition: config.voice.hookTakes takes of the hook lines across the narrators cast (voice, above), heard back and measured (lib/voiceRead.js: each line against its perform, the pitch range against the gold narrators, the pace), the nearest the winner, kept in audition/ (take-<n>.wav and audition.json, each take's score and note). Takes that tie get a spectrogram strip (take-<n>.png): look at them and choose with --pick <n>. take: the whole read, config.voice.takes takes comped a sentence at a time from the take nearest each line's perform, its voice read printed (VOICE READ); a read marked FLAT is re-directed (the lines' perform and tags) or re-cast, then taken again; the audition's winner is laid over its opening while the hook lines' words are the ones it heard and its narrator is still cast. With no OpenRouter key there is no audition: take reads the script once. After a take the film is timed to it: public/data (each word's time) and voice.json are written again, and the track's window is planned again on the payoff. A take whose reel ends more than 10% off the asked length says so and how to fit it, in order: node run.js timeline closes the pauses between lines first, then the lines' words in storyboard.json, taken again." + example("of storyboard.json (three lines, two beats; the hook is lines 1 and 2)", EXAMPLES.storyboard),
    meter: "characters",
    units: (args, { ws }) => {
      if (args[0] === "voices") return 0;
      const voice = require("../voice");
      const script = voice.scriptOf(storyboard(ws));
      if (args[0] !== "audition") {
        // (no keyed provider on this machine: the local voice spends no paid characters, so there is nothing to reserve)
        if (!config.keys?.elevenlabs && !config.keys?.openrouter) return 0;
        const base = script.reduce((a, s) => a + s.text.length, 0) * Math.max(1, config.voice.takes);
        // (no kept hook: the take runs its own inline audition, metered here and not again)
        try { return base + (voice.keptHook(storyboard(ws), ws) ? 0 : hookUnits(script)); } catch { return base + hookUnits(script); }
      }
      return opt(args, "pick") ? 0 : hookUnits(script);
    },
    run: async (args, { ws }) => {
      const voice = require("../voice");
      if (args[0] === "voices") {
        const list = await voice.voiceList(words(args.slice(1)));
        return { text: list.map((v) => `- ${v.cast}: ${v.name}${v.about ? ` (${v.about})` : ""}`).join("\n") || "no voice matches those words" };
      }
      const job = jobOf(ws);
      if (args[0] === "audition") {
        let a;
        const pick = Number(opt(args, "pick"));
        try { a = pick ? { ...voice.pickHook(ws, pick), dir: path.join(ws, voice.AUDITION) } : await voice.auditionHook(storyboard(ws), ws); } catch (e) { throw refuse(`no audition: ${e.message}`); }
        const files = a.takes.map((t) => path.join(a.dir, `take-${t.take}.wav`)).filter((f) => fs.existsSync(f));
        const strips = (a.ties || []).map((n) => path.join(a.dir, `take-${n}.png`)).filter((f) => fs.existsSync(f));
        const tie = !pick && a.ties?.length > 1 ? `\nTakes ${a.ties.join(", ")} tie on the measure: look at their strips (take-<n>.png) and choose with node run.js voice audition --pick <n>` : "";
        const { away } = require("../filmJudge").heroless(job);
        const left = away.length ? `\nHeroes not in hand before the take: ${away.join("; ")}: get each (a material-scout), or change its beat or name it drawn in out/chosen.md, before voice take` : "";
        const cast = voice.castNote(storyboard(ws));
        return { text: `${a.takes.map((t) => `- take ${t.take} (${t.voice})${t.won ? " WON" : ""}: ${t.note || "no note"}`).join("\n")}\n${voice.AUDITION}/audition.json; the take lays the winner in${tie}${left}${cast ? `\n${cast}` : ""}`, files: [path.join(a.dir, "audition.json"), ...strips, ...files], units: pick ? 0 : hookUnits(voice.scriptOf(storyboard(ws))) };
      }
      if (args[0] !== "take") throw refuse("voice takes: voices | audition | take");
      // (a failed take still spent its paid attempts: the spend is logged, never zeroed)
      let r;
      try { r = await require("../boardSound").take({ dir: job, ws, article: article(ws) }); }
      catch (e) { return { text: `no take: ${String(e?.message || e).split("\n")[0]}`, code: 1, units: Number(e?.paidChars) || 0 }; }
      if (!r.voice) return { text: "no take: every voice provider failed on its own side, or there is no script", code: 1, units: Number(r?.paidChars) || 0 };
      const v = r.voice;
      const L = require("../forms").lengthOf(require("../forms").formFor(article(ws)));
      const cast = voice.castNote(r.settled.sb);
      const read = `${v.read ? `\n${require("../voiceRead").table(v.read)}` : ""}${cast ? `\n${cast}` : ""}`;
      const scriptChars = voice.scriptOf(r.settled.sb).reduce((a, s) => a + s.text.length, 0);
      const estimate = scriptChars * (v.provider === "elevenlabs" || v.provider === "openrouter" ? Math.max(1, config.voice.takes) : 0) + (Array.isArray(v.audition) && v.audition.length && !v.hookKept ? hookUnits(voice.scriptOf(r.settled.sb)) : 0);
      return { text: `${v.seconds.toFixed(1)} s, ${v.voice || ""} (${v.provider || v.tier || ""})${v.comp ? `, comped from ${new Set(v.comp.map((c) => c.take)).size} takes` : ""}; the film runs ${r.settled.seconds} s against the asked ${L.min}-${L.max} s${r.long ? `\nLENGTH: ${r.long}` : ""}${read}`, files: [v.file, v.manifestFile], units: r.cached ? 0 : Math.max(estimate, Number(v.paidChars) || 0) };
    },
  },
  music: {
    skills: ["prep"],
    usage: "search [<words>] | pick <id | trend:<slug> | file:<a WAV or MP3 in the workspace>>",
    line: "the music: search the library's tracks a reel may play by their form; pick one (or a WAV or MP3 taken into the workspace, as file:<path>; its window planned with its drop on the payoff, the film timed to its beats, its edits planned)",
    doc: "search: id, title, bpm, form (sections, drops, breaks, its ending, its quietest bar per 4 bars) and tags of the tracks, ranked by how well their title, tags, form and mood folder match the words (any word counts; no word: all of them), and this week's live audio trends (trend:<slug>), under the brand's music taste. pick: the track the film is cut to (a library id, or a trend:<slug>, made and measured then); one that cannot play gives way to the best fit for the sound plan's lead and the brand's taste, and says so. Its beats, bars, sections, drop and planned music edits (one per act turn, its ending on the lockup) go into music.json and public/data/audio.json and brief/plan.md is written again.",
    run: async (args, { ws }) => {
      const job = jobOf(ws);
      const sound = require("../boardSound");
      if (args[0] === "pick") {
        if (!args[1]) throw refuse("music pick takes a track's id (node run.js music search lists them)");
        const said = [];
        const r = await sound.pick({ dir: job, ws, named: args[1], said: (m) => said.push(m) });
        if (!r.music) throw refuse(`no track could be had: ${said.join(" ") || "the library has none that plays"}; music search for another, or the film goes without music`);
        return { text: `${said.join(" ")} The film runs ${r.settled.seconds} s.`, files: [path.join(job, "music.json")] };
      }
      const want = words(args.slice(args[0] === "search" ? 1 : 0));
      const music = require("../music");
      const lines = music.trackMenu().split("\n");
      const head = lines.filter((l) => !/ \| /.test(l) || l.startsWith("id | ")), rows = lines.filter((l) => !head.includes(l));
      // (a track's mood folder is searched too: "emotional" finds the emotional tracks)
      const mood = new Map(music.catalog().map((t) => [t.id, t.mood || ""]));
      const hits = want ? require("../goldMoments").rank(want, rows, (l) => `${l} ${mood.get(l.split(" | ")[0]) || ""}`) : rows;
      return { text: hits.length ? [...head, ...hits].join("\n") : "no track matches those words: music search with no word lists them all" };
    },
  },
  judge: {
    skills: ["build"],
    usage: "film [<video>] [--job <job>] [--form <form>] | look --gate film [--job <job>] | record [--job <job>] <the look's answer file>",
    line: "the optional defect pass on the mixed film (lib/filmJudge.js; the judge is the film-judge skill, no model call here): film builds the cut's perception pack and writes one look's task in a folder that never names the film; look has it answered by a fresh blind session of this copy's agent (an agent with no subagents); record reads the answer into a verdict: its timestamped defects, its scores recorded with the reel, never a round or a hold",
    doc: "One fresh, blind look at the finished film, when the director wants one: it returns the film's timestamped defects (a broken or empty frame, type clipped or duplicated, a bad join, sound or a word off its picture, a factual or privacy error, a clause of the owner's ask missed) as its root causes, each on its beat, with its scores in the owner's units, recorded with the reel; the director fixes what it judges worth fixing. No score sets a round or holds the reel. The beats: --beats, else the workspace's out/beats.json, [{ \"id\", \"from\", \"to\" }] (seconds in the film), so each defect names its beat. --job names the job (a path, or its name in state/jobs; default the workspace's). --form: the film's form (default the job's storyboard.json or brief.json form, else explainer).\n\nfilm: the mixed cut (default the job's reel.mp4). A near-empty still hold in it (lib/filmCheck.js HOLD) with no accepted reason in its beat's notes.md, and a flat mix the finish read flagged (SOUND-FLAT), are printed and ride in the task among the measures; the accepted holds ride in the task and the verdict. It writes the look's task (the film-judge skill, then the look's task) with the pack into a folder of its own under state/looks/ that never names the film, and prints the look's line: hand it to a fresh, blind film-judge (it never saw the script or your notes; the task carries the owner's ask, the live notes, the channel's house rules and brand, <ws>/out/chosen.md (what the film chose on purpose, judged on how well it is done) and what you excused: every page element marked data-*-ok, every left out, held on purpose or kept passage of the beats' notes.md and direction.md) with that line alone, which writes its JSON answer to the look-<n>-1.json the line names. An agent with no subagents runs `judge look --gate film` instead: a fresh headless session of this copy's agent, Read only, on that folder and the anchors, its answer written where the line names.\n\nrecord: that answer file; it checks it and writes out/c4/verdict-<n>.json (the answer kept beside it), then prints the defects by beat, then the overall and ai_look with the judge's error against the owner's own ratings by his score band (over verdicts of this judge version only, else uncalibrated)." + example("of a film look's answer (every axis, a number or {score, evidence?, fix?}; `ask` one entry per numbered clause of the ask, in order, [] with none; the first root cause ranks first)", EXAMPLES.look),
    run: async (args, { ws }) => {
      const [kind] = args;
      if (!["film", "look", "record"].includes(kind)) throw refuse("judge takes `film`, `look --gate film` or `record <answer files>`");
      const fj = require("../filmJudge");
      const job = jobArg(args, ws), again = opt(args, "job") ? ` --job ${path.basename(job)}` : "";
      const gateDir = path.join(job, "out", "c4");
      const positional = args.filter((a, i) => !a.startsWith("--") && !(i && args[i - 1].startsWith("--"))).slice(1);
      const roundOf = (dir) => { const n = fj.verdicts(dir).length + 1; return { dir, n, meta: readJson(path.join(dir, `task-${n}.json`)) }; };
      const looksOf = ({ n, meta }) => Array.from({ length: meta.asked }, (_, k) => path.join(meta.folder, `look-${n}-${k + 1}.json`));
      if (kind === "look") {
        if (opt(args, "gate") !== "film") throw refuse("judge look takes --gate film");
        const at = roundOf(gateDir);
        if (!at.meta?.folder) throw refuse("no round's task to look at: judge film writes it first");
        const todo = looksOf(at).map((file) => ({ file, folder: at.meta.folder, dirs: at.meta.dirs })).filter((x) => !fs.existsSync(x.file));
        const said = await Promise.all(todo.map(async ({ file: f, folder, dirs }) => {
          try {
            const text = await require("../directorSession").judgeLook(folder, { dirs });
            if (!fj.parseReply(text, { clauses: at.meta.clauses })) return `- ${path.basename(f)}: the look gave no score or left a clause of the ask unmarked: run judge look again`;
            fs.writeFileSync(f, `${text.trim()}\n`);
            return `- ${path.basename(f)}: answered`;
          } catch (e) {
            if (e?.code === "ABORTED") throw e;
            return `- ${path.basename(f)}: the look failed (${String(e?.message || e).split("\n")[0].slice(0, 200)}): run judge look again`;
          }
        }));
        return { text: [`film pass ${at.n}: ${todo.length} look${todo.length === 1 ? "" : "s"} asked of a fresh blind session`, ...said, `Then: node run.js judge record${again} ${looksOf(at).map(slash).join(" ")}`].join("\n"), files: todo.map((x) => x.file).filter((f) => fs.existsSync(f)) };
      }
      if (kind === "record") {
        if (!positional.length) throw refuse("judge record takes the looks' answer files");
        const files = positional.map((f) => path.resolve(ws, f));
        const folder = path.dirname(files[0]);
        const at = roundOf(gateDir);
        if (!at.meta?.folder || path.resolve(at.meta.folder) !== folder || files.some((f) => path.dirname(f) !== folder)) throw refuse("the looks' answers are in the folder the round's task names (judge film prints it), all of one round");
        const { dir, n, meta } = at;
        const bad = files.find((f) => !new RegExp(`^look-${n}-\\d+\\.json$`).test(path.basename(f)));
        if (bad) throw refuse(`${path.basename(bad)} is not a look of round ${n} (look-${n}-<k>.json)`);
        if (new Set(files).size !== meta.asked) throw refuse(`round ${n} has ${meta.asked} looks: record all of them`);
        // (a pass is for the reel the judge was shown: the packed file must be the job's reel.mp4, as it is now)
        const reel = require("../util/hash").fileHash(path.join(job, "reel.mp4"));
        if (!meta.reel || !reel || meta.reel.sha1 !== reel.sha1) throw refuse("the film judged is not the job's reel.mp4 as it is now (another file was packed, or the reel was mixed again since): run judge film on reel.mp4 again");
        const replies = files.map((f) => {
          if (!fs.existsSync(f)) throw refuse(`no answer at ${slash(f)}: run that look`);
          const j = fj.parseReply(fs.readFileSync(f, "utf8"), { clauses: meta.clauses });
          if (!j || !Number.isFinite(j.ai_look)) throw refuse(`${path.basename(f)} holds no overall and ai_look score, or leaves a clause of the owner's ask unmarked: run that look again`);
          return j;
        });
        const v = { kind: "film", form: meta.form, round: n, at: new Date().toISOString(), ...fj.verdictOf(replies, { asked: meta.asked, beats: meta.beats, clauses: meta.clauses, version: meta.judgeVersion, top: meta.top }), anchors: meta.anchors, examples: meta.examples, judge: judgeIdentity(), ...(meta.calibrated === false ? { calibrated: false } : {}), looks: files.map((f, i) => ({ file: path.basename(f), overall: replies[i].overall, ai_look: replies[i].ai_look })) };
        // (the pass is bound to these exact bytes: a later mix or replacement invalidates it)
        v.reel = reel;
        if (meta.holds?.length) v.holds = meta.holds;
        const file = path.join(dir, `verdict-${n}.json`);
        fs.writeFileSync(file, JSON.stringify(v, null, 2));
        // (the answers kept beside the verdict; the round's anonymous folder, its pack and task, goes)
        for (const f of files) fs.copyFileSync(f, path.join(dir, path.basename(f)));
        require("../cleanup").removeTree(folder);
        const causes = v.root_causes.map((c) => `- ${c.beat || "the whole film"}${c.at ? ` (${c.at})` : ""}: ${c.cause}${c.fix ? ` FIX: ${c.fix}` : ""}`);
        // (a near-empty hold kept on purpose is never silent: the judge scored it)
        const kept = v.holds?.length ? ["The near-empty holds kept on purpose, which the judge was shown:", ...v.holds.map((h) => `- ${h}`)] : [];
        const said = fj.errorLine(v.error, { overall: v.overall, top: v.top });
        // (the defects first; the scores are a record, never a round: the director fixes what is worth its time, a choice never)
        return { text: [`film pass ${n}: ${causes.length} defect${causes.length === 1 ? "" : "s"}${causes.length ? ":" : ""}`, ...causes, ...kept, `Recorded with the reel: overall ${v.overall}, ai_look ${v.ai_look}${said ? ` (${said})` : ""}${v.calibrated === false ? ` (provisional: no rated ${v.form} film sets this scale yet)` : ""}; never a round or a hold.`, "Then: fix what is worth fixing in the time left (render what changed, film join, sound, check), then the caption (node run.js caption)."].join("\n"), files: [file] };
      }
      const space = opt(args, "job") ? path.join(job, "agent-pdoom") : ws;
      const beatsFile = opt(args, "beats");
      const listed = beatsFile ? path.resolve(ws, beatsFile) : path.join(space, "out", "beats.json");
      if (beatsFile && (!within(job, listed) || !fs.existsSync(listed))) throw refuse(`no beats file at ${beatsFile} in the job folder: leave --beats out to read out/beats.json`);
      const beats = fs.existsSync(listed) ? readJson(listed) : [];
      if (!Array.isArray(beats) || beats.some((b) => !b?.id || !Number.isFinite(b.from) || !Number.isFinite(b.to))) throw refuse(`${beatsFile || "out/beats.json"} is not a JSON list of { "id", "from", "to" }`);
      const sb = readJson(path.join(job, "storyboard.json"));
      const form = opt(args, "form") || sb?.form || readJson(path.join(job, "brief.json"))?.form || "explainer";
      const { dir, n, meta: before } = roundOf(gateDir);
      const video = path.resolve(ws, positional[0] || path.join(job, "reel.mp4"));
      if (!within(job, video) || !fs.existsSync(video)) throw refuse(`no film at ${positional[0] || "the job's reel.mp4"} in the job folder: node run.js sound makes reel.mp4`);
      // (the film's near-empty still holds, measured again on what the judges will see, and a flat mix: lines for the maker and the judges)
      let holds = [], unread = "";
      try { holds = filmHolds(video, beats, job, space); } catch (e) { unread = `The near-empty hold scan could not read the film (${String(e?.message || e).split("\n")[0].slice(0, 160)}): unmeasured, not passed.`; }
      const warned = holds.filter((h) => !h.reason).map(standingLine);
      const held = holds.filter((h) => h.reason).map((h) => `${holdLine(h)}: ${h.reason} (cites ${h.cites})`);
      fs.mkdirSync(dir, { recursive: true });
      // (the round's task asked again: its earlier folder goes; the new one is named by chance alone, never by the film)
      if (before?.folder) require("../cleanup").removeTree(before.folder);
      const blind = () => path.join(require("../util/paths").STATE_DIR, "looks", crypto.randomBytes(6).toString("hex"));
      const folder = blind();
      fs.mkdirSync(folder, { recursive: true });
      const film = path.join(folder, "pack");
      // (the type proof at 1:1 with its key, when it was made after the film this reel was mixed from was joined)
      const proof = path.join(space, "out", "type-proof.jpg"), muted = path.join(space, "out", "film-silent.mp4");
      const fresh = fs.existsSync(proof) && fs.existsSync(muted) && fs.statSync(proof).mtimeMs >= fs.statSync(muted).mtimeMs;
      await fj.pack(video, film, { proof: fresh ? proof : null });
      const packed = { file: path.relative(job, video), ...require("../util/hash").fileHash(video) };
      // (the owner's ask and the live notes the director was given ride in the task: the judge is blind to the maker, never to what the owner asked for)
      const notes = require("../ownerNotes").list(job).filter((x) => x.delivered).map((x) => `${x.beat ? `(beat ${x.beat}) ` : ""}${x.text}`);
      // (the maker's choices as they stood at the first round: one written after a verdict never sets its cause aside;
      // the brand is the owner's choice, set by code; the house rules ride in ask.md)
      const chosen = n > 1 ? readJson(path.join(gateDir, "task-1.json"))?.chosen ?? "" : readText(path.join(space, "out", "chosen.md")).slice(0, fj.CHOSEN_MAX);
      const channel = require("../channel").brandBlock({ judge: true });
      // (who the film is for, and the system's must-nots as context: never clauses, a maker may replace a pick with its reason)
      const brief = readJson(path.join(job, "brief.json")) || {};
      // (the owner's examples once, then each beat's reference moments, their pictures copied beside the pack: the blind folder never names the workspace)
      const { refsOf } = require("../packet"), copied = (r, name) => { const file = path.join(film, `${name}${path.extname(r.strip)}`); fs.copyFileSync(r.strip, file); return file; };
      const refs = [...refsOf("", space).examples.filter((r) => fs.existsSync(r.strip)).map((r, k) => ({ beat: `the whole film, ${r.label.replace(/^your example/, "the owner's example")}`, file: copied(r, `ref-example-${k + 1}`) })),
        ...beats.flatMap((b) => refsOf(readText(path.join(space, "out", "beats", b.id, "brief.md")), space).moments.filter((r) => fs.existsSync(r.strip)).map((r, k) => ({ beat: `${b.id} (${b.from.toFixed(1)}-${b.to.toFixed(1)} s), ${r.label}`, file: copied(r, `ref-${b.id}-${k + 1}`) })))];
      // (what the maker excused and the gate measured, read again each round: the judge weighs each)
      const t = fj.task(film, form, { beats, job: path.basename(job), ask: readText(path.join(job, require("../directorSession").ASK)), notes, chosen, channel, holds: held, excused: fj.excusedOf(space, job, beats), measured: [...fj.measuredOf(space, beats), ...warned.map((w) => `- ${w}`)], refs, viewer: fj.viewerLine(brief.audience, config.channel.audiences), mustNots: brief.picks?.mustNots ? brief.creative?.mustNots || [] : [] });
      // (the skill's whole body first: a judge with no film-judge subagent reads its instructions here)
      const taskFile = path.join(folder, "task.md");
      fs.writeFileSync(taskFile, `${t.system}\n\n${t.text}\n`);
      const meta = { kind, form, asked: fj.FILM_CALLS, folder, dirs: t.dirs, beats: beats.map((b) => ({ id: b.id, from: b.from, to: b.to })), clauses: t.clauses, anchors: t.anchors, examples: t.examples, calibrated: t.calibrated, top: t.top, judgeVersion: fj.judgeVersion(), reel: packed, chosen, holds: held };
      fs.writeFileSync(path.join(dir, `task-${n}.json`), JSON.stringify(meta, null, 2));
      const looks = looksOf({ n, meta }).map(slash);
      return {
        text: [
          `film pass ${n}: the pack ${slash(film)}/; the task ${slash(taskFile)}.`,
          `Hand the look to a fresh film-judge (the film-judge skill; in Claude Code the film-judge subagent) with its line alone, never the script or your notes (the task carries the owner's ask):`,
          ...looks.map((f) => `- Read ${slash(taskFile)} and follow it. Write your JSON answer to ${f}.`),
          `An agent with no subagents runs instead: node run.js judge look --gate film${again}`,
          `Then: node run.js judge record${again} ${looks.join(" ")}`,
          ...warned,
          unread,
        ].filter(Boolean).join("\n"),
        files: [taskFile],
      };
    },
  },
  ask: {
    skills: ["prep", "build"],
    usage: "concepts --question \"<text>\" [--choices \"<a>|<b>\"] [--fallback <choice>] | wait --id <wait id> [--max-minutes <n>]",
    line: "a checkpoint for the owner on the studio's job page: Autopilot takes the fallback at once; Co-pilot (20 minutes, then the fallback) and Director wait for the owner: past one command's time it prints the wait's id and the `ask wait` command to run next, until it prints the choice and who decided",
    doc: "The checkpoint is the studio's: concepts (the direction). --choices defaults to approve|change, --fallback to the first choice. The question is what the page shows; the owner's note, when the answer carries one, is printed under the choice. Every answer is recorded in the job's events.jsonl with who decided (owner, timeout, director). A wait lasts as long as one command may (config.js budgets.renderMinutes less 2; --max-minutes less), then prints `waiting` with the exact command that goes on with it: run it, in the foreground, each time it prints that. The time the owner takes is not counted in the director's time. A stop from the studio ends the wait with no choice: the film ends there. A live note from the owner ends it with no choice too: act on the note, then ask again.",
    run: async (args, { ws }) => {
      const STEP = { concepts: "C1" };
      const [checkpoint] = args;
      if (!STEP[checkpoint] && checkpoint !== "wait") throw refuse(`ask takes a checkpoint (${Object.keys(STEP).join(", ")}) or wait --id <wait id>`);
      // (within config.js budgets.renderMinutes, as every long verb, with room to print: the session's Bash cap sits above it)
      const cap = Math.max(1, config.budgets.renderMinutes - 2);
      const maxMs = Math.min(cap, Number(opt(args, "max-minutes")) > 0 ? Number(opt(args, "max-minutes")) : cap) * 60 * 1000;
      const events = require("../events");
      events.job(jobOf(ws));
      const checkpoints = require("../checkpoints");
      let d;
      try {
        if (checkpoint === "wait") {
          const id = opt(args, "id");
          if (!id) throw refuse("ask wait takes --id <the wait id ask printed>");
          try { d = await checkpoints.waitFor(id, { maxMs }); } catch (e) { if (e?.code === "ABORTED") throw e; throw refuse(e.message); }
        } else {
          const question = opt(args, "question");
          if (!question?.trim()) throw refuse("ask takes --question \"<what the owner decides>\"");
          const choices = (opt(args, "choices") || "approve|change").split("|").map((c) => c.trim()).filter(Boolean);
          const fallback = opt(args, "fallback") || choices[0];
          if (!choices.includes(fallback)) throw refuse(`the fallback "${fallback}" is not one of the choices (${choices.join(", ")})`);
          d = await checkpoints.ask(checkpoint, { step: STEP[checkpoint], choices, fallback, maxMs, why: question.trim() });
        }
      } catch (e) {
        if (e?.code === "ABORTED") throw refuse(`the film was stopped at this checkpoint (${checkpoints.mode()}): end it here`);
        throw e;
      }
      if (d.byNote) {
        // (said here too, claimed as the hook claims: a session whose hook never runs still reads it, once, and is never stopped at every ask)
        const notes = require("../ownerNotes"), got = notes.claim(jobOf(ws), notes.undelivered(jobOf(ws)));
        return { text: `${got.length ? `${notes.message(got)}\n` : ""}The owner sent a live note: this wait (${d.wait}) is closed with no choice. Act on the note, then ask again when there is something to decide.` };
      }
      if (d.pending) return { text: `waiting: the owner has not answered yet (wait ${d.wait}). Run this next, in the foreground, and again each time it prints waiting: node run.js ask wait --id ${d.wait}` };
      return { text: [`${String(d.wait || checkpoint).replace(/-[0-9a-f]{12}$/, "")}: ${d.choice} (by: ${d.by})`, ...(d.note ? [`note: ${d.note}`] : [])].join("\n") };
    },
  },
  caption: {
    skills: ["build", "post"],
    usage: "<caption.txt> [--cover <second>] [--job <job>]",
    line: "the post's caption: checks the text you wrote (the post skill) against Instagram's limits, adds the credits the film's material owes, and keeps it as the job's caption.txt and its ledger entry's caption",
    doc: "The file: the caption as it posts, lines as they read, its hashtags at its end. Refused: empty; past the platform's characters or hashtags (lib/platforms.js instagram); a link (a caption's link is not clickable: the bio carries it), an @handle, or a character past the Basic Multilingual Plane (the composer is typed line by line: no emoji of that kind). The credits of the material the film drew or loaded (grabbed.jsonl, filtered by the render's media log; every taken file when the film is not rendered yet) are added after a blank line, once each, before the closing hashtag line so the hashtags stay last. --cover <second>: that frame of the job's reel.mp4 becomes its cover.jpg, the post's cover (pick the frame that reads alone at thumbnail size: the subject and the hook's words, never a blank or mid-transition frame). --job names the job folder in state/jobs (default the workspace's).",
    run: (args, { ws }) => {
      const job = jobArg(args, ws);
      const wspace = path.join(job, "agent-pdoom");
      const file = path.resolve(ws, words(args) || "");
      if (!words(args) || !fs.existsSync(file)) throw refuse("caption takes the file you wrote the caption in");
      const P = require("../platforms").PLATFORMS.instagram;
      // (only the material the film actually drew or loaded is owed a credit: a research-heavy capture session
      // must not spend the whole caption budget on unused files. No render log yet: every taken file.)
      const stem = (p) => path.basename(String(p || "")).replace(/\.[^./]+$/, "");
      // (film join's media log: the files the pages named)
      const used = (() => { try { return new Set((JSON.parse(fs.readFileSync(path.join(wspace, "out/film-silent.mp4.json"), "utf8")).media?.loaded || []).map(stem)); } catch { return null; } })();
      const related = (a, b) => a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);
      const grabbed = require("../grab").grabbed(wspace);
      const credits = [...new Set(grabbed.filter((g) => !used || [...used].some((u) => related(u, stem(g.file)))).map((g) => String(g.credit || "").replace(/\s+/g, " ").trim()).filter(Boolean))];
      const said = fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
      const lines = said.split("\n");
      const tagLast = /^(#[\p{L}\p{N}_]+\s*)+$/u.test(lines[lines.length - 1].trim());
      const creditBlock = `Credits: ${credits.join("; ")}`;
      const text = !credits.length ? said : tagLast ? `${lines.slice(0, -1).join("\n").trimEnd()}\n\n${creditBlock}\n\n${lines[lines.length - 1]}` : `${said}\n\n${creditBlock}`;
      const tags = said.match(/(^|\s)#[\p{L}\p{N}_]+/gu) || [];
      const why = !said ? "it is empty"
        : text.length > P.caption ? `it runs ${text.length} characters with its credits, past Instagram's ${P.caption}: shorten it`
          : tags.length > P.hashtags ? `it has ${tags.length} hashtags, past Instagram's ${P.hashtags}`
            : /\bhttps?:\/\/|\bwww\./i.test(said) ? "it holds a link (a caption's link is not clickable: the bio carries it)"
              : /(^|[^\p{L}\p{N}_])@[\p{L}\p{N}_]/u.test(said) ? "it names an @handle"
                : /[\u{10000}-\u{10FFFF}]/u.test(said) ? "it holds a character past the Basic Multilingual Plane (an emoji the composer cannot type)" : "";
      if (why) throw refuse(`caption refused: ${why}`);
      const at = opt(args, "cover"), reel = path.join(job, "reel.mp4"), cover = path.join(job, "cover.jpg");
      if (at != null && !(Number(at) >= 0)) throw refuse("--cover takes the second of reel.mp4 the cover is, like --cover 2.4");
      if (at != null && !fs.existsSync(reel)) throw refuse("--cover needs the job's reel.mp4: write the caption with its cover once the reel is mixed");
      fs.writeFileSync(path.join(job, "caption.txt"), `${text}\n`);
      if (at != null) require("../util/media").frameAt(reel, Number(at), cover);
      const it = require("../queue").update(`reel:director:${path.basename(job)}`, { caption: text, ...(at != null ? { cover } : {}) });
      return { text: `the caption, ${text.length} characters, ${tags.length} hashtag(s)${credits.length ? `, ${credits.length} credit(s) added` : ""}${at != null ? `; cover.jpg from ${Number(at)} s` : ""}${it ? "; on the reel's ledger entry" : ""}`, files: [path.join(job, "caption.txt"), ...(at != null ? [cover] : [])] };
    },
  },
  market: {
    skills: ["research"],
    usage: "| record <answer.json>",
    line: "the market research (the research skill): prints what is asked, as data, with the answer's shape; record checks the answer, merges its evidence into state/market.json and leaves its proposals for the studio's Channel page",
    doc: "What is asked: the studio's research while one waits (state/research.json), else this copy's channel as it is now. record: every address http(s) with no credentials, every field capped, no e-mail address and no commenter's name (lib/research.js foundOf); an outlier is measured against the median of the baseline reels it lists (10 usable at least, 5 for a rising competitor: its first reel on the subject under 60 days old; never a claimed typical), so one under 2x it, with fewer baseline reels or with a paid reach (a paid-partnership label, a boost, a giveaway) is left out and printed with why, one asking for a comment keyword is kept and marked gated, a trend is kept only with dated example posts of 3 different accounts (its count and dates are theirs) and is left out otherwise, an ad is kept by its library page with its start day if given and listed longest-running first, and an outlier's engagement is a number or \"unknown\"; a setup's proposal checked as the doctor's rules take it (setupOf). The market evidence goes straight to the writers; the channel's proposed changes wait for the owner in the studio.",
    run: (args, { ws }) => {
      const research = require("../research");
      // (a fresh copy, no channel and no research the studio asked: a task with no topic researches nothing)
      const why = research.skipWhy(research.asked().inputs);
      if (why) throw refuse(`${why}: the studio's onboarding asks it (npm start, Set up my channel, Let the agent set it up), or the channel's topic is set on its Channel page`);
      if (args[0] !== "record") return { text: research.task() };
      const raw = answerOf(args, ws);
      let got;
      try { got = research.record(raw); } catch (e) { throw refuse(`market record refused: ${e.message}`); }
      const f = got.found, unknown = f.outliers.filter((o) => o.engagement === "unknown").length, out = got.rejected.map((r) => `\n- outlier left out, ${r.url}: ${r.why}`).join("");
      return { text: `recorded ${got.date}: ${f.competitors.length} competitor(s)${got.fresh.length ? ` (new since the last research: ${got.fresh.map((c) => `${c.name}${c.rising ? ", rising" : ""}`).join("; ")})` : ""}, ${f.outliers.length} outlier(s)${unknown ? ` (${unknown} with engagement unknown: read it where the likes show)` : ""}, ${f.formats.length} format(s), ${f.market.length} segment(s), ${f.findings.length} finding(s), ${f.trends.length} trend(s), ${f.questions.length} question(s), ${f.ads.length} ad(s)${f.brand ? ", the brand's own profile" : ""}${f.setup ? ", a setup's proposal" : ""}${out}`, files: [research.FILE(), research.MARKET_FILE()] };
    },
  },
  stats: {
    skills: ["research"],
    usage: "| record <answer.json>",
    line: "the posted reels' numbers read on the brand's own profile (the research skill): prints what to read, with the answer's shape; record checks the answer and keeps each posted reel's numbers on its ledger entry",
    doc: "The account is channel.accounts.instagram; a profile that is not the logged-in account's own gives nothing. record matches each reel to a posted piece by its day and its caption's opening (lib/insights.js), marks a piece left unconfirmed that turns out live as posted, and keeps views, likes, comments, reach, shares, saves, average watch time and the top comments' words (never who wrote them).",
    run: async (args, { ws }) => {
      const insights = require("../insights");
      if (args[0] !== "record") { try { return { text: insights.task() }; } catch (e) { throw refuse(e.message); } }
      const raw = answerOf(args, ws);
      let r;
      try { r = await insights.record(raw); } catch (e) { throw refuse(`stats record refused: ${e.message}`); }
      return { text: r.error ? `nothing read: ${r.error}` : `${r.read} posted reel(s) read`, code: r.error ? 1 : 0 };
    },
  },
  channel: {
    skills: ["prep", "onboard"],
    usage: "| record <answer.json>",
    line: "a make's own channel, set up from its page and brief (the onboard skill: A channel for one make): prints the task, with the answer's shape; record lays the answer on the make's channel file by the doctor's rules",
    doc: "Only a make's own channel (FACTORY_CHANNEL_FILE, a channel.json under state/makes/): this copy's channel.json is set up in the studio. record keeps each part only while the doctor's rules pass it (lib/research.js fill) and names the brand kit's colour roles only among the kit's own colours (lib/brandKit.js lookOf).",
    run: (args, { ws }) => {
      const mc = require("../makeChannel");
      const file = mc.makeFile();
      if (!file) throw refuse("channel works on a make's own channel only (FACTORY_CHANNEL_FILE under state/makes/): this copy's channel is set up in the studio's onboarding");
      if (args[0] !== "record") return { text: mc.task(file) };
      let out;
      try { out = mc.record(answerOf(args, ws), file); } catch (e) { throw refuse(`channel record refused: ${e.message}`); }
      return { text: `the make's channel "${out.channel.name}" about ${out.channel.topic}: ${Object.keys(out.filled).join(", ") || "starting answers kept"}`, files: [file] };
    },
  },
  idea: {
    skills: ["research"],
    usage: "| record <answer.json>",
    line: "the idea step, before a make: prints the channel's brief, the recent reels with what each did, what the last reels taught (the owner's ratings, held films, the judges' causes), the owner's ask so far and the answer's shape; record checks your pick as a make request (the owner's fields kept, each of yours with why) and writes it",
    doc: "What it prints is data, fenced. record: your idea, a title in words (never an address), why this reel now, and any field you chose (url: the page the idea comes from, never the brand's own; form, audience, frame, seconds, voice, music, goal, market, and creative: objective, proposition, tone, cta, mandatories, mustNots) with its own why in picks; the owner's fields always stand. show names what the film shows and its source; a hero grabbed into your folder (show got) is copied into the job's public/media/idea with its grab line. Its idea is refused over the brief's length, never cut; ideas.md rides whole into the job (references/ideas.md). It is checked as lib/make.js requestOf checks every request, filled from the channel where still empty, and written to state/studio-makes/<id>.json. In an idea task the studio (or the --make that started it) makes it once your session ends; anywhere else your agent starts it: node run.js --make --request <file> (a director session) or node run.js job new --request <file> (you direct it).",
    run: (args, { ws }) => {
      const idea = require("../idea");
      if (args[0] !== "record") return { text: idea.task(ws) };
      let got;
      try { got = idea.record(answerOf(args, ws), ws); } catch (e) { throw refuse(`idea record refused: ${e.message}`); }
      const { r, file } = got;
      const rel = slash(file);
      const picked = Object.entries(r.picks).map(([k, why]) => `- ${k}: ${why}`).join("\n");
      return { text: `the reel "${r.title}": ${r.idea.slice(0, 300)}\nthe system's pick:\n${picked}\nrequest: ${rel}\n${idea.askIn(ws).id ? "its make starts once this session ends" : `start it: node run.js --make --request ${rel} (a director session), or direct it yourself: node run.js job new --request ${rel}`}`, files: [file] };
    },
  },
  logins: {
    skills: ["onboard"],
    usage: "[--instagram <handle>] | record <answer.json> [--instagram <handle>]",
    line: "which sites the owner's Chrome is logged in to (the onboard skill: The logins): prints each site and how a login shows, with the answer's shape; record keeps the check for the doctor and the studio's Machine page",
    doc: "--instagram: the handle to check the profile of (the studio's draft, not yet saved); default the channel's. A logged-out site is a WARN with what a login would give, never a stop.",
    run: (args, { ws }) => {
      const logins = require("../siteLogins");
      const account = logins.handleFor(opt(args, "instagram"));
      if (args[0] !== "record") return { text: logins.task(account) };
      let r;
      try { r = logins.record(answerOf(args, ws), { account }); } catch (e) { throw refuse(`logins record refused: ${e.message}`); }
      return { text: logins.lines(r).map((l) => `${l.level} ${l.name}: ${l.detail}`).join("\n") };
    },
  },
  chrome: {
    skills: ["prep", "research"],
    usage: "none",
    line: "records that no browser is connected to Claude in Chrome (list_connected_browsers listed none, twice): a warning in the job (chrome.md, job status and the studio's log) naming what the session goes on without; never a stop",
    run: (args, { ws }) => {
      if (args[0] !== "none") throw refuse("chrome takes none, once list_connected_browsers has listed no browser twice");
      const film = process.env.FACTORY_SKILL !== "research", file = path.join(jobOf(ws), CHROME_NOTE);
      const lost = film ? "pages behind a sign-in (a feature's own screens, posts and profiles that wall a logged-out visitor) and the owner's own accounts: the film's material is public pages only" : "the brand's own accounts, this week's Instagram and TikTok trends and live competitor outliers behind a login: the ideas stand on public pages, feeds and the last market research";
      const text = `No browser connected to Claude in Chrome (checked twice, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC): without it, ${lost}.`;
      fs.writeFileSync(file, `${text}\n`);
      require("../util/log").logger.warn(`Factory: ${text}`);
      return { text: `${text}\nGo on without it${film ? " and tell each scout so" : "; put this line at the top of ideas.md"}: never wait for the browser or ask the owner.`, files: [file] };
    },
  },
};

/** The skills whose sessions may run verb `v`. */
const skillsOf = (v) => v.skills;

module.exports = { VERBS, EXAMPLES, skillsOf, article, beatAt };
