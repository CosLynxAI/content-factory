// The narration, word-timed (data/lyrics.json: lines of words timed from the recording; the name is
// P(doom)'s), with queries to find words by content and by time.
import { smart } from './type';
import { norm } from './wordNorm.js';

export { norm };

export interface Word {
  w: string; // display token (punctuation attached, typographic quotes: don’t, ’cause)
  start: number;
  end: number;
  conf?: number;
  syl?: [number, number][];
  /** filled in by Lyrics: */
  line: number;
  index: number; // index within line
  gi: number; // global word index
}
export interface Line {
  i: number;
  text: string;
  start: number;
  end: number;
  words: Word[];
}

export class Lyrics {
  lines: Line[];
  words: Word[];
  constructor(j: { lines: Omit<Line, 'words'> & { words: Omit<Word, 'line' | 'index' | 'gi'>[] }[] | any[] }) {
    // display text gets curly apostrophes and quotes (the data keeps the typed ones); mono text
    // that wants them straight uses plain()
    this.lines = (j.lines as any[]).map((l, li) => ({
      ...l,
      i: li,
      text: smart(l.text),
      words: (l.words as any[]).map((w, wi) => ({ ...w, w: smart(w.w), line: li, index: wi, gi: 0 })),
    }));
    this.words = this.lines.flatMap((l) => l.words);
    this.words.forEach((w, i) => (w.gi = i));
  }

  static async load(): Promise<Lyrics> {
    const r = await fetch('data/lyrics.json');
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return new Lyrics(await r.json());
    throw new Error('no public/data/lyrics.json (the factory writes it: lib/engineData.js)');
  }

  /** The line being said at t (or null in gaps). */
  lineAt(t: number): Line | null {
    return this.lines.find((l) => t >= l.start && t < l.end) ?? null;
  }
  /** Most recent line that started at or before t. */
  lastLine(t: number): Line | null {
    let best: Line | null = null;
    for (const l of this.lines) if (l.start <= t) best = l;
    return best;
  }
  nextLine(t: number): Line | null {
    return this.lines.find((l) => l.start > t) ?? null;
  }
  linesIn(t0: number, t1: number): Line[] {
    return this.lines.filter((l) => l.end > t0 && l.start < t1);
  }
  /** Lines whose text includes `s` (case-insensitive, straight or curly quotes): finds a line by content. */
  find(s: string): Line[] {
    const q = fold(s);
    return this.lines.filter((l) => fold(l.text).includes(q));
  }
  /** First line containing `s`; throws if missing (fail loudly while authoring). */
  get(s: string, nth = 0): Line {
    const l = this.find(s)[nth];
    if (!l) throw new Error(`lyric not found: ${s}`);
    return l;
  }
  wordAt(t: number): Word | null {
    return this.words.find((w) => t >= w.start && t < w.end) ?? null;
  }
  lastWord(t: number): Word | null {
    let best: Word | null = null;
    for (const w of this.words) if (w.start <= t) best = w;
    return best;
  }
  /**
   * Words whose normalized text matches (wordNorm.js: letters and digits of any script and parentheses, any case: '46%'
   * finds "46%," and "46"; a query of punctuation alone finds none). A query of several words ('sold out') matches them
   * said in a row (punctuation-only tokens skipped; across a line break no more than 0.6 s apart) and gives the first word of each match; one that matches nothing is
   * warned about once.
   */
  findWords(s: string): Word[] {
    const qs = s.split(/\s+/).map(norm).filter(Boolean);
    // (a query of punctuation alone names no word: it would match every punctuation token)
    if (!qs.length) return [];
    if (qs.length === 1) {
      const q = qs[0]!;
      const out = this.words.filter((w) => norm(w.w) === q);
      // (a scene that falls back to a fixed time when its word is missing would otherwise be silently off its word)
      if (!out.length && !warned.has(s)) {
        warned.add(s);
        console.warn(`lyrics: findWords("${s}") found no word "${q}" in the narration (check it against public/data/lyrics.json: the voice may say it differently)`);
      }
      return out;
    }
    const ws = this.words.filter((w) => norm(w.w));
    const out: Word[] = [];
    for (let i = 0; i + qs.length <= ws.length; i++) if (qs.every((q, k) => norm(ws[i + k]!.w) === q && (k === 0 || ws[i + k]!.line === ws[i + k - 1]!.line || ws[i + k]!.start - ws[i + k - 1]!.end <= PHRASE_GAP))) out.push(ws[i]!);
    if (!out.length && !warned.has(s)) {
      warned.add(s);
      console.warn(`lyrics: findWords("${s}") found no "${qs.join(' ')}" said in a row (a phrase matches consecutive words; pass one word to find it alone)`);
    }
    return out;
  }

  /**
   * Spoken progress of a word at time t: 0 before start, 1 after end, linear inside
   * (or piecewise across syllables when available). Use for word-by-word reveals and wipes.
   */
  static wordProgress(w: Word, t: number): number {
    if (t <= w.start) return 0;
    if (t >= w.end) return 1;
    if (w.syl && w.syl.length > 1) {
      const n = w.syl.length;
      for (let i = 0; i < n; i++) {
        const [a, b] = w.syl[i]!;
        if (t < a) return i / n;
        if (t < b) return (i + (t - a) / Math.max(1e-3, b - a)) / n;
      }
      return 1;
    }
    return (t - w.start) / Math.max(1e-3, w.end - w.start);
  }

  /** Progress through a whole line in characters (0..text.length), for per-glyph wipes. */
  static lineCharProgress(l: Line, t: number): number {
    let chars = 0;
    for (const w of l.words) {
      const p = Lyrics.wordProgress(w, t);
      chars += p * w.w.length;
      if (p < 1) break;
      chars += 1; // the space
    }
    return Math.min(chars, l.text.length);
  }
}

/** Queries already warned about (once each). */
const warned = new Set<string>();
/** The longest pause between two words of a phrase said across a line break: past it they are not one phrase. */
const PHRASE_GAP = 0.6;
const fold = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
