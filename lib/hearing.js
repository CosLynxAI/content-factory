/**
 * A film's sound, heard on this machine, free: its Demucs stems (lib/stems.py: drums, bass, other, vocals), the onsets of
 * each stem to the ms (lib/breakdown.js soundOf), each hit off the voice cut and named by CLAP (what it sounds like, of
 * LABELS) with the pure-tone test (tonal), and the sound strip: a window of the film as one image, its frames left to
 * right over its spectrogram and waveform on the same time axis, every onset a line across all three in its stem's colour.
 * Gold reels are studied with it (scripts/gold-naming.js name: Claude names each moment from its strip), and our own mix is
 * shown to its judge the same way (filmStrip).
 *
 * Where Python, torch or Demucs is missing the stems are skipped with one line and the onsets are the whole mix's; where
 * the CLAP model cannot load, hits go unlabelled with one line. Neither ever throws. The make's preflight checks both
 * first and fetches their models (demucsProblem, clapProblem: lib/preflight.js hearing).
 */
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { spawnSync } = require("child_process");
const { ffmpeg, decodePcm } = require("./util/media");
const { STATE_DIR } = require("./util/paths");
const { logger } = require("./util/log");

const STEMS = ["drums", "bass", "other", "vocals"];
// each stem's colour on a strip, and the whole mix's when there are no stems
const COLOUR = { drums: "red", bass: "dodgerblue", other: "lime", vocals: "gray", mix: "yellow" };
const CLAP = "Xenova/clap-htsat-unfused";
// What CLAP chooses between, and the cue kind each serves (null: none). scripts/sfx-tags.js labels the library and the
// vault's sounds with the same list.
const KIND_OF = {
  "an air whoosh": "whoosh", "a deep cinematic whoosh": "whoosh", "a fast swipe": "swipe",
  "a riser building tension": "riser", "a reversed cymbal swell": "reverse",
  "a cinematic trailer impact hit": "impact", "a drum hit": "impact", "a deep sub bass boom": "boom",
  "a digital glitch": "glitch", "a soft bubble pop": "pop", "a mouse click": "tick", "a mechanical keyboard key": "tick",
  "a notification ding": "ding", "a glass chime": "ding", "a magic sparkle chime": "sparkle", "a camera shutter": "shutter",
  "a cash register": "cash", "a record scratch": "scratch", "a heartbeat": "heartbeat", "paper rustling": "paper",
  "a rubber stamp thud": "stamp", "a tape stopping": "tapestop",
  "a fast whip pan swish": "whip", "a vacuum suction pulling inward": "suck", "a descending downlifter": "downlifter",
  "a massive brass braam": "braam", "a dramatic orchestral stinger": "stinger",
  "a fingertip tap on a touchscreen": "tap", "a switch toggle click": "toggle", "a soft interface hover blip": "hover",
  "an interface scrolling whirr": "scroll", "dragging an item across a screen": "drag", "a bright success jingle": "success",
  "a pencil scribbling on paper": "pen", "hands clapping or slapping": "hand", "cloth rustling": "cloth", "a short sonic logo sting": "logo",
  "quiet room tone": "room", "a low dark ambient drone": "drone", "wind and air ambience": "air",
  "a pure sine beep": null, "a synthesized electronic blip": null, "a cartoon sound effect": null, "music": null, "speech": null,
};
const LABELS = Object.keys(KIND_OF);
// What a bed's own notes sound like, heard as "music" beside its label: as one prompt against a kind's two to seven it never
// won, and a gold reel's bass line was named 77 booms, its faint pad ticks cash registers (the library's own kinds stay right)
const MUSIC = ["a bass note from a song's bass line", "a kick drum in a music beat", "a hi-hat in a drum beat", "a note of a synthesizer melody", "a chord on a soft synth pad", "background music playing"];
// a kind CLAP gives under MIN_SCORE is a guess; a hit quieter than QUIET_DB is the bed's texture or a tail: neither is named
const MIN_SCORE = 0.3, QUIET_DB = -40;
// The hearing's version, in each tagged sound's taggedBy: scripts/sfx-tags.js hears a sound tagged by an older one again. Bump
// it whenever kindOf or tagsOf hears differently.
const HEARING = 4;
// A kind CLAP hears at this share of the winner's score is a second job the sound can do (alsoFits), at most ALSO_MAX of them
const ALSO_ODDS = 0.5, ALSO_MAX = 2;
// A sound is kept in a kind only when CLAP gives that kind at least KEEP_SCORE, or the file's own name says it is
const KEEP_SCORE = 0.5;
// The longest a sound of a kind may run (s): a 5 s drum roll is no impact, and a held bed is no click. Kinds not here: BED_S for a bed
// kind, MAX_HIT_S for any other.
const SHORT = { impact: 2, stamp: 1.5, scratch: 1.5, tick: 1, tap: 1, toggle: 1, hover: 1.2, pop: 1, shutter: 1.5, ding: 3, buzz: 2, cash: 3, stinger: 4, whip: 1.5, glitch: 3 };
const MAX_HIT_S = 6, BED_S = 12;
const BEDS = ["room", "drone", "air"];
/** Whether a sound of `kind` and `seconds` is the length that kind plays (a bed may run BED_S, a hit a few seconds). */
const fits = (kind, seconds) => seconds <= (SHORT[kind] ?? (BEDS.includes(kind) ? BED_S : MAX_HIT_S));
// What a sound file's own name says it is. CLAP alone was sure and wrong on a class of them (whooshes heard as reversed
// swells at 0.5 against 0.44, a ticking clock as a click): a kind its name says wins where CLAP gives it at least
// 1/NAME_ODDS of its winner's score. Never the name alone: a whoosh-to-hit's hit stays an impact (whoosh at 0.03 of it).
const NAMED = {
  whoosh: /\b(whoosh|swoosh|swish|woosh)/, riser: /\b(riser|rise|uplifter)\b/, reverse: /\breverse/, impact: /\b(impact|hit|slam)\b/,
  boom: /\bboom/, glitch: /\bglitch/, pop: /\bpop\b/, tick: /\b(click|mouse)/, shutter: /\bshutter/, ding: /\b(ding|chime|bell)\b/,
  sparkle: /\b(sparkle|shimmer|twinkle)/, cash: /\b(cash|coins?|ka-?ching|cha-?ching)\b/, scratch: /\bscratch/, heartbeat: /\bheart ?beats?\b/,
  paper: /\b(paper|page)\b/, stamp: /\bstamp/, tapestop: /\btape ?stop/, type: /\b(typewriter|typing)\b/, clock: /\b(clock|tick ?tock|ticking|timer)\b/,
  swipe: /\bswipe/, buzz: /\bbuzz/,
  whip: /\bwhip/, suck: /\b(suck|suction|vacuum)/, downlifter: /\b(downlifter|downer|down ?sweep)/, braam: /\bbraam/, stinger: /\b(stinger|sting)\b/,
  tap: /\btap\b/, toggle: /\b(toggle|switch)/, hover: /\bhover/, scroll: /\bscroll/, drag: /\bdrag/, success: /\b(success|achievement|level ?up)\b/,
  pen: /\b(pencil|marker|scribble|handwriting)/, hand: /\b(clap|slap|claps|slaps)\b/, cloth: /\b(cloth|fabric)/, logo: /\blogo/,
  room: /\broom ?tone/, drone: /\b(drone|ambience|ambient)\b/, air: /\bwind\b/,
};
const NAME_ODDS = 8;
// a hit is heard over this much of its stem (s), from just before its onset
const HIT_S = 0.5, PRE_S = 0.025;
// a strip shows at most CELLS frames, each at most CELL_W px wide, over STRIP_W px; the spectrogram and the waveform
const CELLS = 30, CELL_W = 160, STRIP_W = 1920, SPEC_H = 220, WAVE_H = 90;

