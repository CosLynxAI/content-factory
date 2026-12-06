/**
 * The film's sound: the narration and the track are verbs the director calls (node run.js voice audition / take, music
 * pick: lib/tools/verbs.js). Each writes its file into the job (voice.json and voice.wav; music.json) and settles the film
 * on it (settle): the film's seconds and the payoff settled once, the storyboard saved, and in the workspace the engine's
 * data (public/data) and voice.json written again; the timeline and the sound verb read the same files back.
 */
const fs = require("fs");
const path = require("path");
const { logger } = require("./util/log");
const music = require("./music");
const store = require("./store");
const director = require("./director");
const { writeJsonAtomic } = require("./util/json");
const { probe } = require("./util/media");

// A take is fitted to the asked length when the reel it times would end more than LENGTH_FIT off its
// length (lib/forms.js lengthOf: the form's, or the make's own): the timeline closes its pauses first, then the lines' words.
const LENGTH_FIT = 0.1;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const list = (x) => (Array.isArray(x) ? x : []);
// (two payoff hits are the same when both are none, or within 10 ms)
const same = (a, b) => (a == null && b == null) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.01);

/** The job's narration as the stages read it ({...take, file, manifestFile}; null with none): voice.json with voice.wav beside it. */
function voiceOf(dir) {
  const take = readJson(path.join(dir, "voice.json"));
  if (!take || !fs.existsSync(path.join(dir, "voice.wav"))) return null;
  return { ...take, file: path.join(dir, "voice.wav"), manifestFile: path.join(dir, "voice.json") };
}

/**
 * The job's track as its music.json records it ({ track, plan }, with its planned music edits), on a track the catalog
 * still has, a live trend this machine made (music.makeTrend), or an Instagram track's bed or recording; null when there
 * is none or it is gone. `seconds`: the film's (the plan's length).
 */
function musicOf(dir, seconds) {
  const played = readJson(path.join(dir, "music.json"));
  if (!played) return null;
  let track = null;
  try { track = music.catalog({ log: (m) => logger.info(m) }).find((t) => t.id === played.id) || null; } catch { /* no bed */ }
  if (!track && String(played.id).startsWith("trend:")) track = music.madeTrend(played.id);
  if (!track && String(played.id).startsWith("file:")) track = music.ownTrack(null, dir);
  // (a trending track plays through its recording; with that gone, no bed)
  if (track?.instagram) track = track.file && fs.existsSync(track.file) ? music.asFile(track) : null;
  if (!track) return null;
  return { track, plan: { start: played.start, seconds, bpm: played.bpm, beats: list(played.beats), bars: list(played.bars), dropAt: played.dropAt ?? null, energy: played.energy, climaxAt: played.climaxAt ?? null, loose: Boolean(played.loose), sections: list(played.sections), ending: played.ending ?? null, edits: list(played.edits) } };
}

/** The words the storyboard's scenes say, as a take records them (voice.json `script`). */
const saidOf = (sb) => require("./voice").scriptOf(sb).map((s) => s.text).join(" ");

/** music.json: the track as the ledger records it, with the plan's grid, form and music edits, and the payoff it was planned on. */
function writeMusic(dir, m) {
  const { musicRecord } = require("./agentFinish");
  writeJsonAtomic(path.join(dir, "music.json"), { ...musicRecord(m), beats: m.plan.beats, bars: m.plan.bars, energy: m.plan.energy, climaxAt: Number.isFinite(m.plan.climaxAt) ? m.plan.climaxAt : null, loose: Boolean(m.plan.loose), sections: m.plan.sections || [], ending: m.plan.ending ?? null, edits: m.plan.edits || [] });
}

/**
 * The track for the film and the part of it a reel of `seconds` plays: `named` (a catalog id, or a live audio trend's
 * "trend:<slug>", made and measured now: music.makeTrend) when it can play, else the best fit (music.chooseTrack: the
 * film's lead, a drop on the payoff, unused lately, the brand's taste), its drop planned onto the payoff's hit
 * (`climaxAt`). The chosen track is downloaded from the library store when it is not on disk; one that
 * cannot be gives way to the next choice. A trending track plays as music.trendingMode() says: "mix", its recording made
 * here and played as a file track; "none" (an ad, a business account), never picked, nor a track from the workspace.
 * `said(line)` hears what was picked. Never throws:
 * without the library, null.
 */
