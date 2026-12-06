/**
 * One way in: node run.js --make ["<brief>"] [--url <page>] [--footage <file or folder>]... [--example <link or file>]... [--app <address>]
 * [--captures <folder>] [--form <form>] [--frame <frame>] [--seconds <6-180>] [--channel <file>|new] [--own] [--check], or --make
 * --request <file>. A video the owner (or an agent) asks for by name is made by the factory itself, by its director session,
 * never built by hand beside it. Every start is one request (requestOf): the New reel's fields, written by the studio, by the
 * owner's agent in chat, or by the idea step (lib/idea.js); a field the owner left empty is filled, and named in `picks`:
 *  - { id, idea, title, brief, url, app, captures, form, frame, frames, seconds, voice, music, channel, own, ad, footage,
 *    examples, goal, audience, market, creative, show (what the idea's film shows: [{ what, from, got? (a picture the idea step grabbed) }]), picks: { <field>: "<why>" } }:
 *    `brief` is only ever the owner's own words; `idea`
 *    (the reel: its subject and reveal) is their brief, else an agent's with picks.idea; `id` names the make's folder;
 *  - the channel it is made on: --channel's file, else this copy's channel.json, else ("new", or a copy with none) one
 *    set up for it from the page and the brief (lib/makeChannel.js, one call); then the make's own settings laid on it
 *    (the form, the frame, the length, the product's page, its running app and the owner's recordings), checked by the
 *    doctor's rules and written to state/makes/<id>/channel.json, so this copy's own channel.json is never touched;
 *  - the film: a job folder (lib/directorSession.js newJob: the request in brief.json, its workspace in the make's frame and
 *    brand kit, the owner's footage and example files copied into it, the footage uploads moved into the job, the examples
 *    studied for it only) and its two sessions, Claude Code on the prep skill, then on the build skill (lib/directorSession.js
 *    direct), on that channel file (FACTORY_CHANNEL_FILE) and its campaign (FACTORY_CAMPAIGN). Nothing is posted: a film made
 *    waits for the owner's tap;
 *  - --check: the plan (the session, its time and its paid verbs' budgets) and every problem that would stop it (the
 *    doctor's on the channel, the machine's, the preflight's on the owner's copy, the app not answering), with no call made.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../config");
const channelFile = require("./channelFile");
const brand = require("./brand");
const { FORMS } = require("./forms");
const { FRAMES } = require("./frame");
const campaignLib = require("./campaign");
const { STATE_DIR, FACTORY_ROOT, fromFactory } = require("./util/paths");
const { writeJsonAtomic } = require("./util/json");
const { logger } = require("./util/log");

// (a library track's id or a live trend's "trend:<slug>": whether it can play is the sound step's to say)
const MUSIC_ID = /^[\w:.-]{1,80}$/;
const URL_RE = /^https?:\/\/[^\s/@]+(\/\S*)?$/i;
const ID = /^[0-9a-f]{10}$/;
const USAGE = 'node run.js --make ["<brief>"] [--url <page>] [--footage <file or folder>]... [--example <link or file>]... [--app <address>] [--captures <folder>] [--form <form>] [--frame 9:16|3:4|4:5|16:9] [--seconds <6-180>] [--voice off|<narrator>] [--music <track id>] [--until board] [--ad] [--channel <file>|new] [--own] [--check] | --make --request <file> [--check]';
// The fields a pick may fill, as ask.md names them (lib/campaign.js askOf).
const PICKABLE = ["idea", "url", "form", "frame", "seconds", "audience", "voice", "music", "goal", "market", "objective", "proposition", "tone", "cta", "mandatories", "mustNots"];
/** A make's own id (its folder, state/makes/<id>): minted once, where its request is first written. */
const newId = () => crypto.randomBytes(5).toString("hex");

/**
 * The request run.js's arguments give, as JSON (requestOf checks it): the flags' fields, or `--request <file>`'s JSON
 * with --check; its id minted here when it has none, so every read of it names the same make.
 */
function rawOf(args) {
  const valued = ["--make", "--url", "--app", "--captures", "--form", "--frame", "--seconds", "--voice", "--music", "--until", "--channel", "--footage", "--example", "--request"];
  const val = (k) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith("--") ? args[i + 1] : ""; };
  const stray = args.filter((a) => a.startsWith("--") && !valued.includes(a) && !["--own", "--check", "--ad"].includes(a));
  if (stray.length) throw new Error(`${stray[0]} is no --make option. Usage: ${USAGE}`);
  const check = args.includes("--check");
  if (val("--request")) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.resolve(val("--request")), "utf8")); } catch (e) { throw new Error(`--request ${val("--request")} is not a make request (${e.message})`); }
    if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error(`--request ${val("--request")} is not a make request (not a JSON object)`);
    return { ...j, id: ID.test(j.id) ? j.id : newId(), check };
  }
  const all = (k) => args.flatMap((a, i) => (a === k && args[i + 1] && !args[i + 1].startsWith("--") ? [args[i + 1]] : []));
  return { id: newId(), brief: val("--make"), url: val("--url"), app: val("--app"), captures: val("--captures"), form: val("--form"), frame: val("--frame"), seconds: val("--seconds"), voice: val("--voice"), music: val("--music"), channel: val("--channel"), until: val("--until"), own: args.includes("--own"), check, ad: args.includes("--ad"), footage: all("--footage"), examples: all("--example") };
}