// The taxonomy (review/sfx-taxonomy.md): each cue kind's family, what a matcher may swap within, and its UCS v8.2.1
// categories, each [CatID, category, subcategory, CLAP prompts]: CLAP picks a sound's category inside its kind.
const FAMILY = {
  whoosh: "air-move", swipe: "air-move", riser: "build", reverse: "build", tapestop: "fall", impact: "hit", stamp: "hit",
  boom: "low-hit", pop: "transient-ui", tick: "transient-ui", shutter: "transient-ui", ding: "tonal-ui", sparkle: "tonal-ui",
  buzz: "tonal-ui", cash: "tonal-ui", type: "train", clock: "train", heartbeat: "train", glitch: "texture", paper: "texture",
  scratch: "texture", meme: "music",
  whip: "air-move", suck: "build", downlifter: "fall", braam: "low-hit", stinger: "hit",
  tap: "transient-ui", toggle: "transient-ui", hover: "transient-ui", scroll: "transient-ui", drag: "transient-ui", success: "tonal-ui",
  pen: "texture", hand: "transient-ui", cloth: "texture", logo: "tonal-ui", room: "bed", drone: "bed", air: "bed",
};
const UCS = {
  whoosh: [["WHSH", "SWOOSHES", "WHOOSH", ["a whoosh of air as something large moves quickly past", "a rushing swoosh of wind that swells and fades"]],
    ["DSGNWhsh", "DESIGNED", "WHOOSH", ["a cinematic whoosh transition sound effect", "a very fast whip pan whoosh"]],
    ["SWSH", "SWOOSHES", "SWISH", ["a short thin swish of a stick through the air", "a quick light swoosh"]]],
  swipe: [["UIMvmt", "USER INTERFACE", "MOTION", ["a finger swiping across a glass screen", "a soft user interface slide sound"]]],
  riser: [["DSGNRise", "DESIGNED", "RISER", ["a rising tension riser building up", "an uplifter that builds to a peak and stops"]]],
  reverse: [["DSGNRise", "DESIGNED", "RISER", ["a reversed cymbal swelling up and stopping abruptly", "a reverse reverb swell sucking into a hit"]]],
  impact: [["DSGNImpt", "DESIGNED", "IMPACT", ["a heavy cinematic impact hit", "a punchy slam hit sound effect", "a sharp hit with a short reverb tail"]]],
  boom: [["DSGNBoom", "DESIGNED", "BOOM", ["a deep low boom felt in the chest", "a trailer boom with a long low tail"]],
    ["DSGNBass", "DESIGNED", "BASS DIVE", ["a sub bass drop sliding down in pitch", "a deep 808 bass drop"]]],
  glitch: [["UIGlitch", "USER INTERFACE", "GLITCH", ["a digital glitch stutter sound effect", "a corrupted data error noise burst"]],
    ["COMStatic", "COMMUNICATIONS", "STATIC", ["bitcrushed broken digital signal static"]]],
  pop: [["TOONPop", "CARTOON", "POP", ["a short cartoon pop", "a playful bloop sound as something appears"]], ["WATRBubl", "WATER", "BUBBLES", ["a soft bubble pop"]]],
  tick: [["UIClick", "USER INTERFACE", "CLICK", ["a single crisp mouse click", "a tiny tick sound", "a light tap on a button"]],
    ["MECHClik", "MECHANICAL", "CLICK", ["a short mechanical button click"]],
    ["CMPTKey", "COMPUTERS", "KEYBOARD & MOUSE", ["a single key pressed on a computer keyboard"]]],
  shutter: [["COMCam", "COMMUNICATIONS", "CAMERA", ["a camera shutter click"]]],
  ding: [["UIAlert", "USER INTERFACE", "ALERT", ["a notification chime with two notes", "a bright ding sound for a correct answer"]],
    ["MUSCChim", "MUSICAL", "CHIME", ["wind chimes ringing", "a bell struck once"]]],
  sparkle: [["MAGShim", "MAGIC", "SHIMMER", ["a magical sparkle shimmer", "a glassy twinkle glint sound"]], ["MUSCChim", "MUSICAL", "CHIME", ["wind chimes ringing", "a glockenspiel note ringing"]]],
  buzz: [["UIBeep", "USER INTERFACE", "BEEP", ["an error buzz sound", "a low wrong answer beep"]]],
  cash: [["OBJCoin", "OBJECTS", "COIN", ["a cash register ka-ching", "coins clinking"]]],
  type: [["CMPTKey", "COMPUTERS", "KEYBOARD & MOUSE", ["fast typing on a computer keyboard"]], ["COMType", "COMMUNICATIONS", "TYPEWRITER", ["an old typewriter typing"]]],
  clock: [["CLOCKTick", "CLOCKS", "TICK", ["a clock ticking"]]],
  heartbeat: [["HMNHart", "HUMAN", "HEARTBEAT", ["a slow heartbeat"]]],
  stamp: [["OBJOffc", "OBJECTS", "OFFICE", ["a rubber stamp thudding on paper"]]],
  paper: [["PAPRHndl", "PAPER", "HANDLE", ["a page being turned"]], ["PAPRFric", "PAPER", "FRICTION", ["paper sliding across a table"]], ["PAPRRip", "PAPER", "RIP", ["paper being torn"]]],
  scratch: [["COMPhono", "COMMUNICATIONS", "PHONOGRAPH", ["a vinyl record scratch"]]],
  tapestop: [["DSGNMisc", "DESIGNED", "MISC", ["audio slowing down to a stop like a tape stop"]]],
  meme: [["MUSCStngr", "MUSICAL", "STINGER", ["a short comedic musical sting"]]],
  whip: [["SWSH", "SWOOSHES", "SWISH", ["a very fast whip pan whoosh", "a sharp crack of air from a whip"]], ["DSGNWhsh", "DESIGNED", "WHOOSH", ["a smash transition whip with a hard tail"]]],
  suck: [["AIRSuck", "AIR", "SUCTION", ["air sucked in with a reverse suction", "a vacuum pulling into a hit"]]],
  downlifter: [["DSGNBass", "DESIGNED", "BASS DIVE", ["a descending downlifter sweep falling in pitch", "a sound sinking down after an impact"]]],
  braam: [["DSGNBram", "DESIGNED", "BRAAM", ["a massive low brass braam horn blast", "an inception style trailer horn"]]],
  stinger: [["DSGNStngr", "DESIGNED", "STINGER", ["a short dramatic stinger sound effect", "a trailer startle hit with a metallic accent"]], ["MUSCStngr", "MUSICAL", "STINGER", ["a short musical sting accent"]]],
  tap: [["UIClick", "USER INTERFACE", "CLICK", ["a soft fingertip tap on a touchscreen", "a light tap on glass"]]],
  toggle: [["MECHSwtch", "MECHANICAL", "SWITCH", ["a soft switch toggle click with a small pitch change", "a light switch flipped on"]]],
  hover: [["UIMvmt", "USER INTERFACE", "MOTION", ["a soft hover blip on a user interface", "a tiny rising interface blip as a cursor passes"]]],
  scroll: [["UIMvmt", "USER INTERFACE", "MOTION", ["an interface scrolling whirr as a list moves", "a mouse wheel scrolling through a page"]]],
  drag: [["UIMvmt", "USER INTERFACE", "MOTION", ["dragging an item across a screen with a soft slide", "a drag and drop interface sound"]]],
  success: [["UIAlert", "USER INTERFACE", "ALERT", ["a bright success completion jingle", "an achievement unlocked chime sequence"]]],
  pen: [["OBJWrite", "OBJECTS", "WRITING", ["a pencil scribbling on paper", "a marker squeaking on a whiteboard", "a pen writing a signature"]]],
  hand: [["FOLYHand", "FOLEY", "HANDS", ["hands clapping once", "a hand slapping a surface", "hands rubbing together"]]],
  cloth: [["FOLYClth", "FOLEY", "CLOTH", ["cloth and fabric rustling", "a jacket sleeve brushing past"]]],
  logo: [["MUSCStngr", "MUSICAL", "STINGER", ["a short bright sonic logo jingle", "a logo reveal sound with a shimmer and a hit"]]],
  room: [["AMBRoom", "AMBIENCE", "ROOM TONE", ["quiet room tone with soft air", "a calm empty room ambience"]]],
  drone: [["DSGNDron", "DESIGNED", "DRONE", ["a low dark ambient drone pad", "a tension drone swelling slowly"]]],
  air: [["AMBAir", "AMBIENCE", "AIR", ["wind and air hiss ambience", "a soft airy atmosphere"]]],
};
// What a sound is made of (the doc's texture words), as CLAP hears it
const TEXTURE = {
  airy: ["air rushing, breathy and airy"], organic: ["a natural organic sound of wood and hands"], digital: ["a digital electronic computer sound"],
  mechanical: ["a mechanical device clicking and clunking"], metallic: ["metal ringing and clanking"], paper: ["paper and cardboard rustling"],
  liquid: ["water and liquid bubbling"], glassy: ["glass ringing clearly"], synth: ["a synthesizer tone"], cartoon: ["a cartoon sound effect"],
};
// a second texture is kept when CLAP hears it at TEXTURE_2ND of the first's score
const TEXTURE_2ND = 0.5;