async function pickMusic({ named = "", seconds, climaxAt = null, narrated, lead = null, turns = [], dir, ws = null, said = (m) => logger.info(m) }) {
  try {
    const mode = music.trendingMode();
    // (an ad, licence-clean, and an Instagram business account, which may use only Instagram's commercial music library: no trending track)
    let tracks = music.catalog({ log: (m) => logger.info(m) }).filter((t) => mode !== "none" || !t.instagram);
    if (String(named).startsWith("trend:")) {
      try {
        const made = await music.makeTrend(named, { trends: music.trendTracks({ mode }) });
        if (made.duration < seconds + 2) throw new Error(`it runs ${made.duration} s; the film needs ${seconds + 2}`);
        tracks = [made, ...tracks];
      } catch (e) {
        said(`the trend ${named} cannot play (${String(e.message).slice(0, 160)}); the library's choice plays.`);
      }
    } else if (String(named).startsWith("file:")) {
      // (a track the director took into its workspace: any WAV or MP3, any music; never in an ad nor on an account that may play no commercial music)
      const file = ws ? path.resolve(ws, String(named).slice(5)) : "";
      try {
        if (mode === "none") throw new Error("this film plays only the CC0 library and the owner's own tracks (an ad, or an Instagram business account)");
        if (!file || !require("./util/paths").within(ws, file) || !/\.(wav|mp3|flac|m4a|ogg)$/i.test(file) || !fs.existsSync(file)) throw new Error("it is no sound file in the workspace");
        const own = music.ownTrack(file, dir);
        if (own.duration < seconds + 2) throw new Error(`it runs ${own.duration} s; the film needs ${seconds + 2}`);
        tracks = [own, ...tracks];
        named = own.id;
      } catch (e) {
        said(`${named} cannot play (${String(e.message).slice(0, 160)}); the library's choice plays.`);
      }
    }
    if (!tracks.length) return null;
    let track = null;
    for (let tries = 0; tries < 3 && !track; tries++) {
      const pick = music.chooseTrack({ tracks, seconds, climaxAt: climaxAt ?? Infinity, narrated, lead, recent: music.recentTracks(), named });
      if (!pick) return null;
      if (pick.instagram) {
        // (a live trend's recording is made already: music.makeTrend)
        const got = pick.trend ? pick.file : pick.rel ? await store.ensure(`music/${pick.rel}`) : null;
        if (got) track = music.asFile(pick, got);
      } else if (pick.own ? fs.existsSync(pick.file) : pick.rel ? await store.ensure(`music/${pick.rel}`) : fs.existsSync(pick.file)) track = pick;
      // (a trending recording that cannot be made here says the others will not be either, most often no yt-dlp: those not
      // made yet go too, so the library's tracks get the tries left, never no bed)
      if (!track) tracks = tracks.filter((t) => t !== pick && !(pick.instagram && t.instagram && !store.ready(`music/${t.rel}`)));
    }
    if (!track) return null;
    const plan = music.planWindow(track, { seconds, climaxAt: climaxAt ?? Infinity, turns });
    said(`music "${track.title}"${track.artist ? ` by ${track.artist}` : ""}${named && track.id !== named ? ` (${named} cannot play: the best fit instead)` : ""} from ${plan.start.toFixed(1)} s, ${plan.bpm} bpm${plan.dropAt !== null ? `, drop at ${plan.dropAt.toFixed(1)} s` : ""}.`);
    return { track, plan: { ...plan, climaxAt } };
  } catch (e) {
    said(`music skipped (${e.message}).`);
    return null;
  }
}

/** The film's seconds before its sound is settled again: the lines' beats, or the take's length (director.filmSeconds). */
const secondsFor = (sb, voice) => director.filmSeconds({ ...sb, seconds: 0 }, voice);

/**
 * Settles the film on the job's sound (`dir`): its seconds from the take (an unnarrated film runs whole bars of its track,
 * each line's beats counted again at the track's tempo), the track's window planned again when the length or the payoff
 * moved (the drop on the payoff's hit), the payoff marked, the storyboard saved, and in the workspace `ws`: voice.json
 * and the engine's data. A speaker's own read (its A-roll) joins the job's material. Returns { sb, voice, music, seconds }.
 */
