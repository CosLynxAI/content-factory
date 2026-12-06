// What an agent was asked and what it did, replayed as the real run (this channel's core evidence): its run timeline,
// every tool call ticking its true seconds, drawn as a glass window (graphics/screens.ts glass) over the agent's own
// capture or the glass ground. Neutral (never a platform's own colours or logo: the real capture behind it is the
// real material), set for a phone (type 40 px and up, a window about 840 px wide), its words above the caption band
// and only wordless picture under it, every step timed from the source.
//
//   const run = { prompt: 'Why did checkout drop?', steps: [{ name: 'Run SQL', detail: 'conversion by browser', secs: 2.3 }], answer };
//   agentRun(c, [90, 250, 840, 1480], tf, said('asked'), run, { compression: 3 });
//
// The run's timing and its token bursts follow Remocn's agent-run (MIT, registry/remocn/agent-run:
// getAgentRunTimeline, getAgentRunSpinner).
import { F, font } from '../type';
import { markCanvas } from '../legible';
import { rgba } from '../palette';
import { clamp, lerp, ease, EASE } from '../util';
import { logEnter } from '../motionlog';
import { READ_FOOT } from '../spoken';
import { swatch, typeColor, type Surface } from './swatch';
import { tokenChunks } from './code';
import { panel, type UiTheme } from './screens';
import { uiMark } from './source';
import { castShadow } from './shadow';

type Rect = [number, number, number, number];
type Chunks = { at: number; end: number }[];
/** The space before the paused clock includes the gap and the measured label itself.
 * @internal */
export const pausedTitleReserve = (labelWidth: number) => 60 + labelWidth;

/** One frame at 30 fps: the numbers below are Remocn's, counted in frames. */
const FR = 1 / 30;

function fitText(c: CanvasRenderingContext2D, text: string, maxW: number) {
  const chars = Array.from(text);
  while (chars.length && c.measureText(chars.join('') + '…').width > maxW) chars.pop();
  return chars.length < Array.from(text).length ? `${chars.join('')}…` : text;
}

/** The colours the run is drawn in (functions of alpha): the swatch, a raised surface, quiet type. */
function tones(on: Surface) {
  const sw = swatch(on), dark = on !== 'bone';
  return {
    ...sw,
    raised: (a = 1) => (dark ? rgba('bone', 0.085 * a) : rgba('ink', 0.06 * a)),
    muted: (a = 1) => rgba(dark ? 'ash' : 'graphite', a),
  };
}
type Tones = ReturnType<typeof tones>;

/** Real seconds as an agent's UI shows them: '4.2s' under a minute, '2m 05s' over it.
 * @internal */
export function formatSecs(s: number) {
  // (rounded to the tenth first, so 59.97 reads '1m 00s', never '60.0s')
  const v = Math.round(Math.max(0, Number.isFinite(s) ? s : 0) * 10) / 10;
  if (v < 60) return `${v.toFixed(1)}s`;
  const m = Math.floor(v / 60);
  return `${m}m ${String(Math.floor(v - m * 60)).padStart(2, '0')}s`;
}

// ---------------------------------------------------------------- text set inside a UI

interface Run { text: string; kind: 'text' | 'bold' | 'code' | 'cite'; at: number }
interface Piece { text: string; kind: Run['kind']; at: number; x: number; w: number }
interface Line { pieces: Piece[]; y: number; h: number; at: number; bullet?: boolean; heading?: boolean; indent: number }