let clap = null, clapWhy = "";
// each prompt's embedding, and each sound's (by its samples: a sound scored again costs nothing)
const texts = new Map(), audios = new WeakMap();
/**
 * CLAP's score of each class of `classes` ({name: [prompts]}) for mono 48 kHz `x`: the softmax over every prompt, summed
 * per class; null when the model cannot load (said once). Each prompt is embedded once a process and each sound once,
 * so a sound costs one audio pass whatever it is asked.
 */
async function scoresOf(x, classes) {
  if (clapWhy) return null;
  try {
    if (!clap) {
      const T = await import(pathToFileURL(require.resolve("@huggingface/transformers")).href);
      T.env.cacheDir = path.join(STATE_DIR, "models");
      const [tok, proc, model] = await Promise.all([T.AutoTokenizer.from_pretrained(CLAP), T.AutoProcessor.from_pretrained(CLAP), T.ClapModel.from_pretrained(CLAP, { dtype: "q8", device: "cpu" })]);
      // (a short sound padded with silence, never repeated: its default repeat makes one click read as typing)
      proc.feature_extractor.config.padding = "pad";
      clap = { tok, proc, model, scale: 0 };
    }
    const prompts = [...new Set(Object.values(classes).flat())];
    const fresh = prompts.filter((p) => !texts.has(p));
    let audio = audios.get(x);
    const dot = (v) => v.reduce((s, a, i) => s + a * audio[i], 0);
    if (fresh.length || !audio) {
      const out = await clap.model({ ...clap.tok(fresh.length ? fresh : [prompts[0]], { padding: true, truncation: true }), ...(await clap.proc(x)) });
      audio = out.audio_embeds.tolist()[0];
      audios.set(x, audio);
      const made = out.text_embeds.tolist();
      fresh.forEach((p, i) => texts.set(p, made[i]));
      // (the model's own temperature, read off its logits once: cached texts then score as the pipeline scores)
      if (!clap.scale) clap.scale = out.logits_per_audio.tolist()[0][0] / dot(made[0]);
    }
    const logit = Object.fromEntries(prompts.map((p) => [p, clap.scale * dot(texts.get(p))]));
    const top = Math.max(...Object.values(logit));
    const e = Object.fromEntries(prompts.map((p) => [p, Math.exp(logit[p] - top)]));
    const z = Object.values(e).reduce((a, b) => a + b, 0);
    return Object.fromEntries(Object.entries(classes).map(([k, ps]) => [k, ps.reduce((s, p) => s + e[p], 0) / z]));
  } catch (e) {
    clapWhy = String(e.message || e).slice(0, 160);
    logger.warn(`Factory hearing: the CLAP model did not load (${clapWhy}); the sounds go unlabelled.`);
    return null;
  }
}
/** "" when the CLAP model loads and scores here (fetched into state/models now, the first time), else why not. */
const clapProblem = async () => { await scoresOf(new Float32Array(48000), { sound: ["a sound"] }); return clapWhy; };
const best = (scores) => Object.entries(scores).sort((a, b) => b[1] - a[1]);
// (each label as the zero-shot pipeline words it)
const labelPrompt = (l) => `This is a sound of ${l}.`;
// Each cue kind's prompts: its labels' and its UCS categories' (an ensemble: 70% of the vault's named sounds right
// against 59% for the single labels); a label no kind serves is its own class ("-" and the label)
const KIND_PROMPTS = {};
for (const [l, k] of Object.entries(KIND_OF)) (KIND_PROMPTS[k || `-${l}`] ||= []).push(labelPrompt(l));
// (a meme is cued by name, never heard into the kit)
for (const [k, cats] of Object.entries(UCS)) if (k !== "meme") (KIND_PROMPTS[k] ||= []).push(...cats.flatMap((c) => c[3]));
KIND_PROMPTS["-music"].push(...MUSIC);
const PROMPTS = Object.fromEntries([...new Set(Object.values(KIND_PROMPTS).flat())].map((p) => [p, [p]]));
/**
 * What mono 48 kHz `x` is, by CLAP in one pass: { kind (the cue kind whose prompts score highest together, or one its
 * file's `name` says that CLAP hears near it: classOf; null for music, speech, a beep..., or under MIN_SCORE), score
 * (its, 0..1), label (the kind's best of LABELS, or of its own prompts for a kind with none; "music", "speech"... when no
 * kind won), also (the other kinds it can serve: alsoFits), named (the file's name chose the kind) }; null when the model cannot load.
 */