async function settle({ dir, ws = require("./agentWorkspace").workspaceOf(dir) }) {
  const sbFile = path.join(dir, "storyboard.json");
  let sb = readJson(sbFile);
  if (!sb) throw new Error("no storyboard.json in the job");
  const before = Number(sb.seconds) || 0;
  const voice = voiceOf(dir);
  let chosen = musicOf(dir, Number(sb.seconds) || 0);
  let seconds = secondsFor(sb, voice);
  const bpm = chosen ? chosen.plan.bpm : Number(sb.bpm) || 120;
  // (a line's beats are counted at the treatment's bpm: at the track's, the same seconds are other beat counts; an
  // unnarrated film's lines stay whole bars of its music)
  const ratio = bpm / (Number(sb.bpm) || bpm);
  const unvoiced = sb.narrated === false;
  const unit = unvoiced ? 4 : 1;
  const scenes = (sb.scenes || []).map((x) => {
    if (!x) return x;
    const { payoff, ...rest } = x;
    return ratio !== 1 && Number(x.beats) ? { ...rest, beats: Math.max(unit, unit * Math.round((x.beats * ratio) / unit)) } : rest;
  });
  if (unvoiced) seconds = Math.round((scenes.reduce((a, x) => a + (Number(x?.beats) || 0), 0) * 60000) / bpm) / 1000;
  // (the payoff settled afresh: a new take or tempo moves its hit)
  sb = music.markPayoff({ ...sb, seconds, bpm, scenes }, voice);
  const climaxAt = music.payoffOf(sb, voice)?.hit ?? null;
  if (chosen && (!same(chosen.plan.climaxAt, climaxAt) || before !== seconds)) {
    try {
      const plan = { ...music.planWindow(chosen.track, { seconds, climaxAt: climaxAt ?? Infinity, turns: music.turnsOf(sb, voice) }), climaxAt };
      chosen = { track: chosen.track, plan };
      writeMusic(dir, chosen);
    } catch (e) { logger.warn(`Factory: the music's window was not planned again for the film's ${seconds} s (${e.message}).`); }
  }
  if (chosen) {
    chosen.plan.seconds = seconds;
    // (the music edits planned on this take: one per act turn, the ending on the lockup)
    chosen.plan.edits = music.planEdits(chosen.track, chosen.plan, { turns: music.turnsOf(sb, voice), close: music.closeAt(sb, voice), sonic: Boolean(music.sonicOf(sb, voice)) });
    writeMusic(dir, chosen);
  }
  writeJsonAtomic(sbFile, sb);
  // (the speaker's own read comes with its picture: the film's A-roll, on the voice's own timeline)
  if (voice?.aroll && fs.existsSync(voice.aroll)) {
    const assetsFile = path.join(dir, "assets", "assets.json");
    const { width, height } = probe(voice.aroll);
    const aroll = { id: "aroll", kind: "aroll", url: "", title: "the speaker's own footage, cut on their words: the film's A-roll, frame for frame on the narration's timeline (t 0 is the film's 0; its cuts in voice.json \"cuts\")", file: voice.aroll, width, height, seconds: voice.seconds, cuts: voice.cuts };
    const had = list(readJson(assetsFile)).filter((a) => a?.id !== "aroll");
    fs.mkdirSync(path.dirname(assetsFile), { recursive: true });
    writeJsonAtomic(assetsFile, [...had, aroll]);
    if (fs.existsSync(ws)) require("./agentWorkspace").placeAssets(ws, [aroll]);
  }
  if (fs.existsSync(ws)) {
    if (voice) fs.copyFileSync(voice.manifestFile, path.join(ws, "voice.json"));
    else fs.rmSync(path.join(ws, "voice.json"), { force: true });
    require("./filmEngine").writeEngineData(ws, { voice, music: chosen, seconds, sceneCount: (sb.scenes || []).length, lineBeats: unvoiced ? sb.scenes.map((s) => s.beats) : null });
  }
  return { sb, voice, music: chosen, seconds };
}

/**
 * What a take says of its length: "" when the reel it times ends inside the asked length (lib/forms.js lengthOf,
 * LENGTH_FIT either side), else how far off it is and how to fit it, in order: the timeline's closed pauses, then the
 * lines' words in storyboard.json, taken again.
 */
function lengthNote(voice, form) {
  const band = require("./forms").lengthOf(form);
  const ends = voice.seconds + director.VOICE_TAIL + director.END_SLACK;
  const lo = band.min * (1 - LENGTH_FIT), hi = band.max * (1 + LENGTH_FIT);
  if (ends >= lo && ends <= hi) return "";
  const long = ends > hi;
  const off = long ? ends - band.max : band.min - ends;
  const head = `the read runs ${voice.seconds.toFixed(1)} s, so the reel would end at ${ends.toFixed(1)} s against the asked ${band.min}-${band.max} s (${long ? "over" : "under"} by more than ${Math.round(LENGTH_FIT * 100)}%). Fit it in this order: `;
  // (the pauses are the timeline's to close, never opened: only the words fit the length)
  return `${head}node run.js timeline closes the pauses first (it says the film's length); if it is still ${long ? "over" : "under"}, ${long ? `cut about ${Math.ceil(off * require("./voice").measuredRate({ voice: voice.voice, model: voice.model }))} words from the middle lines` : "add to the lines' words"} in storyboard.json (keep the hook and the payoff), then voice take`;
}

