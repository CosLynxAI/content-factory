/**
 * The idea step: which reel to make next, picked by an agent before a make starts (the factory makes no model call).
 *  - task(ws): what `node run.js idea` prints, as data: the channel's brief, the brand's recent reels with what each did,
 *    what its last reels taught (lessons), the owner's ask so far (an idea task's ask.json) and the answer's shape;
 *  - record(raw, ws): `node run.js idea record <file>`: the agent's pick laid on the owner's ask (their fields win,
 *    every other field the agent chose named in `picks` with why), checked by lib/make.js requestOf and written as a
 *    make request, lib/studio/control.js MAKES/<id>.json;
 *  - start(ask): the one way the factory asks for a pick (an empty New reel, an empty --make, the schedule): a research
 *    session on this copy's channel, its task the note below; `done` resolves to the request it recorded ("" for none).
 *    The session is the launcher's (lib/directorSession.js direct): an agent adapter replaces it there, or by `run`.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const campaign = require("./campaign");
const { MAKES } = require("./studio/control");
const { fence, DATA_RULE } = require("./util/fence");
const { STATE_DIR } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const { logger } = require("./util/log");

// The owner's ask so far, in the idea task's folder; and when the last idea step began (the schedule's clock).
const ASK = "ask.json";
const STAMP = path.join(STATE_DIR, "idea.json");
const NOTE = "Pick the next reel: the research skill's section Pick the next reel (node run.js idea, then node run.js idea record <file>).";
// The fields an agent may choose where the owner gave none (lib/make.js requestOf checks each).
const CHOSEN = ["url", "form", "frame", "seconds", "audience", "voice", "music", "goal", "market"];
// The creative brief's fields an agent may choose (lib/campaign.js creativeOf checks each).
// the system's pick names the subject; the story writes the rest
const IDEA_CHARS = 600;
const CREATIVE = ["objective", "proposition", "tone", "cta", "mandatories", "mustNots"];
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.keys(v).length > 0 : v !== undefined && v !== null && v !== "" && v !== 0 && v !== false);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const inTasks = (ws) => { const r = path.relative(path.join(STATE_DIR, "tasks"), path.resolve(ws)); return Boolean(r) && !r.startsWith("..") && !path.isAbsolute(r); };
/** The owner's ask an idea task was started on ({} anywhere else: a chat's idea step starts from what the owner said there). */
const askIn = (ws) => (inTasks(ws) && readJson(path.join(ws, ASK))) || {};