async function kindOf(x, name = "") {
  const s = await scoresOf(x, PROMPTS);
  return s && classOf(s, name ? namedKinds(name, x) : []);
}

/**
 * The cue kinds file name `name` says mono 48 kHz `x` is ("-" and "_" read as spaces). Typing and a clock are a train: a
 * single key or tick cut from one is a tick, so those two are named only where `x` has 3 onsets or more.
 */
function namedKinds(name, x) {
  const ks = Object.keys(NAMED).filter((k) => NAMED[k].test(String(name).toLowerCase().replace(/[-_]+/g, " ")));
  const train = !ks.some((k) => k === "type" || k === "clock") || attributesOf(x).onsets >= 3;
  return ks.filter((k) => train || (k !== "type" && k !== "clock"));
}

/**
 * kindOf's answer from CLAP's score of each of PROMPTS (`s`: {prompt: score}), and `named` (the kinds its file's name
 * says): the best of those CLAP gives 1/NAME_ODDS of its winner's score or more wins, with its own score (the name is
 * the second witness, so MIN_SCORE does not hold it back).
 */
function classOf(s, named = []) {
  const ranked = best(Object.fromEntries(Object.entries(KIND_PROMPTS).map(([kk, ps]) => [kk, ps.reduce((a, p) => a + s[p], 0)])));
  const fused = ranked.find(([kk, v]) => named.includes(kk) && v * NAME_ODDS >= ranked[0][1]);
  const [k, score] = fused || ranked[0];
  // (a kind with no label of its own, typing or a clock, is labelled by its own best prompt, never another kind's label)
  const own = LABELS.filter((l) => KIND_OF[l] === k).map(labelPrompt);
  const label = k.startsWith("-") ? k.slice(1) : (own.length ? own : KIND_PROMPTS[k]).reduce((a, p) => (s[p] > s[a] ? p : a));
  const kind = k.startsWith("-") || (!fused && score < MIN_SCORE) ? null : k;
  // (the kinds a sound can serve as well: those CLAP hears at ALSO_ODDS of the winner's score, none of them a non-cue class)
  const also = kind ? ranked.filter(([kk, v]) => kk !== k && !kk.startsWith("-") && v >= ALSO_ODDS * score && v >= MIN_SCORE / 2).slice(0, ALSO_MAX).map(([kk]) => kk) : [];
  return { kind, score: Math.round(score * 100) / 100, label: label.replace(/^This is a sound of (.*)\.$/, "$1"), also, named: Boolean(fused) };
}