/**
 * The narration taken (`voice take`): the audition's winner laid in when the hook is still the one it heard
 * (voice.keptHook, from `ws`), then the read (voice.synthesizeVoice: its fallback order, a script no voice would speak
 * thrown as VOICE_SCRIPT_FAILED), the storyboard saved with the words it read, and the film settled on it. `article`: the
 * job's, for its form's length. { voice (null when no provider made one), cached (the cache held the take: nothing was
 * spent), settled, long (lengthNote) }.
 */
async function take({ dir, ws = require("./agentWorkspace").workspaceOf(dir), article }) {
  const voiceLib = require("./voice");
  const sb = readJson(path.join(dir, "storyboard.json"));
  if (!sb) throw new Error("no storyboard.json in the job");
  const hook = voiceLib.keptHook(sb, ws);
  // ("no voice" is a decision, not a suggestion: nothing is synthesized, and no earlier take poses as this reel's)
  const off = require("./campaign").get().voice === "off";
  if (off) {
    const had = fs.existsSync(path.join(dir, "voice.wav")) || fs.existsSync(path.join(dir, "voice.json"));
    for (const n of ["voice.wav", "voice.json"]) try { fs.renameSync(path.join(dir, n), path.join(dir, `${n}.stale`)); } catch { /* nothing there */ }
    if (had) logger.warn("Factory: the campaign says no voice: an earlier take is moved aside (voice.wav.stale); this reel goes out unnarrated.");
  }
  const voice = off ? null : await voiceLib.synthesizeVoice(sb, dir, hook ? { hook } : {});
  if (!voice) {
    // (a failed retry must not leave the previous take active against a revised script: a pair whose words are not
    // this storyboard's is moved aside, so no later stage reads old narration as the new script's. An unchanged
    // script keeps its take: a transient failure stays a retry, not a loss.)
    const old = readJson(path.join(dir, "voice.json"));
    if (old && String(old.script || "") !== saidOf(sb)) {
      for (const n of ["voice.wav", "voice.json"]) try { fs.renameSync(path.join(dir, n), path.join(dir, `${n}.stale`)); } catch { /* already gone */ }
      logger.warn("Factory: the narration failed and the script has changed since the last take: the old take is moved aside (voice.wav.stale), so nothing reads it as this script's.");
    }
  }
  // (the voice row of the scorecard: how many of the read's measures sit under the gold narrators' 25th percentile)
  const f = voice?.read?.film;
  if (f) require("./scorecard").set("voice", { value: f.why.length, band: { green: [0, 0], amber: [1, 1] }, by: "voice read", note: f.flat ? f.why.join("; ") : `pitch range ${f.pitchRange} st, pace spread ${f.rateSpread} words/s, longest pause ${f.longestGap} s` }, { job: dir });
  // (synthesizeVoice may say line 1 as the audition's winner: the storyboard keeps the words it read)
  writeJsonAtomic(path.join(dir, "storyboard.json"), sb);
  const settled = await settle({ dir, ws });
  return { voice: settled.voice && voice ? settled.voice : null, cached: voice?.cached === true, settled, long: settled.voice ? lengthNote(settled.voice, require("./forms").formFor(article)) : "" };
}

/**
 * The track picked (the board's `music pick`, and the factory's one pick after a board segment that left none): `named`
 * (a catalog id or a live trend's "trend:<slug>"), else the best fit for the film's lead (pickMusic), planned on the payoff the take
 * settled, written to music.json, and the film settled on it. { music (null when the library has none that plays), settled }.
 */
async function pick({ dir, ws = require("./agentWorkspace").workspaceOf(dir), named = "", said }) {
  // (the track the owner chose in New reel is the film's, unless a later pick names another)
  named ||= require("./campaign").get().music;
  const sb = readJson(path.join(dir, "storyboard.json"));
  if (!sb) throw new Error("no storyboard.json in the job");
  const voice = voiceOf(dir);
  const m = await pickMusic({ named, seconds: secondsFor(sb, voice), climaxAt: music.payoffOf(sb, voice)?.hit ?? null, narrated: Boolean(voice), lead: sb.treatment?.sound?.lead || null, turns: music.turnsOf(sb, voice), dir, ws, said });
  if (m) writeMusic(dir, m);
  else fs.rmSync(path.join(dir, "music.json"), { force: true });
  const settled = await settle({ dir, ws });
  return { music: settled.music, settled };
}

module.exports = { musicOf, pickMusic, settle, take, pick, lengthNote };
