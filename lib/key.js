/**
 * The pitch of sound, read in Node from the spectrum (no model, no Python): the key a music track plays in (keyOf) and the
 * note a recorded effect rings on (noteOf). Peaks of the averaged spectrum are folded to pitch classes, as a sound designer
 * finds a track's notes on a spectrum analyser: the reference reel's score read A minor pentatonic over an A1 sub, so a flute,
 * a voice and a glass all landing in those notes sounded one instrument. lib/sfx.js tunes a pitched effect to the nearest
 * note of the film's key, and builds its tonal body and sub thump on them.
 */
const { decodePcm } = require("./util/media");

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const midiOf = (hz) => 69 + 12 * Math.log2(hz / 440);
/** "A4" (MIDI 69; the note's octave is MIDI 12 * (octave + 1)) for a MIDI number, rounded. */
const nameOf = (midi) => `${NAMES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`;
/** The MIDI number of "A4" or "F#7" (a bare "A" is its octave 4); NaN when it is neither. */
function parseNote(name) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)?$/.exec(String(name || "").trim());
  if (!m) return NaN;
  const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  return pc + 12 * ((m[3] === undefined ? 4 : Number(m[3])) + 1);
}

// A track's notes are the pitch classes of its PEAKS_N strongest spectral peaks that stand PROM_DB out of their surroundings
// and sit within PEAK_DB of the strongest, read between LOW and HIGH Hz; its bass root is the strongest of them under BASS_HZ.
const PEAKS_N = 14, PROM_DB = 6, PEAK_DB = 20, LOW = 50, HIGH = 2000, BASS_HZ = 130, AROUND = 100;

/** The averaged (Welch) power spectrum of x at sr: frames of `size` samples, Hann, half overlapped; zero-padded when x is shorter. */
function spectrum(x, sr, size) {
  const { fft } = require("./breakdown");
  const win = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const power = new Float64Array(size / 2);
  const re = new Float64Array(size), im = new Float64Array(size);
  let frames = 0;
  for (let a = 0; a === 0 || a + size <= x.length; a += size / 2) {
    for (let i = 0; i < size; i++) { re[i] = (x[a + i] || 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) power[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  return { power: power.map((p) => p / frames), binHz: sr / size };
}

/**
 * The peaks of a spectrum between lo and hi Hz as [{hz, amp, prom}]: hz refined by a parabola through the peak's log power,
 * amp the amplitude, prom (dB) how far the peak stands over the higher of the lowest points either side of it within AROUND
 * bins (the topographic prominence a spectrum analyser's peak-pick uses, so a noise's bumps stand out of nothing).
 */
function peaksOf({ power, binHz }, lo, hi) {
  const out = [];
  const base = (k, step) => { let m = power[k]; for (let j = k + step, n = 0; j >= 0 && j < power.length && n < AROUND && power[j] <= power[k]; j += step, n++) m = Math.min(m, power[j]); return m; };
  for (let k = Math.max(2, Math.ceil(lo / binHz)); k < Math.min(power.length - 2, Math.floor(hi / binHz)); k++) {
    if (!(power[k] > power[k - 1] && power[k] >= power[k + 1] && power[k] > power[k - 2] && power[k] >= power[k + 2])) continue;
    const a = Math.log(power[k - 1] + 1e-20), b = Math.log(power[k] + 1e-20), c = Math.log(power[k + 1] + 1e-20);
    const d = a - 2 * b + c;
    out.push({ hz: (k + (d < 0 ? (0.5 * (a - c)) / d : 0)) * binHz, amp: Math.sqrt(power[k]), prom: 10 * Math.log10((power[k] + 1e-20) / (Math.max(base(k, -1), base(k, 1)) + 1e-20)) });
  }
  return out;
}

const pcOf = (hz) => ((Math.round(midiOf(hz)) % 12) + 12) % 12;

/**
 * The key of mono `x` at `sr` (a track's window): { notes (the pitch classes of its strongest peaks, 0 = C .. 11 = B,
 * strongest first), tonic (its bass root: the strongest peak under BASS_HZ, else the strongest) }; null for silence.
 */
function keyOfPcm(x, sr) {
  const found = peaksOf(spectrum(x, sr, 16384), LOW, HIGH).filter((p) => p.prom >= PROM_DB).sort((a, b) => b.amp - a.amp);
  if (!found.length) return null;
  const strong = found.slice(0, PEAKS_N).filter((p) => p.amp >= found[0].amp * 10 ** (-PEAK_DB / 20));
  const bass = strong.find((p) => p.hz < BASS_HZ);
  return { notes: [...new Set(strong.map((p) => pcOf(p.hz)))], tonic: pcOf((bass || strong[0]).hz) };
}

/** The key of `file` from `start` for `seconds` (0: to its end): keyOfPcm of its decode, or null when it cannot be read. */
function keyOf(file, { start = 0, seconds = 0 } = {}) {
  try { return keyOfPcm(decodePcm(file, { start, seconds, sr: 11025 }), 11025); } catch { return null; }
}

// An effect has a pitch when its strongest peak stands this many dB over the mean of its spectrum between LOW and NOTE_HIGH
// (a bell, a glass or a sub boom: 30 dB and more; a whoosh, a click or a page has none).
const PITCHED_DB = 30, NOTE_HIGH = 5000;

/**
 * The note a recorded effect rings on: mono `x` at `sr`, its spectrum from `from` (its hit, s) over 0.7 s; { note ("F7"),
 * cents (how far over it, -50..50) }, or null when no peak stands `minDb` over the spectrum's mean (a noise has no note). A bell's strongest partial may
 * sit octaves over its strike: the pitch class is right, the octave is the partial's.
 */
function noteOf(x, sr, from = 0, minDb = PITCHED_DB) {
  const a = Math.max(0, Math.floor(from * sr) - Math.round(0.01 * sr));
  const s = spectrum(x.subarray(a, a + 32768), sr, 32768);
  const top = peaksOf(s, LOW, NOTE_HIGH).reduce((m, p) => (p.amp > (m?.amp ?? 0) ? p : m), null);
  if (!top) return null;
  const band = s.power.slice(Math.ceil(LOW / s.binHz), Math.floor(NOTE_HIGH / s.binHz));
  if (10 * Math.log10((top.amp * top.amp) / (band.reduce((t, p) => t + p, 0) / band.length + 1e-20)) < minDb) return null;
  const midi = midiOf(top.hz);
  return { note: nameOf(midi), cents: Math.round((midi - Math.round(midi)) * 100) };
}

/** A key as the film's tools print it: its notes and its tonic. */
const say = (k) => `${k.notes.map((pc) => NAMES[pc]).join(" ")} (bass root ${NAMES[k.tonic]})`;

module.exports = { say, keyOf, keyOfPcm, noteOf, parseNote, nameOf, NAMES };