/**
 * What a sound is, measured (the taxonomy's attributes, 48 kHz mono, 2048-sample frames 10 ms apart): onset (its first
 * frame within 40 dB of its loudest), length (onset to its last such frame, s), attackMs (onset to the loudest), tail (the
 * loudest to the end), envelope (impulse: loudest in its first 15%; build: in its last 15%; swell: between; sustain:
 * held within 3 dB over 60%; train: 3 onsets or more), onsets, pitchMove (its brightness over its last third against
 * its first: rising or falling past 20%, else flat), flatness (0 tonal .. 1 noise), centroidHz, lowRatio (its energy
 * under 120 Hz), crestDb and weight (1 light .. 5 huge: its low end and its length).
 */
function attributesOf(x) {
  const { fft } = require("./breakdown");
  const SR = 48000, WIN = 2048, HOP = 480, hz = SR / WIN;
  const frames = Math.max(1, Math.floor((x.length - WIN) / HOP) + 1);
  const win = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
  // (flatness over 50 Hz-12 kHz: an MP3's empty top would read every sound as a pure tone)
  const k0 = Math.ceil(50 / hz), k1 = Math.floor(12000 / hz), kLow = Math.round(120 / hz);
  const rms = [], cen = [], flat = [], low = [], energy = [];
  const re = new Float64Array(WIN), im = new Float64Array(WIN);
  for (let f = 0; f < frames; f++) {
    let s2 = 0;
    for (let i = 0; i < WIN; i++) { const v = x[f * HOP + i] || 0; re[i] = v * win[i]; im[i] = 0; s2 += v * v; }
    rms.push(10 * Math.log10(s2 / WIN + 1e-12));
    fft(re, im);
    let e = 0, c = 0, lg = 0, lo = 0;
    for (let k = k0; k <= k1; k++) { const p = re[k] * re[k] + im[k] * im[k] + 1e-14; e += p; c += p * k * hz; lg += Math.log(p); if (k <= kLow) lo += p; }
    energy.push(e); cen.push(c / e); flat.push(Math.exp(lg / (k1 - k0 + 1)) / (e / (k1 - k0 + 1))); low.push(lo / e);
  }
  const peak = rms.indexOf(Math.max(...rms)), top = rms[peak];
  const on = rms.findIndex((v) => v >= top - 40);
  let end = rms.length - 1;
  while (end > peak && rms[end] < top - 40) end--;
  const act = [];
  for (let f = on; f <= end; f++) if (rms[f] >= top - 30) act.push(f);
  const mean = (arr, fs = act) => { const W = fs.reduce((s, f) => s + energy[f], 0) || 1; return fs.reduce((s, f) => s + arr[f] * energy[f], 0) / W; };
  const third = Math.max(1, Math.floor(act.length / 3));
  const rise = mean(cen, act.slice(-third)) / mean(cen, act.slice(0, third));
  // onsets: a frame 9 dB over the quietest of the 50 ms before it, 50 ms or more after the last
  let onsets = 0;
  for (let f = on, last = -Infinity; f <= end; f++) if (rms[f] >= top - 30 && f - last >= 5 && rms[f] - Math.min(...rms.slice(Math.max(0, f - 5), f).concat(rms[f])) >= 9) { onsets++; last = f; }
  onsets = Math.max(1, onsets);
  const rel = (peak - on) / Math.max(1, end - on);
  const held = act.length > 30 && act.filter((f) => rms[f] >= top - 3).length / act.length >= 0.6;
  let pk = 0, s2 = 0, n = 0;
  for (let i = on * HOP; i < Math.min(x.length, end * HOP + WIN); i++, n++) { pk = Math.max(pk, Math.abs(x[i])); s2 += x[i] * x[i]; }
  const seconds = (end - on) * HOP / SR + WIN / SR, lowRatio = mean(low);
  const r = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
  return {
    onset: r(on * HOP / SR), length: r(seconds), attackMs: Math.round(((peak - on) * HOP / SR) * 1000), tail: r((end - peak) * HOP / SR),
    envelope: onsets >= 3 ? "train" : held ? "sustain" : rel < 0.15 ? "impulse" : rel > 0.85 ? "build" : "swell",
    onsets, pitchMove: rise > 1.2 ? "rising" : rise < 0.8 ? "falling" : "flat",
    flatness: r(mean(flat)), centroidHz: Math.round(mean(cen)), lowRatio: r(lowRatio), crestDb: r(20 * Math.log10(pk / Math.sqrt(s2 / Math.max(1, n)) + 1e-9), 1),
    weight: Math.max(1, Math.min(5, 1 + Math.round(3 * lowRatio + 0.4 * Math.min(seconds, 3)))),
  };
}