/**
 * The one check of a make's request (`raw`: the JSON the studio, an agent, the idea step or rawOf writes), in plain words,
 * before anything is written: every field the owner gave, then the idea (none: refused with `missing`, for the idea step,
 * lib/idea.js). With `channel` (the one the make runs on) every field left empty is filled from it and named in `picks`
 * (pickOf); a field already picked keeps its value and its why, so a request read again is the same request.
 */
function requestOf(raw, { channel = null } = {}) {
  const j = raw && typeof raw === "object" ? raw : {};
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  const page = (k, what) => {
    const v = channelFile.noToken(str(j[k]));
    if (v && !URL_RE.test(v)) throw new Error(`The ${what} address must start with http:// or https:// (you gave "${v}").`);
    return v;
  };
  const brief = campaignLib.plain(j.brief, campaignLib.BRIEF_CHARS);
  if (URL_RE.test(brief)) throw new Error("The brief is a page's address: give it as the page, and say in the brief what the reel is about.");
  // (the owner's brief is the idea: an agent's idea, with its why, only where they gave none)
  const picks = Object.fromEntries(Object.entries(j.picks && typeof j.picks === "object" ? j.picks : {}).filter(([k, v]) => PICKABLE.includes(k) && str(v) && !(k === "idea" && brief)).map(([k, v]) => [k, campaignLib.plain(v, 200)]));
  const r = { id: ID.test(j.id) ? j.id : newId(), idea: brief || (picks.idea ? campaignLib.plain(j.idea, campaignLib.BRIEF_CHARS) : ""), title: "", brief, url: page("url", "page"), app: page("app", "app"), captures: str(j.captures), form: str(j.form), frame: str(j.frame), frames: [], seconds: 0, voice: str(j.voice), music: str(j.music), channel: str(j.channel), own: j.own === true, check: j.check === true, ad: j.ad === true, until: str(j.until),
    footage: (Array.isArray(j.footage) ? j.footage : []).map(str).filter(Boolean).map((f) => path.resolve(f)), examples: (Array.isArray(j.examples) ? j.examples : []).map(str).filter(Boolean).map((e) => (URL_RE.test(e) ? e : path.resolve(e))), goal: campaignLib.plain(j.goal, campaignLib.GOAL_CHARS), audience: str(j.audience) || null, market: [], creative: {}, picks };
  if (r.form && !FORMS[r.form]) throw new Error(`The form is one of ${Object.keys(FORMS).join(", ")}`);
  if (r.until && r.until !== "board") throw new Error('"until" is "board" (the make ends once its doodle storyboard is drawn, and goes on with --resume) or left out');
  // (the house rules of the channel it runs on: another channel's file is checked once it is read)
  const house = channel || (r.channel ? null : config.channel);
  const only = house ? require("./channel").houseOf(house.house).forms : [];
  if (r.form && only.length && !only.includes(r.form)) throw new Error(`The channel holds ${only.join(", ")}: "${r.form}" is not one of its forms; pick one or make it on another channel.`);
  if (r.frame && !FRAMES[r.frame]) throw new Error(`The frame is one of ${Object.keys(FRAMES).join(", ")}`);
  const asked = Array.isArray(j.frames) ? j.frames : [];
  const badFrame = asked.findIndex((f) => !Object.hasOwn(FRAMES, f));
  if (badFrame >= 0) throw new Error(`The frame at position ${badFrame + 1} (${JSON.stringify(asked[badFrame])}) is not one of ${Object.keys(FRAMES).join(", ")}`);
  r.frames = [...new Set(asked)];
  if (![undefined, null, "", 0].includes(j.seconds)) {
    r.seconds = Number(j.seconds);
    if (!(Number.isInteger(r.seconds) && r.seconds >= 6 && r.seconds <= campaignLib.MAX_SECONDS)) throw new Error(`The length is a whole number of seconds, 6-${campaignLib.MAX_SECONDS}`);
  }
  const cast = require("./voice").VOICES;
  if (r.voice && r.voice !== "off" && !Object.hasOwn(cast, r.voice)) throw new Error(`The voice is off, or one of ${Object.keys(cast).join(", ")}`);
  if (r.music && !MUSIC_ID.test(r.music)) throw new Error("The music is a track's id");
  if (r.examples.length > require("./examples").MAX) throw new Error(`Give at most ${require("./examples").MAX} example videos`);
  const { MARKET_MAX } = require("./examples"), posts = Array.isArray(j.market) ? j.market : [];
  if (posts.length > MARKET_MAX) throw new Error(`Name at most ${MARKET_MAX} market reels the film takes after`);
  r.market = posts.map((m) => ({ url: channelFile.noToken(str(m?.url)), why: campaignLib.plain(m?.why, 200) }));
  if (r.market.some((m) => !URL_RE.test(m.url) || !m.why)) throw new Error('Each market reel is { "url": "<its address>", "why": "<what the film retells or takes after: its claim, turn, beat order, format; never its words, footage or look>" }');
  if (r.market.some((m) => ownPage(m.url, channel || config.channel) || ownAccount(m.url, channel || config.channel))) throw new Error("A market reel is another account's, never the brand's own page or account");
  const over = campaignLib.creativeOverflow(j.creative);
  if (over.length) throw new Error(`the creative brief does not fit what the film checks (${over.slice(0, 4).join("; ")}${over.length > 4 ? "; …" : ""}): keep it to 8 mandatories of 200 characters and 6 exclusions of 160`);
  r.creative = campaignLib.creativeOf(j.creative);
  // (the idea's sources; a picture the idea step grabbed is kept by its file, only one in an idea task's folder: lib/directorSession.js newJob copies it in)
  const tasks = path.join(STATE_DIR, "tasks"), picked = (f) => { const rel = path.relative(tasks, f); return path.isAbsolute(f) && /\.(?:png|jpe?g|webp)$/i.test(f) && Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel) && fs.existsSync(f); };
  r.show = (Array.isArray(j.show) ? j.show : []).map((x) => ({ what: campaignLib.plain(x?.what, 160), from: str(x?.from), ...(picked(str(x?.got)) ? { got: str(x.got) } : {}) })).filter((x) => x.what && x.from);
  // (the research's ideas.md whole, for the director)
  if (str(j.ideas)) r.ideas = str(j.ideas).slice(0, 65536);
  const title = campaignLib.plain(j.title, 120);
  if (URL_RE.test(title)) throw new Error("The title is a page's address: name the reel in words.");
  r.title = (title || r.idea).replace(/^(.{80}\S*)[\s\S]*$/, "$1");
  if (!r.idea) throw Object.assign(new Error("The reel has no idea yet: the owner's brief, or an agent's own idea with picks.idea saying why (node run.js idea prints what to pick from)."), { missing: ["idea"] });
  return channel ? pickOf(r, channel) : r;
}

