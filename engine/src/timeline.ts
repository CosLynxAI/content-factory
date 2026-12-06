// The edit: which scene plays when. lib/edit.js writes this piece's entries from out/edit.json (node run.js edit):
// shots, not lines, each anchored to a spoken word, a script line, a music beat or another shot, snapped to the beat
// grid where the plan asks, so a new voice take re-derives every cut, never a guessed time. Yours to change after.
import type { TimelineEntry } from './engine/engine';
import type { SceneClass } from './engine/scene';
import type { Lyrics } from './engine/lyrics';
import type { AudioData } from './engine/audio';
// (the tempo builders the edit's shots use: hold, burst... over the entry's picture time; punch: its framing)
import { tempo, hold, ramp, burst, reverse, stutter, punch } from './engine/motion';
// (the kernel seams the edit's joins call as an entry's cut: shader, cover, burn)
import { shader, cover, burn } from './engine/seams';

// Scene modules are discovered lazily so a missing/broken scene never breaks the build.
const modules = import.meta.glob<{ default: SceneClass }>('./scenes/*.ts');
const scene = (name: string) => () => {
  const m = modules[`./scenes/${name}.ts`];
  return m ? m() : Promise.reject(new Error(`scene module not found: scenes/${name}.ts`));
};

export function makeTimeline(ly: Lyrics, au: AudioData): TimelineEntry[] {
  /** The last beat at or before t: cuts land on the grid, never late. */
  const onBeat = (t: number) => Math.max(0, au.timeOfBeat(Math.floor(au.beatAt(t + 0.02))));
  /** Cut for the line containing `q`: on the last beat at or before 0.3 s ahead of its first word. */
  const cut = (q: string, nth = 0) => onBeat(ly.get(q, nth).words[0]!.start - 0.3);
  /**
   * Cut for script line n, placed as cut() is (its section sN starts at its first spoken word, a
   * silent line where the speech before it ends); line 1 starts at 0. A section that is missing
   * falls back to the next scene's start (or the film's end), with a warning.
   */
  const sceneCut = (n: number) => {
    if (n <= 1) return 0;
    const s = au.sections.find((x) => x.name === `s${n}`);
    if (s) return onBeat(s.start - 0.3);
    const later = au.sections.map((x) => ({ k: Number(/^s(\d+)$/.exec(x.name)?.[1]), start: x.start })).filter((x) => x.k > n).sort((a, b) => a.k - b.k)[0];
    console.warn(`timeline: no section s${n} in data/audio.json; scene ${n} starts ${later ? `with s${later.k}` : "at the film's end"}`);
    return later ? onBeat(later.start - 0.3) : au.duration;
  };
  /** The second the `nth` saying of `q` starts (a phrase: its words said in a row); throws when it is never said. */
  const word = (q: string, nth = 0) => {
    const w = ly.findWords(q)[nth];
    if (!w) throw new Error(`timeline: the narration never says "${q}"${nth ? ` a ${nth + 1}th time` : ''}`);
    return w.start;
  };
  /** Script line n's start (its section sN; line 1 at 0), unsnapped. */
  const line = (n: number) => (n <= 1 ? 0 : au.sections.find((x) => x.name === `s${n}`)?.start ?? au.duration);
  /** Music beat n's second. */
  const beat = (n: number) => au.timeOfBeat(n);
  void cut; void sceneCut; void word; void line; void beat;

  const E = (id: string, file: string, start: number, end: number, extra: Partial<TimelineEntry> = {}): TimelineEntry =>
    ({ id, scene: file, load: scene(file), start, end, ...extra });

  return [];
}
