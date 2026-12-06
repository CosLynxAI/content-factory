/**
 * A reel's campaign: what the owner gave for one make (the studio's New reel or node run.js --make), handed to the make's
 * process as FACTORY_CAMPAIGN (JSON: lib/studio/control.js spawnRun) and kept in the job's brief.json. Its goal (a
 * campaign's: "sign-ups for the spring sale") and its audience (a key the channel names, or channel.ALL) steer the
 * director's angle. A campaign with a `brief` is a reel the owner asked for by name, with `url` the page it is about.
 * `hold`: its reel is for another channel than this copy's own (a make on a channel built for it), so it is recorded held
 * and never posted from here. `footage`: the owner's own files and folders for it (lib/inputs.js); `examples`: videos to
 * make it like (links or files, lib/examples.js), studied for it only; both read into its make's folder `dir`
 * (state/makes/<id>, lib/make.js). `make`: the run is a make's (lib/events.js strict). Every finished reel waits for the
 * owner's sign-off whatever the campaign says (lib/directorSession.js settle).
 * The creative brief (written to the make's brief.json: the owner's own fields from New reel) rides here too:
 * `form` (the one the brief picked, else "" and the channel's), `seconds` (the length band), `frames` (the master first,
 * then the cuts) and `creative`: { objective, proposition, tone, mandatories: [{ kind, text }], mustNots, placements,
 * offer, cta }. `voice` ("off": no narration, the film is cut to its music and carried by its type) and `music` (a
 * track's id: the film's track, lib/boardSound.js) are New reel's own choices, and `ad` its "This reel is an ad" (ad()).
 */
const fs = require("fs");
const path = require("path");
const { STATE_DIR } = require("./util/paths");
const { isAudience } = require("./channel");

const GOAL_CHARS = 200;
const BRIEF_CHARS = 1500;
// (typed text at a trust boundary: no control character reaches a prompt; \s below takes the line breaks and separators)
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
const KINDS = ["logo", "url", "price", "date", "legal", "text"];
const PLACEMENTS = ["organic", "event", "website"];
// (the longest reel finishReel takes: it refuses a film past 180 s)
const MAX_SECONDS = 180;

/**
 * A length as the band the writer is given, { min, max } whole seconds: `n` seconds is n-6 to n (a make's --seconds), a
 * { min, max } or [min, max] is taken as it is; null for anything else (a length under 6 or over MAX_SECONDS, a band
 * under 6 s wide).
 */
function spanOf(v) {
  const [lo, hi] = Array.isArray(v) ? v : v && typeof v === "object" ? [v.min, v.max] : [undefined, v];
  const max = Math.round(Number(hi));
  if (!(max >= 6 && max <= MAX_SECONDS)) return null;
  if (lo === undefined || lo === null) return { min: Math.max(6, max - 6), max: Math.max(max, 12) };
  const min = Math.round(Number(lo));
  return min >= 6 && max - min >= 6 ? { min, max } : null;
}

/** The creative brief's fields in `raw` that `creativeOf` would silently drop: each real mandatory past the first 8 or over 200
 * characters, each real exclusion past the first 6 or over 160 characters, one line each ([] when everything fits). A blank
 * or non-text entry is dropped by `creativeOf` too, so it counts toward nothing. */
function creativeOverflow(raw) {
  const out = [];
  const r = raw && typeof raw === "object" ? raw : {};
  const real = (v, textOf) => (Array.isArray(v) ? v.map((m) => textOf(m)).map((t) => (typeof t === "string" ? t.replace(CONTROL, " ").replace(/\s+/g, " ").trim() : "")).filter(Boolean) : []);
  real(r.mandatories, (m) => (typeof m === "string" ? m : m?.text)).forEach((t, i) => {
    if (i >= 8) out.push(`mandatory ${i + 1} past the 8 the film checks: "${t.slice(0, 80)}"`);
    else if (t.length > 200) out.push(`mandatory ${i + 1} runs ${t.length} characters, past 200: "${t.slice(0, 80)}…"`);
  });
  real(r.mustNots, (m) => m).forEach((t, i) => {
    if (i >= 6) out.push(`exclusion ${i + 1} past the 6 the film checks: "${t.slice(0, 80)}"`);
    else if (t.length > 160) out.push(`exclusion ${i + 1} runs ${t.length} characters, past 160: "${t.slice(0, 80)}…"`);
  });
  return out;
}

/** The creative brief's fields from `raw`, each a plain line within its limit, lists capped; {} for none. */
function creativeOf(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const lines = (v, n, each) => (Array.isArray(v) ? v.map((x) => plain(x, each)).filter(Boolean).slice(0, n) : []);
  const mandatories = (Array.isArray(r.mandatories) ? r.mandatories : []).map((m) => ({ kind: KINDS.includes(m?.kind) ? m.kind : "text", text: plain(typeof m === "string" ? m : m?.text, 200) })).filter((m) => m.text).slice(0, 8);
  const out = { objective: plain(r.objective, 200), proposition: plain(r.proposition, 200), tone: plain(r.tone, 160), mandatories, mustNots: lines(r.mustNots, 6, 160), placements: lines(r.placements, 4, 20).filter((x) => PLACEMENTS.includes(x)), offer: plain(r.offer, 200), cta: plain(r.cta, 120) };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => (Array.isArray(v) ? v.length : v)));
}

