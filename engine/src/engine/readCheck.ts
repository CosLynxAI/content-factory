// Reading time: how long each key word and each line of key words stays up, from the type every exported frame
// marks (legible.ts recordShown), the runs of each render page merged by scripts/render.ts. It imports nothing, so
// the renderer runs it in Node on what the pages hand back (legible.ts re-exports it beside the other measures).
// The reference is lemo-opuscar's core/render/readcheck.mjs (MIT, (c) 2026 LemoLab): a text's unbroken run in frame.
import type { ReadRun } from './api';

/** A word or a line stays up at least this long: 0.3 s a word, never under 0.7 s (ENGINE.md section 2). */
export const READ_TIME = { min: 0.7, perWord: 0.3 };
/** Frames a mark may miss inside a run and still be up (a sub-frame's flicker, a frame of a seam). */
const GAP = 2;

type Box = ReadRun['box0'];
const meets = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const need = (words: number) => Math.max(READ_TIME.min, READ_TIME.perWord * words);
/** How long a text must stay up for a muted viewer to read it: what a kit holds its words for, the check's own measure. */
export const readNeed = (text: string) => need(text.split(/\s+/).filter(Boolean).length);
/** b goes on from a: a figure's next value (digits both), or a's text typed on further. */
const related = (a: string, b: string) => (/\d/.test(a) && /\d/.test(b)) || b.startsWith(a);

/**
 * The reading-time reports of a render (`legibility: ...` lines, one a scene, naming the texts no showing of which
 * is up long enough) from every page's runs (`first`..`last`: the frames rendered, `fps`). A text changing in place
 * (a figure rolling or ticking, a line typed on) is one showing: a run that a related one of its entry replaces on
 * the same spot by the next frame goes on as that one. A text shown long once and again briefly (dimmed, moved,
 * shown a second time) has been read: its longest showing counts. A showing cut by the render's own range (`open`:
 * it starts after the film's first frame, or ends before its last) is not measured there.
 * @internal
 */
export function readNotes(runs: ReadRun[], { fps, first, last, open = { start: false, end: false } }: { fps: number; first: number; last: number; open?: { start: boolean; end: boolean } }): string[] {
  const merged = mergeRuns(runs, first, last);
  // a text changing in place goes on as the text that replaces it there, or one of its kind already up there (a
  // second "1 byte" typed on while the first stands: a word's runs are by its text, its box the union of its places)
  const next = new Map<ReadRun, ReadRun>(), taken = new Set<ReadRun>();
  for (const a of merged) {
    const b = merged.filter((r) => r.scene === a.scene && r.key !== a.key && r.from <= a.to + 1 + GAP && r.to > a.to && (meets(a.box1, r.box0) || meets(a.box1, r.box1)) && related(a.text, r.text)).sort((x, y) => x.from - y.from)[0];
    // (one already up before a began keeps its own start: a run that joins it late does not shorten it)
    if (b) { next.set(a, b); if (b.from >= a.from) taken.add(b); }
  }
  const best = new Map<string, { text: string; scene: string; words: number; from: number; up: number }>();
  for (const head of merged.filter((r) => !taken.has(r))) {
    let tail = head;
    while (next.has(tail)) tail = next.get(tail)!;
    if ((open.start && head.from <= first) || (open.end && tail.to >= last)) continue;
    const k = `${tail.scene}|${tail.text}`, up = (tail.to - head.from + 1) / fps, b = best.get(k);
    if (!b || up > b.up) best.set(k, { text: tail.text, scene: tail.scene, words: tail.words, from: head.from, up });
  }
  const short = new Map<string, { text: string; words: number; from: number; up: number }[]>();
  for (const b of best.values()) if (b.up < need(b.words) - 1e-6) short.set(b.scene, [...(short.get(b.scene) ?? []), b]);
  return [...short].map(([sc, ws]) => {
    ws.sort((a, b) => a.from - b.from);
    const where = sc ? ` in [${sc}]` : '', w = ws[0]!;
    if (ws.length === 1) return `legibility: "${w.text}"${where} is up for ${w.up.toFixed(2)} s, from t=${(w.from / fps).toFixed(2)}: a muted viewer reads ${w.words > 1 ? `${w.words} words` : 'a word'} in ${need(w.words).toFixed(1)} s (${READ_TIME.perWord} s a word, never under ${READ_TIME.min} s): hold it longer, land it sooner, or cut it`;
    const named = ws.slice(0, 3).map((x) => `"${x.text}" (${x.up.toFixed(2)} s)`).join(', ') + (ws.length > 3 ? ` and ${ws.length - 3} more` : '');
    return `legibility: ${named}${where} are up too briefly to read, from t=${(w.from / fps).toFixed(2)}: a muted viewer reads ${READ_TIME.perWord} s a word, never under ${READ_TIME.min} s: hold them longer, land them sooner, or cut them`;
  });
}