/** Whether `url` is the channel's own page (its product's address or one of its pages): the brand and the call to action, never the subject. */
const ownPage = (url, channel) => {
  const { pageKey } = require("./research");
  return Boolean(url) && [channel?.product?.url, ...(channel?.product?.pages || [])].filter(Boolean).some((p) => pageKey(p) === pageKey(url));
};

/** Whether `url` is on one of the channel's own accounts (`channel.accounts`: a handle, its path's first part, or a profile address). */
const ownAccount = (url, channel) => {
  const { urlKey } = require("./research");
  let first = "";
  try { first = (new URL(url).pathname.split("/").filter(Boolean)[0] || "").replace(/^@/, "").toLowerCase(); } catch { return false; }
  return Object.values(channel?.accounts || {}).filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim())
    .some((h) => (/^https?:\/\//i.test(h) ? urlKey(url).startsWith(urlKey(h)) : Boolean(first) && first === h.replace(/^@/, "").toLowerCase()));
};

/**
 * Request `r` with every field the owner left empty filled from `channel` and its form, each named in `picks` with where it
 * came from: the form (the channel's), the audience (its main one, the others named), the master frame (the form's, else
 * the channel's), and, said but left to the run, the length (the form's band), the voice, the music, the call to action
 * (the site line, else the brand's name and address) and the must and must-nots ("none"). The page and the house's length
 * cap on its platforms are checked here, where the channel is known.
 */
function pickOf(r, channel) {
  const out = { ...r, picks: { ...r.picks } };
  const pick = (k, why) => { if (!out.picks[k]) out.picks[k] = why; };
  const only = require("./channel").houseOf(channel.house).forms;
  const forms = only.length ? Object.keys(FORMS).filter((f) => only.includes(f)) : Object.keys(FORMS);
  if (!out.form) { out.form = forms.includes(channel.form) ? channel.form : forms[0]; pick("form", forms.includes(channel.form) ? "the channel's form" : `the channel names no form it holds: ${forms[0]}, the first it allows`); }
  const f = FORMS[out.form];
  const auds = Array.isArray(channel.audiences) ? channel.audiences.filter((a) => a?.key) : [];
  if (!out.audience && auds.length) { out.audience = auds[0].key; pick("audience", auds.length > 1 ? `the channel's main audience, listed first (also ${auds.slice(1).map((a) => a.key).join(", ")}; "all" is every one at once)` : "the channel's only audience"); }
  if (!out.frame && !out.frames.length) { out.frame = f.frames[0] || channel.frame; pick("frame", f.frames[0] ? `the ${out.form} form's master` : "the channel's frame"); }
  if (!out.seconds) pick("seconds", `${f.seconds[0]}-${f.seconds[1]} s, the ${out.form} form's band`);
  const narrator = channel.brand?.voice?.narrator, cast = config.voice.cast;
  if (!out.voice) pick("voice", f.voice === "none" ? `none: the ${out.form} form is cut to its music` : f.voice === "speaker" ? "the customer's own recording" : narrator ? `${narrator}, the brand's narrator`
    : config.voice.hookTakes >= 2 && cast.length > 1 ? `the best hook take of ${cast.join(", ")}, auditioned when the script casts none` : `${cast[0]}, the first narrator cast`);
  const lead = { voice: "a steady bed under the narration", music: "the track up front, every cut on its beat", both: "a music-led open, then a bed under the voice" }[f.lead] || "the bed";
  if (!out.music) pick("music", `${lead}: chosen by ear at the sound step from ${require("./music").trendingMode({ ad: out.ad }) === "mix" ? "the trending and library tracks" : out.ad ? "the CC0 library and the owner's own tracks (an ad)" : "the CC0 library and the owner's own tracks (a business account takes no trending track)"}${config.music.recentTracks ? `, none of the last ${config.music.recentTracks} reels' tracks` : ""}`);
  const site = String(channel.site?.line || "").trim(), p = channel.product || {};
  if (!out.creative.cta) pick("cta", site ? `"${site}", the channel's site line` : p.url ? `${p.name || channel.name}, ${p.url}: the brand's name and address` : `${channel.name || "the brand"}: its name or mark`);
  if (!out.creative.mandatories?.length) pick("mandatories", "none: the owner named none");
  if (!out.creative.mustNots?.length) pick("mustNots", "none: the owner named none");
  // (market reels are never the owner's words: they ride in the system's pick, never as a clause)
  if (out.market?.length) pick("market", "named with the request");
  // (a channel aimed at a short platform cannot take a longer film: refused before it starts, never at delivery)
  if (out.seconds) {
    const P = require("./platforms"), shape = out.frame || out.frames[0];
    const over = P.chosen(channel.platforms).filter((pl) => out.seconds > P.secondsOf(pl, shape)).map((pl) => `${pl} (takes ${P.secondsOf(pl, shape)} s)`);
    if (over.length) throw new Error(`The film asks for ${out.seconds} s, past ${over.join(", ")}: shorten it or drop that platform from the channel.`);
  }
  return out;
}

const jobOf = (r) => ({ title: r.title, idea: r.idea, brief: r.brief, url: r.url, form: r.form, frame: r.frame, seconds: r.seconds, app: r.app, captures: r.captures, voice: r.voice, music: r.music, footage: r.footage, examples: r.examples, frames: r.frames, goal: r.goal, audience: r.audience, market: r.market, creative: r.creative, show: r.show, picks: r.picks, ...(r.ideas ? { ideas: r.ideas } : {}), ...(r.ad ? { ad: true } : {}) });

/**
 * The make's campaign as its run reads it (FACTORY_CAMPAIGN, lib/campaign.js get): the request's brief, page, form, length,
 * frames, voice, music, creative brief, whether it is an ad, goal and audience, the owner's footage and examples, its folder under
 * state/makes and whether its reel is held as the owner's (`hold`: a make on another channel).
 */
function campaignOf(r, { dir, hold }) {
  return { brief: r.brief, url: r.url, hold, make: true, dir, footage: r.footage, examples: r.examples, goal: r.goal, audience: r.audience,
    voice: r.voice === "off" ? "off" : "", music: r.music, form: r.form, seconds: r.seconds || null, frames: r.frames?.length ? r.frames : r.frame ? [r.frame] : [], creative: r.creative, ad: r.ad === true, ...(r.until ? { until: r.until } : {}) };
}

/** The make's folder, by its request's id: two requests never share one; the same request file started again does. */
const dirOf = (r) => path.join(STATE_DIR, "makes", r.id);

/**
 * The channel the make runs on ({ channel, topics, own, built, fresh }): `own` true when it is this copy's own channel.json;
 * `fresh` when it was just started from the page, for its director to set up (the onboard skill's A channel for one make).
 * A "new" one (or none on this copy) is set up by `newChannel` unless the make's folder already holds it.
 */
async function baseOf(r, dir, { newChannel = (o) => require("./makeChannel").newChannel(o) } = {}) {
  const kept = path.join(dir, "channel.json");
  const none = require("./doctor").noChannel(config);
  if (r.channel && r.channel !== "new") {
    const { data, problem } = channelFile.read(fromFactory(r.channel));
    if (problem || !data) throw new Error(`--channel ${r.channel} ${problem || "is not there"}`);
    const base = config.channelFile?.base || { channel: config.channel, topics: config.topics };
    return { channel: channelFile.merge(base.channel, data.channel || {}), topics: channelFile.merge(base.topics, data.topics || {}), own: false, brandFrom: path.join(path.dirname(fromFactory(r.channel)), "brand") };
  }
  if (r.channel === "new" || none) {
    if (fs.existsSync(kept)) {
      const { data } = channelFile.read(kept);
      // (a retry of a make whose director never recorded its setup is set up again)
      if (data) return { channel: data.channel, topics: data.topics, own: false, kept: true, ...(require("./makeChannel").onboarded(dir) ? {} : { fresh: true }) };
    }
    if (r.check) return { channel: null, topics: null, own: false, built: "a channel is set up for it from the page and the brief: by code, then by its director on the onboard skill" };
    const got = await newChannel({ brandDir: path.join(dir, "brand"), url: r.url, brief: r.idea, form: r.form });
    return { channel: got.channel, topics: got.topics, own: false, fresh: true };
  }
  return { channel: structuredClone(config.channel), topics: structuredClone(config.topics), own: true, brandFrom: brand.dir() };
}

/**
 * The make's settings laid on its base channel (`r` filled from it: pickOf): the form, the master frame (the make's,
 * else the form's first), the product's app and recordings, and the narrator asked for; the page given is the idea's
 * source or the channel's own, never made the product. { channel, topics, seconds: { min, max } (the make's length, else the form's) }.
 */
function compose(r, base) {
  const c = structuredClone(base.channel);
  if (r.form) c.form = r.form;
  for (const a of c.audiences || []) delete a.form;
  const master = r.frame || r.frames?.[0] || FORMS[c.form].frames[0];
  if (master) c.frame = master;
  const p = { ...c.product };
  if (r.app) p.app = r.app;
  if (r.captures) p.captures = r.captures;
  c.product = p;
  // (a narrator asked for this reel is the brand's voice for it: lib/voice.js brandVoice; "off" is in brief.json)
  if (r.voice && r.voice !== "off") c.brand = { ...c.brand, voice: { ...c.brand?.voice, narrator: r.voice, own: false } };
  const [lo, hi] = FORMS[c.form].seconds;
  return { channel: c, topics: base.topics, seconds: campaignLib.spanOf(r.seconds) || { min: lo, max: hi } };
}

/**
 * The finished jobs' upkeep before each make, under the factory lock (lib/index.js pruneState); with the disk under
 * machine.minFreeGB their media and workspaces older than a day go too, so a make is never refused for room it frees.
 */
async function pruneJobs() {
  const tight = Boolean(require("./util/disk").tooFull(STATE_DIR, config.machine.minFreeGB));
  await require("./lock").withFactoryLock("make: clearing the finished jobs", async () => require("./index").pruneState(Date.now(), { tight }), { logger });
}

/**
 * The make's stop for a computer too slow to render its reel (lib/machine.js gate), "" when it can: before the first Claude
 * call, so a computer that cannot finish a render says so before the commission, the research and the voice are paid for.
 * A computer never timed, or changed since, is timed here, once (about a minute or two); --check only reads the last timing.
 */
async function renderProblem(seconds, { check = false, machine = require("./machine") } = {}) {
  let m = machine.read();
  if (m && machine.staleWhy(m)) m = null;
  if (!m && !check) {
    try { m = await machine.measure(); } catch (e) { logger.warn(`Factory make: this computer's render speed was not measured (${String(e.message).slice(0, 200)}); the make goes on without that check.`); }
  }
  return m ? machine.gate(m, seconds) : "";
}

/**
 * What would stop the make on this machine and channel, one line each ([] for none). With
 * FACTORY_OWNER_KEY set the whole preflight of the best run too (lib/preflight.js): any missing piece stops it; without it
 * the local hearing is checked (and its models fetched) and what it lacks is a warning (preflight.hearing).
 */
async function problemsOf(made, r = {}, { fetchFn = fetch, preflight = (m, q) => require("./preflight").problems(m, q), heard = () => require("./transcribe").tier(), hearing = () => require("./preflight").hearing(), prune = pruneJobs, engine = () => require("./filmEngine").engineMissing(), liveStudio = (a) => require("./studio/server").isLiveStudio(a), render = renderProblem, parked = (check) => require("./index").parkNote(check) } = {}) {
  const out = [];
  if (made.channel) {
    const { configProblems } = require("./doctor");
    for (const p of configProblems({ ...config, channel: made.channel, topics: made.topics }).filter((x) => x.level === "FAIL")) out.push(`${p.path} ${p.problem}`);
  }
  const noEngine = engine();
  if (noEngine) out.push(noEngine);
  else if (made.seconds?.max) { const slow = await render(made.seconds.max, { check: r.check }); if (slow) out.push(slow); }
  if (!r.check) await prune();
  const disk = require("./util/disk").tooFull(STATE_DIR, config.machine.minFreeGB);
  if (disk) out.push([r.check ? `${disk} (a make first clears the finished jobs' media and workspaces older than a day, which may free enough)` : disk, parked(r.check)].filter(Boolean).join("; "));
  if (config.machine.backend && !String(config.keys.store || "").trim()) out.push("this copy has no install token (FACTORY_STORE_KEY is empty), so no asset vault: run npm run setup");
  const app = made.channel?.product?.app || r.app;
  if (app) {
    // (only whether something answers there: what it shows is the capture's)
    const answer = await fetchFn(app, { signal: AbortSignal.timeout(8000), redirect: "manual" }).then((res) => res.status, () => 0);
    if (!answer) out.push(`the app at ${app} does not answer: start it first`);
    // (its film's steps would press Stop or New reel on the very run that films it)
    else if (await liveStudio(app)) out.push(`the app at ${app} is this factory's own studio, which runs this make: film a sandbox of it instead (node run.js --studio --sandbox --port 4850, a real studio on a throwaway state, with channel.product.demo true) or a demo (node run.js --studio --demo state/jobs/<a job> --port 4850), and give that address`);
  }
  if (r.footage?.length) {
    const { files, skipped } = require("./inputs").filesOf(r.footage);
    if (!files.length) out.push(`none of the footage given is a video (MP4, MOV, WebM, MKV) or a picture (PNG, JPEG) the factory reads${skipped.length ? `: ${skipped.slice(0, 4).join("; ")}` : ""}`);
    else if (skipped.length) out.push(`${skipped.length} footage file(s) cannot go into the reel (${skipped.slice(0, 4).join("; ")}${skipped.length > 4 ? "; ..." : ""}): the make takes at most ${require("./inputs").MAX_FILES} readable files — remove or replace the ones it cannot take, then run the make again`);
    const t = files.some((f) => f.kind === "video") ? heard() : null;
    if (t?.tier === "none") out.push(`the footage given cannot be cut on its words: ${t.why}`);
  }
  // (an example link is had at the run's first step, and one that cannot be is said there; a file is checked here)
  for (const e of (r.examples || []).filter((x) => !URL_RE.test(x))) {
    const { files, skipped } = require("./inputs").filesOf([e]);
    if (!files.length || files[0].kind !== "video") out.push(`the example ${e} is not a video the factory reads (MP4, MOV, WebM, MKV)${skipped.length ? `: ${skipped[0]}` : ""}`);
  }
  if (String(config.keys.owner || "").trim()) {
    for (const p of await preflight(made, r)) if (!out.includes(p)) out.push(p);
  } else {
    // (this make goes on with the local hearing it has, told what it lacks; its models are fetched here, not mid-run)
    for (const w of await hearing()) logger.warn(`Factory make: ${w}`);
  }
  return out;
}

// What a paused film resumes with, in its job: the make's session env (its channel file and campaign); a job with none
// (one made with node run.js job new) resumes on this copy's channel.
const RESUME = "resume.json";
// (the job's part by its files: Prep until its brief.md is written, then Build; Prep goes on to Build in the same run)
const launchFilm = (job, o) => { require("./awake").keepAwake(); const d = require("./directorSession"); d.linkSkills(); return d.direct(job, { ...o, skill: d.partOf(job) }); };

/**
 * Resumes the paused film in `job` (node run.js --resume <job>): a fresh session of the part it stopped in (Prep, or Build
 * once Prep's brief.md is written) on the make's own channel and campaign (the job's resume.json), told to go on from the
 * job's files. A film whose run died (still making, no run live) is settled first, so it resumes too; one made on the old
 * make-film path is failed, to be started again. Returns the exit code; 2 when it cannot resume.
 */
async function resume(job, { log = console.log, launch = launchFilm } = {}) {
  const dir = path.resolve(job), queue = require("./queue"), d = require("./directorSession");
  d.settleDead();
  // (a folder as typed: Windows paths match in any case)
  const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
  const it = queue.load().items.find((x) => x.dir && same(path.resolve(x.dir), dir));
  if (it?.status !== "paused") { log(`--resume: ${path.basename(dir)} is ${it ? it.status : "not a reel of the ledger"}, not paused: nothing to resume.`); return 2; }
  // (failed, so the studio never starts it again at every tick)
  if (d.oldPath(dir)) {
    const why = "it was made on the old make-film path, which no longer resumes: start it again";
    queue.update(it.key, { status: "failed", error: why });
    log(`--resume: ${path.basename(dir)}: ${why}.`);
    return 2;
  }
  let env = {};
  if (fs.existsSync(path.join(dir, RESUME))) try { env = JSON.parse(fs.readFileSync(path.join(dir, RESUME), "utf8")); } catch { env = null; }
  if (env === null || (env.FACTORY_CHANNEL_FILE && !fs.existsSync(env.FACTORY_CHANNEL_FILE))) {
    const why = `no make channel to resume on (${RESUME} is unreadable or the channel file it names is gone)`;
    queue.update(it.key, { status: "failed", error: why });
    log(`--resume: ${path.basename(dir)} has ${why}: it cannot go on.`);
    return 2;
  }
  log(`Resuming ${path.basename(dir)} in its ${d.partOf(dir) === "build" ? "Build" : "Prep"}${env.FACTORY_CHANNEL_FILE ? "" : " on this copy's channel"} (paused: ${it.reason || it.pausedBy}).`);
  const code = await launch(dir, { env: env.FACTORY_CHANNEL_FILE ? { FACTORY_CHANNEL_FILE: env.FACTORY_CHANNEL_FILE, FACTORY_CAMPAIGN: String(env.FACTORY_CAMPAIGN || "") } : {}, resume: true });
  const now = queue.load().items.find((x) => x.key === it.key);
  log(`The film: ${dir} (${now?.status || "not recorded"}${now?.reason ? `: ${now.reason}` : ""})`);
  return code;
}

/**
 * The make: its request checked (requestOf; with no idea, the idea step picks one first on this copy's channel: `pick`,
 * lib/idea.js start), its channel composed and checked, the plan said, then (unless --check) its job made
 * (lib/directorSession.js newJob, as node run.js job new does) and the job's director session run on that channel.
 * Returns the exit code.
 */
async function make(args, { log = console.log, check = problemsOf, build, stopAsked = () => require("./studio/control").stopAsked(), launch = launchFilm, pick = (ask) => require("./idea").start(ask).done } = {}) {
  let raw = rawOf(args), asked;
  try { asked = requestOf(raw); } catch (e) {
    if (!e.missing || raw.channel || require("./doctor").noChannel(config)) throw e;
    if (raw.check) { log("The make: no idea yet. The idea step picks it first: a research session on this copy's channel (node run.js idea), then the make.\n  --check: nothing was run."); return 0; }
    log("The make: no idea yet. The idea step picks it first: a research session on this copy's channel.");
    const file = await pick(raw);
    if (!file) { log(`The idea step ${require("./idea").failed()?.why || "recorded no reel"}. Nothing was made.`); return 1; }
    raw = rawOf(["--request", file]);
    asked = requestOf(raw);
  }
  const dir = dirOf(asked);
  const base = await baseOf(asked, dir, build ? { newChannel: build } : {});
  const r = base.channel ? requestOf(raw, { channel: base.channel }) : asked;
  const made = base.channel ? compose(r, base) : { channel: null, topics: null };
  const problems = await check(made, r);
  log(`The make: ${r.title}${r.url ? ` (${r.url})` : ""}`);
  log(`  channel: ${base.own ? "this copy's own (channel.json)" : base.built || `${made.channel?.name} (${path.relative(FACTORY_ROOT, path.join(dir, "channel.json"))})`}${made.channel ? `; form ${made.channel.form}${r.picks.form ? ` (${r.picks.form})` : ""}, frame ${made.channel.frame}, ${made.seconds.min}-${made.seconds.max} s` : ""}`);
  const app = made.channel?.product?.app || r.app, captures = made.channel?.product?.captures || r.captures;
  if (app) log(`  the app: ${app} (signed in once with node run.js --app-login, or by the film's own capture steps)`);
  if (captures) log(`  your recordings: ${captures}`);
  if (r.examples.length) log(`  your examples: ${r.examples.join(", ")} (studied for this film only, never kept in the library: how they look and feel, never their marks, footage or words)`);
  if (r.footage.length) log(`  your footage: ${r.footage.join(", ")} (studio uploads move into the job; other files are read where they are and must stay there for a re-render)`);
  const opus = require("./opus");
  const m = opus.stage("director");
  const tools = Object.entries(config.budgets.tools).map(([k, n]) => `${k} ${n}`).join(", ");
  const agent = String(config.models.directorAgent || "").trim();
  log(`  the film: two sessions in the job's workspace, Prep (the story, its facts, material, voice, clock and music; the web) then Build (the picture and the sound; no web, no keys), ${agent ? `run by ${agent}` : `Claude Code (${m.model || config.models.model} at ${opus.planEffort(m.effort || config.models.effort)})`}, up to ${config.budgets.directorMinutes} min in all${agent ? "" : " with a plan limit's wait not counted"}; their paid verbs stop at config.js budgets.tools (${tools}); ${agent ? "its cost is that agent's" : opus.planEstimate().text}; nothing is posted`);
  // (a make the studio started has no terminal: what stops it goes to the factory log too)
  for (const p of problems) { log(`  STOPS IT: ${p}`); logger.error(`Factory make: not started: ${p}`); }
  if (problems.length) return refused(problems, { check: r.check });
  if (r.check) { log("  --check: nothing was run."); return 0; }
  fs.mkdirSync(dir, { recursive: true });
  // (a make on this copy's own channel or another channel file carries that channel's brand/ beside its channel.json)
  if (base.brandFrom && fs.existsSync(base.brandFrom)) fs.cpSync(base.brandFrom, path.join(dir, "brand"), { recursive: true });
  const file = path.join(dir, "channel.json");
  channelFile.write({ channel: made.channel, topics: made.topics }, file);
  writeJsonAtomic(path.join(dir, "make.json"), { ...r, at: new Date().toISOString() });
  // (the example files' looks and motion are measured now, so the run's target grammar is theirs: lib/mediums.js targetFilms)
  require("./examples").intake({ dir }, r.examples);
  // (the studio's Stop names this process from its start)
  if (stopAsked()) { log("Stopped before the director began: nothing was run."); return 130; }
  const job = require("./directorSession").newJob({ ...jobOf(r), ...(base.own ? {} : { channel: file }), ...(base.fresh ? { newChannel: true } : {}) }, { look: { channel: made.channel, brandDir: path.join(dir, "brand") } });
  // (the studio's footage uploads move into the job, where they stay until you delete it: a held film is revised with them)
  const uploads = require("./studio/uploads");
  // (everything else the run reads stays pinned while it runs: examples are copied at intake, captures read in place)
  uploads.pin([...r.footage, ...(r.examples || []).filter((x) => typeof x === "string" && !/^https?:\/\//i.test(x)), r.captures]);
  for (const f of r.footage) uploads.keep(f, job.dir);
  // (a CLI file stays where it is: the job records it with its size and write time, so a later re-render can tell it moved)
  try {
    const recs = r.footage.map((f) => {
      const inJob = path.resolve(job.dir, "footage", path.basename(f));
      if (fs.existsSync(inJob)) return { file: path.join(job.dir, "footage", path.basename(f)) };
      try { const st = fs.statSync(f); return { file: f, external: true, bytes: st.size, mtime: st.mtimeMs }; }
      catch { return { file: f, external: true }; }
    });
    fs.writeFileSync(path.join(job.dir, "footage.json"), JSON.stringify(recs, null, 2));
  } catch { /* the job still has the workspace copy */ }
  log(`  the job: ${job.dir}`);
  // (the make's campaign, every verb's brief and the debug report's list of what the owner gave: lib/campaign.js; kept in
  // the job, so a paused film resumes on exactly these)
  const env = { FACTORY_CHANNEL_FILE: file, FACTORY_CAMPAIGN: JSON.stringify(campaignOf(r, { dir, hold: !base.own })) };
  writeJsonAtomic(path.join(job.dir, RESUME), env);
  const given = require("./inputs").block(campaignLib.of(JSON.parse(env.FACTORY_CAMPAIGN)));
  if (given) fs.writeFileSync(path.join(job.dir, "references", "given.md"), `${given}\n`);
  const code = await launch(job.dir, { env });
  // (the examples' uploads served this film only)
  if (code === 0) for (const f of r.examples) if (uploads.isUpload(f)) require("./cleanup").removeTree(path.dirname(f));
  const it = require("./queue").load().items.find((x) => x.dir === job.dir);
  log(it?.status === "paused" ? `Paused: what the director made so far stays in its job folder; node run.js --resume ${job.dir} goes on.` : `The film: ${job.dir} (${it?.status || "not recorded"}${it?.heldBy ? `, held: ${it.reason || it.heldBy}` : ""})`);
  return code;
}

/**
 * What a make the pre-checks stop leaves behind: a run of its own, begun, failed at the preflight with every problem and ended
 * (the studio starts a make with no terminal and shows the run's events, so the reason is on its Home and run page).
 * --check changes nothing. Returns the make's exit code, 1.
 */
function refused(problems, { check = false } = {}) {
  if (check) return 1;
  const events = require("./events");
  events.begin({ who: require("./studio/control").startedBy(), make: true });
  events.error("preflight", Object.assign(new Error(problems.join("; ")), { code: "PRECHECK" }));
  events.end({ made: [] });
  return 1;
}

module.exports = { make, resume, RESUME, renderProblem, rawOf, requestOf, pickOf, ownPage, ownAccount, jobOf, newId, campaignOf, dirOf, baseOf, compose, problemsOf, USAGE };