/** Typed text as one plain line: its control characters made spaces, trimmed, at most `n` characters ("" for none). */
const plain = (v, n) => (typeof v === "string" ? v.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, n).trim() : "");

/**
 * `raw` (the studio's request, or a run's FACTORY_CAMPAIGN) as a campaign: { goal, audience, ... }. The goal a
 * plain line of at most GOAL_CHARS ("" for none); the audience a key the channel names or channel.ALL (all of them at
 * once), else null.
 */
function of(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const audience = typeof r.audience === "string" && isAudience(r.audience) ? r.audience : null;
  const url = plain(r.url, 500);
  // (a make's own folder, under state/makes, and the owner's files and folders as given: a run reads them, never writes there)
  const dir = typeof r.dir === "string" && r.dir && path.resolve(r.dir).startsWith(path.join(path.resolve(STATE_DIR), "makes") + path.sep) ? path.resolve(r.dir) : "";
  const given = (v) => (dir && Array.isArray(v) ? v.filter((f) => typeof f === "string" && f.trim() && !/[\u0000-\u001f\u007f-\u009f]/.test(f)).slice(0, 20) : []);
  const frames = Array.isArray(r.frames) ? [...new Set(r.frames.filter((f) => Object.hasOwn(require("./frame").FRAMES, f)))] : [];
  return { voice: r.voice === "off" ? "off" : "", music: typeof r.music === "string" && /^[\w:.-]{1,80}$/.test(r.music) ? r.music : "", form: typeof r.form === "string" && require("./forms").allowed().includes(r.form) ? r.form : "", seconds: spanOf(r.seconds), frames, creative: creativeOf(r.creative), ad: r.ad === true, goal: plain(r.goal, GOAL_CHARS), audience, brief: plain(r.brief, BRIEF_CHARS), url: /^https?:\/\/[^\s@]+$/i.test(url) ? url : "", hold: r.hold === true, make: r.make === true, dir, footage: given(r.footage), examples: given(r.examples) };
}

/** This run's campaign (FACTORY_CAMPAIGN; none when it is unset or not JSON). */
function get() {
  let raw = null;
  try { raw = JSON.parse(process.env.FACTORY_CAMPAIGN || "null"); } catch { /* none */ }
  if (raw) return of(raw);
  // (a resumed or direct workspace run sets FACTORY_WORKSPACE but no FACTORY_CAMPAIGN: the durable job
  // brief is the campaign, and a film job is a make, so the same record drives failure policy and measurement)
  const ws = process.env.FACTORY_WORKSPACE || "";
  const job = ws ? (path.basename(path.resolve(ws)) === "agent-pdoom" ? path.dirname(path.resolve(ws)) : path.resolve(ws)) : "";
  if (job) {
    try {
      const brief = JSON.parse(fs.readFileSync(path.join(job, "brief.json"), "utf8"));
      if (brief && typeof brief === "object") return of({ ...brief, make: true });
    } catch { /* no job brief: no campaign */ }
  }
  return of(null);
}

/**
 * Whether the film being made is an ad (a paid placement: New reel's "This reel is an ad", --make --ad, job new --ad), the
 * one toggle the owner sets for a film: this run's campaign's `ad`, else the brief.json of the job whose
 * workspace this process works in (`ws`, FACTORY_WORKSPACE: a chat's job new --ad). An ad is licence-clean: its material
 * only from openly licensed sources (lib/grab.js licensedSource), its music only the CC0 library and the owner's own
 * tracks (lib/music.js trendingMode), every claim held to the facts and the ads safe zone kept. Not an ad (organic, the
 * default): any public web material and almost any music, chosen on quality alone.
 */
function ad(ws = process.env.FACTORY_WORKSPACE) {
  if (get().ad) return true;
  if (!ws) return false;
  const job = path.basename(path.resolve(ws)) === "agent-pdoom" ? path.dirname(path.resolve(ws)) : path.resolve(ws);
  try { return JSON.parse(fs.readFileSync(path.join(job, "brief.json"), "utf8")).ad === true; } catch { return false; }
}

