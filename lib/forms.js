/**
 * What a reel is: its form. A make's brief picks it (lib/inputs.js: brief.json's `form`, the make's campaign), Autopilot
 * reads the channel's (channel.form; an audience may name its own `form`), and every stage reads it here instead of
 * assuming one: where a reel's subject comes from, its voice, the arc the writer follows, how it ends, how fast its
 * picture changes, what its facts must hold, the bar the judges hold it to, and who may say "I" or "we" in it.
 * Delivery fields, each read in place of a channel-wide value:
 *  - `voice` "narrated" | "none" | "speaker" (the owner's footage speaks) | "any" (a grammar may drop it): `narrated` is
 *    derived from it (every form but "none" has a voice); `lead` is the music field: "voice" (a bed under the voice),
 *    "music" (a track chosen by energy and its drops, the picture cut to its bars) or "both" (lib/music.js chooseTrack);
 *  - `frames` the master frame first, then the other frames, [] = the channel's frame alone; `seconds` [min, max] (lengthOf); `product` the roles the product may take in the story, the spine's `productRole` is one of them ([] = none named);
 *    `brand` "world" (the brand's look holds every frame) | "accent"; `hook` how it opens (HOOKS); `offer` whether the close
 *    may sell (the selling gate); `firstPerson` false | "owner" | "brand" (who may say "I" or "we"); `shelf` the tag its
 *    reference films carry in library/shelf.json; `pick` when a brief points to it (inputs.js asks).
 * The texts are what the prompts say for each form. It requires only the config and lib/channel.js (itself a leaf), so
 * every stage can read it.
 */
const config = require("../config");
const { audienceOf } = require("./channel");

// How a film cut to its music paces itself (the showreel's, the launch film's and the teaser's), and how a product is
// shown by what the brand has: its interface where it has one, else the thing itself in use.
const BARS_PACE = "Each line turns on a downbeat of the music and something new lands on its beats; the one or two lines marked \"hold\" are the only stretches where nothing new lands.";
const IN_USE = "The product in use, in its own world, doing its job with a visible result: for software its own captured interface, used (the cursor glides to the part on its word, clicks, the result appears, a punch-in on what changed); for an object, a place or a service the thing itself in hand, served or done. Full-bleed, or on a plane in the film's space with real light, depth and a camera move; never a flat card where nothing happens. Redrawn as live parts only where no capture shows it, never a static screenshot; its logo is the file config.js names, never redrawn.";
const IN_USE_JUDGE = "is the brand's real thing seen working where the story needs proof (its real interface captured and used, the object in hand, the dish served, the service done; never a redraw of it where a capture shows it), each action with a visible result";

// The hook's clock, as the film checks (lib/filmCheck.js hookNotes) and the cover (lib/agentFinish.js coverAt) read it.
// The claim's last word is said by `claim` s: the first spoken line of the 97 gold studies' beat sheets ends by 2.2 s in
// two thirds of them, by 1.6 s in half, and inside a 1.2-1.6 s window in under a fifth, and a claim said early does no
// harm, so only the late side is held. The picture's own event lands by `event` s (the read time, fixed), against the
// frame at `rise` s (a fade from black has risen by then); the cover (the reel's thumbnail) is taken no earlier than
// `cover` s, when the key words that build as they are said can be up; the first word, as the hand-made hooks measure
// it, by `firstWord` s.
const HOOK = { firstWord: 0.5, claim: 2.2, cover: 1.2, event: 3, rise: 0.5 };

/** How a film opens, by a form's `hook` (what it adds to the hook's fixed points). */
const HOOKS = {
  show: "no question and no address to the viewer: the picture itself states the claim (the product's output, the thing already doing its job), and a first word, when there is one, only names it",
  question: "the question the viewer half-has, in their own words, answered by what the picture shows",
  statement: "one claim stated flat, said and shown at once, that the rest of the film earns",
  mystery: "a withheld thing: what is seen is a fragment that raises what it is, and the film never answers it before its last beat",
};

