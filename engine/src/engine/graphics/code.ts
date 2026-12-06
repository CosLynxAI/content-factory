// A model's answer streaming in (agentRun, voice): the bursts it arrives in, pure functions of their input (the factory's tests run them under bun).
import { mulberry32 } from '../util';

// ---- the bursts
//
// A language model's reply arrives in bursts, not at a typist's pace: a few tokens at once, a frame or two
// apart, a longer stall now and then and at each paragraph. The cadence is Remocn's agent-run (MIT,
// registry/remocn/agent-run: tokenizeAgentRun, getAgentRunChunks), its numbers in frames of 30 fps.

/** Chunk sizes 1-6 tokens and gaps 1-4 frames, by weight; a stall of 4-8 frames in 6% of chunks, 2-5 more after a paragraph. */
const CHUNK = { size: [8, 16, 22, 22, 17, 15], gap: [42, 33, 16, 9], stall: 0.06, stallMin: 4, stallSpread: 5, paraMin: 2, paraSpread: 4 };

const isLetter = (ch: string) => /\p{L}/u.test(ch);
const isDigit = (ch: string) => ch >= '0' && ch <= '9';

/**
 * Where each token of a model's text ends (character offsets, ascending): a run of letters, up to three digits
 * (a tokenizer splits "2024" as "202" "4"), or any one other character; the spaces before a token ride with
 * it, and a line end is a token of its own. The last offset is the text's length.
 * @internal
 */
export function tokenEnds(text: string): number[] {
  const ends: number[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === '\n') { ends.push(++i); continue; }
    while (i < text.length && (text[i] === ' ' || text[i] === '\t')) i++;
    if (i < text.length && text[i] !== '\n') {
      if (isLetter(text[i]!)) while (i < text.length && isLetter(text[i]!)) i++;
      else if (isDigit(text[i]!)) { const stop = Math.min(text.length, i + 3); while (i < stop && isDigit(text[i]!)) i++; }
      else i += text.codePointAt(i)! > 0xffff ? 2 : 1;
    }
    ends.push(i);
  }
  return ends;
}

/** The index a draw u (0..1) picks from a list of weights. */
function pick(weights: number[], u: number) {
  let k = u * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) { if (k < weights[i]!) return i; k -= weights[i]!; }
  return weights.length - 1;
}

/**
 * When a model's `text` arrives from t0, burst by burst (seeded by `seed`, default 7): chunks of 1-6 tokens
 * (tokenEnds), each 1-4 frames of `fps` (default 30, the film's: every burst lands on a frame) after the last,
 * a 4-8 frame stall in 6% of them, 2-5 frames more after a paragraph (a chunk never runs past a blank line).
 * Each chunk is {at, end}: from `at` the text shows up to offset `end`. About 55 tokens a second at 30.
 */
export function tokenChunks(text: string, t0: number, o: { seed?: number; fps?: number } = {}): { at: number; end: number }[] {
  const ends = tokenEnds(text), fps = o.fps ?? 30, rnd = mulberry32(o.seed ?? 7);
  const startOf = (k: number) => (k > 0 ? ends[k - 1]! : 0);
  const isNl = (k: number) => k < ends.length && text[startOf(k)] === '\n';
  const out: { at: number; end: number }[] = [];
  let k = 0, frames = 0, para = false;
  while (k < ends.length) {
    // (every draw is taken in the same order on every run: a burst's size, its gap, whether it stalls and how long)
    const size = pick(CHUNK.size, rnd()) + 1, gap = pick(CHUNK.gap, rnd()) + 1, stalls = rnd() < CHUNK.stall, stall = rnd(), extra = rnd();
    let stop = Math.min(ends.length, k + size), cut = false;
    // (a paragraph's blank line ends its chunk; the next one waits a little longer, as a model's does)
    for (let j = k; j < stop; j++) if (isNl(j) && isNl(j + 1)) { stop = j + 2; cut = true; break; }
    if (!cut && isNl(stop - 1) && isNl(stop)) { stop++; cut = true; }
    while (cut && isNl(stop)) stop++;
    if (out.length) frames += gap + (stalls ? CHUNK.stallMin + Math.floor(stall * CHUNK.stallSpread) : 0) + (para ? CHUNK.paraMin + Math.floor(extra * CHUNK.paraSpread) : 0);
    out.push({ at: t0 + frames / fps, end: ends[Math.min(stop, ends.length) - 1]! });
    para = cut;
    k = stop;
  }
  return out;
}