// What ask.md calls each field a pick fills (lib/make.js pickOf), and the value the request holds for it.
const PICKED = { idea: ["Idea", (r) => r.idea], url: ["About", (r) => r.url], form: ["Form", (r) => r.form], frame: ["Frame", (r) => r.frame], seconds: ["Length", (r) => (r.seconds ? `${r.seconds} s` : "")], audience: ["Audience", (r) => r.audience],
  voice: ["Voice", (r) => r.voice], music: ["Music", (r) => r.music], goal: ["Goal", (r) => r.goal],
  market: ["Takes after (market reels: their subject, story and structure retold in our words, their claims re-checked on primary pages, one step past them; never their words, footage or look; `grab <url> <out> --whole`, then `watch` it)", (r) => require("./examples").foils(r.market).join("; ")], objective: ["Objective", (r) => r.creative?.objective], proposition: ["Proposition", (r) => r.creative?.proposition],
  tone: ["Tone", (r) => r.creative?.tone], cta: ["Call to action", (r) => r.creative?.cta], mandatories: ["Must show", (r) => (r.creative?.mandatories || []).map((m) => `${m.text} (${m.kind})`).join("; ")], mustNots: ["Must not", (r) => (r.creative?.mustNots || []).join("; ")] };

/**
 * The job's ask.md (lib/directorSession.js newJob): "# The owner's ask", only what the owner gave for this film in their
 * own words, headed by the line that ranks it over every skill, rule, gold reel, check and judge; then "# The system's
 * pick", a line for each field filled where they gave nothing (`r.picks`: lib/make.js requestOf), with why. `r`: the
 * make's request (examples and footage as counts or lists); `ownPage`: its page is the channel's own (the brand and the
 * call to action, never the subject).
 */
function askOf(r = {}, { ownPage = false } = {}) {
  const k = creativeOf(r.creative);
  const n = (v) => (Array.isArray(v) ? v.length : 0);
  const p = r.picks && typeof r.picks === "object" ? r.picks : {};
  const own = (key) => !p[key];
  const rows = [
    own("url") && r.url && (ownPage ? `The brand's own page (the close and its call to action, never the subject): ${r.url}` : `About: ${r.url}`), own("form") && r.form && `Form: ${r.form}`, own("seconds") && r.seconds && `Length: ${r.seconds} s`, own("frame") && r.frame && `Frame: ${r.frame}`,
    own("voice") && r.voice === "off" && "Narration: none (the film is cut to its music and carried by its type)", own("voice") && r.voice && r.voice !== "off" && `Narrator: ${r.voice}`, own("music") && r.music && `Music: ${r.music}`,
    r.app && `The product's address: ${r.app}`, n(r.captures) && `Recordings: ${n(r.captures)}`,
    own("goal") && r.goal && `Goal: ${plain(r.goal, GOAL_CHARS)}`, own("audience") && r.audience && `Audience: ${r.audience}`, r.ad && "A paid ad: the ads safe zone, strict claims, licence-clean material",
    own("objective") && k.objective && `Objective: ${k.objective}`, own("proposition") && k.proposition && `Proposition: ${k.proposition}`, own("tone") && k.tone && `Tone: ${k.tone}`,
    ...(own("mandatories") ? k.mandatories || [] : []).map((m) => `Must show (${m.kind}): ${m.text}`), ...(own("mustNots") ? k.mustNots || [] : []).map((m) => `Must not: ${m}`),
    k.placements?.length && `Runs: ${k.placements.join(", ")}`, k.offer && `Offer: ${k.offer}`, own("cta") && k.cta && `Call to action: ${k.cta}`,
    n(r.examples) && `Examples: ${n(r.examples)}, in the workspace's examples/ (they lead the bar)`, n(r.footage) && `The owner's footage: ${n(r.footage)}, in the workspace's footage/owner/`,
  ].filter(Boolean);
  // (the idea step's pick: the script starts from it, never from a summary of it)
  const idea = p.idea ? [
    ...(Array.isArray(r.show) ? r.show : []).filter((s) => s?.got).map((s) => `- In hand from the pick (grabbed with its credit: never grab it again): ${s.what}: ${s.got} (from ${s.from})`),
    r.ideas && "- The research's ideas and their evidence: references/ideas.md",
  ].filter(Boolean) : [];
  // shortcut: the configured channel's house rules, not a make's own channel file; pass the channel in once makes use one
  const house = require("./channel").houseBlock();
  const picked = [...Object.entries(PICKED).filter(([key]) => p[key]).map(([key, [label, value]]) => { const v = value({ ...r, creative: k }); return `- ${label}: ${v ? `${v} (${p[key]})` : p[key]}`; }), ...idea];
  return `# The owner's ask

The owner's own words for this film. Where a skill, a rule, a check, a gold reel, a critique, the market notes, the
channel's defaults or a judge disagrees, this wins: keep to it, and note the clash in direction.md.

${String(r.brief || "").trim() || "(No brief: the idea is the system's pick, below.)"}
${rows.length ? `\n${rows.map((x) => `- ${x}`).join("\n")}\n` : ""}${picked.length ? `
# The system's pick

Filled where the owner gave nothing, each with why: below the owner's ask. A choice that serves the film better may
replace one: say which and why in direction.md.

${picked.join("\n")}
` : ""}${house ? `\n${house}\n` : ""}`;
}

module.exports = { of, get, ad, askOf, plain, spanOf, creativeOf, creativeOverflow, GOAL_CHARS, BRIEF_CHARS, MAX_SECONDS, KINDS };