/**
 * A sound's tags for the catalogue (mono 48 kHz `x` of cue kind `kind`): attributesOf's, its family, its UCS category
 * (CLAP's pick of the kind's), its texture (CLAP's best word, and a second one heard near it) and taggedBy; with no CLAP
 * model, the first UCS category of its kind and no texture.
 */
async function tagsOf(x, kind, { also = [], stereo = null } = {}) {
  const cats = UCS[kind] || [];
  const s = cats.length > 1 ? await scoresOf(x, Object.fromEntries(cats.map(([id, , , ps]) => [id, ps]))) : null;
  const [id, category, subcategory] = s ? cats.find(([c]) => c === best(s)[0][0]) : cats[0] || [];
  const t = await scoresOf(x, TEXTURE);
  const tex = t ? best(t).filter(([, v], i, all) => i === 0 || (i === 1 && v >= all[0][1] * TEXTURE_2ND)).map(([k]) => k) : [];
  const a = attributesOf(x);
  return { family: FAMILY[kind] || null, ucs: id || null, category: category || null, subcategory: subcategory || null, ...a, intensity: intensityOf(x, a), alsoFits: also, ...(stereo || {}), texture: tex, taggedBy: { hearing: HEARING, clap: t ? CLAP : null } };
}

/**
 * How hard a sound lands, 1 (a tap) to 5 (a trailer hit): the mean of its level at the hit (-36 dB 0 .. -6 dB 1), its
 * weight (attributesOf's, 1-5) and its crest (6 dB 0 .. 24 dB 1).
 */
function intensityOf(x, a = attributesOf(x)) {
  const { loudnessOf } = require("./sfx");
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const k = (clamp((loudnessOf(x) + 36) / 30) + (a.weight - 1) / 4 + clamp((a.crestDb - 6) / 18)) / 3;
  return Math.max(1, Math.min(5, 1 + Math.round(4 * k)));
}

/**
 * A file's stereo image over [start, start + seconds) (0: to the end), decoded as two channels at 48 kHz: { stereo: "mono"
 * (both channels the same), "static" (a fixed image: a stereo pair or a pan), "wide" (the channels barely correlate: a mono
 * fold-down loses it), monoSafe (the fold-down's loudness is within 3 dB of the stereo's) }; {} when it cannot be read.
 */
function stereoOf(file, { start = 0, seconds = 0 } = {}) {
  const { ffmpegBytes } = require("./util/media");
  try {
    const args = [...(start > 0 ? ["-ss", start.toFixed(3)] : []), "-i", file, ...(seconds > 0 ? ["-t", seconds.toFixed(3)] : []), "-ac", "2", "-ar", "48000", "-f", "s16le", "-"];
    const b = ffmpegBytes(args);
    let ll = 0, rr = 0, lr = 0, mm = 0;
    for (let i = 0; i + 3 < b.length; i += 4) {
      const l = b.readInt16LE(i) / 32768, r = b.readInt16LE(i + 2) / 32768;
      ll += l * l; rr += r * r; lr += l * r; mm += ((l + r) / 2) ** 2;
    }
    if (ll + rr < 1e-9) return {};
    const corr = lr / (Math.sqrt(ll * rr) || 1);
    // (the fold-down against the channels' own power: two channels in phase lose nothing, out of phase all of it)
    const foldDb = 10 * Math.log10((mm + 1e-12) / ((ll + rr) / 2 + 1e-12));
    return { stereo: corr > 0.98 && Math.abs(ll - rr) < 0.02 * (ll + rr) ? "mono" : corr < 0.3 ? "wide" : "static", monoSafe: foldDb > -3 };
  } catch { return {}; }
}