/** Each key's runs within frames `first`..`last`, merged across the pages (a run cut at a chunk's edge goes on in the next page's chunk). */
function mergeRuns(runs: ReadRun[], first: number, last: number): ReadRun[] {
  const byKey = new Map<string, ReadRun[]>();
  for (const r of runs) {
    const from = Math.max(first, r.from), to = Math.min(last, r.to);
    if (to < from) continue;
    byKey.set(r.key, [...(byKey.get(r.key) ?? []), { ...r, from, to }]);
  }
  const merged: ReadRun[] = [];
  for (const list of byKey.values()) {
    list.sort((a, b) => a.from - b.from);
    let cur: ReadRun | null = null;
    for (const r of list) {
      if (cur && r.from <= cur.to + 1 + GAP) { if (r.to >= cur.to) { cur.to = r.to; cur.box1 = r.box1; } }
      else merged.push((cur = { ...r }));
    }
  }
  return merged;
}

/** The rows a sidecar's type table (typeCells) keeps at most, the earliest, and the least a row is up (s): a word cut sooner is readNotes' to tell. @internal */
export const TYPE_ROWS = { max: 240, min: 0.3 };

/**
 * A row of the type table: a key word or line, its film seconds and where it stood (px [x0, y0, x1, y1]), with its face
 * (a font key), its size (px on screen) and its kind (the mark's: label, monument; a string a scene drew itself is a label)
 * where the mark gave them.
 */
export interface TypeRow { text: string; scene: string; from: number; to: number; box: Box; family?: string; size?: number; kind?: string }

/**
 * Where the type stood, for the sidecar (`typeCells`): each key word and line up at least TYPE_ROWS.min s, from its
 * run's first frame to the end of its last (`fps`; frames `first`..`last`), its box the union of where it stood on
 * those two, earliest first and TYPE_ROWS.max at most. A word of a line up at the same time is its line's row, never
 * one of its own. The factory names each box by its grid's cells (lib/grid.js cellsOf), so the grid stays one table.
 * @internal
 */
export function typeRows(runs: ReadRun[], { fps, first, last }: { fps: number; first: number; last: number }): TypeRow[] {
  return typeRowsCapped(runs, { fps, first, last }).rows;
}

/** typeRows with the cap it hit: { rows, capped } (capped: more measured rows exist than the sidecar keeps). @internal */
export function typeRowsCapped(runs: ReadRun[], { fps, first, last }: { fps: number; first: number; last: number }): { rows: TypeRow[]; capped: boolean } {
  const merged = mergeRuns(runs, first, last);
  const kind = (r: ReadRun) => r.key.charAt(r.scene.length + 1);
  const lines = merged.filter((r) => kind(r) === 'l');
  const inLine = (w: ReadRun) => lines.some((l) => l.scene === w.scene && l.from <= w.to && w.from <= l.to && l.text.split(/\s+/).includes(w.text));
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const kept = merged
    .filter((r) => (r.to - r.from + 1) / fps >= TYPE_ROWS.min - 1e-6 && !(kind(r) === 'w' && inLine(r)))
    .sort((a, b) => a.from - b.from || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  const rows = kept
    .slice(0, TYPE_ROWS.max)
    .map((r) => ({ text: r.text, scene: r.scene, from: r2(r.from / fps), to: r2((r.to + 1) / fps), box: [Math.min(r.box0[0], r.box1[0]), Math.min(r.box0[1], r.box1[1]), Math.max(r.box0[2], r.box1[2]), Math.max(r.box0[3], r.box1[3])].map(Math.round) as Box, ...(r.family ? { family: r.family } : {}), ...(r.size ? { size: r.size } : {}), ...(r.kind ? { kind: r.kind } : {}) }));
  return { rows, capped: kept.length > rows.length };
}
