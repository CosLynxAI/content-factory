// One sheet, a moving camera: a medium's beats laid out as STATIONS on one big sheet, the camera travelling
// from each to the next, instead of a new slide per beat that builds and then sits. A station is a place on
// the sheet (its framing: centre, zoom, roll) and the time the camera arrives there (the word its beat lands
// on). The camera leaves each station DUR.camera before the next one's time, eases there and holds, creeping;
// it always holds at a station at least DWELL (0.35 s) before it leaves, so its landing reads: a move is cut
// short to fit (a move shorter than DUR.dive is a dive, EASE.enterSoft: fast off, a long landing, never an
// in-out that short, which reads as a cut). Stations closer than DWELL + DUR.dive / 2 have no room to hold:
// the camera dives over the whole gap (only two stations at the same time are one cut). A station outside the
// timeline entry is never reached on screen: the board says so in the BROWSER LOG.
// Build each station's element as the camera lands (from about `at` - 0.3), so the move carries the eye into
// the build; draw the far and near layers through the same camera at other depths (Cam2D's parallax).
//
//   const board = new Board([
//     { id: 'spring', x: 560, y: 820, z: 1.1, at: s },
//     { id: 'gorge', x: 1460, y: 1660, z: 1.2, r: 0.03, at: said('narrows') ?? s + 3 },
//     { id: 'sea', x: 1400, y: 3600, z: 0.9, at: said('sea') ?? s + 6 },
//   ], { creep: 0.02 });
//   ground.render(r, out, { t: f.t, cam: board.cam, depth: 0.6 });            // the far plane, moving less
//   c.save(); board.cam.apply(c, tf); drawSheet(c, tf); c.restore();          // the sheet (depth 1)
//   n.save(); board.cam.apply(n, tf, 1.25); drawNear(n, tf); n.restore();    // a near layer, moving more
//   this.ctx.comp.draw(r, this.sheet.texture, out, board.cam.smear(f.t, tf)); // each layer carried through the sub-frames
//   dimension(c, a, b, '40 m', tf, board.station('gorge').at - 0.3);           // built as the camera lands
//   board.active(tf).id;                                                      // the station it is at, or heading to
import { DUR } from '../util';
import { motionSpan } from '../motionlog';
import { Cam2D, type CamKey, type Ease2D } from './cam2d';

/** The least the camera holds at a station before it leaves for the next (s). */
const DWELL = 0.35;

/** A station: a framing on the sheet and when the camera arrives there. */
export interface Station {
  id: string;
  /** The sheet point at the frame's centre when the camera is there (sheet px). */
  x: number;
  y: number;
  /** Zoom there (default 1) and roll (radians, default 0). */
  z?: number;
  r?: number;
  /** When the camera arrives (film time: the word the beat lands on). The first station is where it starts. */
  at: number;
  /** This station's move, in s (default the board's), never longer than the gap since the station before less DWELL. */
  move?: number;
  /** This station's ease (default the board's; a dive's 'push' when its move is shorter than DUR.dive). */
  ease?: Ease2D;
}

/** A station as the board runs it: its move into it, and when the camera starts toward it and leaves it. */
export interface BoardStation extends Station {
  z: number;
  r: number;
  move: number;
  /** When the camera starts toward it (its `at` for the first station). */
  from: number;
  /** When the camera starts toward the next station (Infinity for the last). */
  leave: number;
}

/** The film's beats as stations on one sheet, and the camera (`cam`, a Cam2D) that travels them. */
export class Board {
  /** The camera: apply it at any depth, pass it to Ground and PrintPlate, smear a layer with it. */
  readonly cam: Cam2D;
  /** The stations in the order the camera reaches them. */
  readonly stations: readonly BoardStation[];

  /**
   * `move`: each move's seconds (default DUR.camera, 1.4); `ease`: its curve (default 'smooth', EASE.move);
   * `creep`: zoom gained per second on a hold (Cam2D's, default 0.03). Stations need a finite `at` each and
   * ids of their own.
   */
  constructor(stations: Station[], o: { move?: number; ease?: Ease2D; creep?: number } = {}) {
    if (!stations.length || stations.some((s) => !Number.isFinite(s.at))) throw new Error('Board: stations need a finite at each (a word not found gives undefined)');
    const ids = new Set<string>();
    for (const s of stations) {
      if (ids.has(s.id)) throw new Error(`Board: two stations named '${s.id}'`);
      ids.add(s.id);
    }
    const sorted = [...stations].sort((a, b) => a.at - b.at);
    const list: BoardStation[] = sorted.map((s, i) => {
      const gap = i ? s.at - sorted[i - 1]!.at : 0;
      let move = i ? Math.min(s.move ?? o.move ?? DUR.camera, gap) : 0;
      // (the camera holds DWELL at the station before, while the gap leaves room for at least half a dive)
      if (i && gap - DWELL >= DUR.dive / 2) move = Math.min(move, gap - DWELL);
      move = Math.max(0, move);
      // (a move shorter than a dive is a dive: in-out that short would read as a cut)
      const ease: Ease2D = s.ease ?? (i && move < DUR.dive ? 'push' : o.ease ?? 'smooth');
      return { ...s, z: s.z ?? 1, r: s.r ?? 0, move, ease, from: s.at - move, leave: Infinity };
    });
    list.forEach((s, i) => { s.leave = list[i + 1]?.from ?? Infinity; });
    const span = motionSpan();
    if (span) {
      for (const s of list) if (s.at < span[0] - 1e-6 || s.at >= span[1]) console.warn(`Board: station '${s.id}' at ${s.at.toFixed(2)} s is outside its entry (${span[0].toFixed(2)}-${span[1].toFixed(2)} s): the camera never gets there on screen`);
    }
    this.stations = list;
    const keys: CamKey[] = list.map((s, i) => (i ? { t: s.at, x: s.x, y: s.y, z: s.z, r: s.r, move: s.move, ease: s.ease } : { t: s.at, x: s.x, y: s.y, z: s.z, r: s.r }));
    this.cam = new Cam2D(keys, { creep: o.creep });
  }

  /** The station named `id` (an error for a name the board does not have). */
  station(id: string): BoardStation {
    const s = this.stations.find((x) => x.id === id);
    if (!s) throw new Error(`Board: no station '${id}' (${this.stations.map((x) => x.id).join(', ')})`);
    return s;
  }

  /** The station the camera is at, or heading to, at t (the first before it starts). */
  active(t: number): BoardStation {
    const S = this.stations;
    let i = 0;
    while (i + 1 < S.length && t >= S[i + 1]!.from) i++;
    return S[i]!;
  }

  /** Where a sheet point (of the layer at `depth`, default 1) is on screen at t: the camera's toScreen. */
  toScreen(t: number, p: [number, number], depth = 1): [number, number] {
    return this.cam.toScreen(t, p, depth);
  }
}