const FORMS = {
  explainer: {
    name: "explainer",
    // who carries the film, the sound plan's default (the script may change it with a reason): "voice" (the music a steady
    // bed under the narration), "music" (the track up front, the voice on its lines) or "both" (a music-led cold open and
    // tour, the voice on 2-4 lines)
    lead: "voice",
    is: "one cause and effect the viewer did not know, shown working, landing on the reveal",
    // where the subject comes from: "question" = the commission turns raw items into the questions a viewer half-has
    subject: "question",
    voice: "narrated",
    reveal: true, // the steps of how it works, each seen in its line (gate 25)
    use: false, //   the close lands the reveal; something to do is one way, never owed
    facts: "every number, name and quote on screen or in the voice is one of the brief's facts",
    factCount: [3, 8], // the facts the value brief gives (a brief holding fewer than min(2, the first) is thin)
    claims: false, //  the claims gate: no testimonial, rating, price, result, "best" or comparison the facts do not hold
    // who may say "I" or "we" in the voice or the words: "owner" is the owner's own "I", telling their own story (gate 22 and
    // the prompts allow it, and every line's words are held to their story's: the own-words gate); "brand" is "we built /
    // we made" about the brand's own product, still held to the facts; false = the channel never claims it tested or built anything
    firstPerson: false,
    // "" = no arc of its own: the house prompts and the library's story devices shape it (no THE FORM block)
    arc: "",
    close: "the reveal landing: what the viewer now sees that they did not, shown and on screen; a thing to do, check or decide is one way it may land where the reveal hands one, never owed",
    ends: "", // what the last line's key words must name: "product" (its name), "release" (its title), "brand" (from the brief)
    // what the hook's frame 0 shows (the hook's point 2); "" = a thing from the viewer's own world (subject.viewerWorld)
    known: "",
    pace: "", // "" = the house pace
    film: "",
    judge: "",
    // the muted read: what a viewer who saw the film without sound retells; "" = the story, step by step
    read: "",
    frames: [],
    seconds: [30, 120],
    product: [],
    brand: "accent",
    hook: "question",
    offer: false,
    shelf: "explainer",
    pick: "the brief asks how or why something works, or what a viewer should know, check or do about it, and no product is the film's hero",
  },
  product: {
    name: "product",
    lead: "music",
    // (the story picks the product's role: hero, guide or turn, proof or resolve)
    is: "one thing the product does for the viewer, its role chosen by the story (the hero, the guide or turn, the proof or the resolve), seen working in its real interface where the story needs proof, ending on its name and address",
    subject: "product", // config.channel.product: its pages and feeds give the features a reel can show
    voice: "narrated",
    reveal: true, // the feature's steps, each action with its visible result
    use: true, //    try it: the one thing to do with it this week
    facts: "every claim about the product is one of the facts quoted from its own pages; no invented testimonial, rating, price or result",
    factCount: [3, 8],
    claims: true,
    firstPerson: "brand",
    arc: "setup: the moment the viewer needs it; escalation: the product at work, each action and its visible result; climax: what changed for the viewer; resolve: the name and the address. Two example spines: a tour (the result first, then the app chapter by chapter, one task a chapter, what it saves, then try it) and a feature (the after state, then the before, then the one feature doing it, then its name)",
    close: "the product's real logo, its name and its address on screen (the logo as it is, never redrawn)",
    ends: "product",
    // (its own app's capture may open the reel; a capture of its page never is line 1's material, gate 15)
    known: "the product in use at the moment the viewer needs it, in its own world: its real interface (captured from its running app or the owner's recordings) where it has one, else the thing itself in hand",
    pace: "",
    film: IN_USE,
    judge: `Does the viewer feel the before, see the product change the hero's story, and want it; ${IN_USE_JUDGE}; and does the film resolve into the product, ending on the close the brief gives (its name and address by default)?`,
    read: "",
    frames: [],
    seconds: [30, 90],
    product: ["hero", "guide", "turn", "proof", "resolve"],
    brand: "world",
    hook: "show",
    offer: true,
    shelf: "product",
    pick: "the brief is about one thing the product does, or a tour of it, or one feature, and the product's own interface or object is what is shown",
  },
  showreel: {
    name: "showreel",
    lead: "music",
    is: "the craft is the subject: range shown at its extremes, every scene handing on to the next",
    subject: "idea", // an idea from the topic bank or the brand brief: no news, no question
    voice: "none", //  music and effects; the picture is cut to the track's bars
    reveal: false,
    use: false,
    facts: "no claims at all: no client, logo, number or result that the brand brief does not hold",
    factCount: [0, 0], // no facts: the only claims allowed are the brand brief's
    claims: false,
    firstPerson: false,
    arc: "setup: frame 0 a finished picture; escalation: one idea transforming through type, shape, interface, depth or simulation and one organic moment, with one or two held breaths; climax: one transition worth rewinding; button: the end mark",
    close: "the end mark: the brand's name or mark, from the brand brief",
    ends: "brand",
    known: "a finished picture of the idea, made of a thing the viewer knows at a glance",
    // (cut to its track: the house pace's numbers are a narrated film's; this one's beats come from the music)
    pace: BARS_PACE,
    film: "Show range inside one idea: type, shape, interface, depth or simulation, and one organic moment; one transition worth rewinding. No fake clients, logos or metrics.",
    judge: "Does it show range at its extremes, every scene handing on to the next, with one transition worth rewinding, and end on the close the brief gives?",
    read: "Say in at most three sentences what the one idea is and how it transforms, as you would to a friend.",
    frames: [],
    seconds: [30, 60],
    product: [],
    brand: "world",
    hook: "show",
    offer: false,
    shelf: "showreel",
    pick: "the brief asks for a piece of craft, a motion study or one idea that keeps transforming, and sells nothing",
  },
  "launch-story": {
    name: "launch-story",
    lead: "music",
    is: "a short story whose cast carries a release: the world before it, the release arriving, the world after",
    subject: "release", // the product's newest change, from its feeds and pages
    voice: "narrated",
    reveal: false,
    use: true, // what the release lets the viewer do
    facts: "one or two facts at most, woven into the world, each one of the facts quoted from the product's own pages",
    factCount: [1, 2],
    claims: true,
    firstPerson: "brand",
    arc: "setup: the cast's world; inciting: the problem they live with; turn: the release arriving; climax: the world after it; resolve: the release's name. Aim to earn care for a person and the tension they live with before system detail, so the system matters (where the pitch needs permission, a shared past the viewer recognises earns it a hearing); let proof build beat by beat, because seeing beats telling",
    close: "the release's name with the product's real logo and address",
    ends: "release",
    known: "the cast's world: its people, characters or the product's own objects and interface, already acting",
    pace: "",
    film: "The cast acts the story (people, characters, or the product's own objects and interface: readable poses, held moments, timing that lands a laugh). One or two facts, woven into the world.",
    judge: "Does the cast carry the release with readable acting and timing, does the release land as the turn of the story, and does the viewer feel the before, see the release change it, and want it?",
    read: "",
    frames: [],
    seconds: [30, 60],
    product: ["turn", "resolve"],
    brand: "world",
    hook: "show",
    offer: true,
    shelf: "launch-story",
    pick: "the brief tells a short story with a cast in which a release or a change arrives, rather than showing the product working",
  },
  story: {
    name: "story",
    lead: "voice",
    is: "one true story of the owner's own, told in their own words: the problem they lived, what they tried, what it changed, climbing to the raw moment a viewer knows from their own life",
    // config.js channel.stories: a folder of the owner's own stories, one a file, in their own words (written by them);
    // each sentence is a fact
    subject: "story",
    voice: "narrated",
    reveal: false, // a life is not a mechanism: no steps to draw
    use: false, //    the close is its payoff, never advice handed over
    facts: "every line is the owner's own words from their story: shortened, never added to; no detail, feeling, quote or person the story does not hold",
    factCount: [2, 15], // the story's sentences are its facts; a line of the reel uses at most one or two of them
    claims: false,
    firstPerson: "owner",
    arc: "the problem (what was wrong, missing or at stake for them, and why they could not simply fix it), the pursuit (what they believed, tried or avoided, and what really happened), the payoff (what changed: what they now see, do or believe), climbing the depth ladder from safe (the event anyone could tell) through real (what they got wrong and what it cost) to raw (the feeling under it, as one concrete moment), and only as far as their story itself goes",
    close: "the payoff: what changed for them, in their own words, or the open question their story leaves",
    ends: "",
    known: "the one object or place of the story's first moment, already moving, as the viewer knows it from their own life",
    pace: "",
    film: "The owner's own true story, told in their words: each line's picture is the concrete moment, object or action that line holds (the moment before the lesson), never a generic person or an invented scene. The teller and the people of their story may be drawn (never as a real person's likeness the story does not show); a person is also shown well by what they hold, write or leave behind. Nothing on screen that the story does not hold.",
    judge: "Is it true and the owner's own (every line their story's words, nothing added), does it reach the raw rung (the feeling under it, as one concrete moment) without inventing it, and does each lesson come after the moment that taught it?",
    read: "Say in at most three sentences what happened to the teller, what they tried and what it changed, as you would to a friend.",
    frames: [],
    seconds: [30, 90],
    product: [],
    brand: "accent",
    hook: "statement",
    offer: false,
    shelf: "story",
    pick: "the brief is the owner's own true story, in their own words, about something that happened to them",
  },
  launch: {
    name: "launch",
    lead: "music",
    is: "the product's own film: it arrives, is shown working in its own world, and is named, cut to its music with a designed sound on each move",
    subject: "release", // the product's newest change, from its feeds and pages (a brief names its own)
    voice: "narrated", //  a narrator over the music, the key words on screen as type
    reveal: true, //       the feature's steps, each action with its visible result
    use: false, //         the offer is its close, never advice
    facts: "every claim about the product is one of the facts quoted from its own pages or the brief; no invented testimonial, rating, price or result; the offer and the date are the brief's own words",
    factCount: [2, 6],
    claims: true,
    firstPerson: "brand",
    arc: "setup: the product's output or its own world, already moving, opened the way the films it is made like open theirs; escalation: the product at work feature by feature (one action and its visible result a bar), one held breath; climax: the reveal on the music's drop; resolve: the lockup. Example spines, never a template: the result first, then the app chapter by chapter; or the after state, the before, the feature doing it",
    close: "the product's real logo, its name and its address on screen, with the offer or the date the brief gives, held clear (no loop back)",
    ends: "product",
    known: "the product's output or its own world, already moving",
    pace: BARS_PACE,
    film: IN_USE,
    judge: `Is the product the hero, ${IN_USE_JUDGE}; is the film cut to its music with a landing on each move and one held breath; and does it end on the close the brief gives (the product's name, address and the offer or date by default)?`,
    read: "Say in at most three sentences what the product does and how the film shows it, as you would to a friend.",
    frames: ["16:9", "9:16"],
    seconds: [30, 120],
    product: ["hero"],
    brand: "world",
    hook: "show",
    offer: true,
    shelf: "launch",
    pick: "the brief asks to launch, introduce or reveal a product or a release, or its examples are launch films",
  },
  brandfilm: {
    name: "brandfilm",
    lead: "music",
    is: "the brand's worldview through one metaphor: what it refuses, what it builds, and its mark",
    subject: "idea", // an idea from the brand brief: no news, no question
    voice: "narrated", // the founder or a narrator; music under it
    reveal: false,
    use: false,
    facts: "no claims the brand brief does not hold: no client, logo, number, price or result it does not state",
    factCount: [0, 0],
    claims: false,
    firstPerson: "brand",
    arc: "setup: a worldview stated through one metaphor already moving; escalation: what the brand refuses, then what it builds, the metaphor carrying each; climax: the one image that is the brand; resolve: the mark and its line",
    close: "the brand's mark and its line, from the brand brief",
    ends: "brand",
    known: "a finished picture of the brand's world, already moving, made of a thing the viewer knows at a glance",
    pace: "",
    film: "The brand's world, its people and its objects, not its feature list: one metaphor carried through every line, the product small or absent. No fake clients, logos or metrics.",
    judge: "Is it one worldview through one metaphor (what the brand refuses, what it builds), in the brand's own world and look, with no claim its brief does not hold, ending on the close the brief gives (its mark and line by default)?",
    read: "Say in at most three sentences what the brand believes and how the film says it, as you would to a friend.",
    frames: ["16:9", "9:16"],
    seconds: [45, 120],
    product: ["resolve"],
    brand: "world",
    hook: "statement",
    offer: false,
    shelf: "brandfilm",
    pick: "the brief states what the brand believes, refuses or stands for, and does not show a product working",
  },
  testimonial: {
    name: "testimonial",
    lead: "voice",
    is: "a customer's own story in their own words: their problem, the product in their day, their result",
    subject: "product",
    voice: "speaker", // the customer's recording is the A-roll and the voice: the make needs it
    reveal: false,
    use: false,
    facts: "every claim is the customer's own recorded words (each held to the transcript) or one of the product's own facts; nothing the customer did not say",
    factCount: [1, 6],
    claims: true,
    firstPerson: false, // the customer's "I" is their own, said on camera (gate 22 lets a speaker's line through)
    arc: "setup: the customer's own problem in their words; escalation: the product in their day, what they did with it; climax: their result in their words; resolve: the product's name and address",
    close: "the product's name and address after the customer's last word",
    ends: "product",
    known: "the customer on camera, or the thing they hold, already speaking",
    pace: "",
    film: "The customer leads: their footage is the A-roll, cut on their words, and the product is b-roll of it in their hands, in their day. Nothing on screen they did not say or show.",
    judge: "Is it the customer's own story, in their own words (every claim theirs or a fact of the product's), with the product seen in their day and the close the brief gives at the end (its name and address by default)?",
    read: "Say in at most three sentences what the customer's problem was, what they did and what it changed, as you would to a friend.",
    frames: ["9:16", "4:5"],
    seconds: [20, 60],
    product: ["proof", "resolve"],
    brand: "accent",
    hook: "statement",
    offer: true,
    shelf: "testimonial",
    pick: "the brief gives a customer's recording or words and asks for their story, a review or a user's result",
  },
  teaser: {
    name: "teaser",
    lead: "music",
    is: "a withheld reveal: fragments in the brand's world that end on what it is, when and where",
    subject: "release",
    voice: "none",
    reveal: false,
    use: false,
    facts: "no claims but the name, date, time and place the brief gives, each held to the brief",
    factCount: [1, 2],
    claims: true,
    firstPerson: false,
    arc: "setup: a glimpse of the thing, never all of it, already moving; escalation: fragments in the brand's world, a riser; climax: the lockup; resolve: the date, the time and the place",
    close: "the name and the date (and the place) the brief gives, held clear",
    ends: "release",
    known: "a glimpse of the thing, never all of it, already moving",
    pace: BARS_PACE,
    film: "A glimpse at most of the thing, never the whole: fragments in the brand's world cut to a riser, the product small or absent; the name and the date are the only words that land.",
    judge: "Does it withhold (a glimpse, never the whole), build on its music to one lockup, and end on the name and date the brief gives, with no claim the brief does not hold?",
    read: "Say in one or two sentences what it is about and what you want to know next.",
    frames: ["9:16", "16:9"],
    seconds: [6, 20],
    product: ["resolve"],
    brand: "world",
    hook: "mystery",
    offer: true,
    shelf: "teaser",
    pick: "the brief announces something coming soon, an event or a date, and shows only a glimpse of it",
  },
};

