/**
 * `npm run doctor` (node run.js --doctor): is this machine ready to make reels? Every check is a pure
 * function of what it is handed (the config, the environment, a probe that runs a program), so the tests
 * run them with fakes. Each returns {level: PASS | WARN | FAIL, name, detail, fix}; FAIL means a run would
 * break, WARN that it runs with less. Nothing here prompts Claude or posts, and no .env value is printed: the
 * .env is checked by names only (a value is only matched against .env.example's placeholders), and the claude
 * CLI is asked for its version only.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { FRAMES } = require("./frame");
const { PLATFORMS, chosen, secondsOf } = require("./platforms");
require("./util/paths"); // config.machine.toolDirs joins PATH before any program is looked for

const FACTORY_ROOT = path.resolve(__dirname, "..");
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const MIN_NODE = "22.12.0";
// (a 16 GB machine reports a little under 16 GiB: the hardware keeps some)
const MIN_RAM_GB = 15;

const pass = (name, detail = "") => ({ level: "PASS", name, detail, fix: "" });
const warn = (name, detail, fix = "") => ({ level: "WARN", name, detail, fix });
const fail = (name, detail, fix = "") => ({ level: "FAIL", name, detail, fix });

// ------------------------------------------------------------------------------ config.js values

const shown = (v) => (typeof v === "string" ? JSON.stringify(v.length > 60 ? `${v.slice(0, 57)}...` : v) : Array.isArray(v) || (v && typeof v === "object") ? JSON.stringify(v).slice(0, 60) : String(v));
const int = (min, max) => (v) => (Number.isInteger(v) && v >= min && v <= max ? null : `a whole number from ${min} to ${max}`);
const num = (min, max) => (v) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? null : `a number from ${min} to ${max}`);
const bool = (v) => (typeof v === "boolean" ? null : "true or false");
const oneOf = (...xs) => (v) => (xs.includes(v) ? null : `one of ${xs.map((x) => JSON.stringify(x)).join(", ")}`);
const str = ({ empty = true, re = null, what = "", max = 0 } = {}) => (v) => (typeof v === "string" && (empty || v.trim()) && (!re || !v || re.test(v)) && (!max || v.length <= max) ? null : what || (empty ? "a string" : "a non-empty string"));
// config.voice.local.voices: each narrator's Kokoro recipe, a voice name ("bm_fable") or a blend { a, b, mix }
const KOKORO_VOICE = /^[a-z]{2}_[a-z]+$/;
const recipeRule = (r) => typeof r === "string" ? KOKORO_VOICE.test(r) : isMap(r) && KOKORO_VOICE.test(String(r.a)) && KOKORO_VOICE.test(String(r.b)) && typeof r.mix === "number" && r.mix >= 0 && r.mix <= 1 && (r.pace === undefined || (typeof r.pace === "number" && r.pace >= 0.8 && r.pace <= 1.25));
function localVoicesRule(v) {
  if (!isMap(v)) return 'an object of narrator: Kokoro voice ("bm_fable") or blend ({ a, b, mix }), one per narrator';
  const bad = Object.entries(v).find(([, r]) => !recipeRule(r));
  return bad ? `"${bad[0]}" is not a Kokoro voice name like "am_fenrir" or a blend { a, b, mix: 0-1, pace: 0.8-1.25 (optional) }` : null;
}
const list = (item, { min = 0, what } = {}) => (v) => (Array.isArray(v) && v.length >= min && v.every((x) => !item(x)) ? null : what);
const stage = { model: str(), effort: (v) => (v === "" || EFFORTS.includes(v) ? null : `"" or one of ${EFFORTS.join(", ")}`) };
const minutes = int(1, 360);
const SUBREDDIT = /^[A-Za-z0-9_]{2,21}$/;
const HTTPS_URL = /^https:\/\/\S+$/i;
/** A rule that also takes a value left out (undefined). */
const optional = (rule) => (v) => (v === undefined ? null : rule(v));

