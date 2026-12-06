#!/usr/bin/env node
/**
 * The gold narrators' band (library/craft/voice-band.json), which lib/voiceRead.js holds every take against: each
 * narrated gold reel's voice (its Demucs vocals stem, lib/hearing.js stemsOf), its words heard by Scribe (through
 * OpenRouter, a few cents a reel), read like a take (pitch range, rate spread between its lines, longest pause), then
 * the 25th, 50th and 75th percentile of each across the reels. A line is a run of words up to a sentence's end or a
 * pause of LINE_GAP. A reel whose vocals hold too little speech (a music-led film, a song) is left out.
 *
 *   node scripts/voice-band.js [--limit n]
 *
 * The owner's (scripts/ never ships); stems and transcripts are kept in state/voice-band/ so a second run is free.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const { STATE_DIR } = require("../lib/util/paths");
const { percentile, ffmpeg } = require("../lib/util/media");
const { stemsOf } = require("../lib/hearing");
const { transcribe } = require("../lib/voiceProviders");
const { readVoice, BAND } = require("../lib/voiceRead");
const { writeJsonAtomic } = require("../lib/util/json");

const LINE_GAP = 0.35;
const WORK = path.join(STATE_DIR, "voice-band");
const NARRATED = /voice-?over|narrat/i;

/** Scribe's words grouped into lines: [{scene, start, end, w}] with scene the line's number. */
function linesOf(words) {
  let scene = 1;
  return words.map((w, i) => {
    const x = { ...w, scene };
    const next = words[i + 1];
    if (next && (/[.?!…]["'’”)]*$/.test(w.w) || next.start - w.end >= LINE_GAP)) scene++;
    return x;
  });
}

async function main() {
  const limit = Number(process.argv[process.argv.indexOf("--limit") + 1]) || Infinity;
  const lib = path.join(__dirname, "..", "library", "videos");
  const films = fs.readdirSync(lib).filter((d) => d.startsWith("gold-") && NARRATED.test(`${fs.readFileSync(path.join(lib, d, "meta.json"), "utf8")}\n${fs.existsSync(path.join(lib, d, "study.md")) ? fs.readFileSync(path.join(lib, d, "study.md"), "utf8") : ""}`));
  const hear = { model: config.voice.alignModel, apiKey: config.keys.openrouter, baseUrl: String(config.advanced.openrouterBaseUrl).replace(/\/+$/, ""), language: null };
  if (!hear.apiKey) throw new Error("Scribe needs OPENROUTER_API_KEY");
  const reads = [];
  for (const slug of films) {
    if (reads.length >= limit) break;
    const dir = path.join(WORK, slug);
    const saved = path.join(dir, "read.json");
    try {
      if (fs.existsSync(saved)) { const r = JSON.parse(fs.readFileSync(saved, "utf8")); if (r.film) reads.push({ slug, ...r }); continue; }
      const video = await require("../lib/store").ensure(`videos/${slug}/video.mp4`);
      const stems = stemsOf(video, dir);
      if (stems.missing) throw new Error(stems.missing);
      const mp3 = path.join(dir, "vocals.mp3");
      if (!fs.existsSync(mp3)) ffmpeg(["-i", stems.vocals, "-ac", "1", "-b:a", "128k", mp3]);
      const tFile = path.join(dir, "transcript.json");
      const heard = fs.existsSync(tFile) ? JSON.parse(fs.readFileSync(tFile, "utf8")) : await transcribe(mp3, hear, 180000);
      fs.writeFileSync(tFile, JSON.stringify(heard));
      const words = heard.words.filter((w) => w.w && Number.isFinite(w.start) && Number.isFinite(w.end) && !/^\(.*\)$/.test(w.w));
      const spoken = words.reduce((a, w) => a + (w.end - w.start), 0);
      if (words.length < 15 || spoken < 6 || !/^en/i.test(heard.language || "en")) { writeJsonAtomic(saved, { skipped: `${words.length} words, ${spoken.toFixed(1)} s spoken, language ${heard.language}` }); continue; }
      const timed = linesOf(words);
      const r = readVoice(stems.vocals, timed, [...new Set(timed.map((w) => w.scene))].map((scene) => ({ scene })), { gold: null });
      writeJsonAtomic(saved, { film: r.film, lines: r.lines.length });
      reads.push({ slug, film: r.film });
      console.log(`${slug}: ${JSON.stringify(r.film)}`);
    } catch (e) {
      console.log(`${slug}: skipped (${e.message})`);
    }
  }
  if (reads.length < 5) throw new Error(`only ${reads.length} narrated gold reels read: no band`);
  const q = (k) => { const v = reads.map((r) => r.film[k]).filter(Number.isFinite); return { p25: +percentile(v, 0.25).toFixed(2), p50: +percentile(v, 0.5).toFixed(2), p75: +percentile(v, 0.75).toFixed(2) }; };
  const out = { n: reads.length, measured: new Date().toISOString().slice(0, 10), pitchRange: q("pitchRange"), rateSpread: q("rateSpread"), longestGap: q("longestGap"), reels: reads.map((r) => r.slug) };
  writeJsonAtomic(BAND, out);
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