// (every form but the silent one has a voice: the readers ask whether there is one at all; `voice` says which)
for (const f of Object.values(FORMS)) f.narrated = f.voice !== "none";

const NAMES = Object.keys(FORMS);

/**
 * The form a reel for this audience takes: the make's (its brief picked it: lib/inputs.js, set on the run's campaign),
 * else the audience's own `form`, else the channel's (Autopilot's default; the onboarding sets it).
 */
function formOf(audience) {
  const name = require("./campaign").get().form || (audience && audience.form) || config.channel.form;
  const form = FORMS[name];
  if (!form) throw new Error(`"${name}" is not a reel form (config.js channel.form: one of ${NAMES.map((n) => `"${n}"`).join(", ")})`);
  return form;
}

/**
 * A narrated form told without a voice, for a story made on a machine that has none (lib/voice.js voiceTier "none":
 * no narration key, and the local voice cannot run): the same story, carried by the music and the on-screen type and
 * cut to the track's beats, as the showreel is.
 */
const unvoiced = (form) => (form.narrated ? { ...form, voice: "none", narrated: false, pace: BARS_PACE } : form);

/**
 * The grammar the target sets (target.json `grammar`, written by the story segment: what the film being matched does): `narrated`, `words` ([min, max] spoken words), `close` and `pace` (text), `use` and `reveal` (booleans); any
 * other key, or a value of the wrong kind, is ignored. Laid over the form so the form's own text is a default.
 */