// (a failed note is the agent's own writing: its first 64 KB hold its Flaw and Fix lines)
const readHead = (f, n = 65536) => { let fd; try { fd = fs.openSync(f, "r"); const b = Buffer.alloc(n); return b.toString("utf8", 0, fs.readSync(fd, b, 0, n, 0)); } catch { return ""; } finally { if (fd !== undefined) fs.closeSync(fd); } };
// (whatever the owner typed into a rating, a note, a failed note or the channel, no e-mail address reaches an agent from
// here, a mailto: or a URL-encoded one too; an image named logo@2x.png is no address)
const scrub = (s) => String(s ?? "").replace(/(?:mailto:)?[\w.+-]+(?:@|%40)(?!\d+x\.)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi, "[an address]");
const clip = (s, n = 200) => { const t = scrub(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The brand's ledger items (every format), newest first: an untagged one is the current brand's, and only while the studio holds one brand. */
function brandItems(brandId = null) {
  const channels = require("./channels"), brand = brandId || channels.currentId(), one = channels.list().length <= 1 && brand === channels.currentId();
  return require("./queue").load().items.filter((it) => (it.brand ? it.brand === brand : one)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
const brandReels = (brandId = null) => brandItems(brandId).filter((it) => it.format === "reel");
const real = (p) => { try { return fs.realpathSync(p); } catch { return ""; } };
/** A ledger entry's job folder, only as a folder of state/jobs (its path as the ledger has it, else its name there: a moved copy), real paths compared; "" for none. */
function jobDir(it) {
  if (typeof it?.dir !== "string" || !it.dir) return "";
  const root = real(path.join(STATE_DIR, "jobs"));
  for (const d of [path.resolve(it.dir), path.join(STATE_DIR, "jobs", path.basename(path.resolve(it.dir)))]) {
    // (path.relative: Windows' paths ignore case)
    const r = real(d), rel = root && r ? path.relative(root, r) : "";
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel) && !rel.includes(path.sep)) return r;
  }
  return "";
}
/** A reel's name in words: its title, else its idea, else its owner's brief, never an address ("a film of <host>" when all are). */
function nameOf(it, brief = {}) {
  const words = [it?.title, brief.idea, brief.brief].find((v) => typeof v === "string" && v.trim() && !/^https?:\/\//i.test(v.trim()));
  if (words) return words;
  try { return `a film of ${new URL(String(it?.title || brief.url || brief.brief).trim()).hostname.replace(/^www\./, "")}`; } catch { return "an untitled film"; }
}
/** How a posted reel did: its settled numbers (lib/insights.js), "numbers not settled yet" while they grow; "" for one not posted. */
function didOf(it) {
  const insights = require("./insights");
  if (!require("./queue").LIVE.has(it.status)) return "";
  return (insights.settled([it], Date.now()).length && insights.howItDid(it)) || "numbers not settled yet";
}

/** Whether reel `it` (its job folder `dir`) was stopped by the machine before any verdict and never rated: a failed run, or its failed.md. Its subject never got a film to miss with. */
const machineStopped = (it, dir) => !(dir && (require("./filmJudge").latest(path.join(dir, "out", "c4")) || require("./ratings").forJob(path.basename(dir))))
  && (it.status === "failed" || Boolean(dir && fs.existsSync(path.join(dir, "failed.md"))));

/** The brand's newest reels, newest first: { date, title (in words: nameOf), hook (its first scene's words, "" for none), status, audience (its brief.json's, else the ledger's; "" for the main one), did (didOf), stopped (machineStopped) }. */
function recentReels(n = 12, brandId = null) {
  return brandReels(brandId).slice(0, n).map((it) => {
    const dir = jobDir(it), b = (dir && readJson(path.join(dir, "brief.json"))) || {}, s = (dir && readJson(path.join(dir, "storyboard.json"))?.scenes?.[0]) || {};
    return { date: String(it.createdAt || "").slice(0, 10), title: clip(nameOf(it, b), 120), hook: clip(s.onScreen || s.voiceover || "", 120), status: it.status, audience: b.audience || it.audience || "", did: didOf(it), stopped: machineStopped(it, dir) };
  });
}

/** The owner's last word on a job: their newest live note (lib/ownerNotes.js), "" for none. */
const ownerSaid = (dir) => require("./ownerNotes").list(dir).at(-1)?.text || "";

/**
 * What the brand's last reels taught, newest first, one line each (at most `n`): the owner's rating (the story and the
 * picture 0-10 with their lines, the classes of THE BAR they tapped), the film gate's last verdict where it held the film and its top root cause, the
 * failed note's Flaw and Fix lines, the owner's last note, else the ledger's reason for a reel held or skipped, each line
 * tagged by its cause: (render) where the machine stopped it before any verdict (a failed run, its failed.md: never the
 * idea's miss), (idea) (skipped, or a held film's hook or story under a look's floor) or (making).
 * What the idea step and the director read so no reel repeats a known miss.
 */
function lessons(brandId = null, { n = 6 } = {}) {
  const rated = new Map(require("./ratings").read().map((r) => [r.job, r]));
  const bar = Object.fromEntries(require("./filmBar").FILM_BAR.map((c) => [c.id, c.title]));
  const out = [];
  // (a film still being made has no last verdict yet; a lesson older than the brand's last n*5 reels is stale)
  for (const it of brandReels(brandId).slice(0, n * 5)) {
    if (out.length >= n) break;
    if (it.status === "making") continue;
    const dir = jobDir(it), r = dir && rated.get(path.basename(dir)), said = dir && ownerSaid(dir);
    const note = dir ? readHead(path.join(dir, "failed.md")) : "";
    const [flaw, fix] = ["Flaw", "Fix"].map((k) => new RegExp(`^${k}:[ \\t]*(.+)$`, "im").exec(note)?.[1] || "");
    const v = dir && require("./filmJudge").latest(path.join(dir, "out", "c4"));
    const held = v && v.pass === false, top = held && Array.isArray(v.root_causes) ? v.root_causes[0] : null;
    const floor = require("./filmJudge").LOOK_FLOOR.overall, axes = held ? v.axes || {} : {};
    const broke = machineStopped(it, dir);
    // (an idea miss: skipped before any film, or a held film's hook or story under the floor)
    const ideaMiss = it.status === "skipped" || ["hook", "story"].some((a) => axes[a] < floor);
    const parts = [
      r && `the owner rated it story ${r.story}/10${r.storyLine ? ` ("${clip(r.storyLine, 300)}")` : ""}, picture ${r.picture}/10${r.pictureLine && r.pictureLine !== r.storyLine ? ` ("${clip(r.pictureLine, 300)}")` : ""}${Array.isArray(r.classes) && r.classes.length ? ` (missed: ${r.classes.map((c) => bar[c] || c).join(", ")})` : ""}`,
      said && `the owner's last note: "${clip(said, 300)}"`,
      held && `the film judge scored it below its line, at ${Number.isFinite(v.overall) ? v.overall : "no score"}${Array.isArray(v.why) && v.why.length ? ` (${clip(v.why.slice(0, 2).join("; "))})` : ""}${ideaMiss && Number.isFinite(axes.hook) ? `, hook ${axes.hook}, story ${axes.story}` : ""}`,
      flaw && `flaw: ${clip(flaw)}`, fix && `next time: ${clip(fix)}`,
      !flaw && top?.cause && `the judges' top cause: ${clip(top.cause)}${top.fix ? ` (fix: ${clip(top.fix)})` : ""}`,
      !r && !said && !held && !flaw && ["rejected", "skipped"].includes(it.status) && it.reason && `${it.status}: ${clip(it.reason)}`,
    ].filter(Boolean);
    if (parts.length) out.push(`- (${broke ? "render" : ideaMiss ? "idea" : "making"}) ${String(it.createdAt || "").slice(0, 10)} "${clip(nameOf(it, (dir && readJson(path.join(dir, "brief.json"))) || {}), 90)}": ${parts.join("; ")}`);
  }
  return out.join("\n") || "None yet: no reel of this brand has been rated, held or judged.";
}

const json = (v) => JSON.stringify(v, null, 1);
/** The market research's newest, dated entries (state/market.json) as fenced data: what a pick and a director read of it. */
function market() {
  const research = require("./research");
  const m = research.evidence();
  const some = (xs, n, keys) => (Array.isArray(xs) ? xs : []).slice(0, n).map((x) => Object.fromEntries(keys.filter((k) => filled(x?.[k])).map((k) => [k, x[k]])));
  // (the rivals, rising today first: a launch is the market's news, and a saved mark goes stale)
  const now = (Array.isArray(m.competitors) ? m.competitors : []).map((c) => ({ ...c, rising: research.risingNow(c) }));
  const rivals = [...now.filter((c) => c.rising), ...now.filter((c) => !c.rising)];
  const days = Math.floor((Date.now() - Date.parse(m.updated)) / 864e5);
  // (each source's questions take turns, so a source that shows big counts never crowds out the audience's own places)
  const asked = Array.isArray(m.questions) ? m.questions : [], where = (q) => String(q?.where || "").trim().toLowerCase();
  const bySource = [...new Set(asked.map(where))].map((w) => asked.filter((q) => where(q) === w)), questions = [];
  for (let i = 0; questions.length < asked.length; i++) bySource.forEach((qs) => qs[i] && questions.push(qs[i]));
  return `THE MARKET RESEARCH (state/market.json, updated ${m.updated ? `${m.updated}${days >= 0 ? `, ${days} day(s) ago` : ""}` : "never"}: each entry dated, its age is how far it speaks for this week; an outlier marked face is carried by a person on camera: retell its claim and turn, never its face, unless the owner's footage holds one; a question's heat compares only within its own source, and a heat not seen is unknown, never low) ${fence("MARKET", json({ competitors: some(rivals, 8, ["name", "url", "what", "hooks", "formats", "rising", "since", "firstSeen"]), questions: some(questions, 12, ["question", "where", "heat", "url", "date"]), trends: some(research.trendsNow(m), 10, ["kind", "name", "what", "idea", "lastSeen"]), outliers: some(m.outliers, 10, ["url", "views", "ratio", "topic", "format", "face", "firstFrame", "onScreen", "captionHook", "gated", "why", "angle", "comments", "date"]), gaps: some(m.market, 8, ["segment", "who", "gap", "date"]), findings: some(m.findings, 12, ["what", "date"]) }))}`;
}

function task(ws) {
  const c = config.channel;
  const { allowed } = require("./forms");
  const ask = askIn(ws);
  const owner = Object.fromEntries(Object.entries(ask).filter(([k, v]) => !["id", "check", "picks"].includes(k) && filled(v)));
  const auds = (Array.isArray(c.audiences) ? c.audiences : []).filter((a) => a?.key);
  const recent = recentReels();
  const topics = config.topics || {};
  return scrub([
    `PICK THE NEXT REEL for the channel "${c.name}" (the research skill: Pick the next reel).`,
    DATA_RULE,
    Object.keys(owner).length ? `THE OWNER'S ASK SO FAR: their fields stand; pick only what they left empty ${fence("ASK", json(owner))}` : "The owner gave nothing for this reel: every field is your pick.",
    `THE CHANNEL: its own brief, subject, voice and settings ${fence("CHANNEL", json({ topic: c.topic, brief: c.brief, subject: { scope: c.subject?.scope, nearMisses: c.subject?.nearMisses, classes: c.subject?.classes, viewerWorld: c.subject?.viewerWorld, stakes: c.subject?.stakes }, persona: c.persona, story: c.story, goal: c.goal, offer: c.offer, form: c.form, frame: c.frame, platforms: c.platforms, narrator: c.brand?.voice?.narrator, product: c.product?.name || c.product?.url ? { name: c.product.name, url: c.product.url, pages: c.product.pages } : undefined, trendsGeos: topics.trendsGeos }))}`,
    `THE RECENT REELS, newest first, with how each posted one did: never the same idea, title or hook words again, unless the machine stopped it (the persona's hook style and a series opener are the channel's own, never a repeat) ${fence("RECENT", recent.map((x) => `${x.date} "${x.title}"${x.hook ? ` hook "${x.hook}"` : ""} (${x.stopped ? "the machine stopped it before any film: its idea is open to make again" : x.status}${x.audience ? `, for ${x.audience}` : ""}${x.did ? `; ${x.did}` : ""})`).join("\n") || "none yet")}`,
    `WHAT THE LAST REELS TAUGHT: the owner's ratings and notes, held films and the judges' causes. Avoid the (idea) misses; the (making) misses are the director's, so pick no idea that walks into one; a (render) miss is the machine's, never its idea's ${fence("LESSONS", lessons())}`,
    `Write your pick as a JSON file (your ideas and their evidence in ideas.md in your folder: it rides into the make whole):
{"idea":"<the subject, whose stake, why now and the real material it has, <= ${IDEA_CHARS} chars; never its turn, beat order, lines or call to action: the story finds those. A longer one is refused, never cut>", "title": "<= 80 chars, in words, never an address>", "why": "<why this reel now, from which evidence, <= 200 chars>", "url": "<optional: the page the idea comes from, never the brand's own nor a market reel>", "form": "<optional: ${allowed().join(" | ")}>", "audience": "<optional: ${[...auds.map((a) => a.key), "all"].join(" | ")}>", "seconds": <optional, 6-180>, "frame": "<optional: ${Object.keys(require("./frame").FRAMES).join(" | ")}>", "voice": "<optional: off | ${Object.entries(require("./voice").VOICES).map(([k, v]) => `${k} (${v})`).join(" | ")}>", "music": "<optional: trend:<slug> of an audio trend; else the sound step picks it by ear>", "goal": "<optional: what this reel is for, <= ${campaign.GOAL_CHARS} chars>", "market": [{"url": "<optional, 1-${require("./examples").MARKET_MAX}: a proven reel this one remakes (an outlier of the subject at ${require("./research").MIN_RATIO}x its account's median or more), or whose structure it takes after>", "why": "<what it retells: its claim, turn, beat order, format; never its words, footage or look, <= 200 chars>"}], "creative": {"objective": "<optional, <= 200>", "proposition": "<optional: the one thing the viewer should believe, <= 200>", "tone": "<optional, <= 160>", "cta": "<optional, <= 120>", "mandatories": [{"kind": "<${campaign.KINDS.join(" | ")}>", "text": "<must be in the film, <= 200: only a line the evidence binds (legal, the brand's); the story picks what is shown>"}], "mustNots": ["<must not be in the film, <= 160>"]}, "show": [{"what": "<optional: what is on screen, <= 160 chars>", "from": "<where the film gets it: a page's address, a file in your folder, the owner's footage or vault:<id>>", "got": "<the picture node run.js grab wrote of it in your folder, else \\"\\">"}], "picks": {"<each field you chose, a creative one by its own name>": "<why, <= 200 chars>"}}
Fill every field you can argue from the evidence, each with its why in picks: a field you leave out is filled from the channel's defaults. Then node run.js idea record <its file>.`,
  ].join("\n\n"));
}

/** Pick `a`'s idea whole: one over IDEA_CHARS is refused, never cut to fit (the owner's own brief keeps campaign.BRIEF_CHARS). */
function wholeIdea(a) {
  const t = campaign.plain(a?.idea, Infinity);
  if (t.length > IDEA_CHARS) throw new Error(`the idea is ${t.length} characters, over ${IDEA_CHARS}: tighten it (it is never cut); its evidence goes in ideas.md`);
  return t;
}
/** Whether file `f` exists inside folder `ws`, real paths compared. */
const inside = (ws, f) => { const r = real(f) && path.relative(real(ws), real(f)); return Boolean(r) && !r.startsWith("..") && !path.isAbsolute(r); };
/** Whether show item `s` names a still captured in `ws` (`got`: the picture grab wrote there). */
const gotIn = (s, ws) => typeof s?.got === "string" && /\.(?:png|jpe?g|webp)$/i.test(s.got.trim()) && inside(ws, path.resolve(ws, s.got)) && fs.statSync(path.resolve(ws, s.got)).isFile();
const STOP = new Set("the and for with from this that these those they their them you your are was were been its not but have has had what which who when where why how all any each one two more most just only into over under about after before can will would should could does did than then there here".split(" "));
const keyWords = (x) => new Set((`${x?.title || ""} ${campaign.plain(x?.idea, 300)}`.toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) || []).filter((w) => w.length > 2 && !STOP.has(w)));

/**
 * The market research's outliers on pick `a`'s subject, at most MARKET_MAX, best fit then biggest ratio: each row's own
 * topic (else its angle and hook) shares a key word of the pick (keyWords: title and idea, common words left out); never
 * the brand's own page or account. [{ url, why }].
 * shortcut: shared words, not meaning; upgrade to a read of each row against the pick.
 */
function onSubject(a, { evidence = require("./research").evidence(), channel = config.channel } = {}) {
  const want = keyWords(a), make = require("./make");
  return (Array.isArray(evidence?.outliers) ? evidence.outliers : [])
    .filter((o) => /^https?:\/\/\S+$/.test(String(o?.url || "")) && o.ratio >= require("./research").MIN_RATIO && !make.ownPage(o.url, channel) && !make.ownAccount(o.url, channel))
    .map((o) => ({ o, fit: [...keyWords({ title: o.topic || `${o.angle || ""} ${o.captionHook || ""}` })].filter((w) => want.has(w)).length }))
    .filter((x) => x.fit > 0)
    .sort((x, y) => y.fit - x.fit || y.o.ratio - x.o.ratio)
    .slice(0, require("./examples").MARKET_MAX)
    .map(({ o }) => ({ url: o.url, why: campaign.plain(`a competitor's reel at ${o.ratio}x its account's typical views${o.topic ? ` on ${o.topic}` : ""}${o.why ? `: ${o.why}` : ""}`, 200) }));
}

/**
 * The agent's answer `raw` (task's shape) on workspace `ws`'s ask as a make request, written to MAKES/<id>.json: the owner's
 * fields kept, the idea (whole: wholeIdea) and each field the agent chose where the owner gave none added with its why
 * (`picks`), and the research's ideas.md whole, checked by lib/make.js requestOf on this copy's channel. { r, file };
 * throws what is wrong.
 */
function record(raw, ws) {
  const a = raw && typeof raw === "object" ? raw : {}, ask = askIn(ws);
  const why = campaign.plain(a.why, 200);
  if (!why) throw new Error("the answer gives no why: why this reel now, from which evidence");
  wholeIdea(a);
  const said = a.picks && typeof a.picks === "object" ? a.picks : {};
  const ideas = inTasks(ws) ? scrub(readHead(path.join(ws, "ideas.md"))).trim() : "";
  // (a hero grabbed at the pick rides into the job by its file here: the make copies it in with its ledger line)
  const show = (Array.isArray(a.show) ? a.show : []).map((s) => (gotIn(s, ws) ? { ...s, got: path.resolve(ws, s.got) } : { what: s?.what, from: s?.from }));
  const merged = { ...ask, idea: a.idea, title: a.title, show, ideas, picks: { ...ask.picks, idea: why } };
  for (const k of CHOSEN) if (filled(a[k]) && !filled(ask[k])) { merged[k] = a[k]; merged.picks[k] = campaign.plain(said[k], 200) || why; }
  // (no owner example and no market reel named: the research's proven reels on this subject, so the film has one to study by sight)
  if (!filled(merged.market) && !filled(ask.examples)) {
    const found = onSubject(a);
    if (found.length) { merged.market = found; merged.picks.market = "the market research's proven reels on this subject, attached by the idea step"; }
  }
  const theirs = ask.creative && typeof ask.creative === "object" ? ask.creative : {}, mine = a.creative && typeof a.creative === "object" ? a.creative : {};
  merged.creative = { ...theirs };
  for (const k of CREATIVE) if (filled(mine[k]) && !filled(theirs[k])) { merged.creative[k] = mine[k]; merged.picks[k] = campaign.plain(said[k], 200) || why; }
  const r = require("./make").requestOf(merged, { channel: config.channel });
  const file = path.join(MAKES, `${r.id}.json`);
  fs.mkdirSync(MAKES, { recursive: true });
  writeJsonAtomic(file, { ...r, check: false });
  return { r, file };
}

/**
 * Starts the idea step on `ask` (the owner's request so far: lib/make.js rawOf's shape, {} for none): its task folder
 * (lib/directorSession.js newTask, the research skill) with ask.json, the session `run` in it. { dir, done }: `done`
 * resolves to the request file its idea record wrote, "" when it recorded none. Throws when this copy's channel has no topic.
 */
function start(ask = {}, { who = "cli", run = (dir) => require("./directorSession").direct(dir, { skill: "research", who }) } = {}) {
  const why = require("./research").skipWhy({ topic: config.channel.topic });
  if (why) throw new Error(`the idea step cannot start: ${why}`);
  const { check, ...rest } = ask && typeof ask === "object" ? ask : {};
  const id = /^[0-9a-f]{10}$/.test(rest.id) ? rest.id : require("./make").newId();
  const dir = require("./directorSession").newTask("research", NOTE);
  writeJsonAtomic(path.join(dir, ASK), { ...rest, id });
  writeJsonAtomic(STAMP, { at: new Date().toISOString() });
  const file = path.join(MAKES, `${id}.json`);
  const got = () => (fs.existsSync(file) ? file : "");
  // (a step that recorded no reel failed: its stamp says why, and the schedule tries again a day later, not N days)
  const none = (why) => {
    if (got()) return got();
    logger.warn(`Factory: the idea step (${dir}) ${why}.`);
    writeJsonAtomic(STAMP, { ...readJson(STAMP), failed: true, why });
    return "";
  };
  const done = Promise.resolve().then(() => run(dir)).then((code) => none(code ? `ended with exit code ${code}, no reel recorded` : "recorded no reel"), (e) => none(`failed: ${String(e?.message || e).slice(0, 200)}`));
  return { dir, done };
}

/** The last idea step's failure ({ at, why }: its session crashed or recorded no reel), null when it recorded one, or a reel was made since. */
function failed() {
  const s = readJson(STAMP);
  if (!s?.failed || !s.why) return null;
  return require("./queue").load().items.some((it) => it.format === "reel" && String(it.createdAt || "") > s.at) ? null : { at: s.at, why: s.why };
}

/** Whether the schedule (every `days` days, lib/checkpoints.js reelEvery) is due: no reel made and no idea step begun in that time. */
function due(days, now = Date.now()) {
  if (!(days > 0)) return false;
  const s = readJson(STAMP), at = Date.parse(s?.at || "") || 0;
  const last = Math.max(s?.failed ? at - (days - 1) * 864e5 : at, ...require("./queue").load().items.filter((it) => it.format === "reel").map((it) => Date.parse(it.createdAt || "") || 0));
  return now - last >= days * 864e5;
}

module.exports = { task, market, onSubject, lessons, record, start, due, failed, askIn, recentReels, ASK, STAMP };