/** Whether mono `x` (48 kHz) lands on a held pitch: its loudest onset passes breakdown.soundOf's pure-tone test. */
function tonalOf(x) {
  const { soundOf } = require("./breakdown");
  // (at soundOf's 16 kHz: three samples averaged, the band over 8 kHz left out)
  const lo = Float32Array.from({ length: Math.floor(x.length / 3) }, (_, i) => (x[i * 3] + x[i * 3 + 1] + x[i * 3 + 2]) / 3);
  const onsets = soundOf(lo).onsets;
  return onsets.length ? onsets.reduce((a, o) => (o[3] > a[3] ? o : a))[4] === true : false;
}

const python = () => (process.platform === "win32" ? "python" : "python3");
/**
 * `film`'s four stems as {drums, bass, other, vocals} (WAV paths in `dir`, made once: kept there for the next call), or
 * {missing: why} when Python, torch or Demucs is not here or the split fails.
 */
function stemsOf(film, dir) {
  const out = Object.fromEntries(STEMS.map((s) => [s, path.join(dir, `${s}.wav`)]));
  const tag = path.join(dir, ".source.json");
  // (stems are bound to the exact file they were split from: an updated same-id track re-splits, never reuses)
  const id = (() => { try { const s = fs.statSync(film); return { file: path.resolve(film), size: s.size, mtimeMs: s.mtimeMs }; } catch { return null; } })();
  const same = (() => { try { return id && JSON.stringify(JSON.parse(fs.readFileSync(tag, "utf8"))) === JSON.stringify(id); } catch { return false; } })();
  if (STEMS.every((s) => fs.existsSync(out[s])) && same) return out;
  fs.mkdirSync(dir, { recursive: true });
  const r = spawnSync(python(), [path.join(__dirname, "stems.py"), film, dir], { encoding: "utf8", timeout: 30 * 60 * 1000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) return { missing: `Python is not installed (${r.error.code || r.error.message}): the onsets are the whole mix's` };
  const said = String(r.stdout || "").trim().split("\n").pop();
  if (r.status === 3) return { missing: `${said.replace(/^missing: /, "")} is not installed (npm run setup installs it): the onsets are the whole mix's` };
  if (r.status !== 0 || !STEMS.every((s) => fs.existsSync(out[s]))) return { missing: `the stem split failed (${String(r.stderr || said).trim().slice(-200)}): the onsets are the whole mix's` };
  if (id) try { fs.writeFileSync(tag, JSON.stringify(id)); } catch { /* the next call re-splits */ }
  return out;
}

/**
 * "" when Demucs runs here (stems.py --check: Python, torch and Demucs, its htdemucs weights fetched now the first
 * time), else why not, with its fix.
 */
function demucsProblem() {
  const r = spawnSync(python(), [path.join(__dirname, "stems.py"), "--check"], { encoding: "utf8", timeout: 15 * 60 * 1000, windowsHide: true });
  if (r.error) return `Python is not installed (${r.error.code || r.error.message}; fix: install Python 3, then npm run setup installs Demucs)`;
  const said = String(r.stdout || "").trim().split("\n").pop();
  if (r.status === 3) return `${said.replace(/^missing: /, "")} is not installed (fix: npm run setup installs it)`;
  if (r.status !== 0) return `Demucs did not load its htdemucs model (${String(r.stderr || said).trim().slice(-200)})`;
  return "";
}

/**
 * The hits of `film` (from `from` for `seconds`, 0: to the end): each onset of each stem off the voice (`stems`, stemsOf's;
 * none: the whole mix's) as {t, stem, band, hz, db, tonal, label, kind, score}: kindOf's (null when CLAP cannot load;
 * kind null: music, a beep, speech...; label and kind null for a guess under MIN_SCORE). Vocals' onsets, and a hit under
 * QUIET_DB, are listed unlabelled (the voice is never named).
 */
async function hitsOf(film, { stems = null, from = 0, seconds = 0 } = {}) {
  const { soundOf } = require("./breakdown");
  const sources = stems && !stems.missing ? STEMS.map((s) => [s, stems[s]]) : [["mix", film]];
  const out = [];
  for (const [stem, file] of sources) {
    let x16, x48;
    try { x16 = decodePcm(file, { start: from, seconds, sr: 16000 }); x48 = decodePcm(file, { start: from, seconds, sr: 48000 }); } catch { continue; }
    for (const [t, band, hz, db, tonal] of soundOf(x16, from).onsets) {
      const hit = { t, stem, band, hz, db, tonal: !!tonal, label: null, kind: null, score: null };
      if (stem !== "vocals" && db >= QUIET_DB) {
        const a = Math.max(0, Math.round((t - from - PRE_S) * 48000));
        const seg = x48.subarray(a, Math.min(x48.length, a + Math.round(HIT_S * 48000)));
        const got = seg.length > 2400 ? await kindOf(seg) : null;
        // (a guess under MIN_SCORE names nothing: its best label would read as a sound that is not there)
        if (got) Object.assign(hit, got.score >= MIN_SCORE ? { kind: got.kind, score: got.score, label: got.label } : { score: got.score }, { tonal: tonalOf(seg) });
      }
      out.push(hit);
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * The sound strip of `film` over [a, b] s into `out` (a JPEG): at most CELLS of its frames left to right (every frame at its
 * own rate when they fit; each `cellW` px wide when given), its spectrogram (log frequency) and its waveform under them on the same time axis, and each of
 * `hits` ([{t, stem}]) a line across all three in its stem's COLOUR. { file, cells: [t of each frame], from, to, width }.
 */
function soundStrip(film, [a, b], out, { hits = [], fps = 30, cellW = 0 } = {}) {
  const d = Math.max(0.1, b - a);
  const n = Math.max(1, Math.min(CELLS, Math.round(d * fps)));
  const cw = cellW || Math.min(CELL_W, Math.floor(STRIP_W / n) - (Math.floor(STRIP_W / n) % 2)), w = cw * n;
  const rate = n / d;
  const lines = hits.filter((h) => h.t >= a && h.t <= b).map((h) => `drawbox=x=${Math.min(w - 2, Math.round(((h.t - a) / d) * w))}:y=0:w=2:h=ih:color=${h.colour || COLOUR[h.stem] || "white"}@0.85:t=fill`);
  // (apad: a film whose audio ends before its picture, as an x.com one can by a second, still gets a strip of silence at its end)
  const graph = [
    `[0:v]fps=${rate.toFixed(4)},scale=${cw}:-2,tile=${n}x1[f]`,
    `[1:a]apad=whole_dur=${d.toFixed(3)},aformat=channel_layouts=mono,showspectrumpic=s=${w}x${SPEC_H}:legend=0:fscale=log:color=intensity[s]`,
    `[2:a]apad=whole_dur=${d.toFixed(3)},aformat=channel_layouts=mono,showwavespic=s=${w}x${WAVE_H}:colors=white[wv]`,
    `[f][s][wv]vstack=3${lines.length ? `,${lines.join(",")}` : ""}[o]`,
  ].join(";");
  const at = ["-ss", a.toFixed(3)];
  ffmpeg([...at, "-t", (d + 2 / rate).toFixed(3), "-i", film, ...at, "-t", d.toFixed(3), "-i", film, ...at, "-t", d.toFixed(3), "-i", film, "-filter_complex", graph, "-map", "[o]", "-frames:v", "1", "-q:v", "3", out], { timeoutMs: 120000 });
  return { file: out, cells: Array.from({ length: n }, (_, i) => Math.round((a + (i + 0.5) / rate) * 1000) / 1000), from: a, to: b, width: w };
}

// our own film's strip: ROW_S s a row, ROW_CELLS frames a row
const ROW_S = 10, ROW_CELLS = 20;
// Our cues' lines on it, coloured by the level role each plays at (lib/sfx.js roleOf), so the judge tells a hit from a whoosh.
const ROLE_COLOUR = { hit: "red", move: "cyan", ui: "yellow", foley: "orange", bed: "magenta" };
/**
 * Our own mix `film` (`seconds` long) as one image `out`: ROW_S s a row, each row a sound strip (ROW_CELLS of its frames over
 * its spectrogram and waveform), every one of our sound `cues` ([{t, role}]) a line across the row in its role's colour
 * (ROLE_COLOUR). The rows' files go.
 */
function filmStrip(film, out, { cues = [], seconds }) {
  const rows = [];
  try {
    for (let a = 0; a < seconds - 0.05; a += ROW_S) rows.push(soundStrip(film, [a, Math.min(seconds, a + ROW_S)], `${out}.row${rows.length}.jpg`, { hits: cues.map((c) => ({ t: Number(c.t), colour: ROLE_COLOUR[c.role] || ROLE_COLOUR.ui })), fps: ROW_CELLS / ROW_S, cellW: STRIP_W / ROW_CELLS }).file);
    const pad = rows.map((_, i) => `[${i}:v]pad=${STRIP_W}:ih:0:0:black[p${i}]`).join(";");
    // (vstack takes two inputs or more: a film of one row, 10 s or less, is that row alone)
    const stack = rows.length > 1 ? `${rows.map((_, i) => `[p${i}]`).join("")}vstack=inputs=${rows.length}` : "[p0]null";
    ffmpeg([...rows.flatMap((r) => ["-i", r]), "-filter_complex", `${pad};${stack}[o]`, "-map", "[o]", "-frames:v", "1", "-q:v", "3", out], { timeoutMs: 120000 });
    return out;
  } finally {
    for (const r of rows) fs.rmSync(r, { force: true });
  }
}

/** A hit as a line for a reader: its time, stem, CLAP's label and score, tonal, its band and level. */
const hitLine = (h) => `${h.t.toFixed(3)} s ${h.stem}${h.label ? `: ${h.label} (${h.score})` : ""}${h.tonal ? ", tonal" : ""}, ${h.band} ${h.hz} Hz ${h.db} dB`;

// who names a gold film's moments: Claude reading the strips, CLAP the sounds (a breakdown.json's `heard`)
const NAMER = "claude+clap";

/**
 * Whether the gold film in library folder `dir` is fully heard, the one count the doctor, the naming round, the
 * library gate and the density table share: its breakdown named here (`heard` NAMER), its sound read beside it
 * (lib/soundRead.js sound.json), and its study's sound sections written from that measure (meta.json study.heard).
 */
function fullyHeard(dir) {
  const json = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; } };
  return json("breakdown.json")?.heard === NAMER && Boolean(require("./soundRead").readOf(dir)) && json("meta.json")?.study?.heard === true;
}

module.exports = { NAMER, fullyHeard, stemsOf, demucsProblem, clapProblem, hitsOf, kindOf, namedKinds, HEARING, tonalOf, attributesOf, tagsOf, stereoOf, fits, KEEP_SCORE, BED_S, FAMILY, UCS, TEXTURE, soundStrip, filmStrip, hitLine, ROW_S, ROLE_COLOUR, KIND_OF, LABELS, STEMS, classOf, PROMPTS, NAMED };