function withGrammar(form, g) {
  if (!g || typeof g !== "object" || Array.isArray(g)) return form;
  const text = (v) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 600) : null);
  const out = { ...form };
  if (typeof g.narrated === "boolean" && g.narrated !== form.narrated) Object.assign(out, g.narrated ? { voice: form.voice === "none" ? "narrated" : form.voice, narrated: true } : { voice: "none", narrated: false, pace: form.pace || BARS_PACE });
  for (const k of ["close", "pace"]) if (text(g[k])) out[k] = text(g[k]);
  for (const k of ["use", "reveal"]) if (typeof g[k] === "boolean") out[k] = g[k];
  const w = Array.isArray(g.words) ? g.words.map(Number) : [];
  if (w.length === 2 && w.every(Number.isFinite) && w[0] >= 0 && w[1] >= w[0] && w[1] <= 2000) out.words = w;
  return out;
}

/**
 * The form of a story, a slate entry or a ledger item: its audience's (channel.audienceOf; a key config.js does not
 * list throws), with the target's grammar over it (`x.grammar`), told without a voice when the story says so
 * (`narrated: false`, set by the cycle on a voiceless machine). The one choke point every stage reads a form through.
 */
function formFor(x) {
  // (a direct job's own brief names its form; the make's, the audience's and the channel's follow)
  const briefed = x?.brief?.form;
  const grammar = withGrammar(briefed && allowed().includes(briefed) ? FORMS[briefed] : formOf(audienceOf(x)), x?.grammar);
  // (a film that is an ad holds every claim to the facts, whatever its form: lib/campaign.js ad)
  const form = !grammar.claims && require("./campaign").ad() ? { ...grammar, claims: true } : grammar;
  return x?.narrated === false ? unvoiced(form) : form;
}

/**
 * The reel's length as { min, max } seconds: the make's (campaign `seconds`: its brief's or typed in New reel), else the
 * form's `seconds`.
 */
function lengthOf(form) {
  try {
    const ws = process.env.FACTORY_WORKSPACE || "";
    const job = ws && require("path").basename(ws) === "agent-pdoom" ? require("path").dirname(ws) : ws;
    if (job) {
      const brief = JSON.parse(require("fs").readFileSync(require("path").join(job, "brief.json"), "utf8"));
      const own = require("./campaign").spanOf(brief?.seconds);
      if (own) return own;
    }
  } catch { /* no job brief with a length: fall through */ }
  return require("./campaign").get().seconds || { min: form.seconds[0], max: form.seconds[1] };
}

/** The forms a reel on this channel may take: THE HOUSE RULES' (channel.house.forms), else every one, in NAMES' order. */
const allowed = () => { const only = require("./channel").houseOf().forms; return only.length ? NAMES.filter((n) => only.includes(n)) : NAMES; };

module.exports = { FORMS, NAMES, HOOK, HOOKS, allowed, formOf, formFor, lengthOf };