// The channel (config.js section 1). An audience's key is what the ledger, the slate and the topic bank record.
const AUDIENCE_KEY = /^[a-z0-9-]+$/;
const AUDIENCE_FIELDS = ["key", "share", "who", "insider", "subreddits", "feeds", "form", "profile", "awarenessStage"];
// An audience's profile (the onboarding's research, or the owner's own words) and how aware it is: both optional.
const PROFILE_KEYS = ["life", "problem", "tried", "objections", "desires"];
const PROFILE_MAX = 400;
const STAGES = ["unaware", "problem-aware", "solution-aware", "product-aware", "most-aware"];
const { NAMES: FORM_NAMES, FORMS } = require("./forms");
const { ALL } = require("./channel");
const formRule = oneOf(...FORM_NAMES);
const httpsList = list(str({ empty: false, re: HTTPS_URL, what: "x" }), { what: "a list of https URLs (or [])" });
const BRIEF_MAX = 4000;
const SITE_LINE_MAX = 150;
const audiencesRule = (v) => (Array.isArray(v) && v.length >= 1 && v.length <= 4 ? null : "a list of 1 to 4 audiences, each { key, share, who, insider, subreddits, feeds }");
// (a brief is never cut: one over the cap is refused, so the owner decides what goes)
const briefRule = (v) => (typeof v !== "string" ? 'the brand brief as one string of markdown, or ""' : v.length > BRIEF_MAX ? `at most 4,000 characters (it has ${v.length.toLocaleString("en-US")}): nothing cuts it, so shorten it` : null);
// The channel's persona (channel.persona): the writers' point of view, every field optional and short, at most 5 stances.
const PERSONA_MAX = { purpose: 200, worldview: 240, pain: 200, weakness: 200, enemy: 200, hooks: 240 };
const STANCES_MAX = 5;
// The brand's story platform (channel.story): the writers' and the story judge's ground, every field optional and short.
const STORY_MAX = { customer: 240, want: 240, problem: 240, feeling: 200, proposition: 240, origin: 300, before: 200, after: 200 };
const STORY_LISTS = { proofs: [5, 200], use: [12, 40], avoid: [12, 40], series: [6, 200] };
function storyRule(v) {
  if (v === undefined) return null;
  const say = `{ ${[...Object.keys(STORY_MAX), ...Object.keys(STORY_LISTS)].join(", ")} }, each optional, or left out`;
  if (!isMap(v)) return say;
  const extra = Object.keys(v).filter((k) => !Object.hasOwn(STORY_MAX, k) && !Object.hasOwn(STORY_LISTS, k));
  if (extra.length) return `only ${Object.keys(STORY_MAX).concat(Object.keys(STORY_LISTS)).join(", ")} (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  const bad = Object.entries(STORY_MAX).find(([k, max]) => v[k] !== undefined && (typeof v[k] !== "string" || v[k].length > max));
  if (bad) return `${bad[0]} as a string of at most ${bad[1]} characters`;
  const list = Object.entries(STORY_LISTS).find(([k, [n, max]]) => v[k] !== undefined && !(Array.isArray(v[k]) && v[k].length <= n && v[k].every((x) => typeof x === "string" && x.trim() && x.length <= max)));
  return list ? `${list[0]} as a list of at most ${list[1][0]} lines, each of at most ${list[1][1]} characters` : null;
}
// The channel's series format (channel.format: lib/seriesFormat.js), proposed from its brand kit, then the owner's to edit.
const FORMAT_KEYS = ["signature", "parts", "motion", "design", "from"];
const SIGNATURE_KEYS = ["faces", "captions", "emphasis", "accent", "neutrals", "grade", "opener", "sfx", "joins"];
function formatRule(v) {
  if (v === undefined) return null;
  const say = `{ ${FORMAT_KEYS.join(", ")} }, each optional, or left out`;
  if (!isMap(v)) return say;
  const extra = Object.keys(v).filter((k) => !FORMAT_KEYS.includes(k));
  if (extra.length) return `only ${FORMAT_KEYS.join(", ")} (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  const s = v.signature;
  if (s !== undefined && !isMap(s)) return `signature as { ${SIGNATURE_KEYS.join(", ")} }`;
  const bad = s && Object.keys(s).find((k) => !SIGNATURE_KEYS.includes(k));
  if (bad) return `signature takes only ${SIGNATURE_KEYS.join(", ")} ("${bad}" is not one of them)`;
  if (s?.accent !== undefined && s.accent !== "" && !/^#[0-9a-f]{6}$/i.test(String(s.accent))) return "signature.accent as #RRGGBB";
  if (s?.neutrals !== undefined && !(Array.isArray(s.neutrals) && s.neutrals.every((x) => /^#[0-9a-f]{6}$/i.test(String(x))))) return "signature.neutrals as a list of #RRGGBB";
  for (const k of ["faces", "sfx", "joins"]) if (s?.[k] !== undefined && !(Array.isArray(s[k]) && s[k].every((x) => typeof x === "string"))) return `signature.${k} as a list of names`;
  if (v.parts !== undefined && !(Array.isArray(v.parts) && v.parts.every((p) => isMap(p) && /^[a-z0-9][a-z0-9-]{0,40}$/.test(String(p.name)) && typeof p.file === "string" && /^format\/[^\\/]+$/.test(p.file)))) return 'parts as a list of { name (a-z, 0-9, -), file ("format/<file>" under brand/), what }';
  return null;
}
// What the channel's reels are for (channel.goal): the commission weighs each topic's funnel stage against it.
const GOALS = ["trust", "reach", "both"];
const STANCE_MAX = 140;
function personaRule(v) {
  if (v === undefined) return null;
  if (!isMap(v)) return "{ purpose, worldview, pain, weakness, enemy, hooks, stances }, each optional, or left out";
  const extra = Object.keys(v).filter((k) => !Object.hasOwn(PERSONA_MAX, k) && k !== "stances");
  if (extra.length) return `only purpose, worldview, pain, weakness, enemy, hooks and stances (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  const bad = Object.entries(PERSONA_MAX).find(([k, max]) => v[k] !== undefined && (typeof v[k] !== "string" || v[k].length > max));
  if (bad) return `${bad[0]} as a string of at most ${bad[1]} characters`;
  if (v.stances !== undefined && !(Array.isArray(v.stances) && v.stances.length <= STANCES_MAX && v.stances.every((x) => typeof x === "string" && x.trim() && x.length <= STANCE_MAX))) return `stances as a list of at most ${STANCES_MAX} lines, each of at most ${STANCE_MAX} characters`;
  return null;
}
// The channel's language (a BCP 47 tag the runtime knows, read by lib/channel.js channelLanguage) and its compliance (the
// lines a reel carries and the words it never says, for the director to keep).
function languageRule(v) {
  const what = 'a BCP 47 language tag, like "en", "fr" or "pt-BR"';
  if (typeof v !== "string" || !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(v)) return what;
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(v) !== v ? null : `${what} of a language that exists ("${v}" is none)`; } catch { return what; }
}
const COMPLIANCE_LINE_MAX = 200;
const COMPLIANCE_MAX = 10;
function complianceRule(v) {
  if (v === undefined) return null;
  const shape = '{ lines: [{ text, when }], forbid: [words] }, "when" empty (every reel) or the words that make the line due, or left out';
  if (!isMap(v) || Object.keys(v).some((k) => k !== "lines" && k !== "forbid")) return shape;
  const { lines = [], forbid = [] } = v;
  if (!(Array.isArray(lines) && lines.length <= COMPLIANCE_MAX && lines.every((l) => isMap(l) && isText(l.text) && l.text.length <= COMPLIANCE_LINE_MAX && (l.when === undefined || typeof l.when === "string")))) return `lines as at most ${COMPLIANCE_MAX} of { text (1-${COMPLIANCE_LINE_MAX} characters), when ("" or words) }`;
  if (!(Array.isArray(forbid) && forbid.length <= 50 && forbid.every((x) => isText(x) && x.length <= 80))) return "forbid as a list of at most 50 words or phrases of at most 80 characters";
  return null;
}
// (the caption gate's own patterns: a #word posts as a hashtag, an @name tags whoever owns it)
const siteLineRule = (v) => (typeof v === "string" && v.length <= SITE_LINE_MAX && !/[\r\n]/.test(v) && !/(^|[^\p{L}\p{N}_])[#＃@＠][\p{L}\p{N}_]/u.test(v) ? null : `"" or one plain line of at most ${SITE_LINE_MAX} characters, with no #hashtag or @handle`);
// (the offer's words go into the caption: a plain line, and no link, which goes only in the message; its keyword is
// one word of letters and digits in any script, as the comment gate reads it, with a letter: digits alone are a figure
// no story holds)
const OFFER_KEYWORD = /^(?=\p{N}*\p{L})[\p{L}\p{N}]{2,24}$/u;
// The caption's gates hold those words as the writer's own: a figure no story's facts hold, or a word the vocabulary
// gate rejects, would send every reel's caption back.
function offerLineRule(v) {
  if (siteLineRule(v) || /\bhttps?:\/\/|\bwww\./i.test(v)) return `"" or one plain line of at most ${SITE_LINE_MAX} characters, with no #hashtag, @handle or web address (the link goes only in the message)`;
  if (/\d/.test(v)) return 'words with no figure ("within a day", never "within 24 hours"): every number in a caption comes from its story\'s facts';
  const { BANNED_WORDS, bannedRe } = require("./util/banned");
  const banned = BANNED_WORDS.find((w) => bannedRe(w).test(v));
  return banned ? `free of the words the caption's gates reject ("${banned}" is one)` : null;
}

// The subject (config.js channel.subject). A word-list entry is a word or a phrase, a "*" only at its end.
const isWord = (v) => typeof v === "string" && v.trim() !== "" && v.trim() !== "*" && !/\*(?!$)/.test(v);
const words = list((v) => (isWord(v) ? null : "x"), { what: 'a list of words or phrases, like ["oven", "credit card", "bak*"] (a "*" only at the end), or []' });
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const CLASS_KEY = /^[a-z0-9-]+$/;
const classesRule = (v) => (isMap(v) && Object.keys(v).length >= 1 && Object.entries(v).every(([k, line]) => CLASS_KEY.test(k) && isText(line)) ? null
  : 'at least one topic class, each "a-key": "what a question of the class is about" (keys of a-z, 0-9 and "-")');
const SUBJECT = {
  scope: str({ empty: false }), nearMisses: str(),
  commonWords: words,
  viewerWorld: list(str({ empty: false, what: "x" }), { min: 1, what: 'a list of phrases the viewer would say of their own world, like ["your bill"], at least one' }),
  stakes: str({ empty: false }),
  classes: classesRule,
};

/**
 * Every word list (a `words` rule) whose entries have spaces around them: [{level: WARN, path, problem}]. The code
 * reads an entry trimmed (subject.js), so the list matches what it would without the spaces: the WARN says so, so it
 * is written as it is read.
 */
function spacedEntries(config, schema, at = "") {
  const out = [];
  for (const [key, rule] of Object.entries(schema)) {
    const p = `${at}${key}`;
    const v = config?.[key];
    if (rule === words) {
      const spaced = (Array.isArray(v) ? v : []).filter((w) => typeof w === "string" && w.trim() && w !== w.trim());
      if (spaced.length) out.push({ level: "WARN", path: p, problem: `has entries with spaces around them (${spaced.map((w) => JSON.stringify(w)).join(", ")}): each is read without them, as ${spaced.map((w) => JSON.stringify(w.trim())).join(", ")}` });
    } else if (typeof rule !== "function" && isMap(rule) && isMap(v)) out.push(...spacedEntries(v, rule, `${p}.`));
  }
  return out;
}

// The house rules (channel.house): the owner's word every reel is held to (lib/channel.js houseOf, lib/house.js).
const HOUSE_MAX = { characters: 6, images: 6, name: 40, description: 400, theme: 400, rules: 1000, ids: 30 };
const HOUSE_APPEARS = ["every", "hook", "close", "director"];
function houseRule(v) {
  if (v === undefined) return null;
  const shape = "{ characters, kits, forms, theme, rules }, each optional, or left out";
  if (!isMap(v)) return shape;
  const extra = Object.keys(v).filter((k) => !["characters", "kits", "forms", "theme", "rules"].includes(k));
  if (extra.length) return `only characters, kits, forms, theme and rules (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  const c = v.characters;
  if (c !== undefined && !(Array.isArray(c) && c.length <= HOUSE_MAX.characters)) return `characters as a list of at most ${HOUSE_MAX.characters}`;
  const bad = (c || []).find((x) => !isMap(x) || !isText(x.name) || x.name.length > HOUSE_MAX.name || (x.images !== undefined && !(Array.isArray(x.images) && x.images.length <= HOUSE_MAX.images && x.images.every(kitPath)))
    || (x.description !== undefined && !(typeof x.description === "string" && x.description.length <= HOUSE_MAX.description)) || !((x.images || []).length || isText(x.description)) || (x.appears !== undefined && !HOUSE_APPEARS.includes(x.appears)));
  if (bad) return `each character as { name (1-${HOUSE_MAX.name} characters), images: ["brand/house/..."] (at most ${HOUSE_MAX.images}) and/or description (at most ${HOUSE_MAX.description} characters), appears: ${HOUSE_APPEARS.map((a) => `"${a}"`).join(" | ")} }`;
  const ids = (x) => x === undefined || (Array.isArray(x) && x.length <= HOUSE_MAX.ids && x.every((y) => isText(y) && y.length <= 60));
  if (v.kits !== undefined && !(isMap(v.kits) && Object.keys(v.kits).every((k) => k === "must" || k === "only") && ids(v.kits.must) && ids(v.kits.only))) return "kits as { must: [kit ids or mediums], only: [kit ids or mediums] }";
  if (v.forms !== undefined && !(Array.isArray(v.forms) && v.forms.every((f) => FORM_NAMES.includes(f)))) return `forms as a list of ${FORM_NAMES.map((f) => `"${f}"`).join(", ")}`;
  for (const k of ["theme", "rules"]) if (v[k] !== undefined && !(typeof v[k] === "string" && v[k].length <= HOUSE_MAX[k])) return `${k} as a string of at most ${HOUSE_MAX[k]} characters`;
  return null;
}
/**
 * The house rules against the rest (shape aside, houseRule): a character's picture not in brand/ is a WARN with the fix,
 * a kit or medium no kit has a WARN, and the channel's or an audience's form outside the allowed forms a FAIL (every
 * Autopilot reel would break the owner's rule).
 */
function houseProblems(channel) {
  if (!channel || houseRule(channel.house) || !isMap(channel.house)) return [];
  const brand = require("./brand");
  const { houseOf } = require("./channel");
  const h = houseOf(channel.house);
  const out = [];
  h.characters.forEach((c, i) => c.images.forEach((rel, k) => {
    const f = brand.fileOf(rel);
    if (!f || !fs.existsSync(f)) out.push({ level: "WARN", path: `channel.house.characters[${i}].images[${k}]`, problem: `names ${rel}, which is not in brand/ beside channel.json: upload the picture of "${c.name}" again on the Channel page (House rules)` });
  }));
  const catalog = require("./kits").catalog();
  const unknown = [...h.kits.must, ...h.kits.only].filter((e) => !catalog.some((k) => k.id === e || k.medium === e));
  if (unknown.length) out.push({ level: "WARN", path: "channel.house.kits", problem: `names ${unknown.map((e) => `"${e}"`).join(", ")}, which is no kit or medium (node run.js kits lists them): the rule binds nothing` });
  if (h.forms.length) {
    const forms = [["channel.form", channel.form], ...(Array.isArray(channel.audiences) ? channel.audiences : []).map((a, i) => [`channel.audiences[${i}].form`, a?.form])].filter(([, f]) => typeof f === "string" && f && !h.forms.includes(f));
    for (const [at, f] of forms) out.push({ level: "FAIL", path: at, problem: `is "${f}", which channel.house.forms does not allow (${h.forms.join(", ")}): pick an allowed kind, or allow it` });
  }
  return out;
}

// The brand kit (channel.brand, lib/brandKit.js): the brand's own colours by role, faces, logo files, pictures and other
// files, every file a path under brand/ ("brand/fonts/inter.ttf").
const KIT_PATH = /^brand\/(?!.*\.\.)[\w./-]+$/;
const KIT_KEYS = ["source", "palette", "faces", "logo", "shots", "files", "motion", "voice", "music", "sonic"];
const KIT_FILE_KINDS = ["clip", "model", "lottie", "rive", "guide", "icons"];
const kitPath = (v) => typeof v === "string" && KIT_PATH.test(v);
// The kit's motion language (lib/brandKit.js motionKit): where it was read from, the curve of each role as a cubic-bezier (x1 and x2
// within 0..1), the pace and the measured numbers, and how the UI moves.
const MOTION_SOURCES = ["films", "export", "css"], MOTION_NUMBERS = ["stagger", "cuts", "cameraMove", "cameraDrift", "holdShare", "shot", "films", "seconds", "moves"];
const MOTION_KEYS = ["source", "curves", "pace", "durations", "entrances", "mix", "ui", ...MOTION_NUMBERS];
const bezierOk = (b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[0] >= 0 && b[0] <= 1 && b[2] >= 0 && b[2] <= 1 && b[1] >= -2 && b[1] <= 3 && b[3] >= -2 && b[3] <= 3;
const numbers = (m) => isMap(m) && Object.values(m).every(Number.isFinite);
function motionRule(m) {
  const shape = 'motion: { source: "films", "export" or "css", curves: { enter, exit, move, pop }, pace, ui } as the brand kit reads it';
  if (!isMap(m)) return shape;
  const extra = Object.keys(m).filter((k) => !MOTION_KEYS.includes(k));
  if (extra.length) return `motion: only ${MOTION_KEYS.join(", ")} (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  if (m.source !== undefined && !MOTION_SOURCES.includes(m.source)) return `motion.source: ${MOTION_SOURCES.map((s) => `"${s}"`).join(", ")} or left out`;
  if (m.curves !== undefined) {
    const roles = ["enter", "exit", "move", "pop"];
    if (!isMap(m.curves) || Object.keys(m.curves).some((k) => !roles.includes(k))) return `motion.curves: { ${roles.join(", ")} } (each optional)`;
    const bad = Object.entries(m.curves).find(([, c]) => !isMap(c) || !bezierOk(c.bezier) || (c.ease !== undefined && !(typeof c.ease === "string" && c.ease.length <= 20)));
    if (bad) return `motion.curves.${bad[0]}: { bezier: [x1, y1, x2, y2] with x1 and x2 within 0 and 1, ease: a named curve or left out }`;
  }
  if (m.pace !== undefined && !(Number.isFinite(m.pace) && m.pace >= 0.4 && m.pace <= 2.5)) return "motion.pace: a number from 0.4 (snappier than the house) to 2.5 (slower)";
  for (const k of MOTION_NUMBERS) if (m[k] !== undefined && !Number.isFinite(m[k])) return `motion.${k}: a number`;
  for (const k of ["durations", "entrances", "mix"]) if (m[k] !== undefined && !numbers(m[k])) return `motion.${k}: numbers by name`;
  if (m.ui !== undefined && !(isMap(m.ui) && Array.isArray(m.ui.eases) && m.ui.eases.length <= 8 && m.ui.eases.every(bezierOk) && Array.isArray(m.ui.ms) && m.ui.ms.length <= 8 && m.ui.ms.every((x) => Number.isFinite(x) && x > 0 && x <= 5000))) return "motion.ui: { eases: up to 8 cubic-beziers, ms: up to 8 durations in ms }";
  return null;
}
function brandRule(v) {
  if (v === undefined) return null;
  const shape = "the brand kit as an object { source, palette, faces, logo, shots, files, motion, voice, music, sonic }";
  if (!isMap(v)) return shape;
  const extra = Object.keys(v).filter((k) => !KIT_KEYS.includes(k));
  if (extra.length) return `only ${KIT_KEYS.join(", ")} (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  const { ROLES, FACE_KEYS, LOGO_KEYS } = require("./brand");
  if (v.source !== undefined && !(typeof v.source === "string" && (!v.source || HTTPS_URL.test(v.source)))) return 'source: "" or the https address the kit was read from';
  if (v.palette !== undefined) {
    if (!Array.isArray(v.palette) || v.palette.length > 12) return "palette: a list of at most 12 colours, each { hex, role }";
    const bad = v.palette.find((p) => !isMap(p) || !/^#[0-9a-f]{6}$/i.test(p.hex) || typeof p.role !== "string" || !p.role.trim() || p.role.length > 40);
    if (bad) return 'palette: each colour { hex: "#RRGGBB", role: a word of at most 40 characters }';
    const twice = ROLES.find((r) => v.palette.filter((p) => p.role === r).length > 1);
    if (twice) return `palette: the role "${twice}" is given to one colour only`;
  }
  if (v.faces !== undefined) {
    if (!isMap(v.faces) || Object.keys(v.faces).some((k) => !FACE_KEYS.includes(k))) return `faces: { ${FACE_KEYS.join(", ")} } (each optional)`;
    const bad = Object.entries(v.faces).find(([, f]) => !isMap(f) || typeof f.family !== "string" || !/^[^"',;{}\\]{1,60}$/.test(f.family.trim()) || !kitPath(f.file) || (f.weight !== undefined && !(Number.isInteger(f.weight) && f.weight >= 100 && f.weight <= 900)) || (f.licence !== undefined && (typeof f.licence !== "string" || f.licence.length > 120)));
    if (bad) return `faces.${bad[0]}: { family: its name (no quotes or commas), file: "brand/...", weight: 100-900 or left out, licence: a line }`;
  }
  if (v.logo !== undefined && (!isMap(v.logo) || Object.entries(v.logo).some(([k, f]) => !LOGO_KEYS.includes(k) || (f !== "" && !kitPath(f))))) return `logo: { ${LOGO_KEYS.join(", ")} }, each "" or a file "brand/..."`;
  if (v.shots !== undefined && !(Array.isArray(v.shots) && v.shots.length <= 12 && v.shots.every(kitPath))) return 'shots: a list of at most 12 pictures "brand/..."';
  if (v.voice !== undefined) {
    const x = v.voice;
    const recipe = (r) => r === "" || /^[a-z]{2}_[a-z]+$/.test(r) || (isMap(r) && /^[a-z]{2}_[a-z]+$/.test(r.a) && /^[a-z]{2}_[a-z]+$/.test(r.b) && r.mix > 0 && r.mix < 1);
    if (!isMap(x) || (x.narrator !== undefined && !(x.narrator === "" || Object.hasOwn(require("./voice").VOICES, x.narrator))) || (x.own !== undefined && typeof x.own !== "boolean")
      || (x.clone !== undefined && !(isMap(x.clone) && typeof x.clone.voiceId === "string" && /^[\w-]{0,40}$/.test(x.clone.voiceId) && typeof x.clone.consent === "boolean")) || (x.local !== undefined && !recipe(x.local))) {
      return 'voice: { narrator: "" or a narrator\'s name, own: true or false, clone: { voiceId, consent: true or false }, local: "" or a Kokoro voice ("am_michael") or { a, b, mix: 0-1 } }';
    }
  }
  if (v.music !== undefined) {
    const m = v.music;
    const words = (l) => l === undefined || (Array.isArray(l) && l.length <= 12 && l.every((w) => typeof w === "string" && w.length <= 60));
    if (!isMap(m) || !words(m.likes) || !words(m.avoid) || !(m.bpm === undefined || m.bpm === null || (Array.isArray(m.bpm) && m.bpm.length === 2 && m.bpm.every((b) => Number.isFinite(b) && b >= 40 && b <= 220) && m.bpm[0] <= m.bpm[1]))) {
      return "music: { likes: up to 12 words or artists, bpm: [low, high] in 40-220 or null, avoid: up to 12 }";
    }
  }
  if (v.sonic !== undefined && !(v.sonic === "" || kitPath(v.sonic))) return 'sonic: "" or the sonic logo\'s file "brand/..."';
  if (v.files !== undefined && !(Array.isArray(v.files) && v.files.length <= 40 && v.files.every((f) => isMap(f) && kitPath(f.file) && KIT_FILE_KINDS.includes(f.kind) && (f.note === undefined || typeof f.note === "string")))) return `files: a list of at most 40, each { file: "brand/...", kind: ${KIT_FILE_KINDS.join(", ")} }`;
  if (v.motion !== undefined) return motionRule(v.motion);
  return null;
}

/**
 * The kit's files (faces, logos, pictures, other files) not in brand/: [{level: WARN, path, problem}], so a missing one is
 * said where it is named; and, for a channel set up (`setUp`: its channel.json), a kit of one colour and no faces.
 */
function brandKitProblems(channel, setUp = false) {
  if (!channel || brandRule(channel.brand)) return [];
  const brand = require("./brand");
  const k = brand.kit(channel.brand);
  const named = [...Object.entries(k.faces).map(([key, f]) => [`faces.${key}.file`, f.file]), ...Object.entries(k.logo).filter(([, f]) => f).map(([key, f]) => [`logo.${key}`, f]), ...k.shots.map((f, i) => [`shots[${i}]`, f]), ...k.files.map((f, i) => [`files[${i}].file`, f.file])];
  // (a channel set up with a kit of one colour and no faces: every film starts from that colour in faces cast for it)
  const thin = setUp && k.palette.length <= 1 && !Object.keys(k.faces).length;
  const mark = Object.values(k.logo).some(Boolean) || channel.product?.logo;
  return [...named.filter(([, rel]) => { const f = brand.fileOf(rel); return !f || !fs.existsSync(f); })
    .map(([at, rel]) => ({ level: "WARN", path: `channel.brand.${at}`, problem: `names ${rel}, which is not in brand/ beside channel.json: read the brand again on the Channel page or send the file` })),
  // (a kit with colours but no accent, or no face: `brand tokens` and `kit` refuse it)
  ...(setUp && !thin && isMap(channel.brand) && Object.keys(channel.brand).length && (!brand.accent(k) || !Object.keys(k.faces).length) ? [{ level: "WARN", path: "channel.brand", problem: `the brand kit has no ${[!brand.accent(k) && "accent colour", !Object.keys(k.faces).length && "face"].filter(Boolean).join(" and no ")}: node run.js brand tokens and kit refuse it. Set a palette entry with role "accent" and faces.text / faces.display ({ family, file: "brand/fonts/<file>", weight }) with the files in brand/fonts` }] : []),
  ...(thin ? [{ level: "WARN", path: "channel.brand", problem: `the brand kit is ${k.palette.length ? "one colour" : "no colour"} with no faces${mark ? "" : " and no logo"}: no film carries the brand's own look. Read the brand again on the Channel page (its site's colours, faces and logo), or send its fonts${mark ? "" : " and logo"}` }] : [])];
}

// The brand's handles (channel.accounts): optional, each "" or a handle without the @ (Instagram's: letters, digits,
// "." and "_", at most 30).
const ACCOUNT_PLATFORMS = ["instagram", "tiktok", "youtube", "x", "linkedin"];
function accountsRule(v) {
  if (v === undefined) return null;
  if (!isMap(v)) return `{ ${ACCOUNT_PLATFORMS.join(", ")} }, each a handle without the @ or "", or left out`;
  const extra = Object.keys(v).filter((k) => !ACCOUNT_PLATFORMS.includes(k));
  if (extra.length) return `only ${ACCOUNT_PLATFORMS.join(", ")} (${extra.map((k) => `"${k}"`).join(", ")} is not one of them)`;
  const bad = Object.entries(v).find(([k, h]) => typeof h !== "string" || (h !== "" && !(k === "instagram" ? /^@?[A-Za-z0-9._]{1,30}$/ : /^@?[A-Za-z0-9._-]{1,60}$/).test(h)));
  return bad ? `${bad[0]} as "" or a handle${bad[0] === "instagram" ? " (letters, digits, . and _, at most 30)" : ""}, without spaces or a web address` : null;
}

/** What config.js may hold: a validator for every value (an object is a section). */
const SCHEMA = {
  channel: {
    topic: str({ empty: false, max: 200, what: "what the channel is about, 1 to 200 characters" }), form: formRule,
    language: optional(languageRule), compliance: complianceRule,
    name: str({ empty: false, max: 60, what: "the channel's name, 1 to 60 characters" }), brand: brandRule,
    product: { name: str(), url: str({ re: HTTPS_URL, what: '"" or the product\'s https address' }), logo: str(), pages: httpsList, feeds: httpsList,
      // (both left out by a channel.json older than them: config.js's "" stands)
      app: optional(str({ re: /^https?:\/\/[^\s/@]+(\/\S*)?$/i, what: '"" or the address of the running app, http or https, like "http://localhost:3000"' })), demo: (v) => (v === undefined || typeof v === "boolean" ? null : "true when the account signed in at app is a test account, else false (a demo workspace's address goes in app)"), hide: optional(list(str({ empty: false, max: 120 }), { what: "a list of words never shown in a capture (or [])" })), captures: optional(str()), kind: optional(oneOf("", "software", "object", "place", "service", "person")), inUse: optional(str({ max: 300 })) },
    stories: str({ what: '"" or a folder path from the factory folder, like "stories"' }),
    audiences: audiencesRule, frame: oneOf(...Object.keys(FRAMES)),
    // (optional: a fork without it makes its reels for Instagram)
    platforms: (v) => (v === undefined ? null : list(oneOf(...Object.keys(PLATFORMS)), { min: 1, what: `a list of one or more of ${Object.keys(PLATFORMS).map((k) => JSON.stringify(k)).join(", ")}, or left out` })(v)), subject: SUBJECT, brief: briefRule, persona: personaRule, story: storyRule, format: formatRule, house: houseRule, goal: optional(oneOf(...GOALS)), site: { line: siteLineRule, every: int(0, 50) },
    accounts: accountsRule,
    offer: { keyword: str({ re: OFFER_KEYWORD, what: '"" or one word of 2-24 letters or digits, a letter among them, like "GUIDE"' }), sends: offerLineRule, how: offerLineRule },
    // (optional: a fork without it locks no caption field; its fields are checked by captionProblems)
    captions: (v) => (v === undefined || isMap(v) ? null : "an object of caption fields (engine/ENGINE.md section 8), {} for none, or left out") },
  keys: { openrouter: str(), elevenlabs: str(), store: str(), owner: str(), figma: str(), anthropic: str() },
  instagram: {
    graphToken: str(), graphUser: str({ empty: false }),
    dailyCap: int(1, 50), minGapMinutes: int(1, 10080),
    // (a string only: an object is taken as a window as it is, and one with no start and end hours would never post)
    postHours: (v) => (typeof v === "string" && (!v.trim() || require("./instagram").postWindow(v, () => {})) ? null : '"" or local hours like "17-23"'),
    stats: oneOf("auto", "api", "web", "off"), statsEveryHours: int(1, 8760), statsDays: int(1, 3650),
    graphHost: oneOf("graph.instagram.com", "graph.facebook.com"), graphVersion: str({ re: /^v\d+\.\d+$/, what: 'a version like "v25.0" (or "")' }),
  },
  production: { maxAttempts: int(1, 10) },
  topics: {
    subreddits: list(str({ empty: false, re: SUBREDDIT, what: "x" }), { what: "a list of subreddit names without r/" }),
    feeds: list(str({ empty: false, re: HTTPS_URL, what: "x" }), { what: "a list of https feed URLs" }),
  },
  models: {
    model: str({ empty: false }), effort: oneOf(...EFFORTS), plan: oneOf("", "pro", "max", "ultra"), maxOutputTokens: int(16000, 256000),
    director: stage, directorAgent: str(), tasks: stage, filmView: stage,
  },
  budgets: {
    directorMinutes: minutes, windowStop: num(0.5, 1), taskMinutes: minutes, voiceMinutes: minutes, renderMinutes: minutes,
    tools: { voice: int(0, 100000), transcribe: int(0, 10000) },
  },
  sources: { assetPages: int(0, 20), maxGrabs: int(10, 1000), web: { github: bool, xPosts: bool } },
  voice: {
    orModels: list(str({ empty: false }), { min: 1, what: "a list of model names, at least one" }),
    cast: list(str({ empty: false }), { min: 1, what: "a list of narrator names or voice ids, at least one" }), hookTakes: int(0, 12), takes: int(1, 5),
    pace: Object.fromEntries(["faceless", "camera"].map((k) => [k, (v) => (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number" && x >= 1 && x <= 8) && v[0] < v[1] ? null : "[low, high] words a second, 1 to 8, low under high")])),
    alignModel: str({ empty: false }), model: str({ empty: false }), fallbackModels: list(str({ empty: false }), { what: "a list of model names" }),
    local: { model: str(), voices: localVoicesRule, hear: str() },
  },
  film: { noveltyWindow: int(1, 200), sameLooks: num(0, 1), nearLook: int(0, 100) },
  music: { recentTracks: int(0, 100), loudnessLufs: num(-30, -5), hushSeconds: num(0, 1), bedUnderVoiceDb: num(4, 30), voiceOverBedDb: num(0, 30) },
  machine: {
    claudeBin: str({ empty: false }), toolDirs: list(str({ empty: false }), { what: 'a list of folders, like ["C:/ffmpeg/bin"] (or [])' }), chromeBin: str(),
    renderWorkers: (v) => (v === "" || v === "auto" || (Number.isInteger(Number(v)) && Number(v) >= 1 && String(v).trim() !== "") ? null : '"", "auto" or a whole number of 1 or more'),
    renderAngle: str({ re: /^[a-z0-9-]+$/i, what: 'an ANGLE backend like "vulkan", "d3d11", "metal" (or "")' }), stateDir: str({ empty: false }),
    backend: str({ re: HTTPS_URL, what: "the site's https address, https://coslynx.com (or \"\": no vault, install token or run reports)" }),
    libraryStore: str({ re: HTTPS_URL, what: "the library release's https address, https://github.com/CosLynxAI/content-factory/releases/download/library (or \"\")" }),
    minFreeGB: int(0, 1000), cacheGB: int(1, 1000),
  },
  quality: { rounds: { publish: int(0, 2) } },
  advanced: {
    openrouterBaseUrl: str({ re: /^https?:\/\/\S+$/i, empty: false, what: "the API's URL" }),
    keepDays: { unpostedMedia: int(1, 3650), workspaces: int(1, 3650), quarantine: int(1, 3650), debugShots: int(1, 3650), voiceCache: int(1, 3650) },
  },
  host: { dir: str() },
};

/** The config.js values read from .env: a problem with one is fixed in .env, and its value is never shown. */
const FROM_ENV = {
  "keys.openrouter": "OPENROUTER_API_KEY", "keys.elevenlabs": "ELEVENLABS_API_KEY", "keys.store": "FACTORY_STORE_KEY", "keys.owner": "FACTORY_OWNER_KEY", "keys.figma": "FIGMA_TOKEN", "keys.anthropic": "ANTHROPIC_API_KEY",
  "instagram.graphToken": "FACTORY_IG_GRAPH_TOKEN", "instagram.graphUser": "FACTORY_IG_USER_ID",
  "host.dir": "FACTORY_HOST_DIR",
};

/**
 * config.channel.audiences, audience by audience: [{level, path, problem}]. FAIL: a key that is not a short name
 * of a-z, 0-9 and "-", that two audiences share or that is channel.ALL, a share that is not above 0, an empty `who`,
 * `insider` not true or false, subreddits or feeds that are not lists of names and https URLs, or shares that do not add up to 1 (within 0.01: they are taken over
 * their sum); WARN: a field config.js does not know (a typo leaves the real one unset, which is a FAIL of its own).
 */
function audienceProblems(list) {
  const out = [];
  const at = (i, field = "") => `channel.audiences[${i}]${field ? `.${field}` : ""}`;
  const no = (path, problem) => out.push({ level: "FAIL", path, problem });
  const keys = new Set();
  list.forEach((a, i) => {
    if (!a || typeof a !== "object" || Array.isArray(a)) return no(at(i), "must be an audience: { key, share, who, insider, subreddits, feeds }");
    if (typeof a.key !== "string" || !AUDIENCE_KEY.test(a.key)) no(at(i, "key"), `must be a short name of a-z, 0-9 and "-" (got ${shown(a.key)})`);
    else if (keys.has(a.key)) no(at(i, "key"), `"${a.key}" names two audiences: each key is used once`);
    else if (a.key === ALL) no(at(i, "key"), `"${ALL}" is New reel's choice of every audience at once: name this one otherwise`);
    keys.add(a.key);
    if (!(typeof a.share === "number" && Number.isFinite(a.share) && a.share > 0)) no(at(i, "share"), `must be a number above 0 (got ${shown(a.share)})`);
    if (typeof a.who !== "string" || !a.who.trim()) no(at(i, "who"), "must say who they are, as every prompt names them (a non-empty string)");
    if (typeof a.insider !== "boolean") no(at(i, "insider"), `must be true or false (got ${shown(a.insider)})`);
    if (!(Array.isArray(a.subreddits) && a.subreddits.every((x) => typeof x === "string" && SUBREDDIT.test(x)))) no(at(i, "subreddits"), "must be a list of subreddit names without r/ (or [])");
    if (!(Array.isArray(a.feeds) && a.feeds.every((x) => typeof x === "string" && HTTPS_URL.test(x)))) no(at(i, "feeds"), "must be a list of https feed URLs (or [])");
    if (a.form !== undefined && formRule(a.form)) no(at(i, "form"), `must be ${formRule(a.form)} (got ${shown(a.form)}), or left out for channel.form`);
    if (a.profile !== undefined) {
      if (!isMap(a.profile)) no(at(i, "profile"), `must be { ${PROFILE_KEYS.join(", ")} }, each a line of at most ${PROFILE_MAX} characters, or left out`);
      else for (const [k, v] of Object.entries(a.profile)) {
        if (!PROFILE_KEYS.includes(k)) no(at(i, `profile.${k}`), `is not a profile field: they are ${PROFILE_KEYS.join(", ")}`);
        else if (typeof v !== "string" || v.length > PROFILE_MAX) no(at(i, `profile.${k}`), `must be a string of at most ${PROFILE_MAX} characters (got ${shown(v)})`);
      }
    }
    if (a.awarenessStage !== undefined && a.awarenessStage !== "" && !STAGES.includes(a.awarenessStage)) no(at(i, "awarenessStage"), `must be one of ${STAGES.join(", ")}, "" or left out (got ${shown(a.awarenessStage)})`);
    for (const k of Object.keys(a)) if (!AUDIENCE_FIELDS.includes(k)) out.push({ level: "WARN", path: at(i, k), problem: "is not a setting config.js knows (a typo?)", unknown: true });
  });
  const shares = list.map((a) => a?.share);
  if (shares.every((x) => typeof x === "number" && Number.isFinite(x) && x > 0)) {
    const sum = shares.reduce((x, y) => x + y, 0);
    if (Math.abs(sum - 1) > 0.01) no("channel.audiences", `shares must add up to 1 (they add up to ${Math.round(sum * 1000) / 1000})`);
  }
  return out;
}

// Any channel or topic-source text longer than this (the brief has a cap of its own), or a list
// longer than that, is a paste gone wrong, never a setting: every prompt would carry it.
const TEXT_MAX = 1000;
const LIST_MAX = 500;
/** Every over-long text and list under `v` (the channel, the topic sources): [{level: FAIL, path, problem}]. */
function sizeProblems(v, at) {
  if (at === "channel.brief") return [];
  if (typeof v === "string") return v.length > TEXT_MAX ? [{ level: "FAIL", path: at, problem: `is ${v.length.toLocaleString("en-US")} characters long: at most ${TEXT_MAX.toLocaleString("en-US")}, so shorten it` }] : [];
  if (Array.isArray(v)) return [...(v.length > LIST_MAX ? [{ level: "FAIL", path: at, problem: `holds ${v.length.toLocaleString("en-US")} entries: at most ${LIST_MAX}` }] : []), ...v.slice(0, LIST_MAX).flatMap((x, i) => sizeProblems(x, `${at}[${i}]`))];
  return isMap(v) ? Object.entries(v).flatMap(([k, x]) => sizeProblems(x, `${at}.${k}`)) : [];
}

/**
 * The comment offer (config.js channel.offer): [{level, path, problem}]. FAIL: a keyword with nothing named to send
 * (a reel would promise it); WARN: something to send with no keyword (no reel asks for it).
 */
function offerProblems(channel) {
  const o = channel?.offer || {};
  if (isText(o.keyword) && !isText(o.sends)) return [{ level: "FAIL", path: "channel.offer.sends", problem: `must say what a viewer who comments "${o.keyword}" is sent: a reel promises it` }];
  if (!isText(o.keyword) && (isText(o.sends) || isText(o.how))) return [{ level: "WARN", path: "channel.offer.keyword", problem: "is empty, so no reel asks for the offer: name the word a viewer comments, or clear sends and how" }];
  return [];
}

/** The brand's caption lock (config.js channel.captions): FAIL for each field a caption plan does not take (lib/captions.js planOf). */
function captionProblems(channel) {
  const lock = channel?.captions;
  if (lock === undefined || lock === null) return [];
  const { problems } = require("./captions").planOf(lock, "channel.captions");
  const per = ["beats", "css", "js"].filter((k) => isMap(lock) && k in lock).map((k) => `channel.captions.${k}: a film's own, never the brand's (the lock holds the look's fields)`);
  return [...problems, ...per].map((p) => { const [where, ...why] = p.split(": "); return { level: "FAIL", path: where, problem: why.join(": ") }; });
}

/**
 * The forms' own shape (lib/forms.js): [{level, path, problem}] for a form whose delivery field is missing or not
 * one of its values. FAIL: every stage reads these fields in place of a channel-wide value, so a bad one is a bug of the release.
 */
function formShapeProblems(forms = FORMS) {
  const out = [];
  const { FRAMES: frames } = require("./frame");
  const roles = ["hero", "guide", "turn", "proof", "resolve"];
  for (const [name, f] of Object.entries(forms)) {
    const is = (field, ok, what) => { if (!ok) out.push({ level: "FAIL", path: `forms.${name}.${field}`, problem: `must be ${what} (got ${shown(f[field])})` }); };
    is("voice", ["narrated", "none", "speaker", "any"].includes(f.voice), 'one of "narrated", "none", "speaker", "any"');
    is("lead", ["voice", "music", "both"].includes(f.lead), 'one of "voice", "music", "both"');
    is("frames", Array.isArray(f.frames) && f.frames.length <= 3 && new Set(f.frames).size === f.frames.length && f.frames.every((x) => Object.hasOwn(frames, x)), `a list of at most 3 different frames (${Object.keys(frames).join(", ")}), the master first, or []`);
    is("seconds", Array.isArray(f.seconds) && f.seconds.length === 2 && f.seconds.every(Number.isInteger) && f.seconds[0] >= 6 && f.seconds[1] <= 180 && f.seconds[1] - f.seconds[0] >= 6, "[min, max] in whole seconds, min 6 or more, max up to 180 and at least 6 more than min");
    is("product", Array.isArray(f.product) && f.product.every((x) => roles.includes(x)), `a list of ${roles.join(", ")} (the roles the product may take in the story), or []`);
    is("brand", ["world", "accent"].includes(f.brand), '"world" or "accent"');
    is("hook", Object.hasOwn(require("./forms").HOOKS, f.hook), `one of ${Object.keys(require("./forms").HOOKS).join(", ")}`);
    is("offer", typeof f.offer === "boolean", "true or false");
    is("firstPerson", f.firstPerson === false || ["owner", "brand"].includes(f.firstPerson), 'false, "owner" or "brand"');
    is("shelf", isText(f.shelf), "the tag its reference films carry in library/shelf.json");
    is("pick", isText(f.pick), "a line saying when a brief points to this form");
    is("subject", ["question", "product", "idea", "release", "story"].includes(f.subject), "one of question, product, idea, release, story");
    is("ends", ["", "product", "release", "brand"].includes(f.ends), 'one of "", "product", "release", "brand"');
  }
  return out;
}

/**
 * What the forms in use need of the channel: [{level, path, problem}]. FAIL: a product or launch-story reel with no
 * product name, or with no page and no words of the brand's own (its brief, its story platform, its recordings: its facts
 * are quoted from them), or a logo file that is not there; WARN: no address and no account to show on the last frame, a
 * launch story with no feed (its release is then a brief's), a showreel with no brand brief (it ends on the brand's mark,
 * and its only facts are the brief's). A brand with no site is no FAIL. A story reel with no
 * stories folder FAILs (its subject is the owner's own stories), and one whose folder holds none WARNs.
 */
function formProblems(channel) {
  const out = [];
  const used = new Set([channel?.form, ...(Array.isArray(channel?.audiences) ? channel.audiences.map((a) => a?.form) : [])].filter((f) => FORMS[f]));
  const p = channel?.product || {};
  const product = [...used].filter((f) => FORMS[f].subject === "product" || FORMS[f].subject === "release");
  if (product.length) {
    const forms = product.map((f) => `"${f}"`).join(" and ");
    if (!isText(p.name)) out.push({ level: "FAIL", path: "channel.product.name", problem: `must name the product: a ${forms} reel ends on it` });
    // (many small brands sell from Instagram, Etsy or a Google profile: with no site the facts are the brief's, the story platform's and
    // the owner's files, and the last frame names the handle; only a brand with none of them has nothing to quote)
    const words = isText(channel?.brief) || Object.values(isMap(channel?.story) ? channel.story : {}).some((x) => isText(x) || (Array.isArray(x) && x.length)) || isText(p.captures);
    if (!isText(p.url) && !Object.values(isMap(channel?.accounts) ? channel.accounts : {}).some(isText)) out.push({ level: "WARN", path: "channel.product.url", problem: `is empty and no account is named: a ${forms} reel's last frame shows no address (its site, or the brand's handle under Your accounts)` });
    if (!(Array.isArray(p.pages) && p.pages.length) && !words) out.push({ level: "FAIL", path: "channel.product.pages", problem: `must list at least one of the product's own pages, or the channel must hold your brand brief, your story or your own recordings: a ${forms} reel's facts are quoted from them` });
    if (product.some((f) => FORMS[f].subject === "release") && !(Array.isArray(p.feeds) && p.feeds.length)) out.push({ level: "WARN", path: "channel.product.feeds", problem: "is empty: with no feed or changelog page among the pages a launch story's release is whatever you write in New reel's brief, so none is commissioned on its own" });
  }
  if (isText(p.captures) && !fs.existsSync(path.resolve(FACTORY_ROOT, p.captures))) out.push({ level: "FAIL", path: "channel.product.captures", problem: `names a folder that is not there (${shown(p.captures)}, from ${FACTORY_ROOT})` });
  if (isText(p.logo) && !fs.existsSync(path.resolve(FACTORY_ROOT, p.logo))) out.push({ level: "FAIL", path: "channel.product.logo", problem: `names a file that is not there (${shown(p.logo)}, from ${FACTORY_ROOT})` });
  const idea = [...used].filter((f) => FORMS[f].subject === "idea");
  if (idea.length && !isText(channel?.brief)) out.push({ level: "WARN", path: "channel.brief", problem: `is empty: ${idea.map((f) => `a "${f}"`).join(" and ")} ends on the brand's mark and claims nothing the brief does not hold, so it ends on no mark` });
  // (a customer's own story needs their recording: Autopilot has none, so a testimonial is made from New reel with it)
  const spoken = [...used].filter((f) => FORMS[f].voice === "speaker");
  if (spoken.length) out.push({ level: "WARN", path: "channel.form", problem: `names ${spoken.map((f) => `"${f}"`).join(" and ")}, told in a customer's own words: Autopilot has no recording to cut it from, so make it from New reel with the customer's footage` });
  if ([...used].some((f) => FORMS[f].subject === "story")) {
    const folder = isText(channel?.stories) ? path.resolve(FACTORY_ROOT, channel.stories) : "";
    const isFile = folder && fs.existsSync(folder) && !fs.statSync(folder).isDirectory();
    const held = folder && !isFile && fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => /\.(md|txt)$/i.test(f)).length : 0;
    if (!folder) out.push({ level: "FAIL", path: "channel.stories", problem: 'must name the folder of your own stories: a "story" reel tells one of them, so with none no reel is ever commissioned' });
    else if (isFile) out.push({ level: "FAIL", path: "channel.stories", problem: `names a file, not a folder (${shown(channel.stories)}): name the folder your stories are kept in, one .md or .txt file a story` });
    else if (!held) out.push({ level: "WARN", path: "channel.stories", problem: `holds no story yet (${shown(channel.stories)}, one .md or .txt file a story): write one in your own words` });
  }
  return out;
}

/**
 * Every problem with the config's values: [{level, path, problem, env, unknown}]. FAIL: a value of the wrong type or
 * out of range, or two values that do not fit together (the run refuses to start); WARN: a key config.js does
 * not know (`unknown`: a typo leaves the real one unset, which is a FAIL of its own), a contact address that looks
 * wrong, or a word-list entry with spaces around it (spacedEntries). `env` names the .env variable a value comes
 * from; such a value is never quoted back.
 */
function configProblems(config, schema = SCHEMA, at = "") {
  const out = [];
  for (const [key, rule] of Object.entries(schema)) {
    const p = `${at}${key}`;
    const v = config?.[key];
    if (typeof rule === "function") {
      const want = rule(v);
      const env = FROM_ENV[p];
      if (want) out.push({ level: "FAIL", path: p, ...(env ? { env } : {}), problem: v === undefined ? `is missing (${want})` : env ? `must be ${want}` : `must be ${want} (got ${shown(v)})` });
    } else if (!v || typeof v !== "object" || Array.isArray(v)) out.push({ level: "FAIL", path: p, problem: v === undefined ? "is missing (a section of settings)" : `must be a section of settings, { ${Object.keys(rule).slice(0, 4).join(", ")}${Object.keys(rule).length > 4 ? ", ..." : ""} } (got ${shown(v)})` });
    else out.push(...configProblems(v, rule, `${p}.`));
  }
  if (config && typeof config === "object") for (const key of Object.keys(config)) if (!Object.hasOwn(schema, key)) out.push({ level: "WARN", path: `${at}${key}`, problem: "is not a setting config.js knows (a typo?)", unknown: true });
  if (!at) {
    const b = config?.budgets || {};
    const audiences = config?.channel?.audiences;
    if (!audiencesRule(audiences)) out.push(...audienceProblems(audiences));
    out.push(...formShapeProblems(), ...formProblems(config?.channel), ...offerProblems(config?.channel), ...captionProblems(config?.channel), ...brandKitProblems(config?.channel, Boolean(config?.channelFile?.data)),...houseProblems(config?.channel));
    out.push(...sizeProblems(config?.channel, "channel"), ...sizeProblems(config?.topics, "topics"));
    out.push(...spacedEntries(config, schema));
    // (channel.json, laid over config.js by lib/channelFile.js: one that cannot be read stops every run, and is the one
    // line said of the channel: the values left are only config.js's empty template)
    if (config?.channelFile?.problem) return [{ level: "FAIL", path: "channel.json", problem: config.channelFile.problem }, ...out.filter((p) => !/^channel[.[]/.test(p.path))];
  }
  return out;
}

/**
 * True while there is no channel yet: no channel.json, and config.js section 1 still the empty template (a fresh copy).
 * The doctor and the commands then name one step, the studio's onboarding, in place of every empty channel value.
 */
const noChannel = (config) => isMap(config?.channel) && !config?.channelFile?.data && !config?.channelFile?.problem && !isText(config?.channel?.topic);
const NO_CHANNEL = { problem: "none yet: a fresh copy has no channel.json", fix: "run npm start: the studio opens on its onboarding, which writes channel.json" };

/** The doctor's line for the config: PASS, or one FAIL/WARN per problem (one FAIL for all of a channel not made yet). */
function checkConfig(config) {
  const none = noChannel(config);
  const problems = configProblems(config).filter((p) => !none || !/^channel(\.|$)/.test(p.path));
  if (none) return [fail("channel", NO_CHANNEL.problem, NO_CHANNEL.fix), ...lines(config, problems)];
  if (!problems.length) return [pass("config.js", "every value has the right type and range")];
  return lines(config, problems);
}

/**
 * True for a problem fixed in channel.json (or on the studio's Channel page): the file itself, any channel value (config.js
 * section 1 is only its template), and a topic source the file gives.
 */
const inChannelFile = (config, p) => p === "channel.json" || /^channel[.[]/.test(p) || !!config?.channelFile?.gives(p);
const FILE_FIX = "fix it by hand (the line above says what is wrong), or move it aside and run npm start: the studio's onboarding writes a new one";

function lines(config, problems) {
  return problems.map((p) => (p.level === "FAIL" ? fail : warn)(p.env ? `.env ${p.env}` : inChannelFile(config, p.path) ? (p.path === "channel.json" ? "channel.json" : `channel.json ${p.path}`) : `config.js ${p.path}`, p.problem,
    p.env ? `set ${p.env} in .env (config.js ${p.path} reads it from there)` : p.path === "channel.json" ? FILE_FIX
      : inChannelFile(config, p.path) ? `edit ${p.path} on the studio's Channel page, or in channel.json (config.js's comment on it lists the allowed values)` : `edit ${p.path} in config.js (its comment lists the allowed values)`));
}

// ------------------------------------------------------------------------------ .env names (never values)

/** The .env names: which are set (by name only; a value is never read out). `post`: the studio's posting switch. */
function checkEnv(env, config, { post = require("./checkpoints").settings().post } = {}) {
  const set = (k) => String(env[k] ?? "").trim() !== "";
  const out = [];
  // The voice this machine narrates with (lib/voice.js voiceTier), from the keys in .env: never a FAIL, since a reel is
  // made on every tier (with no voice at all, unnarrated).
  const { tier, why } = require("./voice").voiceTier({ elevenlabs: set("ELEVENLABS_API_KEY"), openrouter: set("OPENROUTER_API_KEY") });
  const keyFix = "for ElevenLabs's voices and the hook's audition, set OPENROUTER_API_KEY in .env: sign in at openrouter.ai, add a few dollars of credit and create a key at openrouter.ai/keys (about two minutes)";
  out.push(tier === "elevenlabs" || tier === "openrouter" ? pass("voice", why)
    : warn("voice", tier === "local" ? `${why}. Without a key the reels lose ElevenLabs's voices and the hook's audition: the local voice is plainer` : why, keyFix));
  // (what hears the owner's footage and examples, lib/transcribe.js tier: a talking head is cut on its words)
  const heard = require("./transcribe").tier({ openrouter: set("OPENROUTER_API_KEY") });
  out.push(heard.tier === "none" ? warn("transcription", heard.why, 'set OPENROUTER_API_KEY in .env, or config.voice.local.hear back to "onnx-community/whisper-small_timestamped"') : pass("transcription", heard.why));
  // (the studio's posting switch: posting needs the account it posts as)
  if (post) out.push(String(config?.channel?.accounts?.instagram || "").trim() ? pass("posting", "on in the studio: reels are posted") : fail("posting", "on in the studio, but channel.accounts.instagram is not set: nothing is posted without the account it names", "set the Instagram handle on the studio's Channel page, or turn posting off in the studio"));
  else out.push(pass("posting", "off in the studio: each reel waits on its page for you to post it"));
  return out;
}


/** The free install token (.env FACTORY_STORE_KEY, which npm run setup gets from the server): a WARN when empty. No network. */
function checkToken(env = process.env) {
  return String(env.FACTORY_STORE_KEY || "").trim() ? [pass("install token", "FACTORY_STORE_KEY is set")] : [warn("install token", "FACTORY_STORE_KEY is empty: the library store and run reports stay off", "npm run setup")];
}

// ------------------------------------------------------------------------------ this machine

/** Runs `cmd args` and returns {ok, out}: a probe the checks below are handed (the tests pass fakes). */
function probe(cmd, args, { timeoutMs = 15000, env } = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: timeoutMs, windowsHide: true, env });
  return { ok: r.status === 0, out: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

const firstLine = (s) => String(s || "").split(/\r?\n/).find((l) => l.trim()) || "";
const older = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

function checkNode(version = process.versions.node) {
  return older(version, MIN_NODE) ? fail("Node.js", `${version} is older than ${MIN_NODE}`, `install Node ${MIN_NODE} or newer (nodejs.org)`) : pass("Node.js", version);
}

function checkTool(name, run = probe) {
  const r = run(name, ["-version"]);
  return r.ok ? pass(name, firstLine(r.out).replace(/ Copyright.*$/, "").slice(0, 60)) : fail(name, "not found on PATH", `install ffmpeg (it brings ${name}) and put it on PATH, or add its folder to machine.toolDirs in config.js`);
}

/**
 * Git (the studio's Update pulls with it) and, on Windows, Git Bash, where the claude CLI runs the film agent's shell
 * commands: CLAUDE_CODE_GIT_BASH_PATH, else bin/bash.exe of the Git that is on PATH (as the CLI finds it). WARNs only.
 */
function checkGit(run = probe, { platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  const GIT = "install Git (git-scm.com; on Windows, Git for Windows brings Git Bash), then open a new terminal";
  const git = run("git", ["--version"]);
  const out = [git.ok ? pass("git", firstLine(git.out).slice(0, 60)) : warn("git", "not found on PATH: the studio's Update cannot pull a new version", GIT)];
  if (platform !== "win32") return out;
  const where = firstLine(git.ok ? run("git", ["--exec-path"]).out : ""); // <Git>/mingw64/libexec/git-core
  const bash = env.CLAUDE_CODE_GIT_BASH_PATH || (where ? path.win32.resolve(where, "..", "..", "..", "bin", "bash.exe") : "");
  out.push(bash && exists(bash) ? pass("Git Bash", bash) : warn("Git Bash", "not found: the film agent's shell commands run in it on Windows", `${GIT}, or set CLAUDE_CODE_GIT_BASH_PATH to its bash.exe`));
  return out;
}

/**
 * Windows PowerShell's execution policy: Restricted (a fresh Windows' own) or AllSigned refuses the .ps1 launchers npm
 * puts beside npm, npx and claude, and PowerShell runs a .ps1 before a .cmd of the same name, so `npm start`, `npm run
 * doctor` and `claude` typed in PowerShell stop at "running scripts is disabled". WARN with the per-user fix (no admin).
 */
const SCRIPTS_FIX = 'powershell -NoProfile -Command "Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force"';
function checkScripts(run = probe, { platform = process.platform } = {}) {
  if (platform !== "win32") return [];
  const policy = firstLine(run("powershell", ["-NoProfile", "-NonInteractive", "-Command", "Get-ExecutionPolicy"]).out).trim();
  if (!/^[A-Za-z]+$/.test(policy)) return []; // (no PowerShell answer: nothing to say)
  return [/^(Restricted|AllSigned)$/i.test(policy)
    ? warn("PowerShell scripts", `the execution policy is ${policy}: in PowerShell, npm and claude stop at "running scripts is disabled" (Command Prompt and Git Bash are not affected; npm.cmd and claude.cmd work anywhere)`, `${SCRIPTS_FIX} (for your user only, no admin), then open a new PowerShell`)
    : pass("PowerShell scripts", `the execution policy is ${policy}: npm and claude run in PowerShell`)];
}

/**
 * The Visual C++ runtime on Windows: onnxruntime-node (the lift gate's models, the person finder, the local voice) links
 * MSVCP140 and VCRUNTIME140_1, which a fresh Windows may lack, and then fails to load ("the specified module could not be
 * found"). WARN when the package is installed and will not load; nothing elsewhere, or before npm install.
 */
function checkVcRuntime({ platform = process.platform, resolve = (m) => require.resolve(m), load = (m) => require(m) } = {}) {
  if (platform !== "win32") return [];
  try { resolve("onnxruntime-node"); } catch { return []; }
  try { load("onnxruntime-node"); return [pass("Visual C++ runtime", "onnxruntime-node loads")]; } catch (e) {
    return [warn("Visual C++ runtime", `onnxruntime-node does not load (${firstLine(e.message).slice(0, 120)}): a fresh Windows often lacks the Visual C++ runtime it needs, and without it a subject is cut only by hand, the depth is a guess and the local voice cannot speak`, "install the Visual C++ Redistributable 2015-2022 (learn.microsoft.com/cpp/windows/latest-supported-vc-redist; setup and the studio's Machine page install it), then run npm run doctor again")];
  }
}

const FULL_FFMPEG = "install a full ffmpeg build (gyan.dev's full build on Windows, brew install ffmpeg-full on macOS (Homebrew's plain ffmpeg has no libsoxr), on Linux the distribution's ffmpeg: apt's and pacman's are full builds, and on Fedora RPM Fusion's replaces ffmpeg-free, which has no libx264; the studio's Machine page installs it)";
/**
 * ffmpeg's build: the mix encodes with libx264 and every narration take is resampled with soxr (libsoxr: tried on a
 * tenth of a second of silence, as the voice uses it). The captions need neither: HyperFrames renders them (lib/captions.js).
 */
function checkFfmpegBuild(run = probe) {
  const enc = run("ffmpeg", ["-hide_banner", "-encoders"]);
  if (!enc.ok) return []; // no ffmpeg at all: its own line already fails
  if (!/\slibx264\s/.test(enc.out)) return [fail("ffmpeg build", "no libx264 encoder: the final mix cannot encode a reel", FULL_FFMPEG)];
  const soxr = run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=44100", "-t", "0.1", "-af", "aresample=48000:resampler=soxr", "-f", "null", "-"]);
  if (!soxr.ok) return [fail("ffmpeg build", "no soxr resampler (libsoxr): every narration take fails, so no reel can be made", FULL_FFMPEG)];
  return [pass("ffmpeg build", "libx264 and libsoxr (narration)")];
}

/**
 * The film engine, the only renderer: bun runs it, engine/node_modules holds its packages, Google Chrome is
 * what its renderer drives (where Chrome installs: util/chrome.googleChrome()), and the house fonts and the
 * engine's typewriter (engine/fonts: filmEngine.ENGINE_FONTS, TYPEWRITER_FONT) are copied into every workspace. Any one missing
 * and no reel can be made.
 */
function checkEngine({ run = probe, bin = require("./opus").resolveBin("bun"), engineDir = path.join(FACTORY_ROOT, "engine"), chrome = () => require("./util/chrome").googleChrome(), fontsDir = require("./filmEngine").ENGINE_FONTS, typewriter = require("./filmEngine").TYPEWRITER_FONT } = {}) {
  const out = [];
  const r = run(bin, ["--version"]);
  if (!r.ok) out.push(fail("bun", "not found: the film engine runs on bun, and it is the only renderer", "install bun (bun.sh) and put it on PATH (or add its folder to machine.toolDirs in config.js), then npm run engine:install"));
  else {
    const missing = require("./filmEngine").missingDeps(engineDir);
    const shown = missing.slice(0, 4).join(", ") + (missing.length > 4 ? ` and ${missing.length - 4} more` : "");
    out.push(pass("bun", firstLine(r.out)), !missing.length ? pass("engine/node_modules", "installed") : fail("engine/node_modules", `the film engine's packages are not all installed (${shown}): the film engine is the only renderer`, "npm run engine:install"));
  }
  const exe = chrome();
  out.push(exe ? pass("Google Chrome", exe) : fail("Google Chrome", "not found where it installs: the film engine's renderer drives it, and the film engine is the only renderer", "install Google Chrome (google.com/chrome; the studio's Machine page installs it) where its installer puts it (on macOS: /Applications, as brew install --cask google-chrome does; on Linux Google's own .deb or .rpm, not Chromium)"));
  const font = path.join(fontsDir, "fonts.json");
  const shownFonts = path.relative(FACTORY_ROOT, fontsDir).startsWith("..") ? fontsDir : path.relative(FACTORY_ROOT, fontsDir).replace(/\\/g, "/");
  if (!fs.existsSync(font)) out.push(fail("engine fonts", `the house fonts are missing from ${shownFonts}: every film sets its type in them, and the film engine is the only renderer`, "restore them from the factory's repository: git checkout -- engine/fonts (the studio's Machine page runs it)"));
  else if (!fs.existsSync(typewriter)) out.push(fail("engine fonts", "the engine's typewriter face (engine/fonts/SpecialElite-Regular.ttf) is missing: the engine loads it for every film", "restore it from the factory's repository: git checkout -- engine/fonts (the studio's Machine page runs it)"));
  else out.push(pass("engine fonts", shownFonts));
  if (out.every((r) => r.level === "PASS")) out.push(renderGpu(run(bin, [path.join(engineDir, "scripts", "render.ts"), "gpu"], { timeoutMs: 90000, env: { ...process.env, ...require("./filmEngine").renderEnv() } })));
  return out;
}

/**
 * The GPU and backend the film engine's renders run on, as render.ts gpu finds them in its headless Chrome (on Windows
 * Vulkan, else D3D11): a software one WARNs (a reel takes hours), never a stop.
 */
function renderGpu(r) {
  const m = /^gpu: (.+)$/m.exec(r.out);
  // (its error's last line, never the clock line every render ends with)
  const said = r.out.split(/\r?\n/).filter((l) => l.trim() && !/^clock:/.test(l)).pop() || "no output";
  if (!m) return warn("render GPU", `not checked: the engine's GPU check failed (${said.trim().slice(0, 160)})`, "run npm run doctor again; if it fails again, run bun scripts/render.ts gpu in engine/ and read its error");
  return /swiftshader|llvmpipe|software|microsoft basic/i.test(m[1]) ? warn("render GPU", `${m[1]}: the renders draw in software, so a reel takes hours`, "install the GPU's own driver (on Windows one with Vulkan, or set machine.renderAngle to \"d3d11\" in config.js)") : pass("render GPU", m[1]);
}

function checkClaude(config, { run = probe, resolve = require("./opus").resolveBin } = {}) {
  const bin = resolve(config.machine.claudeBin);
  const r = run(bin, ["--version"]);
  if (!r.ok) return fail("claude CLI", `"${config.machine.claudeBin}" did not answer --version`, `${require("./setup").installCommand("claude")}, then run claude once and sign in with your plan`);
  // every factory call starts with --safe-mode (opus.claudeArgs): a CLI without it would refuse every call
  const help = run(bin, ["--help"]);
  if (help.ok && !/--safe-mode\b/.test(help.out)) return fail("claude CLI", `${firstLine(r.out)} has no --safe-mode, which every factory call uses to keep this machine's own plugins and hooks out`, "update it: claude update");
  return pass("claude CLI", firstLine(r.out));
}

/**
 * How the factory's Claude calls sign in (the studio's Machine page; lib/opus.js auth): the plan, or an Anthropic API key,
 * and, when the key is used, whether Anthropic takes it (GET /v1/models: free, no tokens; the credit balance is not
 * checked). The key is never shown. Never a FAIL: a key missing or refused leaves the calls on the plan.
 */
async function checkClaudeAuth({ a = require("./opus").auth(), fetchFn = fetch } = {}) {
  const name = "Claude plan or key";
  const fallback = a.mode === "plan" && a.capUsd > 0;
  if (a.mode === "plan" && !fallback) return pass(name, "the calls run on your Claude plan; a plan limit is waited out");
  const what = a.mode === "apiKey" ? "the calls run on your Anthropic API key" : `a plan limit goes on on your Anthropic API key, up to $${a.capUsd} a day ($${a.spentUsd.toFixed(2)} spent today)`;
  const keyFix = "set ANTHROPIC_API_KEY in .env to a key from platform.claude.com/settings/keys (npm run setup asks for it), or choose the plan on the studio's Machine page";
  if (!a.key) return warn(name, `the studio says ${a.mode === "apiKey" ? "to run on" : "to carry a plan limit on"} an Anthropic API key, but ANTHROPIC_API_KEY is not set in .env: the calls run on the plan`, keyFix);
  let res;
  try {
    res = await fetchFn("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": a.key, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    return warn(name, `${what}; Anthropic did not answer (${String(e.message).slice(0, 80)}): the key was not checked`, "check the network, then run npm run doctor again");
  }
  if (res.ok) return pass(name, `${what}; Anthropic accepts the key (it is paid from the Console's credits)`);
  if (res.status === 401 || res.status === 403) return warn(name, `${what}, but Anthropic refuses the key (HTTP ${res.status}): the calls run on the plan`, keyFix);
  return warn(name, `${what}; Anthropic answered HTTP ${res.status}: the key was not checked`, "run npm run doctor again later");
}

/**
 * yt-dlp (lib/util/ytdlp.js): every film that is no ad takes a trending track's recording and a video page's seconds
 * with it. A WARN when it does not run here, with its install command (the films are then watched in the browser, a
 * trending track is not had, and a video page's seconds are not taken as material).
 */
async function checkYtDlp({ runs = async () => process.env.FACTORY_OFFLINE !== "1" && require("./util/ytdlp").runs() } = {}) {
  if (await runs()) return [{ level: "PASS", name: "yt-dlp", detail: "runs: the library's films, trending tracks and web video clips are downloaded" }];
  const ytdlp = require("./util/ytdlp");
  return [warn("yt-dlp", `does not run here (${ytdlp.SAID}): the library's films are watched in your browser for still frames instead of downloaded, a trending track is not had (the reel gets other music), and a video page's seconds are not taken as material (its page is captured instead)`, ytdlp.INSTALL)];
}

/**
 * The library store (lib/store.js): its files (library/store.json: the core pack, the repositories and the sound effects,
 * fetched at setup; every other file downloaded on a run's first need, into the one cache of machine.cacheGB) and its
 * recipes (library/recipes.json: the third-party films' frames and stills, made here by watching their pages in Claude in
 * Chrome as a run picks each film, lib/filmView.js), counted without a request: how many are here, how many films' pages
 * asked for a sign-in (a Chrome logged out of the site: read through their studies, watched again within hours), and how
 * many recipes are unavailable because their source is gone (state/library-unavailable.json; tried again after a week).
 */
async function checkStore({ files = require("./store").manifest(), items = require("./recipes").list().items, at = require("../config").machine.libraryStore, libraryDir, deadFile, noBrowserAt = () => require("./filmView").noBrowserAt() } = {}) {
  const store = require("./store"), recipes = require("./recipes");
  const o = { files, items, ...(libraryDir ? { lib: libraryDir } : {}), ...(deadFile ? { deadFile } : {}) };
  const listed = Object.keys(files);
  const isHere = (rel) => store.ready(rel.replace(/\.json\.gz$/, ""), o);
  const core = listed.filter((rel) => store.CORE.test(rel));
  const coreHere = core.filter(isHere).length;
  const here = listed.filter(isHere).length;
  const keys = Object.keys(items);
  const made = keys.filter((k) => recipes.outputs(k, items[k]).every((rel) => store.ready(rel, o))).length;
  const gone = keys.filter((k) => store.dead(recipes.outputs(k, items[k])[0], o));
  const walled = keys.filter((k) => recipes.isDead(k, deadFile) && !recipes.isGone(k, deadFile));
  const said = `the core pack ${coreHere} of ${core.length} files, ${here - coreHere} of ${listed.length - core.length} others here (each comes on a run's first need, ${(store.cachedBytes(o) / 1024 ** 3).toFixed(2)} GB of the cache), ${made} of ${keys.length} recipes made`;
  if (!String(at || "").trim() && here < listed.length) return warn("library store", `${said}, and machine.libraryStore is not set: runs leave the other files out (a reel has no music bed)`, "set machine.libraryStore in config.js to https://github.com/CosLynxAI/content-factory/releases/download/library");
  if (coreHere < core.length) return warn("library store", `${said}: the core pack is not all here, so a run fetches the rest of it at its start; while the library store does not answer, a reel has no sound effects and no emoji, and the agents lack the repositories they read`, "node run.js --sync-library (npm run library)");
  const noBrowser = noBrowserAt();
  if (made < keys.length && Date.now() - noBrowser < 3 * 24 * 3600 * 1000) return warn("library store", `${said}: the rest are watched in Claude in Chrome when a run first needs them, and on ${new Date(noBrowser).toISOString().slice(0, 10)} no browser was connected (until then a run reads each film's study)`, "keep Chrome open with the Claude extension connected (npm run setup checks it); the next run watches them in the background");
  if (walled.length) return warn("library store", `${said}; ${walled.length} films' pages asked for a sign-in or a check (${walled.slice(0, 4).join(", ")}${walled.length > 4 ? ", ..." : ""}): runs read their studies until they are watched, again within ${recipes.BLOCKED_HOURS} hours`, "log in to the site (most often Instagram) in the Chrome Claude in Chrome uses; state/library-unavailable.json says what each page showed");
  if (gone.length) return warn("library store", `${said}; ${gone.length} unavailable, their sources gone (${gone.slice(0, 4).join(", ")}${gone.length > 4 ? ", ..." : ""}): runs pass them over`, "nothing to do: each is tried again a week after it failed (state/library-unavailable.json says why)");
  return pass("library store", said);
}

/**
 * The lift gate (util/liftguard.js), which takes a real photo apart for the film agent: sharp alone cuts a subject
 * the agent traces by hand; finding it and its depth needs onnxruntime-node and the two models in library/models/,
 * which setup downloads from the library store in the background (five models, about 368 MB) and a run finishes downloading at its start; the line says how far they are. `has` says whether a package resolves.
 */
function checkLift({ libraryDir = require("./util/paths").LIBRARY_DIR, files = require("./store").manifest(), has = (m) => { try { require(m); return true; } catch { return false; } }, progress = () => require("./store").progress("models/", { lib: libraryDir, files }) } = {}) {
  const models = Object.values(require("./util/liftguard").MODELS).map((m) => m.rel);
  const absent = models.filter((rel) => !fs.existsSync(path.join(libraryDir, rel)));
  const unlisted = absent.filter((rel) => !files[rel]);
  const named = (rels) => `${rels.join(" and ")} ${rels.length > 1 ? "are" : "is"}`;
  const lost = (rels) => `a subject is cut only where the agent traces it by hand${rels.some((r) => /depth/.test(r)) ? ", and the depth is a guess" : ""}`;
  if (!has("sharp")) return warn("lift gate", "sharp is not installed: the film agent cannot take a photo apart (no cut-out, plate or depth map)", "npm install");
  // (it ships no build for Intel Macs: there the lift gate always runs without it)
  if (!has("onnxruntime-node")) return warn("lift gate", "onnxruntime-node does not load here (not installed, or no build for this system: Intel Macs have none): a subject is cut only where the agent traces it by hand, and the depth is a guess", "npm install (on an Intel Mac nothing installs it: the hand trace is the way)");
  if (unlisted.length) return warn("lift gate", `${named(unlisted)} neither in the library nor in library/store.json: ${lost(unlisted)}`, "restore library/store.json from the repository (git checkout -- library/store.json): the next run downloads them");
  if (absent.length) {
    const p = progress(), mb = (b) => Math.round(b / 1e6);
    return pass("lift gate", `downloading from the library store: ${p.ready} of ${p.files} models here (${mb(p.have)} of ${mb(p.bytes)} MB); setup waits for the rest, and so does a reel's first session`);
  }
  return pass("lift gate", "the subject, part and depth models are in library/models, and onnxruntime-node is installed");
}

/**
 * The free motion measure's person finder (lib/util/person.js: onnxruntime-node and library/models/selfie-segmentation.onnx,
 * in the repository): without it a person's own movement on camera reads as designed motion. `available` says whether it runs.
 */
function checkPerson({ available = () => require("./util/person").available() } = {}) {
  if (available()) return pass("person finder", "a person's own movement on camera is told from designed motion when a film is measured");
  return warn("person finder", "onnxruntime-node does not load here or library/models/selfie-segmentation.onnx is missing: a measured film's talking head or hands read as designed motion (a reel's motion checks count a speaker's gestures as its moves)", "npm install, and git checkout -- library/models/selfie-segmentation.onnx");
}

/**
 * The shelf's sheets, hook strips and motion prints: a library/shelf.json film with its video.mp4 but no sheet16.jpg,
 * hook.jpg or motion.json is measured again on every reel that needs it (into state/), and reaches the film agent and the
 * send judge without it when that fails. Nothing to check while there is no library/shelf.json.
 */
function checkSheets(libraryDir = require("./util/paths").LIBRARY_DIR) {
  const file = path.join(libraryDir, "shelf.json");
  if (!fs.existsSync(file)) return [];
  let films;
  try { films = JSON.parse(fs.readFileSync(file, "utf8")).films; } catch (e) { return [warn("shelf sheets", `library/shelf.json cannot be read (${String(e.message).slice(0, 120)}): the film agent gets no reference films`, "restore it from the repository: git checkout -- library/shelf.json")]; }
  const dir = (slug) => path.join(libraryDir, "videos", slug);
  const lacking = (s) => ["sheet16.jpg", "hook.jpg", "motion.json", ...(/^gold-/.test(s) ? ["breakdown.json"] : [])].filter((f) => !fs.existsSync(path.join(dir(s), f)));
  const missing = (Array.isArray(films) ? films : []).map((f) => String(f?.slug || "")).filter((s) => s && s === path.basename(s) && fs.existsSync(path.join(dir(s), "video.mp4")) && lacking(s).length);
  if (!missing.length) return [pass("shelf sheets", "every shelf film with a video has its sheet16.jpg, hook.jpg and motion.json")];
  return [warn("shelf sheets", `${missing.length} shelf film(s) have a video but no sheet16.jpg, hook.jpg, motion.json or (a gold film) breakdown.json: ${missing.slice(0, 6).map((s) => `${s} (${lacking(s).join(", ")})`).join(", ")}${missing.length > 6 ? ", ..." : ""}`, "run node run.js --shelf-sheets (commit the motion prints and breakdowns it makes; the sheets come from each film's recipe)")];
}

/**
 * The gold films' sound heard: a gold film is fully heard when hearing.fullyHeard says so (its breakdown named
 * here, its sound.json, and its study's sound sections written from that measure); one that is not has a study whose sound
 * is guessed, or pinned to an older measure. The maintainer's copy only: a copy's pack is what the maintainer made of it. PASS says
 * how many are heard.
 */
function checkHeard(libraryDir = require("./util/paths").LIBRARY_DIR, owner = Boolean(require("../config").keys.owner)) {
  if (!owner) return [];
  const videos = path.join(libraryDir, "videos");
  let slugs;
  try { slugs = fs.readdirSync(videos).filter((s) => /^gold-/.test(s)); } catch { return []; }
  const { fullyHeard } = require("./hearing");
  const unheard = slugs.filter((s) => !fullyHeard(path.join(videos, s)));
  if (!unheard.length) return [pass("gold sound", `all ${slugs.length} gold films are fully heard (Demucs, CLAP, Claude; their sound read and their study's sound written from it)`)];
  return [warn("gold sound", `${unheard.length} of ${slugs.length} gold films are not fully heard (a breakdown not named here, no sound.json, or a study whose sound is not written from the measure): ${unheard.slice(0, 4).join(", ")}${unheard.length > 4 ? ", ..." : ""}`, "node run.js --shelf-sheets --only <slug> (names it), then node run.js --gold-restudy <slug> (its sound read and its study's sound)")];
}

function checkState(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `.doctor-${process.pid}`);
    fs.writeFileSync(f, "ok");
    fs.rmSync(f, { force: true });
    return pass("state folder", dir);
  } catch (e) {
    return fail("state folder", `${dir} is not writable (${e.code || e.message})`, "fix the folder's permissions, or point machine.stateDir in config.js at a writable one");
  }
}

/**
 * The memory and the GPU against what a reel needs (16 GB; the renders run on the GPU): WARNs only, never a stop. The
 * GPU is named where the system says so cheaply (Windows: Win32_VideoController; macOS: system_profiler; Linux: lspci).
 */
function checkMachine(run = probe, { platform = process.platform, totalmem = require("os").totalmem() } = {}) {
  const gb = totalmem / 1024 ** 3;
  const out = [gb >= MIN_RAM_GB ? pass("memory", `${gb.toFixed(1)} GB`) : warn("memory", `${gb.toFixed(1)} GB, under the 16 GB a reel is made with: its renders get fewer workers, and a long film may run out of memory`, "close other programs while a reel is made, or make reels on a machine with 16 GB or more")];
  const { gpuNames, GPU } = require("./machine");
  const names = gpuNames(run, platform);
  const said = names.join(", ");
  // (a system that does not say: nothing to advise)
  if (!names.length) return out;
  if (names.some((n) => GPU.dedicated.test(n))) out.push(pass("GPU", said));
  else if (names.every((n) => GPU.software.test(n))) out.push(warn("GPU", `${said}: no GPU driver, so the renders run in software and a reel takes hours`, "install the GPU's own driver (or make reels on a machine with a GPU)"));
  else out.push(warn("GPU", `${said}: an integrated GPU, so the renders run slower than on a dedicated one (render speed, below, times this computer)`, "nothing to fix: reels are made, more slowly; a machine with a dedicated GPU makes them faster"));
  return out;
}

/**
 * How fast this computer renders a reel (lib/machine.js: state/machine.json): the suite's ms a frame by class and what
 * it makes of a reel of the longest length the channel's forms make (lib/forms.js seconds). `measure` (npm run doctor, setup) times the suite when it never was or
 * the machine changed; otherwise the line reads the last measurement. WARN when only the 2D looks fit a render's limit;
 * FAIL when not even those do (a make stops on it before its first Claude call: lib/make.js problemsOf).
 */
async function checkRender(config, { measure = false, run = probe, machine = require("./machine"), now = Date.now() } = {}) {
  const seconds = Math.max(0, ...[config?.channel?.form, ...(Array.isArray(config?.channel?.audiences) ? config.channel.audiences.map((a) => a?.form) : [])].filter((f) => FORMS[f]).map((f) => FORMS[f].seconds[1])) || 45;
  let m = machine.read();
  const why = m ? machine.staleWhy(m, now, run) : "it was never measured";
  if (!m || why) {
    if (!measure) return warn("render speed", m ? `measured on another set-up (${why})` : "not measured yet: how long a reel takes to render on this computer is unknown", "npm run doctor times it (a minute or two); a make times it before its first Claude call");
    try { m = await machine.measure({ run }); } catch (e) { return warn("render speed", `not measured: ${String(e.message).slice(0, 240)}`, "run npm run doctor again; if it fails again, run bun scripts/render.ts gpu in engine/ and read its error"); }
  }
  const s = machine.standing(m, seconds, config?.budgets?.renderMinutes);
  const ms = Object.entries(machine.CLASSES).filter(([k]) => m.msPerFrame[k] > 0).map(([k, c]) => `${c.what} ${Math.round(m.msPerFrame[k])}`).join(", ");
  const said = `a ${seconds} s reel renders in about ${Math.ceil(s.flat)} min in 2D looks and ${Math.ceil(s.lit3d)} min in lit 3D (a render may take ${s.limit}); ms a frame: ${ms}`;
  if (s.tier === "none") return fail("render speed", said, machine.gate(m, seconds, s.limit));
  if (s.tier === "limited") return warn("render speed", `${said}: only the 2D looks fit`, "make shorter reels, or make them on a computer with a dedicated GPU or an Apple M-series chip");
  return pass("render speed", said);
}

/**
 * A form that runs longer than a platform takes (lib/platforms.js seconds, at the channel's frame): the film is cut down for it
 * (the studio's cut-down) or not posted there. WARN naming each pair; PASS when every form fits every chosen platform.
 */
function checkPlatformLength(config) {
  const ch = config?.channel || {};
  const forms = [...new Set([ch.form, ...(Array.isArray(ch.audiences) ? ch.audiences.map((a) => a?.form) : [])].filter((f) => FORMS[f]))];
  const over = chosen(ch.platforms).flatMap((p) => forms.filter((f) => FORMS[f].seconds[1] > secondsOf(p, ch.frame || "9:16")).map((f) => `${f} (up to ${FORMS[f].seconds[1]} s) on ${PLATFORMS[p].name} (${secondsOf(p, ch.frame || "9:16")} s)`));
  return over.length ? warn("platform length", `${over.join(", ")}: longer than the platform takes`, "make shorter reels, or take the platform off channel.platforms: a longer film is cut down for it in the studio, or not posted there") : pass("platform length", "every form fits every chosen platform");
}

/**
 * Where this copy lives: a OneDrive, iCloud Drive, Dropbox or Google Drive folder is synced by a client and scanned by the
 * antivirus file by file, and a render spools up to 20 GB of frames in its workspace (EBUSY and EPERM on renames, slower
 * renders, a full cloud quota). WARN, with the folder to use instead.
 */
const SYNCED = /(^|[\\/])(OneDrive[^\\/]*|iCloud ?Drive|Mobile Documents|Dropbox[^\\/]*|Google ?Drive|My Drive)([\\/]|$)/i;
function checkFolder({ root = FACTORY_ROOT, state = require("./util/paths").STATE_DIR, platform = process.platform } = {}) {
  const where = [["the factory folder", root], ["machine.stateDir", state]].filter(([, p]) => SYNCED.test(path.resolve(p)));
  if (!where.length) return pass("folder", "not in a OneDrive, iCloud Drive, Dropbox or Google Drive folder");
  const home = platform === "win32" ? "C:\\ContentFactory" : "~/ContentFactory";
  return warn("folder", `${where.map(([w, p]) => `${w} (${p})`).join(" and ")} is inside a synced folder (OneDrive, iCloud Drive, Dropbox or Google Drive): a render spools up to 20 GB of frames there, which the sync client uploads and the antivirus scans file by file (renames fail with EBUSY or EPERM, renders slow down, the cloud quota fills)`, `move the factory to ${home} (close this, move the folder, run npm run setup there), or point machine.stateDir in config.js at a folder outside it, such as ${home}${platform === "win32" ? "\\" : "/"}state`);
}

/**
 * Local hearing's Demucs (Python with PyTorch and demucs: lib/stems.py): a film's sound is split into stems for the sound
 * study and the sound judge's strips; without it every sound is heard in the whole mix (the CLAP model that names each hit
 * is fetched by the make itself). Setup offers the install (about 2 GB with PyTorch).
 */
function checkHearing({ run = probe, python = process.platform === "win32" ? "python" : "python3" } = {}) {
  const r = run(python, ["-c", "import numpy, torch; from demucs.apply import apply_model"], { timeoutMs: 120000 });
  return r.ok ? pass("local hearing", "Demucs runs: a film's sound is split into stems for the sound study and the sound judge") : warn("local hearing", "Demucs is not installed (Python with PyTorch and demucs): a film's sound is heard in the whole mix, never split into stems, so the sound study and the sound judge hear less", `${require("./setup").installCommand("demucs")} (about 2 GB with PyTorch; setup offers it)`);
}

/**
 * The kit plates (an owner copy's manifest, bench/plates) rendered from an older example scene than the scene is now, in either frame: WARN naming them and the
 * one command that renders them again. Nothing in a copy with no manifest: a bought copy holds the plates, never the means to draw them.
 */
function checkPlates({ manifest, stale } = {}) {
  const P = manifest === undefined || stale === undefined ? require("./bench/plates") : null;
  if (!fs.existsSync(manifest ?? P.MANIFEST)) return [];
  const names = ["9:16", "16:9"].flatMap((f) => (stale || P.stale)(f).map((p) => `${p.id} (${f})`));
  return [names.length ? warn("kit plates", `${names.length} plate(s) were rendered from an older scene file: ${names.slice(0, 6).join(", ")}${names.length > 6 ? ", ..." : ""}`, "node scripts/plates.js --stale") : pass("kit plates", "every plate was rendered from its scene file as it is")];
}

/**
 * The selected kits with no function card yet, or studied before their kit changed (lib/kits.js studyState): WARN naming them
 * and the command that studies them. Nothing in a copy with no scripts/kit-study.js: a bought copy holds the cards, never the study.
 */
function checkStudies({ state, script = path.join(FACTORY_ROOT, "scripts", "kit-study.js") } = {}) {
  if (!fs.existsSync(script)) return [];
  const { unstudied, stale } = state || require("./kits").studyState(), names = [...unstudied.map((k) => `${k} (not studied)`), ...stale.map((k) => `${k} (changed since)`)];
  return [names.length ? warn("kit parts", `${names.length} kit(s) give builders no parts as they are: ${names.slice(0, 6).join(", ")}${names.length > 6 ? ", ..." : ""}`, `node scripts/kit-study.js ${unstudied.length + stale.length > 4 ? "--all" : [...unstudied, ...stale].join(" ")}`) : pass("kit parts", "every selected kit is studied into parts as it is")];
}

/**
 * The free space on the disk that holds the state folder, where a reel's render spools up to 20 GB of frames:
 * under config.machine.minFreeGB a run makes no reel (FAIL); `free` reads it (the tests pass fakes).
 */
function checkDisk(dir, config, free = require("./util/disk").freeBytes) {
  const { GB } = require("./util/disk");
  const min = Number(config?.machine?.minFreeGB) || 0;
  const bytes = free(dir);
  if (bytes === null) return warn("disk space", `the free space on the disk that holds ${dir} cannot be read`, "make sure that disk has room for a reel's render (up to 20 GB of frames)");
  const said = `${(bytes / GB).toFixed(1)} GB free on the disk that holds ${dir}`;
  if (min && bytes < min * GB) return fail("disk space", `${said}, under machine.minFreeGB (${min} GB): no reel is made (a render spools up to 20 GB of frames)`, "free space on that disk, or point machine.stateDir in config.js at a disk with room");
  return pass("disk space", `${said}${min ? ` (a reel needs ${min} GB)` : ""}`);
}

/**
 * The ledger's two newest reel attempts (by createdAt; a story skipped as too thin is no attempt) both failed:
 * whatever broke them is likely to break the next one. An empty ledger has nothing to say.
 */
function checkReels(load = () => require("./queue").load()) {
  let items;
  // (never "delete it": an empty ledger forgets every reel made and posted, so their sources are made again and the daily cap reads empty)
  try { items = load().items; } catch (e) {
    const file = path.join(require("./util/paths").STATE_DIR, "queue.json");
    return [warn("last reels", `the ledger cannot be read (${String(e.message).slice(0, 120)})`, `fix ${file} by hand, or copy its last good copy, ${file}.bak, over it`)];
  }
  const at = (it) => Date.parse(it.createdAt) || 0;
  const reels = (Array.isArray(items) ? items : []).filter((it) => it?.format === "reel" && it.status !== "skipped").sort((a, b) => at(b) - at(a));
  if (!reels.length) return [];
  const [last, before] = reels;
  if (last.status !== "failed" || before?.status !== "failed") return [pass("last reels", `the newest reel is ${last.status}`)];
  const errors = [last, before].map((it) => `"${String(it.error || "no error recorded").replace(/\s+/g, " ").slice(0, 120)}"`).join("; ");
  return [warn("last reels", `the last two reels failed: ${errors}; see their job folders' agent.log`, "fix what the errors and logs name before the next run (node run.js --queue lists the ledger)")];
}

/**
 * The logins (lib/siteLogins.js): whether the Chrome Claude in Chrome drives (the owner's own, default profile) is
 * logged in to each site a login gives the reels more on, Instagram as the brand account first. `live`: one short
 * read-only session on the onboard skill now (npm run doctor, setup, the studio's Check my logins: loginsNow); else the
 * last check as saved. Never a FAIL: logged out, every site falls back to what any visitor sees, and its WARN says so and what a login gives.
 */
async function checkLogins({ live = false, check = loginsNow, last = () => require("./siteLogins").saved(), post = require("./checkpoints").settings().post } = {}) {
  const { lines } = require("./siteLogins");
  if (!live) {
    const was = last();
    return was ? lines(was, { posting: post, when: String(was.at || "").slice(0, 16).replace("T", " ") }) : [{ level: "INFO", name: "logins", detail: "not checked yet: npm run doctor, or Check my logins in the studio, checks them", fix: "" }];
  }
  try {
    return lines(await check(), { posting: post });
  } catch (e) {
    if (e?.code === "NO_ANSWER") return [warn("logins", `not checked: the session recorded no answer (no browser connected to Claude in Chrome, or the factory busy)${post ? "; each reel waits on its page for you to post it" : ""}`, "open your normal Chrome with the Claude extension installed and signed in (claude.ai/chrome), then log in there to Instagram (the brand account), TikTok, X, Pinterest and Google: the reels are better for it")];
    return [warn("logins", `not checked: ${String(e?.message || e).slice(0, 120)}`, "run npm run doctor again once Claude answers")];
  }
}

/**
 * The logins read now: one onboard-skill session (lib/directorSession.js) that checks them alone and records its answer
 * (node run.js logins record). The check it recorded; throws NO_ANSWER when it recorded none.
 */
async function loginsNow({ instagram = "" } = {}) {
  const ds = require("./directorSession"), logins = require("./siteLogins");
  const before = logins.saved()?.at, handle = instagram ? logins.handleFor(instagram) : "";
  await ds.direct(ds.newTask("onboard", `The logins only (the onboard skill's The logins)${handle ? `, for the Instagram handle ${handle}: node run.js logins --instagram ${handle}` : ""}.`), { skill: "onboard" });
  const r = logins.saved();
  if (!r || r.at === before) throw Object.assign(new Error("the logins session recorded no answer"), { code: "NO_ANSWER" });
  return r;
}

/**
 * What this setup makes, so the person sees it before a run: the channel's topic and its audiences with their
 * shares (config.js section 1). An INFO line, never a problem: the config's own lines judge the values.
 */
function channelInfo(config) {
  const ch = config?.channel || {};
  const list = (Array.isArray(ch.audiences) ? ch.audiences : []).filter((a) => a && typeof a === "object");
  const share = (a) => (Number(a.share) > 0 ? Number(a.share) : 0);
  const sum = list.reduce((s, a) => s + share(a), 0) || 1;
  const who = list.map((a) => `${a.key} ${Math.round((share(a) / sum) * 100)}% (${a.who})`).join(", ");
  return { level: "INFO", name: "channel", detail: `reels about ${ch.topic}, for ${who || "no audience yet"}`, fix: "" };
}

/** The reel-quality switches (lib/checkpoints.js QUALITY): one INFO line, naming those turned off. */
function checkQuality(settings = require("./checkpoints").settings()) {
  const off = require("./checkpoints").QUALITY.filter((k) => settings[k] === false);
  return { level: "INFO", name: "reel quality", detail: off.length ? `off: ${off.join(", ")} (each on makes better reels: the studio's Machine page, Reel quality)` : "every switch on", fix: "" };
}

/**
 * Colour: a swatch clip (black, white, two greys) through the reel's own picture chain on THIS ffmpeg and read back as BT.709
 * (lib/finish.js calibrate: the same round trip the mix runs on every reel). A build that negotiates colour across filter
 * inputs differently from ours ships every reel off-colour and no ffmpeg-based measure sees it. null: not run.
 */
function checkColour(calibrate) {
  if (!calibrate) return [];
  try {
    const { worst } = calibrate();
    return [pass("ffmpeg colour", `the reel's picture chain keeps colour (worst swatch ΔE ${worst.de})`)];
  } catch (e) {
    return [fail("ffmpeg colour", String(e.message).slice(0, 300), FULL_FFMPEG)];
  }
}

/** Every check, in the order a new machine is set up, after the channel it makes. */
async function runDoctor({ config = require("../config"), env = process.env, logins = false, measure = false, deps = {} } = {}) {
  const run = deps.probe || probe;
  // (no channel yet, or a channel.json that cannot be read: the config's one FAIL says what to do, and nothing is said of
  // a channel)
  const none = noChannel(config) || !!config?.channelFile?.problem;
  const engine = checkEngine({ run, ...deps.engine });
  // (the film engine is what the speed suite renders with: without it the line only says so)
  const noEngine = engine.some((r) => r.level === "FAIL");
  const out = [...(none ? [] : [channelInfo(config), checkPlatformLength(config)]), checkNode(deps.node), checkTool("ffmpeg", run), ...checkFfmpegBuild(run), ...checkColour(deps.colour || (deps.probe || !run("ffmpeg", ["-version"]).ok ? null : () => require("./finish").calibrate())), checkTool("ffprobe", run), ...engine, checkClaude(config, { run }), await checkClaudeAuth(deps.auth), ...checkGit(run, { env }), ...checkScripts(run), ...checkVcRuntime(deps.vc), ...checkEnv(env, config), ...checkToken(env), await checkStore({ libraryDir: deps.libraryDir, ...deps.store }), ...(await checkYtDlp(deps.ytDlp)), checkLift({ libraryDir: deps.libraryDir, files: deps.store?.files }), checkPerson(deps.person), ...checkSheets(deps.libraryDir), ...checkHeard(deps.libraryDir, deps.owner), checkState(deps.stateDir || require("./util/paths").STATE_DIR), checkDisk(deps.stateDir || require("./util/paths").STATE_DIR, config, deps.freeBytes), checkFolder(deps.folder), ...checkMachine(run, deps.machine), await checkRender(config, { measure: measure && !noEngine, run, ...deps.render }), checkHearing({ run, ...deps.hearing }), ...checkPlates(deps.plates), ...checkStudies(deps.studies), ...checkReels(deps.ledger), ...(none ? [] : [checkQuality(deps.settings)]), ...checkConfig(config)];
  if (!none) out.push(...(await checkLogins({ live: logins, ...deps.logins })));
  return out;
}

/** The report: one line per check (a fix under each WARN/FAIL; an INFO line has none) and a summary. */
function report(results) {
  const lines = results.map((r) => `${r.level.padEnd(4)}  ${r.name}${r.detail ? `: ${r.detail}` : ""}${r.fix && r.level !== "PASS" ? `\n      fix: ${r.fix}` : ""}`);
  const n = (l) => results.filter((r) => r.level === l).length;
  lines.push("", `${n("PASS")} passed, ${n("WARN")} warning(s), ${n("FAIL")} failure(s)${n("FAIL") ? ": fix the FAIL lines before a run" : ""}.`);
  return lines.join("\n");
}

// The last doctor's counts, { at, pass, warn, fail }, for the studio's header chip: npm run doctor and the Machine page write it.
const LAST = () => path.join(require("./util/paths").STATE_DIR, "doctor.json");
function saveRun(results, at = new Date().toISOString()) {
  const n = (l) => results.filter((r) => r.level === l).length;
  try { require("./util/json").writeJsonAtomic(LAST(), { at, pass: n("PASS"), warn: n("WARN"), fail: n("FAIL") }); } catch { /* the chip says "not checked" */ }
}
const lastRun = () => { try { const d = JSON.parse(fs.readFileSync(LAST(), "utf8")); return Number.isInteger(d.fail) ? d : null; } catch { return null; } };

module.exports = { saveRun, lastRun, checkPlates, checkStudies, MIN_NODE, runDoctor, report, configProblems, houseRule, houseProblems, formatRule, formShapeProblems, checkConfig, inChannelFile, FILE_FIX, noChannel, NO_CHANNEL, channelInfo, checkPlatformLength, checkEnv, checkToken, checkNode, checkTool, checkGit, checkScripts, SCRIPTS_FIX, checkVcRuntime, checkFfmpegBuild, checkColour, checkEngine, checkClaude, checkClaudeAuth, checkYtDlp, checkStore, checkLift, checkPerson, checkSheets, checkHeard, checkState, checkDisk, checkMachine, checkRender, checkFolder, checkHearing, checkReels, checkQuality, checkLogins, loginsNow, SCHEMA, PROFILE_KEYS, PROFILE_MAX, PERSONA_MAX, STORY_MAX, STORY_LISTS, GOALS, BRIEF_MAX, STAGES };