/** A line's inline marks (**bold**, `code`, [1] citations) as runs, each with the raw offset of its first character. */
function inline(line: string, off: number): Run[] {
  const out: Run[] = [], re = /\*\*(.+?)\*\*|`([^`]+)`|\[(\d+)\]/g;
  let i = 0, m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > i) out.push({ text: line.slice(i, m.index), kind: 'text', at: off + i });
    if (m[1] !== undefined) out.push({ text: m[1], kind: 'bold', at: off + m.index + 2 });
    else if (m[2] !== undefined) out.push({ text: m[2], kind: 'code', at: off + m.index + 1 });
    else out.push({ text: m[0], kind: 'cite', at: off + m.index });
    i = m.index + m[0].length;
  }
  if (i < line.length) out.push({ text: line.slice(i), kind: 'text', at: off + i });
  return out;
}

/** The face each kind of run is set in, at the body's size. */
const faceOf = (kind: Run['kind'], size: number, heading = false) =>
  kind === 'code' ? font(F.mono(500), Math.max(40, Math.round(size * 0.9))) : font(F.grotesk(100, kind === 'bold' || heading ? 700 : 500), size);

/**
 * Text wrapped into lines of `maxW` px (a model's answer: '## ' a heading, '- ' a bullet, a blank line a
 * paragraph's gap, inline **bold**, `code` and [n]), each piece keeping the raw offset of its first character
 * so the stream can reveal it. y runs from 0.
 */
function wrap(c: CanvasRenderingContext2D, text: string, size: number, maxW: number, lead = 1.32): { lines: Line[]; h: number } {
  const lines: Line[] = [];
  let y = 0, off = 0;
  for (const raw of text.split('\n')) {
    const heading = raw.startsWith('## '), bullet = raw.startsWith('- ');
    const body = heading ? raw.slice(3) : bullet ? raw.slice(2) : raw, skip = raw.length - body.length;
    if (!body.trim()) { y += size * 0.5; off += raw.length + 1; continue; }
    const s = heading ? Math.round(size * 1.08) : size, indent = bullet ? s * 1.1 : 0, lh = s * lead;
    let cur: Piece[] = [], x = 0, first = true;
    // (a bullet's dot goes on its first line only)
    const flush = () => { if (cur.length) { lines.push({ pieces: cur, y, h: lh, at: cur[0]!.at, bullet: bullet && first, heading, indent }); y += lh; first = false; } cur = []; x = 0; };
    for (const r of inline(body, off + skip)) {
      c.font = faceOf(r.kind, s, heading);
      let at = r.at;
      for (const word of r.text.split(/(?<= )/)) {
        const parts: string[] = [];
        let part = '';
        for (const ch of Array.from(word)) { if (part && c.measureText(part + ch).width > maxW - indent) { parts.push(part); part = ''; } part += ch; }
        if (part) parts.push(part);
        for (const segment of parts) {
        const w = c.measureText(segment).width, bare = c.measureText(segment.trimEnd()).width;
        if (x > 0 && x + bare > maxW - indent) flush();
        // (a line never starts on the space a wrap broke at)
        const lead0 = x === 0 ? segment.length - segment.trimStart().length : 0, t = segment.slice(lead0);
        if (t) cur.push({ text: t, kind: r.kind, at: at + lead0, x: indent + x, w: x === 0 ? c.measureText(t).width : w });
        x += x === 0 ? c.measureText(t).width : w;
        at += segment.length;
        }
      }
    }
    flush();
    off += raw.length + 1;
    y += heading ? size * 0.2 : 0;
  }
  return { lines, h: y };
}

/** When the stream reaches raw offset i (the chunk that brings it), Infinity if never. */
function arrival(chunks: Chunks, i: number) {
  let lo = 0, hi = chunks.length - 1, at = Infinity;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (chunks[m]!.end > i) { at = chunks[m]!.at; hi = m - 1; } else lo = m + 1; }
  return at;
}

/**
 * Lines drawn as their stream reaches them (top-left at x, y): each piece shows the characters that have
 * arrived, fading up over 5 frames from its chunk (a model's text lands in bursts, never popping or typing);
 * a line fully in is marked for the legibility check. Returns the lowest line drawn (its bottom), or y.
 */
function drawLines(c: CanvasRenderingContext2D, lines: Line[], x: number, y: number, t: number, chunks: Chunks | null, size: number, k: Tones, o: { tone?: (a?: number) => string; on: Surface; clip?: [number, number] }) {
  let bottom = y;
  const shown = chunks ? chunks.filter((ch) => ch.at <= t).pop()?.end ?? 0 : Infinity;
  for (const ln of lines) {
    const top = y + ln.y;
    if (o.clip && (top + ln.h < o.clip[0] || top > o.clip[1])) continue;
    if (chunks && arrival(chunks, ln.at) > t) break;
    // (a line scrolling under the window's head fades out by the time half of it is gone: Remocn's mask)
    const f = o.clip ? clamp((top + ln.h * 0.5 - o.clip[0]) / (ln.h * 0.5)) : 1;
    if (f <= 0) { bottom = top + ln.h; continue; }
    const s = ln.heading ? Math.round(size * 1.08) : size, base = top + ln.h * 0.5 + s * 0.36;
    if (ln.bullet) { c.fillStyle = k.type(0.85 * f); c.beginPath(); c.arc(x + s * 0.32, top + ln.h * 0.5, s * 0.12, 0, Math.PI * 2); c.fill(); }
    let whole = true;
    for (const p of ln.pieces) {
      const n = Math.max(0, Math.min(p.text.length, shown - p.at));
      if (n <= 0) { whole = false; break; }
      if (n < p.text.length) whole = false;
      const a = (chunks ? ease.outCubic(clamp((t - arrival(chunks, p.at)) / (5 * FR))) : 1) * f;
      if (a < 1) whole = false;
      const txt = p.text.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
      c.font = faceOf(p.kind, s, ln.heading);
      if (p.kind === 'code') { c.fillStyle = k.raised(1.4 * a); c.beginPath(); c.roundRect(x + p.x - 6, top + ln.h * 0.12, c.measureText(txt).width + 12, ln.h * 0.76, 8); c.fill(); }
      c.fillStyle = p.kind === 'cite' ? k.accentType(a) : (o.tone ?? k.type)(a);
      c.fillText(txt, x + p.x, base);
    }
    if (whole && (!o.clip || (top >= o.clip[0] && top + ln.h <= o.clip[1]))) {
      const last = ln.pieces[ln.pieces.length - 1]!;
      markCanvas(c, { text: ln.pieces.map((p) => p.text).join(' '), box: [x + ln.pieces[0]!.x, base - s * 0.74, x + last.x + last.w, base + s * 0.2], color: typeColor(o.on, (o.tone ?? k.type)(1)), family: ln.heading ? F.grotesk(100, 700) : F.grotesk(100, 500), kind: 'label', size: s });
    }
    bottom = top + ln.h;
  }
  return bottom;
}

/** A line cut to `maxW` px with an ellipsis (a tool's arguments, a source's name). */
function fit(c: CanvasRenderingContext2D, s: string, maxW: number) {
  if (c.measureText(s).width <= maxW) return s;
  const cs = Array.from(s);
  let n = cs.length;
  while (n > 1 && c.measureText(cs.slice(0, n).join('') + '…').width > maxW) n--;
  return cs.slice(0, n).join('') + '…';
}

/** A mono line wrapped at its spaces to `maxW` px (a word wider than that broken at the width): a terminal wraps a long line, it never hides its end. */
function wrapMono(c: CanvasRenderingContext2D, s: string, maxW: number) {
  const out: string[] = [];
  let cur = '';
  for (const word of s.split(/(?<= )/)) {
    if (cur.trim() && c.measureText((cur + word).trimEnd()).width > maxW) { out.push(cur.trimEnd()); cur = ''; }
    cur += word;
    while (cur.length > 1 && c.measureText(cur.trimEnd()).width > maxW) {
      const cs = Array.from(cur);
      let n = cs.length;
      while (n > 1 && c.measureText(cs.slice(0, n).join('')).width > maxW) n--;
      out.push(cs.slice(0, n).join('')); cur = cs.slice(n).join('');
    }
  }
  if (cur.trim() || !out.length) out.push(cur.trimEnd());
  return out;
}

// ---------------------------------------------------------------- an agent's run, on its true clock

/** One tool call of an agent's run, every field from the source (its log, its transcript, a screenshot). */
export interface AgentStep {
  /** What the tool did, as the log names it ('Search logs', 'Run SQL'). */
  name: string;
  /** Its arguments or its target, set in mono ('DROP TABLE users;'). */
  detail?: string;
  /** How long it really took (s): its row's timer counts it while the film runs it `compression` times faster. */
  secs: number;
  /**
   * The film time it starts on (said(w)): the run between this and the moment pinned before it (its start, or
   * another step's `at`) is stretched or squeezed to land it there, the clocks still reading real seconds.
   */
  at?: number;
  /** Lines it printed (a result, a log line: '3 rows deleted'), each whole as a terminal prints it, through its run, the last as it returns. */
  log?: string[];
  /** The sources it read: a chip each, as many as fit on a row, then '+n'. */
  sources?: string[];
  /** It failed: an x in the accent where the check would be. */
  fail?: boolean;
}

/** An agent's run as its source records it: what it was asked, its plan, its tool calls and its answer. */
export interface AgentRun {
  /** The window's title (default 'Agent'). */
  title?: string;
  prompt: string;
  /** The steps it said it would take, streamed while it thinks. */
  plan?: string[];
  /** How long it really thought before its first tool (s); default the film's thinking time times the compression. */
  think?: number;
  steps: AgentStep[];
  /** Its answer: '## ' a heading, '- ' a bullet, **bold**, `code`, [n] a citation. */
  answer: string;
  /** The film time its answer starts streaming on (said(w)); pinned as a step's `at` is. */
  answerAt?: number;
}

/** A stretch of the run on the film's clock and on the real one. */
interface Seg { kind: 'send' | 'think' | 'gap' | 'tool' | 'answer'; from: number; to: number; realFrom: number; real: number; step?: number }

/** The run's moments on the film's clock (s), and its real clock read at any film time. */
export interface AgentTimes {
  /** The prompt's bubble lands (t0 + 0.47 s), and the run's clock starts. */
  sent: number;
  /** Thinking: the status and the plan streaming. */
  think: [number, number];
  /** The plan's bursts, from think[0] + 14 frames (empty without a plan). */
  plan: Chunks;
  /** Each tool call's span. */
  tools: [number, number][];
  /** The answer streaming, and its bursts. */
  answer: [number, number];
  answerChunks: Chunks;
  /** When the run is over (the answer's last burst). */
  end: number;
  /** The real seconds the run takes in all. */
  total: number;
  segs: Seg[];
}

/** The real clock (s since the run began) at film time t: each stretch maps its film span onto its real one. */
export function agentClock(times: AgentTimes, t: number) {
  if (!(t > times.sent)) return 0;
  for (const s of times.segs) if (s.to > s.from && t < s.to && t >= s.from) return s.realFrom + ((t - s.from) / (s.to - s.from)) * s.real;
  return t < times.segs[0]!.from ? 0 : times.total;
}

/**
 * When everything in an agent's run happens on the film's clock, from t0 (the prompt sent: its bubble lands
 * 0.47 s later and the run's clock starts): thinking for 14 frames plus the plan's stream plus 8; each tool
 * 5 frames after the last, running round(secs / (compression / 30)) frames, held to 12-120 (0.4-4 s: a long
 * call is squeezed, a quick one still reads), while its row's timer reads its real seconds; the answer 8
 * frames later, streaming in tokenChunks bursts. A step's `at` (or the answer's `answerAt`) pins its start
 * to its word: the stretch since the last pinned moment is scaled to land it (never under 0.35 of its
 * natural pace; the BROWSER LOG says when a word comes too soon). The film runs `compression` (default 3)
 * times faster than the source, and every clock still says real seconds.
 */
export function agentRunTimes(run: AgentRun, t0: number, o: { compression?: number; seed?: number } = {}): AgentTimes {
  const comp = clamp(o.compression ?? 3, 0.25, 20), per = comp / 30, seed = o.seed ?? 7;
  const planText = (run.plan ?? []).join('\n');
  const planNatural = planText ? tokenChunks(planText, 0, { seed: seed + 1 }) : [];
  const answerNatural = tokenChunks(run.answer, 0, { seed });
  const last = (ch: Chunks) => (ch.length ? ch[ch.length - 1]!.at + FR : 0);
  // the stretches at their natural length (film s) with their real seconds
  const segs: { kind: Seg['kind']; dur: number; real: number; step?: number; pin?: number }[] = [];
  const thinkDur = 14 * FR + last(planNatural) + 8 * FR;
  segs.push({ kind: 'send', dur: 0.47, real: 0 });
  segs.push({ kind: 'think', dur: thinkDur, real: run.think ?? thinkDur * comp });
  run.steps.forEach((s, i) => {
    segs.push({ kind: 'gap', dur: 5 * FR, real: 5 * FR * comp });
    if (!(s.secs >= 0)) console.warn(`agentRun: no real duration for '${s.name}' (secs: the seconds the source says it took)`);
    const secs = s.secs >= 0 ? s.secs : 1;
    segs.push({ kind: 'tool', dur: clamp(Math.round(secs / per), 12, 120) * FR, real: secs, step: i, pin: s.at });
  });
  segs.push({ kind: 'gap', dur: 8 * FR, real: 8 * FR * comp });
  segs.push({ kind: 'answer', dur: Math.max(FR, last(answerNatural)), real: Math.max(FR, last(answerNatural)) * comp, pin: run.answerAt });
  // pinned starts: the stretch since the last pinned moment (the run's own start after the bubble) scaled to land each
  let pinned = 1, pinT = t0 + 0.47;
  segs.forEach((s, i) => {
    if (s.pin === undefined || !Number.isFinite(s.pin) || i < 2) return;
    const natural = segs.slice(pinned, i).reduce((a, x) => a + x.dur, 0);
    let k = natural > 0 ? (s.pin - pinT) / natural : 1;
    if (k < 0.35) { console.warn(`agentRun: '${s.step !== undefined ? run.steps[s.step]!.name : 'the answer'}' is said ${(pinT + natural * 0.35 - s.pin).toFixed(2)} s before the run can reach it: say it later or pin fewer steps`); k = 0.35; }
    for (let j = pinned; j < i; j++) segs[j]!.dur *= k;
    pinned = i; pinT = t0 + 0.47 + segs.slice(1, i).reduce((a, x) => a + x.dur, 0);
  });
  let at = t0, real = 0;
  const out: Seg[] = segs.map((s) => {
    const seg: Seg = { kind: s.kind, from: at, to: at + s.dur, realFrom: real, real: s.real, step: s.step };
    at += s.dur; real += s.real;
    return seg;
  });
  const think = out[1]!, answer = out[out.length - 1]!;
  return {
    sent: t0 + 0.47,
    think: [think.from, think.to],
    // (the plan streams from 14 frames into the thinking, at the pace the thinking was stretched or squeezed to)
    plan: planNatural.map((ch) => ({ at: think.from + (14 * FR + ch.at) * ((think.to - think.from) / thinkDur), end: ch.end })),
    tools: out.filter((s) => s.kind === 'tool').map((s) => [s.from, s.to]),
    answer: [answer.from, answer.to],
    answerChunks: answerNatural.map((ch) => ({ at: ch.at + answer.from, end: ch.end })),
    end: answer.to,
    total: real - out[0]!.real,
    segs: out,
  };
}

/** A tool's status glyph at t: spinning while it runs (a turn every 12 frames), the arc closing over 8 frames as it ends, then a check (or an x) drawn in. */
function statusGlyph(c: CanvasRenderingContext2D, x: number, y: number, r: number, t: number, [from, to]: [number, number], k: Tones, fail = false) {
  const since = t - to, spin = clamp(t - from, 0, to - from);
  const settle = clamp(since / (8 * FR)), coast = (2 * Math.PI / (12 * FR)) * 8 * FR * (settle - settle * settle / 2);
  const angle = (spin / (12 * FR)) * 2 * Math.PI + coast - Math.PI / 2;
  const arc = 0.28 + 0.72 * EASE.enter(clamp(since / (8 * FR))), done = clamp(since / (8 * FR));
  c.save();
  c.lineWidth = Math.max(3, r * 0.22); c.lineCap = 'round'; c.lineJoin = 'round';
  if (done < 1) {
    c.strokeStyle = k.rule(0.5 * (1 - done)); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = k.accent(1); c.beginPath(); c.arc(x, y, r, angle, angle + arc * 2 * Math.PI); c.stroke();
  }
  if (since >= 0) {
    const tone = fail ? k.accent : k.muted;
    c.strokeStyle = tone(done); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    // the check (or the x) drawn in from frame 3 to 10 after it ends
    const m = ease.outCubic(clamp((since - 3 * FR) / (7 * FR)));
    if (m > 0) {
      c.strokeStyle = tone(1); c.beginPath();
      if (fail) {
        const d = r * 0.42 * m;
        c.moveTo(x - d, y - d); c.lineTo(x + d, y + d); c.moveTo(x + d, y - d); c.lineTo(x - d, y + d);
      } else {
        const p: [number, number][] = [[x - r * 0.42, y + r * 0.02], [x - r * 0.1, y + r * 0.34], [x + r * 0.46, y - r * 0.3]];
        const l1 = Math.hypot(p[1]![0] - p[0]![0], p[1]![1] - p[0]![1]), l2 = Math.hypot(p[2]![0] - p[1]![0], p[2]![1] - p[1]![1]), L = (l1 + l2) * m;
        c.moveTo(...p[0]!);
        if (L <= l1) c.lineTo(lerp(p[0]![0], p[1]![0], L / l1), lerp(p[0]![1], p[1]![1], L / l1));
        else { c.lineTo(...p[1]!); c.lineTo(lerp(p[1]![0], p[2]![0], (L - l1) / l2), lerp(p[1]![1], p[2]![1], (L - l1) / l2)); }
      }
      c.stroke();
    }
  }
  c.restore();
}

/**
 * An agent's run, drawn as its UI in `rect` (screen or sheet px; about 840 px wide): the window's title and its
 * clock (real seconds since the run began, a spinner while it works), the prompt's bubble landing on t0
 * (0.47 s, rising 12 px from its own lower corner), 'Thinking' shimmering while its plan streams, then
 * 'Thought for 6s'; each tool call as a row (its status glyph spinning then checked, its name, its arguments in
 * mono, its timer counting its real seconds, its log lines printed whole, its sources popping in as chips);
 * then the answer streaming in a model's bursts (agentRunTimes; inline **bold**, `code`, [n]). New content
 * scrolls the window up, so every word stays above `wordsAbove` (default READ_FOOT - 12); a rect that runs
 * on below the caption band shows the run's trace there, wordless (each call a bar as long as its real
 * seconds, filling as it runs, a playhead on the real clock). `paused` (a freezeTime hold) says so by the
 * clock. With no t0 the run stands finished. Returns the window's box, each tool row's box (to mark one) and
 * the clock's reading.
 */
export function agentRun(c: CanvasRenderingContext2D, rect: Rect, t: number, t0: number | undefined, run: AgentRun, o: { compression?: number; seed?: number; theme?: UiTheme; size?: number; wordsAbove?: number; paused?: boolean } = {}) {
  const theme = o.theme ?? 'dark', light = typeof theme === 'object' ? !theme.dark : theme === 'light', on: Surface = light ? 'bone' : 'ink', k = tones(on), S = Math.max(40, o.size ?? 44), sm = Math.max(40, Math.round(S * 0.9));
  const [x, y, w, h] = rect, pad = 40, inner = w - 2 * pad;
  const times = agentRunTimes(run, t0 ?? -1e6, o);
  const tt = t0 === undefined ? Infinity : t;
  // (the motion log: the prompt landing, each tool row arriving, the answer streaming)
  if (t0 !== undefined) {
    logEnter('card', 'pop', t0, t0 + 0.47, { via: 'agentRun' });
    times.tools.forEach(([a, b], i) => logEnter('item', 'pop', a, a + 8 * FR, { via: 'agentRun', text: run.steps[i]!.name, end: b }));
    logEnter('text', 'type', times.answer[0], times.end, { via: 'agentRun' });
  }
  // (real glass over the agent's own capture: a light blur, so the app behind it still reads through)
  panel(c, rect, { theme, radius: 40, shadow: true, blur: 10, fill: light ? undefined : 'rgba(30,30,34,0.42)' });
  const headH = 104, top = y + headH + 30, readBottom = Math.min(y + h - 30, o.wordsAbove ?? READ_FOOT - 12);
  /** How much of a line [ly, ly + lh] still shows under the head: gone by the time half of it has scrolled under. */
  const fade = (ly: number, lh: number) => clamp((ly + lh * 0.5 - top) / (lh * 0.5));

  // ---- the content, laid out once at its final places (content px from 0), each part with when it arrives
  type Part = { y: number; h: number; at: number; draw: (oy: number) => void };
  const parts: Part[] = [];
  let cy = 0;
  // the prompt's bubble, at the right
  c.font = font(F.grotesk(100, 500), S);
  const bub = wrap(c, run.prompt, S, Math.min(inner * 0.82, 660)), bw = Math.max(0, ...bub.lines.map((l) => { const p = l.pieces[l.pieces.length - 1]!; return p.x + p.w; })) + 64, bh = bub.h + 44;
  parts.push({ y: cy, h: bh, at: times.sent - 0.47, draw: (oy) => {
    const e = EASE.enterSoft(clamp((tt - (times.sent - 0.47)) / 0.47));
    if (e <= 0) return;
    const bx = x + w - pad - bw, by = oy + 12 * (1 - e), s = lerp(0.94, 1, e);
    c.save();
    // (from its own lower corner: it rises from the side that sent it)
    c.translate(bx + bw, by + bh); c.scale(s, s); c.translate(-(bx + bw), -(by + bh));
    c.globalAlpha = ease.outCubic(clamp((tt - (times.sent - 0.47)) / 0.3));
    c.fillStyle = k.raised(1.5); c.beginPath(); c.roundRect(bx, by, bw, bh, [34, 34, 10, 34]); c.fill();
    drawLines(c, bub.lines, bx + 32, by + 22, Infinity, null, S, k, { on, clip: [top, readBottom] });
    c.restore();
  } });
  cy += bh + 34;
  // the status: thinking, then how long it thought
  const statusAt = times.sent + 6 * FR;
  parts.push({ y: cy, h: sm * 1.3, at: statusAt, draw: (oy) => {
    const a = ease.outCubic(clamp((tt - statusAt) / (6 * FR))) * fade(oy, sm * 1.3);
    if (a <= 0) return;
    const swap = ease.outCubic(clamp((tt - times.think[1]) / (8 * FR))), base = oy + sm * 0.65 + sm * 0.36;
    c.font = font(F.grotesk(100, 500), sm);
    if (swap < 1) {
      // 'Thinking': a band of light crossing its letters every 30 frames (the real UI's shimmer, its base at 0.45)
      const word = 'Thinking', cyc = (tt - statusAt) / (30 * FR), ph = cyc - Math.floor(cyc), centre = -3 + ph * (word.length + 6);
      let wx = x + pad;
      for (let i = 0; i < word.length; i++) {
        const d = Math.abs(i + 0.5 - centre) / 3, band = d < 1 ? (1 - d * d) ** 2 : 0;
        c.fillStyle = k.type(a * (1 - swap) * (0.45 + 0.55 * band));
        c.fillText(word[i]!, wx, base);
        wx += c.measureText(word[i]!).width;
      }
    }
    if (swap > 0) {
      const said = `Thought for ${Math.max(1, Math.round(times.segs[1]!.real))}s`;
      c.fillStyle = k.muted(swap * a); c.fillText(said, x + pad, base + 4 * (1 - swap));
      // (marked only while it is in view: scrolled under the header it is not read)
      if (swap >= 1 && base - sm >= top && base <= readBottom) markCanvas(c, { text: said, box: [x + pad, base - sm * 0.74, x + pad + c.measureText(said).width, base + sm * 0.2], color: typeColor(on, k.muted(1)), family: F.grotesk(100, 500), kind: 'label', size: sm });
    }
  } });
  cy += sm * 1.3 + 10;
  // the plan, streamed while it thinks, each item numbered as its first word arrives
  if (run.plan?.length) {
    const text = run.plan.join('\n'), pl = wrap(c, text, sm, inner - 64, 1.3);
    const py = cy;
    parts.push(...pl.lines.map((ln) => ({ y: py + ln.y, h: ln.h, at: arrival(times.plan, ln.at), draw: () => {} })));
    parts.push({ y: py, h: 0, at: Infinity, draw: (oy) => {
      drawLines(c, pl.lines, x + pad + 64, oy, tt, times.plan, sm, k, { tone: k.muted, on, clip: [top, readBottom] });
      // (each item's number, at its first line, once that line arrives)
      let item = 0, off = 0;
      for (const p of run.plan!) {
        const ln = pl.lines.find((l) => l.at >= off && l.at < off + p.length + 1), a = ln ? ease.outCubic(clamp((tt - arrival(times.plan, ln.at)) / (5 * FR))) : 0;
        if (ln && a > 0) { c.font = font(F.grotesk(100, 500), sm); c.fillStyle = k.muted(0.8 * a * fade(oy + ln.y, ln.h)); c.fillText(`${++item}.`, x + pad, oy + ln.y + ln.h * 0.5 + sm * 0.36); } else item++;
        off += p.length + 1;
      }
    } });
    cy += pl.h + 30;
  }
  // the tool calls
  const rowRects: Rect[] = [];
  const rowY: number[] = [];
  run.steps.forEach((s, i) => {
    const [a, b] = times.tools[i]!, ry = cy, lineS = S * 1.36, lineM = sm * 1.32;
    const chips = s.sources?.length ? 1 : 0, logs = s.log?.length ?? 0;
    // (its arguments and its log wrapped as a terminal wraps them, every character kept)
    c.font = font(F.mono(500), sm);
    const detail = s.detail ? wrapMono(c, s.detail, inner - 56) : [], logRows = (s.log ?? []).map((l) => wrapMono(c, l, inner - 56 - 44));
    const rh = lineS + (detail.length + logRows.flat().length) * lineM + (chips ? 84 : 0) + 18;
    rowY.push(ry);
    parts.push({ y: ry, h: rh, at: a, draw: (oy) => {
      const open = EASE.enter(clamp((tt - a) / (8 * FR)));
      if (open <= 0) return;
      c.save();
      c.globalAlpha = ease.outCubic(clamp((tt - a) / (6 * FR)));
      const yy = oy + 6 * (1 - open), live = tt < b + 8 * FR, ga = c.globalAlpha;
      c.globalAlpha = ga * fade(yy, lineS);
      statusGlyph(c, x + pad + 18, yy + lineS * 0.5, 17, tt, [a, b], k, s.fail);
      // the name, and its timer at the right: the call's real seconds, counting while it runs
      const secs = tt >= b ? s.secs : ((tt - a) / Math.max(1e-6, b - a)) * s.secs, timer = formatSecs(secs);
      c.font = font(F.mono(500), sm); c.textAlign = 'right';
      c.fillStyle = live ? k.type(0.95) : s.fail ? k.accentType(1) : k.muted(1);
      const tw = c.measureText(timer).width;
      c.fillText(timer, x + w - pad, yy + lineS * 0.5 + sm * 0.36);
      c.textAlign = 'left';
      c.font = font(F.grotesk(100, 700), S);
      const name = fit(c, s.name, inner - 64 - tw - 24);
      c.fillStyle = k.type(1);
      c.fillText(name, x + pad + 56, yy + lineS * 0.5 + S * 0.36);
      let ly = yy + lineS;
      const marks: [string, number, number, string, string][] = fade(yy, lineS) >= 1 ? [[name, x + pad + 56, yy + lineS * 0.5 + S * 0.36, F.grotesk(100, 700), k.type(1)]] : [];
      c.font = font(F.mono(500), sm);
      for (const d of detail) {
        const f = fade(ly, lineM);
        c.globalAlpha = ga * f;
        c.fillStyle = k.muted(1); c.fillText(d, x + pad + 56, ly + lineM * 0.5 + sm * 0.36);
        if (f >= 1) marks.push([d, x + pad + 56, ly + lineM * 0.5 + sm * 0.36, F.mono(500), k.muted(1)]);
        ly += lineM;
      }
      // its log, a line at a time through its run, whole (a terminal prints whole lines), the last as the call
      // returns (its result), under an elbow rule
      logRows.forEach((rowsOf, j) => {
        if (tt < a + ((j + 1) / logs) * (b - a)) return;
        const lx = x + pad + 56;
        rowsOf.forEach((d, r) => {
          const by = ly + lineM * 0.5, f = fade(ly, lineM);
          c.globalAlpha = ga * f;
          if (r === 0) { c.strokeStyle = k.rule(0.9); c.lineWidth = 2.5; c.beginPath(); c.moveTo(lx + 8, by - lineM * 0.46); c.lineTo(lx + 8, by); c.lineTo(lx + 30, by); c.stroke(); }
          c.fillStyle = s.fail ? k.accentType(1) : k.type(0.86); c.fillText(d, lx + 44, by + sm * 0.36);
          if (f >= 1) marks.push([d, lx + 44, by + sm * 0.36, F.mono(500), s.fail ? k.accentType(1) : k.type(0.86)]);
          ly += lineM;
        });
      });
      c.globalAlpha = ga * fade(ly, 84);
      // its sources, popping in one by one over the first 70% of its run: as many chips as fit, then '+n'
      if (chips) {
        c.font = font(F.grotesk(100, 500), 40);
        let cx2 = x + pad + 56, shown = 0;
        const list = s.sources!, room = x + w - pad;
        for (let j = 0; j < list.length; j++) {
          const label = j === 0 ? fit(c, list[j]!, room - cx2 - 44) : list[j]!, cw = c.measureText(label).width + 44, restW = c.measureText(`+${list.length - j - 1}`).width + 44;
          // (six chips at most, as many as fit: past that a row of chips is a list nobody reads)
          if (j > 0 && (j >= 6 || cx2 + cw + (j < list.length - 1 ? restW + 12 : 0) > room)) break;
          const pop = EASE.pop(clamp((tt - a - (j / list.length) * 0.7 * (b - a)) / (8 * FR)));
          if (pop > 0) {
            c.save(); c.translate(cx2 + cw / 2, ly + 40); c.scale(pop, pop); c.translate(-(cx2 + cw / 2), -(ly + 40));
            c.fillStyle = k.raised(1.3); c.beginPath(); c.roundRect(cx2, ly + 10, cw, 60, 30); c.fill();
            c.fillStyle = k.type(0.9); c.fillText(label, cx2 + 22, ly + 40 + 14);
            c.restore();
          }
          cx2 += cw + 12; shown++;
        }
        if (shown < list.length && tt >= a + 0.7 * (b - a)) {
          const more = `+${list.length - shown}`, cw = c.measureText(more).width + 44;
          c.strokeStyle = k.rule(0.8); c.lineWidth = 2; c.beginPath(); c.roundRect(cx2, ly + 10, cw, 60, 30); c.stroke();
          c.fillStyle = k.muted(1); c.fillText(more, cx2 + 22, ly + 40 + 14);
        }
      }
      c.restore();
      if (open >= 1 && yy >= top && ly <= readBottom) for (const [text, mx, my, fam, col] of marks) { const size = fam === F.mono(500) ? sm : S; c.font = font(fam, size); markCanvas(c, { text, box: [mx, my - size * 0.74, mx + c.measureText(text).width, my + size * 0.2], color: typeColor(on, col), family: fam, kind: 'label', size }); }
      rowRects[i] = [x + pad - 8, yy - 6, inner + 16, ly - yy + (chips ? 84 : 0) + 6];
    } });
    cy += rh + 18;
  });
  // the answer, streaming
  cy += 12;
  const ans = wrap(c, run.answer, S, inner), ay = cy;
  parts.push(...ans.lines.map((ln) => ({ y: ay + ln.y, h: ln.h, at: arrival(times.answerChunks, ln.at), draw: () => {} })));
  parts.push({ y: ay, h: 0, at: Infinity, draw: (oy) => { drawLines(c, ans.lines, x + pad, oy, tt, times.answerChunks, S, k, { on, clip: [top, readBottom] }); } });

  // ---- the scroll: whenever a part arrives below the window's foot, the content rises to show it, starting
  // 16 frames ahead and moving over 24 (Remocn's numbers), each rise eased and summed, so a stream scrolls smoothly
  const view = readBottom - top - 16;
  const steps = parts.filter((p) => Number.isFinite(p.at) && p.h > 0).sort((p, q) => p.at - q.at);
  let need = 0, scroll = 0;
  for (const p of steps) {
    const want = Math.max(0, p.y + p.h - view);
    if (want > need) { scroll += (want - need) * EASE.move(clamp((tt - (p.at - 16 * FR)) / (24 * FR))); need = want; }
  }
  c.save();
  c.beginPath(); c.rect(x, top - 12, w, readBottom - top + 12); c.clip();
  for (const p of parts) p.draw(top - scroll + p.y);
  c.restore();

  // ---- the header: the title, and the clock in real seconds with a spinner while the run works
  c.save();
  c.fillStyle = k.rule(0.5); c.fillRect(x + 2, y + headH, w - 4, 2);
  const ty = y + headH * 0.5 + 40 * 0.36;
  c.fillStyle = k.accent(1); c.beginPath(); c.arc(x + pad + 10, y + headH * 0.5, 10, 0, Math.PI * 2); c.fill();
  const clock = agentClock(times, tt), shownClock = formatSecs(clock);
  c.font = font(F.mono(500), 40); c.textAlign = 'right';
  const running = t0 !== undefined && tt > times.sent && tt < times.end;
  c.fillStyle = o.paused ? k.accentType(1) : running ? k.type(1) : k.muted(1);
  c.fillText(shownClock, x + w - pad, ty);
  const cw = c.measureText(shownClock).width;
  markCanvas(c, { text: shownClock, box: [x + w - pad - cw, ty - 30, x + w - pad, ty + 8], color: typeColor(on, o.paused ? k.accentType(1) : running ? k.type(1) : k.muted(1)), family: F.mono(500), kind: 'label', size: 40 });
  c.textAlign = 'left';
  const titleX = x + pad + 36;
  c.font = font(F.grotesk(100, 700), 40);
  const pausedReserve = pausedTitleReserve(c.measureText('PAUSED').width);
  const titleRoom = Math.max(0, x + w - pad - cw - (o.paused ? pausedReserve : 30) - titleX), title = fitText(c, run.title ?? 'Agent', titleRoom);
  c.font = font(F.grotesk(100, 700), 40);
  c.fillStyle = k.type(1); c.fillText(title, titleX, ty);
  markCanvas(c, { text: title, box: [titleX, ty - 30, titleX + c.measureText(title).width, ty + 8], color: typeColor(on, k.type(1)), family: F.grotesk(100, 700), kind: 'label', size: 40 });
  if (o.paused) {
    // (the film stopped it: two bars and 'PAUSED', never the run's own state)
    const px = x + w - pad - cw - 30;
    c.fillStyle = k.accent(1); c.fillRect(px - 14, y + headH * 0.5 - 15, 7, 30); c.fillRect(px - 2, y + headH * 0.5 - 15, 7, 30);
    c.font = font(F.grotesk(100, 700), 40); c.textAlign = 'right'; c.fillStyle = k.accentType(1); c.fillText('PAUSED', px - 30, ty);
  } else if (running) statusGlyph(c, x + w - pad - cw - 34, y + headH * 0.5, 14, tt, [times.sent, times.end], k);
  c.restore();

  // ---- from the caption band down: the run's trace, wordless (each call a bar as long as its real seconds), so
  // the window is never a blank foot under its words
  const traceTop = readBottom + 44;
  if (y + h > traceTop + 200) traceStrip(c, [x + pad, traceTop, inner, y + h - 40 - traceTop], times, tt, k, run);
  return { box: rect, rows: rowY.map((ry, i) => rowRects[i] ?? [x + pad, top + ry - scroll, inner, 60]), clock };
}

/**
 * The evidence under a claim, set to read on a phone: one call's own output printed on a bone page at full contrast
 * across `rect` (x, y, width; edge to edge on the 1080 frame), its citation `cite` in the accent and its name over
 * the command it ran (mono, graphite), then its log lines in mono at 60 px and up (sized to the widest line, 76 at
 * most; a line still too wide at 60 wraps at its spaces), the line that proves the claim (`line`, default the last:
 * the call's result) marked square in the accent (uiMark) 0.35 s after the page lands. The page rises 24 px into place
 * over 0.4 s from t0, lifted when a long output would reach the caption band. Returns the page's box and the proving line's.
 */
export function agentProof(c: CanvasRenderingContext2D, [x, y, w]: [number, number, number], t: number, t0: number | undefined, step: AgentStep, o: { line?: number; cite?: string } = {}) {
  const k = tones('bone'), pad = 36, inner = w - 2 * pad, lines = step.log?.length ? step.log : [step.detail ?? step.name];
  const want = o.line ?? lines.length - 1, key = clamp(Math.round(want), 0, lines.length - 1);
  if (key !== want) console.warn(`agentProof: proof.line ${want} is not a line index 0..${lines.length - 1} (counted from 0): line ${key} is marked`);
  // the size the widest line fits at, then each line cut at its spaces to the width at that size
  c.font = font(F.mono(500), 100);
  const S = clamp(Math.floor((inner * 100) / Math.max(1, ...lines.map((l) => c.measureText(l).width))), 60, 76), lh = Math.round(S * 1.3);
  c.font = font(F.mono(500), S);
  const rows = lines.flatMap((l, i) => wrapMono(c, l, inner).map((text) => ({ text, i })));
  c.font = font(F.mono(500), 44);
  const cmd = step.detail ? wrapMono(c, `$ ${step.detail}`, inner) : [];
  c.font = font(F.mono(500), S);
  const headH = 76 + cmd.length * 52, h = pad + headH + 24 + rows.length * lh + pad;
  // (a long output lifts the page so its foot stays above the caption band)
  y = Math.max(120, Math.min(y, READ_FOOT - 24 - h));
  const e = t0 === undefined ? 1 : EASE.enterSoft(clamp((t - t0) / 0.4)), yy = y + 24 * (1 - e);
  if (t0 !== undefined) logEnter('card', 'move', t0, t0 + 0.4, { via: 'agentProof' });
  const keyRows = rows.map((r, j) => [r, j] as const).filter(([r]) => r.i === key), keyY = yy + pad + headH + 24 + keyRows[0]![1] * lh;
  const keyBox: Rect = [x + pad - 10, keyY, Math.max(...keyRows.map(([r]) => c.measureText(r.text).width)) + 20, keyRows.length * lh];
  if (e <= 0) return { box: [x, yy, w, h] as Rect, line: keyBox };
  c.save();
  c.globalAlpha = ease.outCubic(clamp(e * 1.6));
  // the page: a printout lifted off the screen, its shadow soft under it
  const page = new Path2D(); page.roundRect(x, yy, w, h, 22);
  castShadow(c, page, { height: 1.8 });
  c.fillStyle = k.ground(1); c.fill(page);
  // its head: the citation, the call's name, the command under it
  let hx = x + pad;
  const hb = yy + pad + 34;
  if (o.cite) {
    c.font = font(F.grotesk(100, 700), 44); c.fillStyle = k.accentType(1); c.fillText(o.cite, hx, hb);
    markCanvas(c, { text: o.cite, box: [hx, hb - 33, hx + c.measureText(o.cite).width, hb + 9], color: typeColor('bone', k.accentType(1)), family: F.grotesk(100, 700), kind: 'label', size: 44 });
    hx += c.measureText(o.cite).width + 18;
  }
  c.font = font(F.grotesk(100, 700), 44); c.fillStyle = k.type(1);
  const name = fit(c, step.name, x + w - pad - hx);
  c.fillText(name, hx, hb);
  markCanvas(c, { text: name, box: [hx, hb - 33, hx + c.measureText(name).width, hb + 9], color: typeColor('bone', k.type(1)), family: F.grotesk(100, 700), kind: 'label', size: 44 });
  c.font = font(F.mono(500), 44); c.fillStyle = k.muted(1);
  cmd.forEach((d, j) => {
    const db = hb + 58 + j * 52;
    c.fillText(d, x + pad, db);
    markCanvas(c, { text: d, box: [x + pad, db - 33, x + pad + c.measureText(d).width, db + 9], color: typeColor('bone', k.muted(1)), family: F.mono(500), kind: 'label', size: 44 });
  });
  c.fillStyle = k.rule(0.35); c.fillRect(x + pad, yy + pad + headH, inner, 2);
  // its output: the proving line marked square on its own row (multiplied: the ink stays ink), every line in ink
  c.font = font(F.mono(500), S);
  for (const [r, j] of keyRows) uiMark(c, [x + pad - 10, yy + pad + headH + 24 + j * lh + lh * 0.08, c.measureText(r.text).width + 20, lh * 0.84], t, (t0 ?? -1e6) + 0.35, { on: 'bone', dur: 0.5, radius: 4 });
  rows.forEach((r, j) => {
    const base = yy + pad + headH + 24 + j * lh + lh * 0.5 + S * 0.36, col = r.i === key ? k.type(1) : k.type(0.78);
    c.fillStyle = col; c.fillText(r.text, x + pad, base);
    markCanvas(c, { text: r.text, box: [x + pad, base - S * 0.74, x + pad + c.measureText(r.text).width, base + S * 0.2], color: typeColor('bone', col), family: F.mono(500), kind: 'label', size: S });
  });
  c.restore();
  return { box: [x, yy, w, h] as Rect, line: keyBox };
}

/** The run's trace (an observability tool's waterfall): a lane per call on striped rows, its bar at its real start and length, filling as it runs, the run so far washed behind the playhead on the real clock; no words, so it may sit under the captions. */
function traceStrip(c: CanvasRenderingContext2D, [x, y, w, h]: Rect, times: AgentTimes, t: number, k: Tones, run: AgentRun) {
  const total = Math.max(1e-6, times.total), real = agentClock(times, t), n = run.steps.length + 1;
  // (many calls share the height: the lane and its gap shrink together, never below a hairline)
  const pitch = Math.min(120, Math.max(0, h - 40) / n), lane = Math.max(1, Math.min(40, pitch * 0.6)), sx = (s: number) => x + (s / total) * w;
  c.save();
  // the time axis: a tick every nice step of real seconds
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => total / s <= 12) ?? 600;
  c.strokeStyle = k.rule(0.55); c.lineWidth = 2;
  c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke();
  for (let s = 0; s <= total + 1e-6; s += step) { c.beginPath(); c.moveTo(sx(s), y); c.lineTo(sx(s), y + (Math.round(s / step) % 2 ? 8 : 16)); c.stroke(); }
  const think = times.segs[1]!, lanes = [{ from: think.realFrom, real: think.real, fail: false }, ...times.segs.filter((s) => s.kind === 'tool').map((s) => ({ from: s.realFrom, real: s.real, fail: !!run.steps[s.step!]!.fail }))];
  // the waterfall's own ground: every other lane striped, each bar on its lane's track, the ticks run down through the
  // lanes and the run so far faintly lit behind a running playhead, so the strip reads as a trace viewer's, never as
  // loose pills
  const foot = y + 30 + lanes.length * pitch;
  lanes.forEach((_, i) => {
    const ly = y + 30 + i * pitch;
    if (i % 2 === 0) { c.fillStyle = k.rule(0.1); c.fillRect(x, ly - (pitch - lane) / 2, w, pitch); }
    c.fillStyle = k.rule(0.4); c.fillRect(x, ly + lane / 2 - 1, w, 2);
  });
  c.strokeStyle = k.rule(0.14); c.lineWidth = 1.5;
  for (let s = step; s <= total + 1e-6; s += step) { c.beginPath(); c.moveTo(sx(s), y + 18); c.lineTo(sx(s), foot); c.stroke(); }
  if (real > 0 && real < total) { c.fillStyle = k.type(0.035); c.fillRect(x, y + 1, sx(real) - x, foot - y - 1); }
  lanes.forEach((l, i) => {
    const ly = y + 30 + i * pitch, x0 = sx(l.from), x1 = Math.max(x0 + 6, sx(l.from + l.real));
    c.strokeStyle = k.rule(0.6); c.lineWidth = 2;
    c.beginPath(); c.roundRect(x0, ly, x1 - x0, lane, lane / 2); c.stroke();
    const fill = clamp((real - l.from) / Math.max(1e-6, l.real));
    if (fill > 0) {
      const busy = fill < 1;
      c.fillStyle = busy || l.fail ? k.accent(busy ? 1 : 0.8) : k.type(i === 0 ? 0.35 : 0.6);
      c.beginPath(); c.roundRect(x0, ly, Math.max(lane, (x1 - x0) * fill), lane, lane / 2); c.fill();
    }
  });
  // the playhead on the real clock
  if (real > 0 && real < total) {
    const px = sx(real);
    c.strokeStyle = k.accent(1); c.lineWidth = 3;
    c.beginPath(); c.moveTo(px, y - 6); c.lineTo(px, y + 30 + n * pitch - 8); c.stroke();
    c.fillStyle = k.accent(1); c.beginPath(); c.arc(px, y - 6, 7, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}
