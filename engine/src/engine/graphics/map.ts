// Geography drawn as a cartographer draws it: the real coastlines, borders and US states (Natural Earth through
// world-atlas and us-atlas, public domain, read offline) at the detail the framing needs, places found by the
// names people use, a globe a camera turns and dives into, a flat world for an overview, countries and states
// lit on their word, great-circle routes drawn on by a hot pen with their true distance, places pinned where
// they are, and a sea's name set along its coast on the water. The camera is a pure function of t: van Wijk's
// smooth zoom on the sphere, the globe turning along the great circle between two centres while it zooms, so a
// dive from the whole globe to a coast is one unbroken move; the coasts swap to finer data where the coarser
// one is under a pixel off, so it never pops. A hold costs nothing: the map's linework is made once for it and
// its layer drawn once (the compositor carries the creep). A fast move draws only a coarse version each frame,
// the sea, the land and its coasts one detail down, and the fine finish eases back in as the camera lands; where
// a place is, and the globe's disc, are given at any t for a cut into or out of the map.
//
//   const geo = await loadGeo({ states: true });                                   // init(): the atlases, the names
//   this.cam = new MapCam(geo, [{ t: s, centre: MUMBAI, scale: 470 }, { t: land, fit: 'Virginia', move: 3 }]);
//   await geo.detail(this.cam);                                                    // the finer coasts the dive reaches
//   const at = this.cam.still(tf), rough = this.cam.rough(tf);                     // render(): the map, drawn once a hold
//   if (rough < 1 && L.stale(at)) { L.clear(); this.map.draw(L.ctx, this.cam.view(at), tf, { calm: this.cam.calm(tf) }); L.upload(); }
//   this.map.rough(marks.ctx, this.cam.view(tf), rough);                           // a fast move: coarse, first on the marks' layer
//   if (rough < 1) this.ctx.comp.draw(r, L.texture, out, this.cam.smear(f.t, at)); // routes, pins: on view(tf), smear(f.t, tf)
import { geoArea, geoBounds, geoCentroid, geoDistance, geoEqualEarth, geoNaturalEarth1, geoGraticule, geoPath, type GeoProjection } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import { HEX, mix } from '../palette';
import { W, H } from '../gl';
import { clamp, lerp, ease, EASE, DUR } from '../util';
import { logEnter, logMotion, motionScene } from '../motionlog';
import { swatch, type Surface } from './swatch';
import { INK } from './print';
import { label, marker } from './source';
import { textAlong, type AlongOpts } from './along';
import type { Ease2D } from './cam2d';

/** A place on the Earth: [longitude, latitude] in degrees (east and north positive), as GeoJSON has it. */
export type LonLat = [number, number];
/** Natural Earth's scales: 1:110 million (a small globe), 1:50 million (a globe, a continent), 1:10 million (a coast). */
export type GeoRes = '110m' | '50m' | '10m';
type P = [number, number];
type Rect = [number, number, number, number];

/** The Earth's mean radius, km (IUGG): every distance the module gives is a great circle on it. @internal */
export const EARTH_KM = 6371.0088;
const RAD = Math.PI / 180;
/** The globe's radius (px) from which each detail is drawn: where the coarser one is under a pixel off. */
const DETAIL_FROM: [GeoRes, number][] = [['10m', 2600], ['50m', 300], ['110m', 0]];
/** Fill tiles' size by detail (degrees): a view only projects the tiles it can see. */
const TILE: Record<GeoRes | 'states', number> = { '110m': 30, '50m': 10, '10m': 4, states: 4 };
/** Points per stroke chunk (culled as one). */
const CHUNK = 48;
/** Parts of one country closer than this (km) count as its main body (Alaska, Hawaii and the Canaries do not). */
const BODY_GAP = 700;
/** A move whose screen speed passes this (px/s: where calm reaches 0) draws the map coarse while it travels. */
const ROUGH_SPEED = 1500;
/** Screen px a fast move travels while the coarse version comes in over the hold's linework. */
const ROUGH_PX = 4;
/** Points closer than this (px) on screen add nothing to the coarse version's coast. */
const ROUGH_STEP = 3;

// ---- vectors ----

/** Writes the unit vector of lon/lat (degrees) into `out` at `i`. */
function vecInto(lon: number, lat: number, out: Float64Array | number[], i: number) {
  const l = lon * RAD, p = lat * RAD, c = Math.cos(p);
  out[i] = c * Math.cos(l); out[i + 1] = c * Math.sin(l); out[i + 2] = Math.sin(p);
}
const vec = (p: LonLat): [number, number, number] => { const v = [0, 0, 0]; vecInto(p[0], p[1], v, 0); return v as [number, number, number]; };
const lonLatOf = (x: number, y: number, z: number): LonLat => [Math.atan2(y, x) / RAD, Math.asin(clamp(z / (Math.hypot(x, y, z) || 1), -1, 1)) / RAD];
const norm = (v: number[]) => { const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1; return [v[0]! / l, v[1]! / l, v[2]! / l] as [number, number, number]; };
const dot3 = (a: ArrayLike<number>, b: ArrayLike<number>, i = 0, j = 0) => a[i]! * b[j]! + a[i + 1]! * b[j + 1]! + a[i + 2]! * b[j + 2]!;
const cross3 = (a: ArrayLike<number>, b: ArrayLike<number>): [number, number, number] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** The great-circle distance between two places, km (on EARTH_KM): the figure a route's line stands for. */
export function geoKm(a: LonLat, b: LonLat) {
  if (![...a, ...b].every(Number.isFinite)) return NaN;
  return geoDistance(a, b) * EARTH_KM;
}

/** `n` + 1 places along the great circle from a to b (the shortest way round), as lon/lat. */
export function greatCircle(a: LonLat, b: LonLat, n = 64): LonLat[] {
  const A = vec(a), B = vec(b), d = Math.acos(clamp(dot3(A, B), -1, 1)), s = Math.sin(d), out: LonLat[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / Math.max(1, n);
    if (s < 1e-9) { out.push(i < n / 2 || d < 1e-9 ? [a[0], a[1]] : [b[0], b[1]]); continue; }
    const ka = Math.sin((1 - f) * d) / s, kb = Math.sin(f * d) / s;
    out.push(lonLatOf(ka * A[0] + kb * B[0], ka * A[1] + kb * B[1], ka * A[2] + kb * B[2]));
  }
  return out;
}

// ---- the atlases, prepared once per detail ----

/** A cap on the sphere: its centre (unit vector) and angular radius (radians). */
interface Cap { x: number; y: number; z: number; a: number }
/** A piece of a line (unit vectors, 3 a point), its cap, and each point's running length along its whole line (radians). */
interface Chunk { p: Float64Array; cap: Cap; s: Float64Array }
/** A ring or line as chunks, with its length (radians). */
interface Line { chunks: Chunk[]; length: number }
/**
 * A grid cell of the fills: the parts of every feature's rings inside it (unit vectors, closed), by feature; its
 * west edge and south edge (degrees) and size; and where the parallels cross its land (made as they are drawn).
 */
interface Tile { cap: Cap; rings: TileRing[]; lon: number; lat: number; size: number; across: Map<number, number[]>; bands: number[][] | null }
/** A feature's ring cut to a tile: its points (unit vectors, closed) and which of them lie on the tile's edge (always drawn: the tiles meet there). */
interface TileRing { id: number; p: Float64Array; edge: Uint8Array }

/** One detail of one atlas: its features, fill tiles, coast and border strokes. */
interface Level {
  res: GeoRes | 'states';
  features: Feature<Polygon | MultiPolygon>[];
  /** Feature index by its normalised name. */
  index: Map<string, number>;
  tiles: Tile[];
  /** The tiles by their south edge (a row of the grid). */
  rows: Map<number, Tile[]>;
  coast: Chunk[];
  /** The coastline as continuous lines [lon, lat, ...], for coastAlong. */
  coastLines: number[][];
  borders: Chunk[];
  /** The borders as lines [lon, lat, ...], for the flat world. */
  borderLines: number[][];
  outlines: Map<number, Line[]>;
  /** The topology and its object, for a state's own land borders (built on first use). */
  topo: Topology;
  obj: GeometryCollection;
  inner: Map<number, Line[]>;
}

/** A cap round points from..to of p (unit vectors, 3 a point): centred on their mean, reaching the furthest. */
function capOf(p: Float64Array | number[], from = 0, to = p.length / 3): Cap {
  let x = 0, y = 0, z = 0;
  for (let i = from; i < to; i++) { x += p[3 * i]!; y += p[3 * i + 1]!; z += p[3 * i + 2]!; }
  const c = norm([x, y, z]);
  let a = 0;
  for (let i = from; i < to; i++) a = Math.max(a, Math.acos(clamp(dot3(c, p, 0, 3 * i), -1, 1)));
  return { x: c[0], y: c[1], z: c[2], a: a + 1e-6 };
}

/** A segment the atlas has only because a ring was cut: along the antimeridian, or along a pole. */
const artificial = (a: Position, b: Position) =>
  (Math.abs(a[0]!) >= 179.9999 && Math.abs(b[0]!) >= 179.9999 && a[0]! * b[0]! > 0) || (Math.abs(a[1]!) >= 89.99 && Math.abs(b[1]!) >= 89.99);

/** A line's runs (lon/lat positions) without the segments the atlas has only because a ring was cut. */
function runsOf(coords: Position[]): Position[][] {
  const out: Position[][] = [];
  let run: Position[] = [];
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1]!, b = coords[i]!;
    if (artificial(a, b)) { if (run.length > 1) out.push(run); run = []; continue; }
    if (!run.length) run.push(a);
    run.push(b);
  }
  if (run.length > 1) out.push(run);
  return out;
}

/** A line (lon/lat positions) as chunks with running lengths (radians), each chunk added to `out` too. */
function lineOf(coords: Position[], out: Chunk[]): Line {
  const line: Line = { chunks: [], length: 0 };
  if (coords.length < 2) return line;
  const xyz = new Float64Array(coords.length * 3);
  coords.forEach((q, i) => vecInto(q[0]!, q[1]!, xyz, 3 * i));
  const s = new Float64Array(coords.length);
  for (let i = 1; i < coords.length; i++) s[i] = s[i - 1]! + Math.acos(clamp(dot3(xyz, xyz, 3 * i - 3, 3 * i), -1, 1));
  for (let i = 0; i < coords.length - 1; i += CHUNK) {
    const j = Math.min(coords.length, i + CHUNK + 1);
    const ch: Chunk = { p: xyz.slice(3 * i, 3 * j), cap: capOf(xyz, i, j), s: s.slice(i, j) };
    line.chunks.push(ch); out.push(ch);
  }
  line.length = s[coords.length - 1]!;
  return line;
}

/** Sutherland-Hodgman: the part of a planar ring [x, y, ...] on one side of x = v (axis 0) or y = v (axis 1). */
function clipHalf(r: number[], axis: 0 | 1, v: number, below: boolean): number[] {
  const out: number[] = [], n = r.length / 2;
  const inside = (i: number) => (below ? r[2 * i + axis]! <= v : r[2 * i + axis]! >= v);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = inside(i), b = inside(j);
    if (a) out.push(r[2 * i]!, r[2 * i + 1]!);
    if (a !== b) {
      const pa = r[2 * i + axis]!, pb = r[2 * j + axis]!, u = (v - pa) / (pb - pa);
      // (the cut's own coordinate exactly on it)
      if (axis === 0) out.push(v, r[2 * i + 1]! + (r[2 * j + 1]! - r[2 * i + 1]!) * u);
      else out.push(r[2 * i]! + (r[2 * j]! - r[2 * i]!) * u, v);
    }
  }
  return out;
}

/**
 * A feature's ring (lon/lat) as a planar ring with its longitudes made continuous (a ring across the
 * antimeridian runs on past 180) and a ring round a pole closed along it, so it can be clipped in the plane.
 */
function planar(ring: Position[]): number[] {
  const r: number[] = [];
  let lon = ring[0]![0]!, net = 0;
  for (let i = 0; i < ring.length; i++) {
    if (i) { let d = ring[i]![0]! - ring[i - 1]![0]!; d -= 360 * Math.round(d / 360); lon += d; net += d; }
    r.push(lon, ring[i]![1]!);
  }
  if (Math.abs(net) > 180) {
    const pole = r.filter((_, i) => i % 2).reduce((s, y) => s + y, 0) < 0 ? -90 : 90;
    r.push(lon, pole, ring[0]![0]!, pole);
  }
  return r;
}

/** Cuts a planar ring into the grid's cells of `size` degrees, adding each piece to its tile. */
function tileRing(r: number[], id: number, size: number, tiles: Map<string, { x: number; y: number; rings: TileRing[] }>) {
  const split = (ring: number[], x0: number, x1: number, y0: number, y1: number) => {
    if (ring.length < 6) return;
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (let i = 0; i < ring.length; i += 2) { minx = Math.min(minx, ring[i]!); maxx = Math.max(maxx, ring[i]!); miny = Math.min(miny, ring[i + 1]!); maxy = Math.max(maxy, ring[i + 1]!); }
    // (the cells the ring touches, inside the region)
    x0 = Math.max(x0, Math.floor(minx / size) * size); x1 = Math.min(x1, Math.ceil(maxx / size) * size);
    y0 = Math.max(y0, Math.floor(miny / size) * size); y1 = Math.min(y1, Math.ceil(maxy / size) * size);
    if (x1 - x0 < 1e-9 || y1 - y0 < 1e-9) return;
    const nx = Math.round((x1 - x0) / size), ny = Math.round((y1 - y0) / size);
    if (nx > 1 || ny > 1) {
      if (nx >= ny) { const m = x0 + Math.floor(nx / 2) * size; split(clipHalf(ring, 0, m, true), x0, m, y0, y1); split(clipHalf(ring, 0, m, false), m, x1, y0, y1); }
      else { const m = y0 + Math.floor(ny / 2) * size; split(clipHalf(ring, 1, m, true), x0, x1, y0, m); split(clipHalf(ring, 1, m, false), x0, x1, m, y1); }
      return;
    }
    // (a cell: a piece with no area, left by clipping along an edge, adds nothing)
    let area = 0;
    for (let i = 0, n = ring.length / 2; i < n; i++) { const j = (i + 1) % n; area += ring[2 * i]! * ring[2 * j + 1]! - ring[2 * j]! * ring[2 * i + 1]!; }
    if (Math.abs(area) < 1e-12) return;
    const key = `${(((x0 % 360) + 540) % 360) - 180},${y0}`;
    let t = tiles.get(key);
    if (!t) tiles.set(key, (t = { x: (((x0 % 360) + 540) % 360) - 180, y: y0, rings: [] }));
    const n = ring.length / 2, p = new Float64Array((n + 1) * 3), edge = new Uint8Array(n + 1);
    for (let i = 0; i < n; i++) {
      const x = ring[2 * i]!, y = ring[2 * i + 1]!;
      vecInto(x, y, p, 3 * i);
      edge[i] = Number(x === x0 || x === x1 || y === y0 || y === y1);
    }
    p.copyWithin(p.length - 3, 0, 3);
    edge[n] = edge[0]!;
    t.rings.push({ id, p, edge });
  };
  // (cells on one grid from the equator and the prime meridian, so a parallel finds its tiles by row)
  split(r, -Infinity, Infinity, -Infinity, Infinity);
}

/**
 * Where the parallel at `lat` crosses a tile's land: [west, east, ...] longitude pairs (degrees), by the fills'
 * own nonzero rule (a lake's ring wound the other way stays water), made once per tile and parallel.
 */
function landAcross(tile: Tile, lat: number): number[] {
  const known = tile.across.get(lat);
  if (known) return known;
  const out = crossings(tile, lat);
  tile.across.set(lat, out);
  return out;
}

/** Where the parallel at `lat` crosses a tile's land (as landAcross, made afresh). */
function crossings(tile: Tile, lat: number): number[] {
  const z0 = Math.sin(lat * RAD), mid = tile.lon + tile.size / 2, hits: number[] = [], dirs: number[] = [];
  const band = bandsOf(tile)[clamp(Math.floor(((lat - tile.lat) / tile.size) * BANDS), 0, BANDS - 1)]!;
  for (let k = 0; k < band.length; k += 2) {
    const p = tile.rings[band[k]!]!.p, i = band[k + 1]!;
    // (a vertex on the parallel counts as below it, so a ring touching it from below never crosses it)
    const za = p[i + 2]!, zb = p[i + 5]!;
    if (za > z0 === zb > z0) continue;
    const u = (z0 - za) / (zb - za), x = p[i]! + (p[i + 3]! - p[i]!) * u, y = p[i + 1]! + (p[i + 4]! - p[i + 1]!) * u;
    const lon = Math.atan2(y, x) / RAD;
    hits.push(mid + ((((lon - mid) % 360) + 540) % 360) - 180);
    dirs.push(zb > za ? 1 : -1);
  }
  const order = hits.map((_, i) => i).sort((a, b) => hits[a]! - hits[b]!), out: number[] = [];
  let wind = 0, from = 0;
  for (const i of order) {
    const was = wind;
    wind += dirs[i]!;
    if (!was && wind) from = hits[i]!;
    else if (was && !wind) out.push(from, hits[i]!);
  }
  return out;
}

/** Bands of latitude a tile's edges are sorted into (made once per tile), so a parallel looks only at the edges near it. */
const BANDS = 64;
/** A tile's edges by band: [ring, offset, ...] for every edge whose latitudes reach into the band. */
function bandsOf(tile: Tile): number[][] {
  if (tile.bands) return tile.bands;
  const bands: number[][] = Array.from({ length: BANDS }, () => []), per = tile.size / BANDS;
  tile.rings.forEach(({ p }, r) => {
    for (let i = 0; i + 5 < p.length; i += 3) {
      const a = Math.asin(clamp(p[i + 2]!, -1, 1)) / RAD, b = Math.asin(clamp(p[i + 5]!, -1, 1)) / RAD;
      const lo = clamp(Math.floor((Math.min(a, b) - 1e-9 - tile.lat) / per), 0, BANDS - 1), hi = clamp(Math.floor((Math.max(a, b) + 1e-9 - tile.lat) / per), 0, BANDS - 1);
      for (let k = lo; k <= hi; k++) bands[k]!.push(r, i);
    }
  });
  tile.bands = bands;
  return bands;
}

const polygonsOf = (f: Feature<Polygon | MultiPolygon>): Position[][][] => (!f.geometry ? [] : f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);

/** Builds one detail of an atlas: its features, fill tiles, coast and borders. */
function buildLevel(res: GeoRes | 'states', topo: Topology): Level {
  const objName = res === 'states' ? 'states' : 'countries';
  const obj = topo.objects[objName] as GeometryCollection;
  const fc = feature(topo, obj) as unknown as { features: Feature<Polygon | MultiPolygon>[] };
  const features = fc.features;
  const index = new Map<string, number>();
  features.forEach((f, i) => { const n = String(f.properties?.name ?? ''); if (n && !index.has(placeKey(n))) index.set(placeKey(n), i); });
  const size = TILE[res], grid = new Map<string, { x: number; y: number; rings: TileRing[] }>();
  features.forEach((f, id) => { for (const poly of polygonsOf(f)) for (const ring of poly) tileRing(planar(ring), id, size, grid); });
  const tiles: Tile[] = [...grid.values()].map((g) => {
    const corners: number[] = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.5, 0.5]] as const) {
      const v = vec([g.x + dx * size, clamp(g.y + dy * size, -90, 90)]);
      corners.push(...v);
    }
    // (the cap round the cell's corners and edge midpoints, widened by the bulge of its edges)
    const cap = capOf(corners);
    return { cap: { ...cap, a: cap.a + size * RAD * 0.08 }, rings: g.rings, lon: g.x, lat: g.y, size, across: new Map(), bands: null };
  });
  const rows = new Map<number, Tile[]>();
  for (const t of tiles) { const row = rows.get(t.lat) ?? []; row.push(t); rows.set(t.lat, row); }
  const coast: Chunk[] = [], coastLines: number[][] = [], borders: Chunk[] = [], borderLines: number[][] = [];
  if (res !== 'states') {
    const shore = mesh(topo, obj, (a, b) => a === b) as unknown as { coordinates: Position[][] };
    for (const l of shore.coordinates) for (const run of runsOf(l)) { lineOf(run, coast); coastLines.push(run.flatMap((q) => [q[0]!, q[1]!])); }
  }
  const inner = mesh(topo, obj, (a, b) => a !== b) as unknown as { coordinates: Position[][] };
  for (const l of inner.coordinates) for (const run of runsOf(l)) { lineOf(run, borders); borderLines.push(run.flatMap((q) => [q[0]!, q[1]!])); }
  return { res, features, index, tiles, rows, coast, coastLines, borders, borderLines, outlines: new Map(), topo, obj, inner: new Map() };
}

/** A feature's rings as lines with running lengths (built once, on first use). */
function outlineOf(L: Level, id: number): Line[] {
  let o = L.outlines.get(id);
  if (!o) {
    const sink: Chunk[] = [];
    o = [];
    for (const poly of polygonsOf(L.features[id]!)) for (const ring of poly) for (const run of runsOf(ring)) { const line = lineOf(run, sink); if (line.chunks.length) o.push(line); }
    L.outlines.set(id, o);
  }
  return o;
}

/**
 * A US state's land borders with its neighbours, as lines (built once): its accent outline, where its coast is
 * the census's and the chart's own coast stands for it.
 */
function innerOf(L: Level, id: number): Line[] {
  let o = L.inner.get(id);
  if (!o) {
    const geom = L.obj.geometries[id]!, sink: Chunk[] = [];
    const m = mesh(L.topo, L.obj, (a, b) => a !== b && (a === geom || b === geom)) as unknown as { coordinates: Position[][] };
    o = m.coordinates.flatMap((l) => runsOf(l)).map((run) => lineOf(run, sink)).filter((line) => line.chunks.length);
    L.inner.set(id, o);
  }
  return o;
}

/** The world atlases, read through Vite (offline: never fetched). */
const ATLAS: Record<GeoRes, () => Promise<{ default: unknown }>> = {
  '110m': () => import('world-atlas/countries-110m.json'),
  '50m': () => import('world-atlas/countries-50m.json'),
  '10m': () => import('world-atlas/countries-10m.json'),
};
/** Each detail as built, shared by every scene in the page. */
const built = new Map<string, Promise<Level>>();
/** One detail, read and built once per page (every scene shares it). */
function levelOf(res: GeoRes | 'states'): Promise<Level> {
  let p = built.get(res);
  if (!p) {
    const load = res === 'states' ? import('us-atlas/states-10m.json') : ATLAS[res]();
    p = load.then((m) => buildLevel(res, m.default as Topology));
    built.set(res, p);
  }
  return p;
}

// ---- names ----

/** The atlas's abbreviations, spelled out for the lookups. */
const ABBR: [RegExp, string][] = [[/\bdem\b/g, 'democratic'], [/\brep\b/g, 'republic'], [/\bis\b/g, 'islands'], [/\bi\b/g, 'island'], [/\bst\b/g, 'saint'], [/\beq\b/g, 'equatorial'], [/\bfr\b/g, 'french'], [/\bs\b/g, 'south'], [/\bn\b/g, 'north'], [/\bw\b/g, 'western'], [/\bbr\b/g, 'british'], [/\bherz\b/g, 'herzegovina'], [/\bgeo\b/g, 'georgia'], [/\bter\b/g, 'territory'], [/\bvin\b/g, 'vincent'], [/\bgren\b/g, 'grenadines'], [/\bbarb\b/g, 'barbuda']];
/** A name as the lookups compare it: no accents, case, punctuation, "the", "of" or "and"; the atlas's abbreviations spelled out. */
function placeKey(s: string) {
  let k = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ');
  for (const [re, w] of ABBR) k = k.replace(re, w);
  return k.replace(/\b(the|of|and)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The names people use for countries, to the atlas's own. */
const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'United States of America', us: 'United States of America', 'u s': 'United States of America', 'u s a': 'United States of America', 'united states': 'United States of America', america: 'United States of America',
  uk: 'United Kingdom', 'u k': 'United Kingdom', britain: 'United Kingdom', 'great britain': 'United Kingdom', gb: 'United Kingdom',
  korea: 'South Korea', 'republic korea': 'South Korea', rok: 'South Korea', dprk: 'North Korea', 'democratic people s republic korea': 'North Korea',
  drc: 'Dem. Rep. Congo', 'dr congo': 'Dem. Rep. Congo', 'congo kinshasa': 'Dem. Rep. Congo', 'congo brazzaville': 'Congo', 'republic congo': 'Congo',
  'russian federation': 'Russia', uae: 'United Arab Emirates', emirates: 'United Arab Emirates', 'ivory coast': "Côte d'Ivoire", 'czech republic': 'Czechia',
  burma: 'Myanmar', holland: 'Netherlands', turkiye: 'Turkey', persia: 'Iran', 'east timor': 'Timor-Leste', swaziland: 'eSwatini', 'cape verde': 'Cabo Verde',
  'north macedonia': 'Macedonia', prc: 'China', 'mainland china': 'China', roc: 'Taiwan', car: 'Central African Rep.', png: 'Papua New Guinea', nz: 'New Zealand',
  ksa: 'Saudi Arabia', falklands: 'Falkland Is.', 'faroe islands': 'Faeroe Is.', 'viet nam': 'Vietnam', 'lao pdr': 'Laos', 'syrian arab republic': 'Syria',
  'vatican city': 'Vatican', 'holy see': 'Vatican', bosnia: 'Bosnia and Herz.', 'sao tome': 'São Tomé and Principe', 'st kitts': 'St. Kitts and Nevis',
};
/** The US states' postal codes. */
const STATE_CODES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee',
  TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
};
/** The other names people use for US states. */
const STATE_ALIASES: Record<string, string> = { 'washington dc': 'District of Columbia', 'washington d c': 'District of Columbia', dc: 'District of Columbia', 'd c': 'District of Columbia', 'washington state': 'Washington' };

/** A country or a US state, as the atlas has it. */
export interface GeoPlace {
  /** The atlas's own name ("United States of America", "Dem. Rep. Congo", "Virginia"). */
  name: string;
  kind: 'country' | 'state';
  /** ISO 3166 numeric code (a country) or FIPS code (a state), as the atlas gives it ('' where it has none). */
  id: string;
  /** The centroid of its main body (the parts within 700 km of its largest: the contiguous US, mainland France). */
  centroid: LonLat;
  /** Its main body's bounds, [[west, south], [east, north]] (west > east across the antimeridian). */
  bounds: [LonLat, LonLat];
  /** Its whole area, km² (every part, from the 1:50m atlas). */
  area: number;
  /** Points round its main body (up to 400), for fitting a view to it. */
  body: LonLat[];
}

/** Builds a place from its feature: area, main body, centroid, bounds. */
function placeOf(f: Feature<Polygon | MultiPolygon>, kind: 'country' | 'state'): GeoPlace {
  const polys = polygonsOf(f);
  let total = 0;
  const parts = polys.map((poly) => {
    let a = geoArea({ type: 'Polygon', coordinates: poly });
    // (a ring wound the other way is the rest of the sphere)
    if (a > 2 * Math.PI) a = 4 * Math.PI - a;
    total += a;
    const ring = poly[0]!, step = Math.max(1, Math.floor(ring.length / 64)), pts = ring.filter((_, i) => i % step === 0).map((q) => [q[0]!, q[1]!] as LonLat);
    const xyz = new Float64Array(pts.length * 3);
    pts.forEach((q, i) => vecInto(q[0], q[1], xyz, 3 * i));
    return { poly, a, xyz, cap: capOf(xyz), pts };
  });
  // the main body: from the largest part, every part within BODY_GAP of one already in it
  const order = parts.map((_, i) => i).sort((i, j) => parts[j]!.a - parts[i]!.a);
  const inBody = new Set<number>(order.length ? [order[0]!] : []);
  const gap = BODY_GAP / EARTH_KM;
  for (let grew = true; grew;) {
    grew = false;
    for (const i of order) {
      if (inBody.has(i)) continue;
      const A = parts[i]!;
      for (const j of inBody) {
        const B = parts[j]!, cc = Math.acos(clamp(A.cap.x * B.cap.x + A.cap.y * B.cap.y + A.cap.z * B.cap.z, -1, 1));
        if (cc - A.cap.a - B.cap.a > gap) continue;
        let near = false;
        for (let u = 0; u < A.xyz.length && !near; u += 3) for (let w = 0; w < B.xyz.length; w += 3) if (Math.acos(clamp(dot3(A.xyz, B.xyz, u, w), -1, 1)) <= gap) { near = true; break; }
        if (near) { inBody.add(i); grew = true; break; }
      }
    }
  }
  const body = [...inBody].map((i) => parts[i]!);
  const geom: MultiPolygon = { type: 'MultiPolygon', coordinates: body.map((b) => b.poly) };
  const all = body.flatMap((b) => b.pts), step = Math.max(1, Math.ceil(all.length / 400));
  const name = String(f.properties?.name ?? '');
  const c = geoCentroid(geom), b = geoBounds(geom);
  return { name, kind, id: f.id === undefined ? '' : String(f.id), centroid: [c[0], c[1]], bounds: [[b[0][0], b[0][1]], [b[1][0], b[1][1]]], area: total * EARTH_KM * EARTH_KM, body: all.filter((_, i) => i % step === 0) };
}

/** Each place's cap, made once. */
const placeCaps = new WeakMap<GeoPlace, Cap>();
/** The cap round a place's main body, a little wider (made once): the tiles a clip near it needs. */
function capOfPlace(P: GeoPlace): Cap {
  let c = placeCaps.get(P);
  if (!c) {
    const xyz = new Float64Array(P.body.length * 3);
    P.body.forEach((q, i) => vecInto(q[0], q[1], xyz, 3 * i));
    const cap = capOf(xyz);
    c = { ...cap, a: cap.a + 0.01 };
    placeCaps.set(P, c);
  }
  return c;
}

/** The warnings given (each once). */
const warned = new Set<string>();
const warnOnce = (key: string, msg: string) => { if (!warned.has(key)) { warned.add(key); console.warn(msg); } };

/**
 * The atlases a scene draws from and the places in them: countries by the names people use ("USA", "UK",
 * "Korea", "DRC", "Ivory Coast", the atlas's "Dem. Rep. Congo" too) and, loaded with `states`, the US states
 * by name or postal code. Make it with loadGeo() in init(); it is shared by every scene in the page.
 * @internal
 */
export class Geo {
  /** Every country (from the 1:50m atlas), and every US state once loaded. */
  readonly countries: GeoPlace[] = [];
  readonly states: GeoPlace[] = [];
  private levels = new Map<GeoRes, Level>();
  private stateLevel: Level | null = null;
  private byKey = new Map<string, GeoPlace>();
  private stateByKey = new Map<string, GeoPlace>();

  /** (loadGeo makes it) */
  constructor(levels: Level[], states: Level | null) {
    for (const L of levels) this.levels.set(L.res as GeoRes, L);
    const names = this.levels.get('50m') ?? levels[levels.length - 1]!;
    for (const f of names.features) { const p = placeOf(f, 'country'); this.countries.push(p); this.byKey.set(placeKey(p.name), p); }
    if (states) {
      this.stateLevel = states;
      for (const f of states.features) { const p = placeOf(f, 'state'); this.states.push(p); this.stateByKey.set(placeKey(p.name), p); }
    }
  }

  /** A country by name or alias, or null. */
  country(q: string | GeoPlace | null | undefined): GeoPlace | null {
    if (!q) return null;
    if (typeof q !== 'string') return q.kind === 'country' ? q : null;
    const k = placeKey(q), alias = COUNTRY_ALIASES[k];
    return this.byKey.get(k) ?? (alias ? this.byKey.get(placeKey(alias)) ?? null : null);
  }

  /** A US state by name ("Virginia"), postal code ("VA") or "DC", or null (load with `states: true`). */
  state(q: string | GeoPlace | null | undefined): GeoPlace | null {
    if (!q) return null;
    if (typeof q !== 'string') return q.kind === 'state' ? q : null;
    const code = STATE_CODES[q.trim().toUpperCase()], k = placeKey(q), alias = STATE_ALIASES[k];
    return this.stateByKey.get(k) ?? this.stateByKey.get(placeKey(code ?? alias ?? '')) ?? null;
  }

  /**
   * A country, else a US state, by name, alias or code ("Georgia" is the country: geo.state('Georgia') is the
   * state). A name it does not know is null, reported once in the BROWSER LOG with the names it has nearby.
   */
  place(q: string | GeoPlace | null | undefined): GeoPlace | null {
    if (!q) return null;
    if (typeof q !== 'string') return q;
    const p = this.country(q) ?? this.state(q);
    if (!p) {
      const k = placeKey(q), near = [...this.countries, ...this.states].filter((x) => placeKey(x.name).startsWith(k.slice(0, 3))).map((x) => x.name).slice(0, 6);
      warnOnce(`place|${q}`, `map: no place "${q}" (countries by name or alias, US states by name or code${this.stateLevel ? '' : ': load them with loadGeo({ states: true })'})${near.length ? `: did you mean ${near.join(', ')}?` : ''}`);
    }
    return p;
  }

  /**
   * Loads the finer coasts a camera's framings need (every scale it holds or reaches: 1:10m from a globe
   * radius of 2600 px), or those for one scale, or the details named. Await it in init(), after the camera.
   */
  async detail(what: MapCam | number | GeoRes[]): Promise<void> {
    const scales = typeof what === 'number' ? [what] : Array.isArray(what) ? [] : what.scales();
    const want = new Set<GeoRes>(Array.isArray(what) ? what : scales.map(resFor));
    for (const r of want) if (!this.levels.has(r)) this.levels.set(r, await levelOf(r));
  }

  /** The details loaded. */
  loaded(): GeoRes[] { return DETAIL_FROM.map(([r]) => r).filter((r) => this.levels.has(r)); }

  /** The detail drawn at a globe radius of `R` px: the one it needs, or the finest loaded under it. */
  levelFor(R: number): Level {
    const want = resFor(R);
    const order: GeoRes[] = ['110m', '50m', '10m'];
    if (!this.levels.has(want)) warnOnce(`detail|${want}`, `map: a view at scale ${Math.round(R)} wants the 1:${want.replace('m', '')} million coasts: await geo.detail(cam) in init()`);
    for (let i = order.indexOf(want); i >= 0; i--) { const L = this.levels.get(order[i]!); if (L) return L; }
    return this.levels.get('50m') ?? [...this.levels.values()][0]!;
  }

  /** The detail the coarse version is drawn at, a globe radius of `R` px: one coarser than levelFor's (1:110m on a globe, 1:50m on a coast; always loaded). */
  roughFor(R: number): Level {
    const order: GeoRes[] = ['110m', '50m', '10m'], want = order[Math.max(0, order.indexOf(resFor(R)) - 1)]!;
    return this.levels.get(want) ?? this.levels.get('110m') ?? [...this.levels.values()][0]!;
  }

  /** Whether a place is on land (by the finest coasts loaded): a name's side of a coast, a pin offshore. */
  isLand(p: LonLat): boolean {
    const L = this.levels.get('10m') ?? this.levels.get('50m') ?? this.levels.get('110m');
    if (!L || !Number.isFinite(p[0]) || !(Math.abs(p[1]) <= 90)) return false;
    const size = TILE[L.res], lon = ((((p[0] + 180) % 360) + 360) % 360) - 180;
    for (const tile of L.rows.get(Math.floor(p[1] / size) * size) ?? []) {
      if (lon < tile.lon || lon >= tile.lon + tile.size) continue;
      const a = crossings(tile, p[1]);
      for (let i = 0; i < a.length; i += 2) if (lon >= a[i]! && lon <= a[i + 1]!) return true;
    }
    return false;
  }

  /** The US states' level (null unless loaded). */
  statesLevel() { return this.stateLevel; }

  /**
   * A stretch of the coastline about `km` long, centred on the coast nearest `p`, smoothed (from the finest
   * detail loaded), as lon/lat: project it with view.path() and set a name along it with textAlong. Empty when
   * no coast is within 1000 km.
   */
  coastAlong(p: LonLat, km = 300): LonLat[] {
    const L = this.levels.get('10m') ?? this.levels.get('50m') ?? this.levels.get('110m');
    if (!L || ![p[0], p[1], km].every(Number.isFinite)) return [];
    const P = vec(p);
    let best = Infinity, line = -1, at = 0;
    L.coastLines.forEach((l, li) => {
      // (a coast shorter than the label is an islet: never the one named)
      let len = 0;
      for (let i = 2; i < l.length; i += 2) len += geoDistance([l[i - 2]!, l[i - 1]!], [l[i]!, l[i + 1]!]);
      if (len * EARTH_KM < km) return;
      for (let i = 0; i < l.length; i += 2) {
        const v = vec([l[i]!, l[i + 1]!]), d = Math.acos(clamp(dot3(P, v), -1, 1));
        if (d < best) { best = d; line = li; at = i / 2; }
      }
    });
    if (line < 0 || best * EARTH_KM > 1000) return [];
    const l = L.coastLines[line]!, n = l.length / 2, pts: [number, number, number][] = [];
    for (let i = 0; i < n; i++) pts.push(vec([l[2 * i]!, l[2 * i + 1]!]));
    // the coast either side of the nearest point, one and a half times the length each way along its every inlet
    // (round an island's ring, past its closing point)
    const ring = n > 3 && dot3(pts[0]!, pts[n - 1]!) > 1 - 1e-12, reach = (1.5 * km) / EARTH_KM, step = (i: number) => (ring ? (i + n - 1) % (n - 1) : i);
    const back: [number, number, number][] = [], ahead: [number, number, number][] = [];
    let s0 = 0, s1 = 0;
    for (let i = at, k = 0; k < n && s0 < reach && (ring || i > 0); k++) { const j = ring ? step(i - 1) : i - 1; s0 += Math.acos(clamp(dot3(pts[i]!, pts[j]!), -1, 1)); back.push(pts[j]!); i = j; }
    for (let i = at, k = 0; k < n && s1 < reach && (ring || i < n - 1); k++) { const j = ring ? (i + 1) % (n - 1) : i + 1; s1 += Math.acos(clamp(dot3(pts[i]!, pts[j]!), -1, 1)); ahead.push(pts[j]!); i = j; }
    const run = [...back.reverse(), pts[at]!, ...ahead], cum = [0];
    for (let i = 1; i < run.length; i++) cum.push(cum[i - 1]! + Math.acos(clamp(dot3(run[i]!, run[i - 1]!), -1, 1)));
    const total = cum[cum.length - 1]!;
    if (!(total > 0)) return [];
    // resampled evenly, then smoothed over about a third of the label's length (a name follows the coast's sweep, not its inlets)
    const N = 120, even: [number, number, number][] = [];
    for (let k = 0, j = 0; k <= N; k++) {
      const s = (total * k) / N;
      while (j < run.length - 2 && cum[j + 1]! < s) j++;
      const u = clamp((s - cum[j]!) / Math.max(1e-12, cum[j + 1]! - cum[j]!)), a = run[j]!, b = run[j + 1] ?? a;
      even.push(norm([lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]));
    }
    const sigma = Math.max(1, ((km / 3 / EARTH_KM) / total) * N), wide = Math.ceil(2 * sigma);
    const smooth = even.map((_, k) => {
      let x = 0, y = 0, z = 0, sum = 0;
      for (let d = -wide; d <= wide; d++) { const q = even[clamp(k + d, 0, N)]!, w = Math.exp(-(d * d) / (2 * sigma * sigma)); x += q[0] * w; y += q[1] * w; z += q[2] * w; sum += w; }
      return norm([x / sum, y / sum, z / sum]);
    });
    // trimmed to `km` along the smoothed curve, centred where the nearest point fell, and short of where it turns
    // back on itself (round a cape: a name never wraps one)
    const sc = [0];
    for (let k = 1; k <= N; k++) sc.push(sc[k - 1]! + Math.acos(clamp(dot3(smooth[k]!, smooth[k - 1]!), -1, 1)));
    const c = clamp(Math.round((s0 / total) * N), 1, N - 1), mid = sc[c]!;
    const along = (k: number) => { const a = smooth[Math.max(0, k - 1)]!, b = smooth[Math.min(N, k + 1)]!; return norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); };
    const heading = along(c), straight = (k: number) => dot3(along(k), heading) > Math.cos(75 * RAD);
    let k0 = c, k1 = c;
    while (k0 > 0 && straight(k0 - 1)) k0--;
    while (k1 < N && straight(k1 + 1)) k1++;
    const from = Math.max(sc[k0]!, mid - km / 2 / EARTH_KM), to = Math.min(sc[k1]!, mid + km / 2 / EARTH_KM);
    const out: LonLat[] = [];
    for (let k = 0; k <= N; k++) if (sc[k]! >= from && sc[k]! <= to) out.push(lonLatOf(...smooth[k]!));
    return out;
  }
}

/** The detail a globe radius wants. */
function resFor(R: number): GeoRes {
  for (const [r, from] of DETAIL_FROM) if (R >= from) return r;
  return '110m';
}

/**
 * Loads the atlases (in init(): offline, read once per page whatever the scenes): the 1:110m and 1:50m
 * countries (every country's name, centroid, bounds and area), and the US states with `states: true`.
 * `detail` loads finer coasts with them ('10m'); geo.detail(cam) loads what a camera needs.
 */
export async function loadGeo(o: { states?: boolean; detail?: GeoRes[] } = {}): Promise<Geo> {
  const want = new Set<GeoRes>(['110m', '50m', ...(o.detail ?? [])]);
  const levels = await Promise.all([...want].map((r) => levelOf(r)));
  return new Geo(levels, o.states ? await levelOf('states') : null);
}

// ---- the view: an orthographic globe ----

/**
 * The globe as one frame sees it: an orthographic projection (the Earth from far off) of radius `R` px,
 * its centre on screen at `at`, turned by `m` (the camera's axes in Earth coordinates: east, north, the
 * centre). MapCam.view(t) gives one; GeoView.of() a fixed one. At a high scale its centre is a flat map.
 */
export class GeoView {
  /** The angle (radians) from the centre the frame can show: what lies further is never projected. */
  readonly reach: number;

  constructor(readonly m: Float64Array, readonly R: number, readonly at: P) {
    const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x! - at[0], y! - at[1]))) / Math.max(1e-6, R);
    this.reach = far >= 1 ? Math.PI / 2 : Math.asin(far) + 0.01;
  }

  /** A fixed view: `centre` at screen point `at` (default the frame's centre), radius `scale` px, rolled `roll` degrees clockwise. */
  static of(centre: LonLat, scale: number, at: P = [W / 2, H / 2], roll = 0): GeoView {
    return new GeoView(axesOf(centre, roll), scale, at);
  }

  /** The place at the view's centre. */
  get centre(): LonLat { return lonLatOf(this.m[6]!, this.m[7]!, this.m[8]!); }

  /** km a screen px spans at the view's centre (a scale bar's unit). */
  get kmPerPx() { return EARTH_KM / this.R; }

  /** How near a place faces the viewer: 1 at the centre, 0 on the limb, negative behind the globe. */
  depth(p: LonLat): number { const v = vec(p); return dot3(this.m, v, 6); }

  /**
   * Where a place is on screen, or null when the globe hides it. `alt` lifts it off the surface (a share of the
   * Earth's radius: a satellite, a flight at the top of its arc), so it shows past the limb.
   */
  project(p: LonLat, alt = 0): P | null {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    const v = vec(p), m = this.m, x = dot3(m, v, 0), y = dot3(m, v, 3), z = dot3(m, v, 6), r = 1 + alt;
    if (z <= 0 && Math.hypot(x, y) * r <= 1) return null;
    return [this.at[0] + this.R * r * x, this.at[1] - this.R * r * y];
  }

  /** The longest unbroken run of `pts` (lon/lat) the frame shows, on screen: a path for textAlong. */
  path(pts: LonLat[], alt = 0): P[] {
    let best: P[] = [], run: P[] = [];
    for (const q of pts) {
      const s = this.project(q, alt);
      if (s) run.push(s);
      else { if (run.length > best.length) best = run; run = []; }
    }
    return run.length > best.length ? run : best;
  }

  /** The place under a screen point, or null off the globe. */
  unproject(x: number, y: number): LonLat | null {
    const u = (x - this.at[0]) / this.R, w = -(y - this.at[1]) / this.R, r2 = u * u + w * w, m = this.m;
    if (!(r2 <= 1)) return null;
    const z = Math.sqrt(1 - r2);
    return lonLatOf(u * m[0]! + w * m[3]! + z * m[6]!, u * m[1]! + w * m[4]! + z * m[7]!, u * m[2]! + w * m[5]! + z * m[8]!);
  }

  /** The globe's disc on screen: its centre and radius, px (a match cut on a circle, a carry into the globe). */
  get disc(): { x: number; y: number; r: number } { return { x: this.at[0], y: this.at[1], r: this.R }; }

  /**
   * Where a place is on screen, for a cut that carries something into or out of the map: a point with its
   * pin's reach round it, or a country or state by its main body (see GeoAnchor); null when the globe hides it.
   */
  anchor(what: LonLat | GeoPlace, alt = 0): GeoAnchor | null { return anchorOf(this, what, alt); }

  /** Whether any of a cap may show (on the near side, within the frame's reach). */
  sees(c: Cap) { return Math.acos(clamp(c.x * this.m[6]! + c.y * this.m[7]! + c.z * this.m[8]!, -1, 1)) - c.a <= this.reach; }
  /** Whether any of a cap lies on the far side. */
  behind(c: Cap) { return Math.acos(clamp(c.x * this.m[6]! + c.y * this.m[7]! + c.z * this.m[8]!, -1, 1)) + c.a >= Math.PI / 2; }
}

/**
 * Where a place is on a frame, for a cut into or out of the map (a word carried onto a city, a match cut from
 * a country's shape): its point and its screen box.
 */
export interface GeoAnchor {
  /** Its point on screen, px: the place itself, or a country's or state's centroid (its main body's). */
  x: number;
  y: number;
  /** Its screen box [x, y, w, h] (seams' Rect: carry() takes it as it is): a country's or state's main body as the frame shows it; a point's pin (16 px round it). */
  box: Rect;
  /** How squarely it faces the viewer: 1 at the globe's centre, 0 at the limb (1 on a flat world). */
  depth: number;
}

/** A place's anchor on a frame (null when hidden). */
function anchorOf(v: GeoView | GeoFlat, what: LonLat | GeoPlace, alt: number): GeoAnchor | null {
  const point = Array.isArray(what), at = point ? (what as LonLat) : (what as GeoPlace).centroid;
  const q = v instanceof GeoView ? v.project(at, alt) : v.project(at);
  if (!q) return null;
  const depth = v instanceof GeoView ? clamp(v.depth(at)) : 1;
  if (point) return { x: q[0], y: q[1], box: [q[0] - 16, q[1] - 16, 32, 32], depth };
  let x0 = q[0], y0 = q[1], x1 = q[0], y1 = q[1];
  for (const b of (what as GeoPlace).body) {
    const s = v.project(b);
    if (s) { x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[0]); y1 = Math.max(y1, s[1]); }
  }
  return { x: q[0], y: q[1], box: [x0, y0, x1 - x0, y1 - y0], depth };
}

/** The camera's axes (east, north, centre, rows of 3) for a centre and a clockwise roll (degrees). */
function axesOf(c: LonLat, roll = 0): Float64Array {
  const l = c[0] * RAD, p = c[1] * RAD, g = roll * RAD;
  const E = [-Math.sin(l), Math.cos(l), 0], N = [-Math.sin(p) * Math.cos(l), -Math.sin(p) * Math.sin(l), Math.cos(p)], C = vec(c);
  const cg = Math.cos(g), sg = Math.sin(g);
  return new Float64Array([E[0]! * cg + N[0]! * sg, E[1]! * cg + N[1]! * sg, E[2]! * cg + N[2]! * sg, -E[0]! * sg + N[0]! * cg, -E[1]! * sg + N[1]! * cg, -E[2]! * sg + N[2]! * cg, C[0], C[1], C[2]]);
}

/** Rotates the vector at v[i..i+2] about the unit axis k by angle a (Rodrigues), into out at j. */
function rotateInto(v: ArrayLike<number>, i: number, k: number[], a: number, out: Float64Array, j: number) {
  const c = Math.cos(a), s = Math.sin(a), x = v[i]!, y = v[i + 1]!, z = v[i + 2]!, d = k[0]! * x + k[1]! * y + k[2]! * z;
  out[j] = x * c + (k[1]! * z - k[2]! * y) * s + k[0]! * d * (1 - c);
  out[j + 1] = y * c + (k[2]! * x - k[0]! * z) * s + k[1]! * d * (1 - c);
  out[j + 2] = z * c + (k[0]! * y - k[1]! * x) * s + k[2]! * d * (1 - c);
}

// ---- the camera ----

/** A map camera key: when the camera arrives, and the framing it arrives at. */
export interface MapKey {
  /** When the camera arrives (film time). */
  t: number;
  /** The place at the framing's `at` (default: the key before's). */
  centre?: LonLat;
  /** The globe's radius, px (default the key before's): 420 spans the safe width; 2600 a country; 20000 a coast. */
  scale?: number;
  /**
   * Frames a place (a GeoPlace or its name) or a set of places [lon, lat][] in `into`: sets scale and at, and the
   * centre (its main body's centroid, or the places' middle) unless `centre` is given too (a route seen from south
   * of it, so its arc bows across the globe).
   */
  fit?: GeoPlace | string | LonLat[];
  /** The screen rect [x, y, w, h] `fit` fills (default [90, 330, 840, 820]: the safe width, over the caption band). */
  into?: Rect;
  /** How much of `into` the fitted place leaves free round it (default 0.08). */
  pad?: number;
  /** The screen point the centre sits at (default the key before's; [540, 960] first). */
  at?: P;
  /** The map turned clockwise, degrees (default 0: north up). */
  roll?: number;
  /** Seconds of the move ending at t (default DUR.camera, never longer than the gap since the key before). */
  move?: number;
  /** The move's ease of time ('smooth', EASE.move, default; 'snap', 'push', or any curve). */
  ease?: Ease2D;
  /** How far the move pulls back to travel (van Wijk's rho, default 1.4: lower stays closer in, 0.6-2). */
  rho?: number;
}

/**
 * A key as the camera holds it: its axes, radius and anchor, and the move that arrives at it, with how far that
 * move travels on screen (px, at its scale and zoom) and whether it is fast (the map drawn coarse while it travels).
 */
interface Framing { t: number; m: Float64Array; R: number; at: P; move: number; ease: (x: number) => number; easeName: string; rho: number; span: number; fast: boolean }

/** How far the move from framing a to b travels: across the globe at their scale (px), and in zoom (|ln| of their radii's ratio). */
function travel(a: Framing, b: Framing) {
  const turn = Math.acos(clamp(dot3(a.m, b.m, 6, 6), -1, 1));
  return { dist: turn * Math.sqrt(a.R * b.R) + Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]), dz: Math.abs(Math.log(b.R / a.R)) };
}

/** A move's ease by name. */
const EASES = { smooth: EASE.move, snap: EASE.enter, push: EASE.enterSoft };

/**
 * A camera over the globe, keyed on t: it holds each framing (creeping in), then travels to the next as one
 * move: the globe turns along the great circle between the two centres while it zooms on van Wijk's smooth
 * path (pulling back to travel, then diving in), the roll easing to the new framing's. A dive from the
 * whole globe (scale ~420) to a coast (~20000) is one key with `fit` or `scale`: the map is drawn coarse
 * while it travels (`rough`) and its fine finish eases in as it lands. `view(t)` is the frame's GeoView;
 * `anchor` and `disc` give where a place and the globe are at t (for a cut into or out of the map); `smear`
 * carries a Canvas2D layer through the sub-frames as Cam2D's does.
 */
export class MapCam {
  private keys: Framing[];
  private logged: string | null = null;

  /** creep: zoom gained per second while it holds (default 0.03, at most 25% in all). */
  constructor(private geo: Geo, keys: MapKey[], private o: { creep?: number } = {}) {
    if (!keys.length || keys.some((k) => !Number.isFinite(k.t))) throw new Error('MapCam: keys need a finite t each (a word not found gives undefined)');
    const sorted = [...keys].sort((a, b) => a.t - b.t);
    let prev: Framing | null = null;
    this.keys = sorted.map((k) => (prev = this.resolve(k, prev)));
    this.log();
    for (let i = 1; i < this.keys.length; i++) this.measure(i);
  }

  /** A key as a framing: its axes, radius and anchor, a fit worked out. */
  private resolve(k: MapKey, prev: Framing | null): Framing {
    const ez = typeof k.ease === 'function' ? k.ease : EASES[k.ease ?? 'smooth'];
    const base = { t: k.t, move: k.move ?? DUR.camera, ease: ez, easeName: typeof k.ease === 'function' ? 'custom' : k.ease ?? 'smooth', rho: k.rho ?? 1.4, span: 0, fast: false };
    const roll = k.roll ?? 0;
    if (k.fit) {
      const f = fitView(this.geo, k.fit, k.into ?? [90, 330, 840, 820], k.pad ?? 0.08, roll, k.centre);
      if (f) return { ...base, m: f.m, R: f.R, at: f.at };
    }
    const centre = k.centre ?? (prev ? lonLatOf(prev.m[6]!, prev.m[7]!, prev.m[8]!) : [0, 20] as LonLat);
    return { ...base, m: axesOf(centre, roll), R: Math.max(1, k.scale ?? prev?.R ?? 420), at: k.at ?? prev?.at ?? [W / 2, H / 2] };
  }

  /**
   * The move into key i: how far it travels on screen (its span) and whether it is fast, its speed past
   * ROUGH_SPEED somewhere along it (sampled: the dive from a globe to a coast is; a globe turning under a route
   * being drawn is not).
   */
  private measure(i: number) {
    const a = this.keys[i - 1]!, b = this.keys[i]!, dur = Math.min(b.move, b.t - a.t);
    if (!(dur > 0)) return;
    const { dist, dz } = travel(a, b);
    b.span = dist + (Math.hypot(W, H) / 2) * dz;
    for (let j = 0; j < 32 && !b.fast; j++) b.fast = this.speed(b.t - dur + (dur * (j + 0.5)) / 32) > ROUGH_SPEED;
  }

  /** The globe radii the camera holds at (for geo.detail). */
  scales(): number[] { return this.keys.flatMap((k) => [k.R, k.R * 1.25]); }

  /** Logs the camera's moves and creep once, under the entry that made it (as Cam2D does). */
  private log() {
    const scene = motionScene();
    if (this.logged !== null || !scene) return;
    this.logged = scene;
    const K = this.keys, creep = this.o.creep ?? 0.03;
    if (creep > 0) logMotion({ k: 'creep', t: K[0]!.t, rate: creep, scene });
    for (let i = 1; i < K.length; i++) {
      const a = K[i - 1]!, b = K[i]!, gap = b.t - a.t, dur = Math.min(b.move, gap), { dist, dz } = travel(a, b);
      if (!(dur > 0) || (dist < 0.5 && dz < 1e-4)) continue;
      let at = 0, slope = 0;
      for (let j = 0; j < 100; j++) { const s = (b.ease((j + 1) / 100) - b.ease(j / 100)) * 100; if (s > slope) { slope = s; at = j / 100; } }
      logMotion({ k: 'cam', t: b.t, t0: b.t - dur, t1: b.t, ease: b.easeName, dist: Math.round(dist), dz, dr: 0, peak: b.t - dur + at * dur, vmax: Math.round((dist * slope) / dur), scene, via: 'MapCam' });
    }
  }

  /** The framing held at t (creeping) from key i. */
  private held(i: number, t: number): Framing {
    const k = this.keys[i]!, creep = Math.min(0.25, (this.o.creep ?? 0.03) * Math.max(0, t - k.t));
    return { ...k, R: k.R * (1 + creep) };
  }

  /** The view at t. */
  view(t: number): GeoView {
    if (this.logged === null) this.log();
    const K = this.keys;
    let i = 0;
    while (i + 1 < K.length && K[i + 1]!.t <= t) i++;
    const b = K[i + 1];
    const gap = b ? b.t - K[i]!.t : Infinity, dur = b ? Math.min(b.move, gap) : 0, moveAt = b ? b.t - dur : Infinity;
    if (!b || t <= moveAt) { const h = this.held(i, t); return new GeoView(h.m, h.R, h.at); }
    const a = this.held(i, moveAt), k = b.ease(clamp((t - moveAt) / Math.max(1e-3, dur)));
    return between(a, b, k);
  }

  /** The globe's disc on screen at t: its centre and radius, px (a match cut on a circle into or out of the globe). */
  disc(t: number) { return this.view(t).disc; }

  /**
   * How calm the frame is at t, 0..1: 1 while the camera holds or moves under ~600 px/s on screen, down to 0 at
   * ~1500 px/s (a dive's middle), so the map's finest finish (hatching, waterlines, state lines: draw()'s
   * `calm`) eases out where the motion blur would take it anyway and comes back as the camera lands.
   */
  calm(t: number): number { return 1 - clamp((this.speed(t) - 600) / 900); }

  /** How fast the frame moves at t: the fastest of five points across it, screen px/s. */
  private speed(t: number): number {
    const a = this.view(t), b = this.view(t + 1 / 30);
    let fast = 0;
    for (const [x, y] of [[W / 2, H / 2], [W * 0.2, H * 0.2], [W * 0.8, H * 0.2], [W * 0.2, H * 0.8], [W * 0.8, H * 0.8]] as const) {
      const p = a.unproject(x, y), q = p ? b.project(p) : null;
      if (q) fast = Math.max(fast, Math.hypot(q[0] - x, q[1] - y) * 30);
    }
    return fast;
  }

  /**
   * How much of the map is its coarse version at t, 0..1 (GeoMap.rough draws it): 1 through a fast move (one
   * past ~1500 px/s on screen: the dive from a globe to a coast), coming in over the first few px it travels
   * (the hold's linework still under it: still()) and giving way over DUR.move once the camera lands, so the fine
   * finish eases in as it settles; 0 while the camera holds, and through a slow move (drawn fine each frame, its
   * finish eased by calm).
   */
  rough(t: number): number {
    const K = this.keys;
    let i = 0;
    while (i + 1 < K.length && K[i + 1]!.t <= t) i++;
    const a = K[i]!, b = K[i + 1];
    let k = a.fast && t >= a.t ? 1 - EASE.enterSoft(clamp((t - a.t) / DUR.move)) : 0;
    if (b?.fast) {
      const dur = Math.min(b.move, b.t - a.t), from = b.t - dur;
      if (t > from) k = Math.max(k, clamp((b.ease(clamp((t - from) / Math.max(1e-3, dur))) * b.span) / ROUGH_PX));
    }
    return k;
  }

  /**
   * The time a layer of the map's still linework is drawn at, as its stale() key: the start of the hold t is
   * in (or the end of the last `busy` span in it), so the layer is drawn once a hold and the compositor carries
   * the creep (comp.draw(r, layer.texture, out, cam.smear(f.t, at))); t itself while the camera moves (a fast
   * move once its coarse version is in: till then the hold's layer stays under it) or inside a `busy` span
   * (something on the layer animating: the map fading in on draw()'s t0, [t0, t0 + DUR.move]). Draw what happens
   * on the map (lit places, routes, pins, names) on a layer of its own each frame, over the coarse version.
   */
  still(t: number, busy: [number | undefined, number | undefined][] = []): number {
    const K = this.keys;
    let i = 0;
    while (i + 1 < K.length && K[i + 1]!.t <= t) i++;
    const b = K[i + 1];
    if (b && t > b.t - Math.min(b.move, b.t - K[i]!.t) && (!b.fast || this.rough(t) >= 1)) return t;
    let s = K[i]!.t;
    for (const [a, e] of busy) {
      if (a === undefined || e === undefined || !Number.isFinite(a) || !Number.isFinite(e)) continue;
      if (t >= a && t < e) return t;
      if (e <= t && e > s) s = e;
    }
    return s;
  }

  /**
   * Where a place (lon/lat, a GeoPlace or its name) is on screen at t, pure in t: the point and box a cut
   * carries something onto (a city a word lands on as the scene opens) or out from (as it ends).
   */
  anchor(t: number, what: LonLat | GeoPlace | string, alt = 0): GeoAnchor | null {
    const p = typeof what === 'string' ? this.geo.place(what) : what;
    return p ? this.view(t).anchor(p, alt) : null;
  }

  /**
   * The Compositor transform that carries a layer drawn at `drawnAt` to where the camera has it at sub-frame
   * time t (the place under the frame's anchor followed, the zoom about it): comp.draw(r, layer.texture, out,
   * cam.smear(f.t, tf)), so a fast turn or dive blurs as GL does. Only for a layer drawn wholly on the map.
   */
  smear(t: number, drawnAt: number): { scale: [number, number]; offset: [number, number] } {
    const v0 = this.view(drawnAt), v1 = this.view(t), c = v0.centre;
    const A = v0.project(c), B = v1.project(c), k = v1.R / v0.R;
    if (!A || !B || !(k > 0) || !Number.isFinite(k)) return { scale: [1, 1], offset: [0, 0] };
    return { scale: [1 / k, 1 / k], offset: [(A[0] - B[0] / k) / W + 0.5 / k - 0.5, 0.5 - 0.5 / k - (A[1] - B[1] / k) / H] };
  }
}

/**
 * Van Wijk and Nuij's smooth zoom (as d3's interpolateZoom, with its curvature rho): from a view of width w0
 * to one of width w1 a distance d away, the pan and zoom at share s of the path, so the eye's speed is
 * steady: [how far along (0..d), the width].
 * @internal
 */
export function smoothZoom(d: number, w0: number, w1: number, rho = Math.SQRT2): (s: number) => [number, number] {
  const r2 = rho * rho, r4 = r2 * r2;
  if (!(d > 1e-9)) {
    const S = Math.log(w1 / w0) / rho;
    return (s) => [d * s, w0 * Math.exp(rho * s * S)];
  }
  const b0 = (w1 * w1 - w0 * w0 + r4 * d * d) / (2 * w0 * r2 * d), b1 = (w1 * w1 - w0 * w0 - r4 * d * d) / (2 * w1 * r2 * d);
  const z0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), z1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (z1 - z0) / rho;
  return (s) => {
    const x = s * S, u = (w0 / (r2 * d)) * (Math.cosh(z0) * Math.tanh(rho * x + z0) - Math.sinh(z0));
    return [u * d, (w0 * Math.cosh(z0)) / Math.cosh(rho * x + z0)];
  };
}

/** The view a share k (0..1, eased) of the way from framing a to b: turn along the great circle, van Wijk's zoom, roll eased. */
function between(a: Framing, b: Framing, k: number): GeoView {
  const cA = [a.m[6]!, a.m[7]!, a.m[8]!], cB = [b.m[6]!, b.m[7]!, b.m[8]!], d = Math.acos(clamp(dot3(cA, cB), -1, 1));
  const [u, w] = smoothZoom(d, W / a.R, W / b.R, Math.max(0.1, b.rho))(k);
  const f = d > 1e-9 ? clamp(u / d) : k, R = W / w;
  let axis = cross3(cA, cB);
  const len = Math.hypot(...axis);
  axis = len > 1e-9 ? [axis[0] / len, axis[1] / len, axis[2] / len] : [a.m[3]!, a.m[4]!, a.m[5]!];
  // A's axes carried along the great circle, then rolled toward B's
  const r = new Float64Array(9);
  for (let j = 0; j < 9; j += 3) rotateInto(a.m, j, axis, f * d, r, j);
  const r1 = new Float64Array(9);
  for (let j = 0; j < 9; j += 3) rotateInto(a.m, j, axis, d, r1, j);
  let delta = Math.atan2(dot3(r1, b.m, 0, 3), dot3(r1, b.m, 0, 0));
  if (!Number.isFinite(delta)) delta = 0;
  const g = -delta * (d > 1e-9 ? f : k), cg = Math.cos(g), sg = Math.sin(g), m = new Float64Array(9);
  for (let j = 0; j < 3; j++) { m[j] = r[j]! * cg + r[3 + j]! * sg; m[3 + j] = -r[j]! * sg + r[3 + j]! * cg; m[6 + j] = r[6 + j]!; }
  return new GeoView(m, R, [lerp(a.at[0], b.at[0], k), lerp(a.at[1], b.at[1], k)]);
}

/** The framing that fits a place (or places) in a screen rect: centre on its body, radius and anchor. */
function fitView(geo: Geo, what: GeoPlace | string | LonLat[], into: Rect, pad: number, roll: number, around?: LonLat) {
  let pts: LonLat[], centre: LonLat;
  if (Array.isArray(what) && (what.length === 0 || Array.isArray(what[0]))) {
    pts = (what as LonLat[]).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
    if (!pts.length) return null;
    let x = 0, y = 0, z = 0;
    for (const q of pts) { const v = vec(q); x += v[0]; y += v[1]; z += v[2]; }
    centre = lonLatOf(x, y, z);
  } else {
    const place = geo.place(what as GeoPlace | string);
    if (!place) return null;
    pts = place.body; centre = place.centroid;
  }
  if (around && Number.isFinite(around[0]) && Number.isFinite(around[1])) centre = around;
  const m = axesOf(centre, roll);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of pts) {
    const v = vec(q);
    let x = dot3(m, v, 0), y = -dot3(m, v, 3);
    // (a point behind the globe frames as the limb)
    if (dot3(m, v, 6) < 0) { const l = Math.hypot(x, y) || 1; x /= l; y /= l; }
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const [rx, ry, rw, rh] = into, room = 1 - 2 * clamp(pad, 0, 0.45);
  const R = clamp(Math.min((rw * room) / Math.max(1e-6, x1 - x0), (rh * room) / Math.max(1e-6, y1 - y0)), Math.min(rw, rh) / 2, 200000);
  return { m, R, at: [rx + rw / 2 - R * (x0 + x1) / 2, ry + rh / 2 - R * (y0 + y1) / 2] as P };
}

// ---- projecting the atlas into a frame ----

/** Points closer than this (px) to the last one drawn add nothing a phone can see. */
const STEP_PX = 1.5;

/**
 * Where projected points go: screen px (the globe's radius about its anchor), or the globe's own radii about
 * its centre (`unit`: a path made once while the camera holds, drawn scaled to each frame of the hold); points
 * closer than `px` on screen to the last one are dropped.
 */
interface Pen { m: Float64Array; k: number; x: number; y: number; tol2: number }
function penOf(v: GeoView, o: { unit?: boolean; px?: number } = {}): Pen {
  const tol = (o.px ?? STEP_PX) / (o.unit ? v.R : 1);
  return o.unit ? { m: v.m, k: 1, x: 0, y: 0, tol2: tol * tol } : { m: v.m, k: v.R, x: v.at[0], y: v.at[1], tol2: tol * tol };
}

/**
 * Adds the near side of a closed ring (unit vectors) to `path`, closed along the limb where it goes behind:
 * the short way round, or the way through screen angle `through` (a cap's ring, which may span half the limb).
 * Points `keep` marks are always drawn (a tile's edge, where the next tile's ring meets it exactly). Returns
 * false when none of it is on the near side.
 */
function ringInto(path: Path2D, pen: Pen, p: Float64Array, through?: number, keep?: Uint8Array): boolean {
  const n = p.length / 3, { m, k: R, x: ax, y: ay, tol2 } = pen;
  if (n < 3) return false;
  const X = (i: number) => m[0]! * p[3 * i]! + m[1]! * p[3 * i + 1]! + m[2]! * p[3 * i + 2]!;
  const Y = (i: number) => m[3]! * p[3 * i]! + m[4]! * p[3 * i + 1]! + m[5]! * p[3 * i + 2]!;
  const Z = (i: number) => m[6]! * p[3 * i]! + m[7]! * p[3 * i + 1]! + m[8]! * p[3 * i + 2]!;
  let start = -1;
  for (let i = 0; i < n; i++) if (Z(i) > 0) { start = i; break; }
  if (start < 0) return false;
  let first = true, lx = 0, ly = 0, fx = 0, fy = 0, exit = 0;
  const emit = (x: number, y: number, force: boolean) => {
    const sx = ax + R * x, sy = ay - R * y;
    if (first) { path.moveTo(sx, sy); first = false; lx = fx = sx; ly = fy = sy; return; }
    if (!force && (sx - lx) ** 2 + (sy - ly) ** 2 < tol2) return;
    path.lineTo(sx, sy); lx = sx; ly = sy;
  };
  let px = X(start), py = Y(start), pz = Z(start);
  emit(px, py, true);
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n, qx = X(i), qy = Y(i), qz = Z(i);
    if (pz > 0 && qz > 0) emit(qx, qy, k === n || keep?.[i] === 1);
    else if (pz > 0 !== qz > 0) {
      const u = pz / (pz - qz), ex = px + (qx - px) * u, ey = py + (qy - py) * u, l = Math.hypot(ex, ey) || 1;
      if (pz > 0) { emit(ex / l, ey / l, true); exit = Math.atan2(-ey, ex); }
      else {
        // along the limb (screen angles, y down) from where it went behind to where it comes back
        const entry = Math.atan2(-ey, ex);
        let d = entry - exit;
        d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
        if (through !== undefined) {
          let w = through - exit;
          w -= 2 * Math.PI * Math.floor(w / (2 * Math.PI));
          // (the arc must pass the cap's own side of the limb)
          const ccw = d > 0 ? d : d + 2 * Math.PI;
          d = w <= ccw ? ccw : ccw - 2 * Math.PI;
        }
        const steps = Math.ceil(Math.abs(d) / (3 * RAD));
        for (let s = 1; s < steps; s++) { const a = exit + (d * s) / steps; emit(Math.cos(a), -Math.sin(a), true); }
        emit(ex / l, ey / l, true);
        emit(qx, qy, false);
      }
    }
    px = qx; py = qy; pz = qz;
  }
  // (closed by a line back to its start: a fill closes it anyway, and Chrome's closePath costs a scan of the path)
  path.lineTo(fx, fy);
  return true;
}

/**
 * Adds a line's points (unit vectors, with running lengths `s`) to `front` (the near side) and `back` (the far
 * side, seen through the globe), from length `from` to `to` (along its line), split at the limb.
 */
function lineInto(front: Path2D | null, back: Path2D | null, pen: Pen, p: Float64Array, s: Float64Array, from = -Infinity, to = Infinity) {
  const n = p.length / 3, { m, k: R, x: ax, y: ay, tol2 } = pen;
  if (n < 2) return;
  let open: Path2D | null = null, lx = 0, ly = 0, started = false;
  const put = (path: Path2D | null, x: number, y: number, force: boolean) => {
    if (!path) { open = null; return; }
    const sx = ax + R * x, sy = ay - R * y;
    if (open !== path) { path.moveTo(sx, sy); open = path; lx = sx; ly = sy; return; }
    if (!force && (sx - lx) ** 2 + (sy - ly) ** 2 < tol2) return;
    path.lineTo(sx, sy); lx = sx; ly = sy;
  };
  const cam = (i: number): [number, number, number] => {
    const X = p[3 * i]!, Y = p[3 * i + 1]!, Z = p[3 * i + 2]!;
    return [m[0]! * X + m[1]! * Y + m[2]! * Z, m[3]! * X + m[4]! * Y + m[5]! * Z, m[6]! * X + m[7]! * Y + m[8]! * Z];
  };
  let a = cam(0), as = s[0]!;
  for (let i = 1; i < n; i++) {
    const b = cam(i), bs = s[i]!;
    if (bs > from && as < to) {
      const span = bs - as || 1e-12, at = (u: number): [number, number, number] => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      const A = as < from ? at((from - as) / span) : a, B = bs > to ? at((to - as) / span) : b;
      if (!started) { put(A[2] > 0 ? front : back, A[0], A[1], true); started = true; }
      if (A[2] > 0 !== B[2] > 0) {
        const u = A[2] / (A[2] - B[2]), ex = A[0] + (B[0] - A[0]) * u, ey = A[1] + (B[1] - A[1]) * u, l = Math.hypot(ex, ey) || 1;
        put(A[2] > 0 ? front : back, ex / l, ey / l, true);
        open = null;
        put(B[2] > 0 ? front : back, ex / l, ey / l, true);
      }
      put(B[2] > 0 ? front : back, B[0], B[1], i === n - 1 || bs >= to);
    }
    if (bs >= to) break;
    a = b; as = bs;
  }
}

/** Points for one run along a parallel or meridian (grown as needed: the graticule and hatching reuse them). */
let runXyz = new Float64Array(3 * 1024), runS = new Float64Array(1024);

/** Adds the run of n + 1 points evenly spaced in degrees from (lon0, lat0) to (lon1, lat1) to `path`. */
function runInto(path: Path2D, pen: Pen, lon0: number, lat0: number, lon1: number, lat1: number, n: number) {
  if (runS.length < n + 1) { runXyz = new Float64Array(3 * (n + 1)); runS = new Float64Array(n + 1); }
  for (let i = 0; i <= n; i++) vecInto(lon0 + ((lon1 - lon0) * i) / n, lat0 + ((lat1 - lat0) * i) / n, runXyz, 3 * i);
  lineInto(path, null, pen, runXyz.subarray(0, 3 * (n + 1)), runS.subarray(0, n + 1));
}

/** Whether two caps overlap. */
const capsMeet = (a: Cap, b: Cap) => Math.acos(clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)) <= a.a + b.a;

/**
 * The fill of every feature a view shows (or one, by index, or only those near a cap): one path, filled once
 * (no seams between tiles).
 */
function fillPath(v: GeoView, L: Level, o: { only?: number; near?: Cap; unit?: boolean; px?: number } = {}): Path2D {
  const path = new Path2D(), pen = penOf(v, o);
  for (const tile of L.tiles) {
    if (!v.sees(tile.cap) || (o.near && !capsMeet(tile.cap, o.near))) continue;
    for (const r of tile.rings) if (o.only === undefined || r.id === o.only) ringInto(path, pen, r.p, undefined, r.edge);
  }
  return path;
}

/** Strokes of the chunks a view shows: their near side, or with `far` their far side (seen through the globe). */
function strokePath(v: GeoView, chunks: Chunk[], o: { far?: boolean; unit?: boolean; px?: number } = {}): Path2D {
  const path = new Path2D(), pen = penOf(v, o);
  for (const ch of chunks) {
    if (o.far ? v.behind(ch.cap) : v.sees(ch.cap)) lineInto(o.far ? null : path, o.far ? path : null, pen, ch.p, ch.s);
  }
  return path;
}

/** Lines on a view, each drawn on to share k of its length. */
function outlinePath(v: GeoView, lines: Line[], k: number): Path2D {
  const path = new Path2D(), pen = penOf(v);
  for (const line of lines) {
    const to = line.length * clamp(k);
    for (const ch of line.chunks) if (ch.s[0]! <= to && v.sees(ch.cap)) lineInto(path, null, pen, ch.p, ch.s, -Infinity, to);
  }
  return path;
}

/** A small circle on the sphere (every point `rho` radians from c) as a closed ring of unit vectors. */
function circleRing(c: LonLat, rho: number, n = 120): Float64Array {
  const C = vec(c), E = norm(Math.abs(C[2]) > 0.99 ? [1, 0, 0] : cross3([0, 0, 1], C)), N = cross3(C, E), p = new Float64Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI, ca = Math.cos(rho), sa = Math.sin(rho);
    for (let j = 0; j < 3; j++) p[3 * i + j] = C[j]! * ca + (E[j]! * Math.cos(a) + N[j]! * Math.sin(a)) * sa;
  }
  return p;
}

/** The near side of a cap (every point within `rho` radians of c) on a view: its circle closed along its own side of the limb. */
function capPath(v: GeoView, c: LonLat, rho: number, unit = false): Path2D {
  const path = new Path2D(), pen = penOf(v, { unit }), C = vec(c), x = dot3(v.m, C, 0), y = dot3(v.m, C, 3), z = dot3(v.m, C, 6);
  if (ringInto(path, pen, circleRing(c, rho, 180), Math.atan2(-y, x))) return path;
  // (none of its circle on the near side: it holds all of the near side, or none of it)
  if (z >= Math.cos(rho)) path.arc(pen.x, pen.y, pen.k, 0, Math.PI * 2);
  return path;
}

/** Whether x is a whole number of steps s. */
const onStep = (x: number, s: number) => s > 0 && Math.abs(x / s - Math.round(x / s)) < 1e-6;

/** The land along the parallel at `lat` in the tiles `keep` lets through: [west, east, ...] pairs, joined across the tiles' edges. */
function landSpans(L: Level, lat: number, keep: (t: Tile) => boolean): number[] {
  const size = TILE[L.res], spans: [number, number][] = [];
  for (const tile of L.rows.get(Math.floor(lat / size) * size) ?? []) {
    if (!keep(tile)) continue;
    const a = landAcross(tile, lat);
    for (let i = 0; i < a.length; i += 2) spans.push([a[i]!, a[i + 1]!]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (const [a, b] of spans) {
    if (out.length && a <= out[out.length - 1]! + 1e-7) out[out.length - 1] = Math.max(out[out.length - 1]!, b);
    else out.push(a, b);
  }
  return out;
}

// ---- the flat world ----

/**
 * A flat world for a still overview: Equal Earth (areas true) or Natural Earth, fitted to a rect in sheet px
 * (move over it with a Cam2D: its lines keep their screen weight at any zoom). Its paths are made once.
 */
export class GeoFlat {
  readonly projection: GeoProjection;
  readonly level: Level;
  private cache = new Map<string, Path2D>();
  private lines = new Map<string, { pts: P[]; len: number[] }[]>();

  /** rect: [x, y, w, h] in sheet px (default the safe width, y 520); centre: the middle meridian (default 10: no continent cut). */
  constructor(geo: Geo, o: { rect?: Rect; projection?: 'equalEarth' | 'naturalEarth'; centre?: number; detail?: GeoRes } = {}) {
    const [x, y, w, h] = o.rect ?? [90, 520, 840, 420];
    this.projection = (o.projection === 'naturalEarth' ? geoNaturalEarth1() : geoEqualEarth()).rotate([-(o.centre ?? 10), 0]).fitExtent([[x, y], [x + w, y + h]], { type: 'Sphere' });
    this.level = geo.levelFor(o.detail === '10m' ? 3000 : o.detail === '110m' ? 0 : 1000);
  }

  /** Where a place is (sheet px), or null for a point it cannot place. */
  project(p: LonLat): P | null {
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    const q = this.projection(p);
    return q ? [q[0], q[1]] : null;
  }

  /** A path made once: the sphere's outline, the land, the coast, the borders, the graticule, a place's fill. */
  shape(key: string, make: () => object): Path2D {
    let p = this.cache.get(key);
    if (!p) { p = new Path2D(); geoPath(this.projection, p as unknown as CanvasRenderingContext2D)(make() as never); this.cache.set(key, p); }
    return p;
  }

  /** The polylines (sheet px, with running lengths) of a geometry, cut at the map's edge, made once by key. */
  polylines(key: string, make: () => object) {
    let out = this.lines.get(key);
    if (!out) {
      const lines: P[][] = [];
      let cur: P[] = [];
      const sink = { moveTo: (x: number, y: number) => { cur = [[x, y]]; lines.push(cur); }, lineTo: (x: number, y: number) => cur.push([x, y]), closePath: () => { if (cur.length) cur.push(cur[0]!); }, arc: () => {}, beginPath: () => {} };
      geoPath(this.projection, sink as unknown as CanvasRenderingContext2D)(make() as never);
      out = lines.filter((l) => l.length > 1).map((pts) => { const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])); return { pts, len }; });
      this.lines.set(key, out);
    }
    return out;
  }

  /** The place under a sheet point, or null off the map. */
  unproject(x: number, y: number): LonLat | null {
    const p = this.projection.invert?.([x, y]), q = p ? this.projection(p) : null;
    return p && q && Number.isFinite(p[0]) && Math.hypot(q[0] - x, q[1] - y) < 0.5 ? [p[0], p[1]] : null;
  }

  /** Where a place is on the sheet (see GeoAnchor; its depth is 1), null for one it cannot place. */
  anchor(what: LonLat | GeoPlace): GeoAnchor | null { return anchorOf(this, what, 0); }
}

/** A flat line [lon, lat, ...] as positions. */
const pairs = (l: number[]) => { const r: number[][] = []; for (let i = 0; i < l.length; i += 2) r.push([l[i]!, l[i + 1]!]); return r; };

/** A frame the map draws into: a globe's view, or a flat world. */
export type GeoFrame = GeoView | GeoFlat;

// ---- drawing ----

/** How a map is drawn. */
export interface GeoMapOpts {
  /** The surface it is drawn on (default 'ink'): its colours, as the swatch's. */
  on?: Surface;
  /** The light: 'studio' (default: a key light from the upper left, the globe shading toward its lower right) or the sun's subsolar point [lon, lat] (a true day and night, with twilight bands). */
  light?: 'studio' | LonLat;
  /** Hairline meridians and parallels (default true): 15° on a globe, finer as it dives. */
  graticule?: boolean;
  /** Two waterlines offshore along every coast once the globe is close (from a radius of ~600 px), as an engraved chart draws the sea (default true; not on 'print'). */
  waterlines?: boolean;
  /** Fine hatching along the parallels on the land: its tooth (default true). */
  hatch?: boolean;
  /** Country borders (default true). */
  borders?: boolean;
  /** The US states' lines, dashed, as the view nears them (default true when loaded). */
  states?: boolean;
  /** The far side's coasts, faint through the globe (default false). */
  see?: boolean;
}

/** A place lit on its word. */
export interface GeoLit {
  /** A GeoPlace, or a country's or US state's name. */
  place: GeoPlace | string;
  /** When its word is said: the fill wipes in over DUR.build, its outline draws on over DUR.hero. */
  t0: number | undefined;
  /** The one lit in the accent (at most one); the others are lit in the type's colour. */
  hero?: boolean;
  /** The fill floods out from here (lon/lat: the city the route lands on) instead of wiping west to east. */
  from?: LonLat;
  /** Taken away over 0.3 s from this time. */
  until?: number;
}

/** A route as drawn at t. */
export interface GeoRoute {
  /** Its true great-circle length, km (geoKm): the figure to roll with drawFigure. */
  km: number;
  /** How much of it is drawn (0..1). */
  drawn: number;
  /** The pen's point on screen while it draws (null when hidden or done). */
  head: P | null;
  /** The packet's point on screen while it rides (null otherwise). */
  packet: P | null;
  /** The longest run of the route the frame shows, screen px: a path for textAlong. */
  path: P[];
  /** Its start and end on screen (null where the globe hides them): where a cut picks up or leaves the route. */
  start: P | null;
  end: P | null;
}

/** How a route is drawn. */
export interface GeoRouteOpts {
  /** Seconds the pen takes (default from its length: DUR.hero for a short hop, up to 2.4 s across an ocean). */
  dur?: number;
  /** Lifted off the globe like a flight: the arc's height at its middle as a share of its length (0.1-0.3; default 0, on the ground). */
  lift?: number;
  /** Dashed like a sea cable (default false). */
  dash?: boolean;
  /** Its weight, px (default 6: a data mark). */
  width?: number;
  /** Drawn in the type's colour instead of the accent (a second route beside the hero). */
  quiet?: boolean;
  /** Ticks across it every this many km (a flight chart's distance marks), drawn as the pen passes them (default none). */
  ticks?: number;
  /** A packet riding it from start to end: when it leaves, and its seconds (default 1.2). */
  packet?: { t0: number | undefined; dur?: number };
  /** The ground track under a lifted route, dashed (default true). */
  track?: boolean;
  /** Undrawn from its start over 0.3 s from this time. */
  until?: number;
}

/** The map's colours on a surface. */
interface Tones { ocean: string | null; water: string; land: string; hatch: string; coast: string; border: string; state: string; grat: string; limb: string; back: string; shade: number; tintLine: string }

/** The map's colours on a surface: the palette's roles, mixed (a hairline carries the alpha a wider line would). */
function tonesOf(on: Surface): Tones {
  if (on === 'print') return { ocean: null, water: INK.print(0.35), land: INK.print(0.1), hatch: INK.print(0.38), coast: INK.type(0.95), border: INK.print(0.95), state: INK.print(0.75), grat: INK.print(0.3), limb: INK.type(0.9), back: INK.print(0.22), shade: 0, tintLine: INK.type(0.9) };
  if (on === 'bone') return { ocean: mix('bone', 'graphite', 0.2), water: mix('bone', 'graphite', 0.36), land: mix('bone', 'ash', 0.04), hatch: `rgba(${hexRgb('graphite')},0.24)`, coast: `rgba(${hexRgb('ink')},0.85)`, border: `rgba(${hexRgb('graphite')},0.95)`, state: `rgba(${hexRgb('graphite')},0.8)`, grat: `rgba(${hexRgb('ink')},0.1)`, limb: `rgba(${hexRgb('ink')},0.78)`, back: `rgba(${hexRgb('ink')},0.14)`, shade: 0.22, tintLine: `rgba(${hexRgb('ink')},0.85)` };
  return { ocean: mix('ink2', 'graphite', 0.08), water: mix('ink2', 'bone', 0.075), land: mix('ink2', 'graphite', 0.5), hatch: `rgba(${hexRgb('bone')},0.145)`, coast: `rgba(${hexRgb('bone')},0.86)`, border: `rgba(${hexRgb('ash')},0.8)`, state: `rgba(${hexRgb('ash')},0.7)`, grat: `rgba(${hexRgb('bone')},0.1)`, limb: `rgba(${hexRgb('bone')},0.82)`, back: `rgba(${hexRgb('bone')},0.16)`, shade: 0.72, tintLine: `rgba(${hexRgb('bone')},0.92)` };
}
/** A palette role as 'r,g,b' for an rgba() colour. */
function hexRgb(role: string) { const n = parseInt(((HEX as Record<string, string>)[role] ?? '#000000').slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; }

/** The graticule step (degrees) for a spacing of at least `px` screen px at radius R, and the next finer step. */
function stepFor(R: number, px: number, ladder: number[]) {
  const per = R * RAD;
  let i = ladder.length - 1;
  while (i > 0 && ladder[i]! * per < px) i--;
  return { step: ladder[i]!, finer: ladder[i + 1] };
}

/** Every parallel `step` apart where it crosses land, as lines of [lon, lat] (a point every 2°): a flat world's hatching. */
function landLines(L: Level, step: number): number[][][] {
  const out: number[][][] = [];
  for (let k = Math.ceil(-85 / step); k * step <= 85; k++) {
    const lat = k * step, spans = landSpans(L, lat, () => true);
    for (let i = 0; i < spans.length; i += 2) {
      const a = spans[i]!, b = spans[i + 1]!, n = Math.max(1, Math.ceil((b - a) / 2));
      out.push(Array.from({ length: n + 1 }, (_, j) => [a + ((b - a) * j) / n, lat]));
    }
  }
  return out;
}

/** The frame's rect in globe radii when the globe covers all of it (null while its limb shows). */
function covers(v: GeoView): Rect | null {
  const x0 = -v.at[0] / v.R, y0 = -v.at[1] / v.R, x1 = (W - v.at[0]) / v.R, y1 = (H - v.at[1]) / v.R;
  return Math.max(Math.hypot(x0, y0), Math.hypot(x1, y0), Math.hypot(x0, y1), Math.hypot(x1, y1)) < 1 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/** A globe's linework for one hold of the camera (its turn, anchor, detail and first radius), in globe radii, by name. */
interface Sheet { m: Float64Array; at: P; R: number; res: string; paths: Map<string, Path2D> }

/**
 * Draws maps into a Canvas2D context at the frame's time, on a globe's view (MapCam.view(t), GeoView.of) or
 * a flat world (GeoFlat): the sea, the land with its hatching, waterlines and coasts, borders, the US states,
 * the graticule, the globe's limb and its light; then on top, places lit on their word, routes, pins, range
 * rings, a sea's name along its coast and a scale bar; while the camera moves fast, a coarse version (rough).
 * Make one per scene: it keeps the globe's linework for the camera's hold (made once, scaled to each frame of it).
 */
export class GeoMap {
  private tones: Tones;
  /** The hold's linework, and the coarse version's while the view only creeps (a landing's ease). */
  private sheets: { fine: Sheet | null; rough: Sheet | null } = { fine: null, rough: null };

  constructor(private geo: Geo, private o: GeoMapOpts = {}) {
    this.tones = tonesOf(o.on ?? 'ink');
  }

  /**
   * A path of the globe's linework in globe radii, made once for the camera's hold: kept while the view keeps
   * its turn, anchor and detail and only creeps in (a hold redraws nothing but the raster). `rough`: the
   * coarse version's, kept the same way.
   */
  private held(v: GeoView, key: string, make: () => Path2D, rough = false): Path2D {
    const slot = rough ? 'rough' : 'fine', s = this.sheets[slot], res = (rough ? this.geo.roughFor(v.R) : this.geo.levelFor(v.R)).res;
    const same = s && s.res === res && v.R >= s.R && v.R <= s.R * 1.3 && s.at[0] === v.at[0] && s.at[1] === v.at[1] && s.m.every((x, i) => x === v.m[i]);
    if (!same) this.sheets[slot] = { m: Float64Array.from(v.m), at: [v.at[0], v.at[1]], R: v.R, res, paths: new Map() };
    const paths = this.sheets[slot]!.paths;
    let p = paths.get(key);
    if (!p) { p = make(); paths.set(key, p); }
    return p;
  }

  /**
   * The map itself, drawn first on its layer (the sea's waterlines keep to what is already there). `t0` brings
   * it in (fading up over DUR.move: a cut's main element is up within 0.3 s); without one it stands from the
   * first frame. `calm` (MapCam.calm(t), default 1) eases the finest finish out while the camera moves fast.
   */
  draw(c: CanvasRenderingContext2D, v: GeoFrame, t: number, o: { t0?: number; calm?: number } = {}) {
    logEnter('map', 'fade', o.t0, (o.t0 ?? 0) + DUR.move);
    if (o.t0 !== undefined && t < o.t0) return;
    const k = o.t0 === undefined ? 1 : EASE.enterSoft(clamp((t - o.t0) / DUR.move));
    c.save();
    c.globalAlpha *= k;
    if (v instanceof GeoFlat) this.drawFlat(c, v);
    else this.drawGlobe(c, v, clamp(o.calm ?? 1));
    c.restore();
  }

  private drawGlobe(c: CanvasRenderingContext2D, v: GeoView, calm: number) {
    const T = this.tones, o = this.o, L = this.geo.levelFor(v.R), R = v.R, u = 1 / R, print = (o.on ?? 'ink') === 'print';
    const stroke = (p: Path2D, colour: string, px: number) => { c.strokeStyle = colour; c.lineWidth = px * u; c.stroke(p); };
    // the globe's disc, or the frame once the globe covers it
    const cover = covers(v), disk = new Path2D();
    if (cover) disk.rect(cover[0], cover[1], cover[2], cover[3]);
    else disk.arc(0, 0, 1, 0, Math.PI * 2);
    c.save();
    // (every path in globe radii, scaled to the frame: one made at a hold's first frame serves the whole hold.
    // Nothing is clipped to the disc, which would cost each line a mask a frame: every line ends on the limb.)
    c.translate(v.at[0], v.at[1]);
    c.scale(R, R);
    c.lineJoin = 'bevel'; c.lineCap = 'round';
    if (T.ocean) { c.fillStyle = T.ocean; c.fill(disk); }
    const inner = clamp((R - 600) / 300) * calm, outer = clamp((R - 900) / 400) * calm;
    if ((o.waterlines ?? true) && T.ocean && inner > 0) {
      // waterlines: rings offshore, cut from wide strokes of the coast (the land's fill covers their inner
      // halves), from a looser path (they are wide); they come in as the coast nears, the outer ring after
      const wash = this.held(v, 'wash', () => strokePath(v, L.coast, { unit: true, px: 4 })), s = clamp(R / 1200, 0.55, 1), a0 = c.globalAlpha;
      // (only onto the sea's disc: the wide strokes run past the limb)
      c.globalCompositeOperation = 'source-atop';
      for (const [k, w] of [[outer, 28], [inner, 14]] as const) {
        if (k <= 0) continue;
        c.globalAlpha = a0 * k; stroke(wash, T.water, w * s);
        c.globalAlpha = a0; stroke(wash, T.ocean, (w - 2.4) * s);
      }
      c.globalCompositeOperation = 'source-over';
    }
    if (o.see) stroke(this.held(v, 'back', () => strokePath(v, L.coast, { far: true, unit: true })), T.back, 1.5);
    if (o.graticule ?? true) this.graticule(c, v, calm);
    // (the fill's edge a little looser than the coast's: the coast's line covers it)
    const land = this.held(v, 'land', () => fillPath(v, L, { unit: true, px: 2.5 }));
    c.fillStyle = T.land;
    c.fill(land);
    if ((o.hatch ?? true) && calm > 0) this.hatch(c, v, L, calm);
    // (hairlines on the globe, a pixel wide, a little heavier as the coast nears: weights never step)
    const near = clamp((R - 1500) / 1500);
    if (o.borders ?? true) stroke(this.held(v, 'borders', () => strokePath(v, L.borders, { unit: true })), T.border, 1 + 0.4 * near);
    const S = this.geo.statesLevel(), sa = clamp((R - 700) / 700) * calm;
    if (S && (o.states ?? true) && sa > 0) {
      c.save();
      c.clip(land);
      c.globalAlpha *= sa;
      c.setLineDash([7 * u, 5 * u]);
      stroke(this.held(v, 'states', () => strokePath(v, S.borders, { unit: true })), T.state, 1 + 0.4 * near);
      c.restore();
    }
    stroke(this.held(v, 'coast', () => strokePath(v, L.coast, { unit: true })), T.coast, 2 + clamp((R - 800) / 2400));
    if (!print) this.shade(c, v, disk);
    // the limb: a rule, and a hairline just off it, as an engraved globe's rim
    if (!cover) {
      stroke(disk, T.limb, 2.5);
      c.beginPath(); c.arc(0, 0, 1 + 9 * u, 0, Math.PI * 2);
      c.strokeStyle = T.grat; c.lineWidth = u; c.stroke();
    }
    c.restore();
  }

  /**
   * The map's coarse version while the camera moves fast, at share `k` (MapCam.rough(t)): the sea, the land and
   * its coasts one detail down (geo.roughFor), its light and the limb; no borders, state lines, hatching,
   * waterlines or graticule. Draw it first on the layer drawn each frame, the hold's map under it on its own layer
   * (drawn once a hold at cam.still(t), composited while k < 1): it comes in as a fast move starts and gives way
   * to the fine finish as the camera lands, the two crossfading evenly. Its paths are made each frame of a move
   * and kept while the view only creeps. Nothing at k 0, or on a flat world.
   */
  rough(c: CanvasRenderingContext2D, v: GeoFrame, k: number) {
    if (!(k > 0) || v instanceof GeoFlat) return;
    const T = this.tones, L = this.geo.roughFor(v.R), R = v.R, u = 1 / R, a0 = c.globalAlpha;
    const cover = covers(v), disk = new Path2D();
    if (cover) disk.rect(cover[0], cover[1], cover[2], cover[3]);
    else disk.arc(0, 0, 1, 0, Math.PI * 2);
    c.save();
    c.translate(v.at[0], v.at[1]);
    c.scale(R, R);
    c.lineJoin = 'bevel'; c.lineCap = 'round';
    const share = clamp(k), whole = share >= 1;
    c.globalAlpha = a0 * share;
    // (every point of the land kept: with no borders drawn over it, neighbours simplified apart would leave slivers)
    const land = this.held(v, 'land', () => fillPath(v, L, { unit: true, px: 0 }), true);
    if (T.ocean) {
      // (while it comes in or gives way, the sea round the land, never under it: the two fills are one sheet
      // over the hold's map)
      c.fillStyle = T.ocean;
      if (whole) c.fill(disk);
      else { const sea = new Path2D(disk); sea.addPath(land); c.fill(sea, 'evenodd'); }
    }
    c.fillStyle = T.land; c.fill(land);
    c.strokeStyle = T.coast; c.lineWidth = (2 + clamp((R - 800) / 2400)) * u;
    c.stroke(this.held(v, 'coast', () => strokePath(v, L.coast, { unit: true, px: ROUGH_STEP }), true));
    if ((this.o.on ?? 'ink') !== 'print') {
      // (the light on the coarse version alone: atop it while it is partly there, it darkens nothing of the
      // hold's map under it)
      c.globalAlpha = a0;
      if (!whole) c.globalCompositeOperation = 'source-atop';
      this.shade(c, v, disk, true);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = a0 * share;
    }
    if (!cover) {
      c.strokeStyle = T.limb; c.lineWidth = 2.5 * u; c.stroke(disk);
      c.beginPath(); c.arc(0, 0, 1 + 9 * u, 0, Math.PI * 2);
      c.strokeStyle = T.grat; c.lineWidth = u; c.stroke();
    }
    c.restore();
  }

  /** Meridians and parallels on the globe's near side: 15° apart at the globe's scale, finer as it dives (each finer set fading in). */
  private graticule(c: CanvasRenderingContext2D, v: GeoView, calm: number) {
    const ladder = [30, 15, 5, 1, 0.5, 0.1, 0.05, 0.01], { step, finer } = stepFor(v.R, 105, ladder), per = v.R * RAD;
    c.save();
    c.strokeStyle = this.tones.grat; c.lineWidth = 1 / v.R;
    c.stroke(this.held(v, `grid|${step}`, () => this.gridPath(v, step, 0)));
    const a = finer ? clamp((finer * per - 40) / 70) * calm : 0;
    if (finer && a > 0.01) { c.globalAlpha *= a; c.stroke(this.held(v, `grid|${finer}`, () => this.gridPath(v, finer, step))); }
    c.restore();
  }

  /** The visible window of the graticule (lon and lat ranges in degrees), from the view's reach. */
  private window(v: GeoView) {
    const [lc, pc] = v.centre, a = v.reach / RAD;
    const lat0 = Math.max(-90, pc - a), lat1 = Math.min(90, pc + a);
    const s = Math.sin(v.reach) / Math.max(1e-9, Math.cos(pc * RAD));
    const full = lat0 <= -89.9 || lat1 >= 89.9 || s >= 1;
    const half = full ? 180 : Math.asin(s) / RAD + 1;
    return { lon0: lc - half, lon1: lc + half, lat0, lat1 };
  }

  /** Graticule lines `step` apart (skipping those on `skip`'s), meridians and parallels, as one path in globe radii. */
  private gridPath(v: GeoView, step: number, skip: number): Path2D {
    const path = new Path2D(), pen = penOf(v, { unit: true }), w = this.window(v), seg = Math.min(2, 24 / (v.R * RAD));
    for (let k = Math.ceil(w.lon0 / step); k * step <= w.lon1 + 1e-9; k++) {
      const lon = k * step;
      if (onStep(lon, skip)) continue;
      // (meridians stop short of the poles, but for the four that meet there)
      const cap = onStep(lon, 90) ? 90 : 80, a = Math.max(-cap, w.lat0), b = Math.min(cap, w.lat1);
      if (b > a) runInto(path, pen, lon, a, lon, b, Math.max(2, Math.ceil((b - a) / seg)));
    }
    for (let k = Math.ceil(w.lat0 / step); k * step <= w.lat1 + 1e-9; k++) {
      const lat = k * step;
      if (onStep(lat, skip) || Math.abs(lat) >= 89.99) continue;
      runInto(path, pen, w.lon0, lat, w.lon1, lat, Math.max(2, Math.ceil((w.lon1 - w.lon0) / seg)));
    }
    return path;
  }

  /**
   * Hatching along the parallels over the land, 7 px apart at the least (the finer set fading in): the land's
   * tooth, fixed to the globe. Each parallel runs only where it crosses land (worked out once per tile and
   * parallel), so it needs no clip.
   */
  private hatch(c: CanvasRenderingContext2D, v: GeoView, L: Level, calm: number) {
    const ladder = [4, 2, 1, 0.5, 0.25, 0.125, 0.0625, 0.03125, 0.015625, 0.0078125], gap = 7, { step, finer } = stepFor(v.R, gap, ladder), per = v.R * RAD;
    c.save();
    c.globalAlpha *= calm;
    c.strokeStyle = this.tones.hatch; c.lineWidth = 1 / v.R; c.lineCap = 'butt';
    c.stroke(this.held(v, `hatch|${step}`, () => this.hatchPath(v, L, step, 0)));
    // (the finer set comes in from three quarters of the gap, whole by the time it takes over)
    const a = finer ? clamp((finer * per - gap * 0.75) / (gap * 0.25)) : 0;
    if (finer && a > 0.01) { c.globalAlpha *= a; c.stroke(this.held(v, `hatch|${finer}`, () => this.hatchPath(v, L, finer, step))); }
    c.restore();
  }

  /** The hatching's parallels `step` apart (skipping those on `skip`'s) where they cross land, in globe radii. */
  private hatchPath(v: GeoView, L: Level, step: number, skip: number): Path2D {
    const path = new Path2D(), pen = penOf(v, { unit: true }), w = this.window(v), per = v.R * RAD, seen = (t: Tile) => v.sees(t.cap);
    for (let k = Math.ceil(Math.max(w.lat0, -85) / step); k * step <= Math.min(w.lat1, 85); k++) {
      const lat = k * step;
      if (onStep(lat, skip)) continue;
      const spans = landSpans(L, lat, seen), seg = Math.min(2, 24 / (per * Math.max(0.05, Math.cos(lat * RAD))));
      for (let i = 0; i < spans.length; i += 2) {
        // (only what the window can show, a whole turn either way)
        for (const turn of [-360, 0, 360]) {
          const a = Math.max(spans[i]! + turn, w.lon0), b = Math.min(spans[i + 1]! + turn, w.lon1);
          if (b > a) runInto(path, pen, a, lat, b, lat, Math.max(1, Math.ceil((b - a) / seg)));
        }
      }
    }
    return path;
  }

  /** The globe's light (drawn in globe radii): a key light from the upper left (a soft terminator), or the sun's true night with twilight bands. */
  private shade(c: CanvasRenderingContext2D, v: GeoView, disk: Path2D, rough = false) {
    const T = this.tones, sun = this.o.light;
    if (!T.shade) return;
    const ink = hexRgb('ink');
    if (Array.isArray(sun)) {
      // night: everything over 90° from the subsolar point; civil, nautical and astronomical twilight in steps of 6°
      const anti: LonLat = [sun[0] + 180, -sun[1]];
      c.fillStyle = `rgba(${ink},${T.shade * 0.2})`;
      for (const rho of [90, 84, 78, 72]) c.fill(this.held(v, `night|${rho}`, () => capPath(v, anti, rho * RAD, true), rough));
      return;
    }
    const g = c.createRadialGradient(-0.42, -0.48, 0, -0.42, -0.48, 1.75);
    g.addColorStop(0, `rgba(${ink},0)`);
    g.addColorStop(0.3, `rgba(${ink},${T.shade * 0.06})`);
    g.addColorStop(0.62, `rgba(${ink},${T.shade * 0.55})`);
    g.addColorStop(0.86, `rgba(${ink},${T.shade * 0.92})`);
    g.addColorStop(1, `rgba(${ink},${T.shade})`);
    c.fillStyle = g;
    c.fill(disk);
  }

  private drawFlat(c: CanvasRenderingContext2D, f: GeoFlat) {
    const T = this.tones, o = this.o, L = f.level, topo = L.features;
    const px = 1 / (Math.hypot(c.getTransform().a, c.getTransform().b) || 1);
    const sphere = f.shape('sphere', () => ({ type: 'Sphere' }));
    const land = f.shape(`land|${L.res}`, () => ({ type: 'FeatureCollection', features: topo }));
    const coast = f.shape(`coast|${L.res}`, () => ({ type: 'MultiLineString', coordinates: L.coastLines.map(pairs) }));
    c.save();
    c.lineJoin = 'bevel'; c.lineCap = 'round';
    if (T.ocean) { c.fillStyle = T.ocean; c.fill(sphere); }
    c.save();
    c.clip(sphere);
    if ((o.waterlines ?? true) && T.ocean) for (const [w, col] of [[22, T.water], [19.6, T.ocean], [11, T.water], [8.6, T.ocean]] as const) { c.lineWidth = w * px; c.strokeStyle = col; c.stroke(coast); }
    if (o.graticule ?? true) { c.strokeStyle = T.grat; c.lineWidth = px; c.stroke(f.shape('graticule', () => geoGraticule().step([15, 15])())); }
    c.fillStyle = T.land; c.fill(land);
    if (o.hatch ?? true) {
      // (parallels are level lines on these projections: the hatching runs along them where they cross land, fixed to the sheet)
      const a = f.project([0, 0]), b = f.project([0, 1]);
      if (a && b) {
        const { step } = stepFor(Math.abs(b[1] - a[1]) / RAD, 7, [8, 4, 2, 1, 0.5, 0.25]);
        c.strokeStyle = T.hatch; c.lineWidth = px; c.lineCap = 'butt';
        c.stroke(f.shape(`hatch|${L.res}|${step}`, () => ({ type: 'MultiLineString', coordinates: landLines(L, step) })));
        c.lineCap = 'round';
      }
    }
    if (o.borders ?? true) {
      const b = f.shape(`borders|${L.res}`, () => ({ type: 'MultiLineString', coordinates: L.borderLines.map(pairs) }));
      c.strokeStyle = T.border; c.lineWidth = px; c.stroke(b);
    }
    c.strokeStyle = T.coast; c.lineWidth = 2 * px; c.stroke(coast);
    c.restore();
    c.strokeStyle = T.limb; c.lineWidth = 2.5 * px; c.stroke(sphere);
    c.restore();
  }

  /**
   * Places lit on their words: each fill wipes in over DUR.build (west to east, or flooding out from `from`) and
   * its outline draws on over DUR.hero. The hero is lit in the accent, solid while it is small and easing to a
   * tint band inside its outline as it fills the frame (one accent under ~8% of it); the others in the type's
   * colour. Draw after draw() and before routes and pins. `rough` (MapCam.rough(t)): while the map's coarse
   * version is most of it, each place keeps to that version's coasts.
   */
  lit(c: CanvasRenderingContext2D, v: GeoFrame, items: GeoLit[], t: number, o: { rough?: number } = {}) {
    const coarse = (o.rough ?? 0) >= 0.5 && v instanceof GeoView;
    const sw = swatch(this.o.on ?? 'ink'), T = this.tones;
    for (const it of items) {
      const P = this.geo.place(it.place);
      if (!P || it.t0 === undefined || !Number.isFinite(it.t0)) continue;
      logEnter('region', 'build', it.t0, it.t0 + DUR.build, { via: 'lit', text: P.name });
      logEnter('outline', 'draw', it.t0, it.t0 + DUR.hero, { via: 'lit', text: P.name });
      if (t < it.t0) continue;
      const gone = it.until !== undefined && t >= it.until ? EASE.enterSoft(clamp((t - it.until) / 0.3)) : 0;
      if (gone >= 1) continue;
      const shape = this.region(v, P, coarse);
      if (!shape) continue;
      const kf = EASE.enterSoft(clamp((t - it.t0) / DUR.build)), ko = ease.inOutCubic(clamp((t - it.t0) / DUR.hero));
      const outline = shape.outline(ko);
      const px = v instanceof GeoFlat ? 1 / (Math.hypot(c.getTransform().a, c.getTransform().b) || 1) : 1;
      // how much of the frame it covers: the accent stays under ~8% of it
      const share = clamp(shape.area / (W * H), 0, 4), solid = it.hero ? clamp(0.03 / Math.max(1e-6, share), 0.22, 0.86) : 0;
      c.save();
      c.globalAlpha *= 1 - gone;
      // (a US state's own coast is the census's: the world's coast bounds it, so it never spills into the sea)
      if (P.kind === 'state' && v instanceof GeoView) c.clip(fillPath(v, coarse ? this.geo.roughFor(v.R) : this.geo.levelFor(v.R), { near: capOfPlace(P) }));
      const [bx0, by0, bx1, by1] = shape.box, F = 60 * px;
      // the fill's colour at a share of its strength: its wipe's soft edge fades it out
      const colour = (a: number) => (it.hero ? sw.accent(solid * a) : `rgba(${hexRgb(this.o.on === 'bone' ? 'ink' : 'bone')},${(this.o.on === 'bone' ? 0.12 : 0.16) * a})`);
      let paint: CanvasGradient;
      if (it.from) {
        const o = v.project(it.from) ?? [(bx0 + bx1) / 2, (by0 + by1) / 2];
        const far = Math.max(...[[bx0, by0], [bx1, by0], [bx0, by1], [bx1, by1]].map(([x, y]) => Math.hypot(x! - o[0], y! - o[1])));
        const r = Math.max(1, kf * (far + F));
        paint = c.createRadialGradient(o[0], o[1], 0, o[0], o[1], r);
        paint.addColorStop(0, colour(1)); paint.addColorStop(clamp((r - F) / r), colour(1)); paint.addColorStop(1, colour(0));
      } else {
        const x = bx0 + (bx1 - bx0 + F) * kf;
        paint = c.createLinearGradient(x - F, 0, x, 0);
        paint.addColorStop(0, colour(1)); paint.addColorStop(1, colour(0));
      }
      c.fillStyle = paint;
      c.fill(shape.fill);
      if (it.hero && share > 0.02) {
        // a tint band inside the outline, as a political map's: it carries the colour once the fill gives way
        c.save();
        c.clip(shape.fill);
        c.strokeStyle = sw.accent(0.5 * clamp((share - 0.02) / 0.06) * kf);
        c.lineWidth = 22 * px;
        c.stroke(shape.edge);
        c.restore();
      }
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.strokeStyle = it.hero ? sw.accent(1) : T.tintLine;
      c.lineWidth = (it.hero ? 4 : 3) * px;
      c.stroke(outline);
      c.restore();
    }
  }

  /** A place's fill, its edge, its outline drawn to a share, its screen box and area, on a frame (null when it does not show); `coarse`: a country at the coarse version's detail. */
  private region(v: GeoFrame, P: GeoPlace, coarse = false) {
    if (v instanceof GeoFlat) {
      const L = P.kind === 'state' ? this.geo.statesLevel() : v.level;
      const id = L ? L.index.get(placeKey(P.name)) : undefined;
      if (!L || id === undefined) return null;
      const fill = v.shape(`${L.res}|${id}`, () => L.features[id]!);
      const lines = v.polylines(`${L.res}|${id}`, () => L.features[id]!);
      return this.flatShape(fill, lines);
    }
    const L = P.kind === 'state' ? this.geo.statesLevel() : coarse ? this.geo.roughFor(v.R) : this.geo.levelFor(v.R);
    const id = L ? L.index.get(placeKey(P.name)) : undefined;
    if (!L || id === undefined) return null;
    // (a state's outline is its land borders: its coast is the census's, a little off the chart's)
    const rim = P.kind === 'state' ? innerOf(L, id) : outlineOf(L, id);
    const fill = fillPath(v, L, { only: id }), edge = outlinePath(v, outlineOf(L, id), 1), drawn = P.kind === 'state' ? outlinePath(v, rim, 1) : edge;
    // its box and area on screen, from its outline's points
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0;
    for (const line of outlineOf(L, id)) {
      let first: P | null = null, prev: P | null = null;
      for (const ch of line.chunks) {
        if (!v.sees(ch.cap)) { prev = null; continue; }
        for (let i = 0; i < ch.p.length; i += 3) {
          const z = dot3(v.m, ch.p, 6, i);
          if (z <= 0) { prev = null; continue; }
          const q: P = [v.at[0] + v.R * dot3(v.m, ch.p, 0, i), v.at[1] - v.R * dot3(v.m, ch.p, 3, i)];
          x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
          if (prev) area += prev[0] * q[1] - q[0] * prev[1];
          if (!first) first = q;
          prev = q;
        }
      }
      if (first && prev) area += prev[0] * first[1] - first[0] * prev[1];
    }
    if (!(x1 > x0)) return null;
    return { fill, edge, outline: (k: number) => (k >= 1 ? drawn : outlinePath(v, rim, k)), box: [Math.max(x0, -W), Math.max(y0, -H), Math.min(x1, 2 * W), Math.min(y1, 2 * H)] as Rect, area: Math.min(Math.abs(area) / 2, (x1 - x0) * (y1 - y0)) };
  }

  private flatShape(fill: Path2D, lines: { pts: P[]; len: number[] }[]) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, area = 0;
    for (const l of lines) for (let i = 0; i < l.pts.length; i++) {
      const q = l.pts[i]!, n = l.pts[(i + 1) % l.pts.length]!;
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
      area += q[0] * n[1] - n[0] * q[1];
    }
    if (!(x1 > x0)) return null;
    const outline = (k: number) => {
      const path = new Path2D();
      for (const l of lines) {
        const to = l.len[l.len.length - 1]! * clamp(k);
        path.moveTo(l.pts[0]![0], l.pts[0]![1]);
        for (let i = 1; i < l.pts.length; i++) {
          if (l.len[i]! <= to) { path.lineTo(l.pts[i]![0], l.pts[i]![1]); continue; }
          const u = (to - l.len[i - 1]!) / Math.max(1e-9, l.len[i]! - l.len[i - 1]!), a = l.pts[i - 1]!, b = l.pts[i]!;
          path.lineTo(lerp(a[0], b[0], u), lerp(a[1], b[1], u));
          break;
        }
      }
      return path;
    };
    return { fill, edge: outline(1), outline, box: [x0, y0, x1, y1] as Rect, area: Math.abs(area) / 2 };
  }

  /**
   * A great-circle route from a to b, drawn on by a hot pen from t0 (the fresh end hot, cooling to the accent
   * behind it, a spark at the pen), lifted like a flight (`lift`) with its ground track dashed under it, or
   * dashed like a sea cable; a packet rides it from `packet.t0`. Hidden where the globe hides it. Returns its
   * true length in km (roll it with drawFigure: value-true), the pen, the packet, and its path for textAlong.
   */
  route(c: CanvasRenderingContext2D, v: GeoFrame, a: LonLat, b: LonLat, t: number, t0: number | undefined, o: GeoRouteOpts = {}): GeoRoute {
    const km = geoKm(a, b), sw = swatch(this.o.on ?? 'ink'), T = this.tones;
    const empty: GeoRoute = { km, drawn: 0, head: null, packet: null, path: [], start: v.project(a), end: v.project(b) };
    if (!Number.isFinite(km)) return empty;
    const dur = o.dur ?? clamp(km / 6000, DUR.hero, 2.4), pdur = o.packet?.dur ?? 1.2;
    logEnter('route', 'draw', t0, (t0 ?? 0) + dur, { via: 'route', km: Math.round(km) });
    logEnter('packet', 'move', o.packet?.t0, (o.packet?.t0 ?? 0) + pdur, { via: 'route' });
    const flat = v instanceof GeoFlat, px = flat ? 1 / (Math.hypot(c.getTransform().a, c.getTransform().b) || 1) : 1;
    // the route sampled every half degree (at least 24 points), each with its lift
    const d = km / EARTH_KM, n = clamp(Math.ceil(d / RAD / 0.5), 24, 720), gc = greatCircle(a, b, n);
    const chord = 2 * Math.sin(d / 2), lift = Math.max(0, o.lift ?? 0);
    const alt = (s: number) => lift * chord * Math.sin(Math.PI * s);
    const screen = (s: number, up: boolean): P | null => {
      const i = clamp(s, 0, 1) * n, j = Math.min(n - 1, Math.floor(i)), u = i - j, A = gc[j]!, B = gc[j + 1]!;
      const q: LonLat = Math.abs(B[0] - A[0]) > 180 ? (u < 0.5 ? A : B) : [lerp(A[0], B[0], u), lerp(A[1], B[1], u)];
      if (v instanceof GeoFlat) {
        const p = v.project(q), A0 = v.project(a), B0 = v.project(b);
        if (!p || !A0 || !B0) return null;
        return up ? [p[0], p[1] - lift * Math.hypot(B0[0] - A0[0], B0[1] - A0[1]) * Math.sin(Math.PI * s)] : p;
      }
      return v.project(q, up ? alt(s) : 0);
    };
    const runs = (s0: number, s1: number, up: boolean) => {
      const out: P[][] = [];
      let cur: P[] = [], prev: P | null = null;
      const steps = Math.max(2, Math.ceil((s1 - s0) * n * 2));
      for (let i = 0; i <= steps; i++) {
        const s = s0 + ((s1 - s0) * i) / steps, q = screen(s, up);
        // (a jump of over a third of the map is the antimeridian on a flat world)
        if (!q || (prev && flat && Math.abs(q[0] - prev[0]) > (W / 3) * px * 3)) { if (cur.length > 1) out.push(cur); cur = []; prev = q; if (q) cur.push(q); continue; }
        cur.push(q); prev = q;
      }
      if (cur.length > 1) out.push(cur);
      return out;
    };
    const longest = runs(0, 1, lift > 0).reduce<P[]>((m, r) => (r.length > m.length ? r : m), []);
    if (t0 === undefined || !Number.isFinite(t0) || t < t0) return { ...empty, path: longest };
    const k = ease.inOutCubic(clamp((t - t0) / dur)), gone = o.until !== undefined && t >= o.until ? EASE.enterSoft(clamp((t - o.until) / 0.3)) : 0;
    const from = gone, to = k;
    const stroke = (lines: P[][], colour: string, width: number, dash?: number[]) => {
      c.beginPath();
      for (const l of lines) { c.moveTo(l[0]![0], l[0]![1]); for (const q of l.slice(1)) c.lineTo(q[0], q[1]); }
      c.strokeStyle = colour; c.lineWidth = width * px; c.setLineDash(dash ? dash.map((x) => x * px) : []); c.stroke();
    };
    c.save();
    c.lineJoin = 'round'; c.lineCap = o.dash ? 'butt' : 'round';
    if (to > from) {
      if (lift > 0 && (o.track ?? true)) stroke(runs(from, to, false), T.border, 1.6, [3, 7]);
      const width = o.width ?? 6, main = o.quiet ? sw.type(0.92) : sw.accent(1);
      stroke(runs(from, to, lift > 0), main, width, o.dash ? [16, 10] : undefined);
      // the hot pen: the last stretch drawn still hot (ember), cooling as the pen moves on
      if (k < 1 && !o.quiet) {
        c.lineCap = 'round';
        stroke(runs(Math.max(from, to - 0.06), to, lift > 0), `rgba(${hexRgb('ember')},0.95)`, width + 1.5);
      }
    }
    c.setLineDash([]);
    if (o.ticks && o.ticks > 0 && km > o.ticks) {
      // distance marks across the line, each as the pen reaches it
      c.beginPath();
      for (let d = o.ticks; d < km - o.ticks * 0.25; d += o.ticks) {
        const s = d / km;
        if (s < from || s > to) continue;
        const q = screen(s, lift > 0), a = screen(s - 0.004, lift > 0), b = screen(s + 0.004, lift > 0);
        if (!q || !a || !b) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, h = 9 * px;
        c.moveTo(q[0] - (dy / l) * h, q[1] + (dx / l) * h); c.lineTo(q[0] + (dy / l) * h, q[1] - (dx / l) * h);
      }
      c.strokeStyle = sw.type(0.85); c.lineWidth = 2.5 * px; c.lineCap = 'round'; c.stroke();
    }
    const head = k > 0 && k < 1 && to > from ? screen(to, lift > 0) : null;
    if (head) {
      c.fillStyle = sw.type(1);
      c.beginPath(); c.arc(head[0], head[1], 4.5 * px, 0, Math.PI * 2); c.fill();
      c.strokeStyle = `rgba(${hexRgb('ember')},0.9)`; c.lineWidth = 2.5 * px;
      c.beginPath(); c.arc(head[0], head[1], 9 * px, 0, Math.PI * 2); c.stroke();
    }
    let packet: P | null = null;
    const p0 = o.packet?.t0;
    if (p0 !== undefined && Number.isFinite(p0) && t >= p0 && t < p0 + pdur) {
      const s = EASE.move(clamp((t - p0) / pdur));
      packet = screen(s, lift > 0);
      if (packet) {
        stroke(runs(Math.max(0, s - 0.05), s, lift > 0), `rgba(${hexRgb('ember')},0.9)`, 8);
        c.fillStyle = sw.accent(1);
        c.beginPath(); c.arc(packet[0], packet[1], 10 * px, 0, Math.PI * 2); c.fill();
        c.strokeStyle = sw.type(1); c.lineWidth = 3 * px; c.stroke();
      }
    }
    c.restore();
    return { ...empty, drawn: to - from, head, packet, path: longest };
  }

  /**
   * A place pinned on its word: the kit's marker dropping onto it (the accent: the place that matters) or, with
   * `quiet`, a dot in the type's colour popping in; its name typed beside it with label() (`side` 'right',
   * the default, 'left', 'above' or 'below', `gap` px from the place, default 26). Near the limb it gives way,
   * and behind the globe it is not drawn. `rough` (MapCam.rough(t)): the name gives way while the camera moves
   * fast and comes back with the map's fine finish (its side may change between the holds). Returns its point
   * on screen, or null.
   */
  place(c: CanvasRenderingContext2D, v: GeoFrame, p: LonLat, t: number, t0: number | undefined, o: { label?: string; side?: 'left' | 'right' | 'above' | 'below'; gap?: number; size?: number; quiet?: boolean; rough?: number } = {}): P | null {
    const q = v.project(p);
    if (o.quiet) logEnter('mark', 'pop', t0, (t0 ?? 0) + DUR.move, { via: 'place' });
    const a = v instanceof GeoFlat ? 1 : clamp((v.depth(p) - 0.08) / 0.17);
    if (!q || a <= 0) return null;
    const sw = swatch(this.o.on ?? 'ink');
    c.save();
    c.globalAlpha *= a;
    if (o.quiet) {
      if (t0 !== undefined && t >= t0) {
        const s = EASE.pop(clamp((t - t0) / DUR.move));
        c.fillStyle = sw.type(1);
        c.beginPath(); c.arc(q[0], q[1], 8 * s, 0, Math.PI * 2); c.fill();
        c.strokeStyle = sw.type(0.6); c.lineWidth = 2;
        c.beginPath(); c.arc(q[0], q[1], 15 * s, 0, Math.PI * 2); c.stroke();
      }
    } else {
      // (a ring of the ground under the accent marker: it holds on a lit fill of its own colour)
      if (t0 !== undefined && t >= t0 + 0.14) { c.fillStyle = sw.ground(0.9); c.beginPath(); c.arc(q[0], q[1], 16, 0, Math.PI * 2); c.fill(); }
      marker(c, q[0], q[1], t, t0, { on: this.o.on, r: 11 });
    }
    c.restore();
    if (o.label && t0 !== undefined) {
      const side = o.side ?? 'right', size = o.size ?? 40, g = o.gap ?? 26;
      const [x, y, align, base] = side === 'left' ? [q[0] - g, q[1], 'right', 'middle'] : side === 'above' ? [q[0], q[1] - g, 'center', 'bottom'] : side === 'below' ? [q[0], q[1] + g, 'center', 'top'] : [q[0] + g, q[1], 'left', 'middle'];
      label(c, o.label, x as number, y as number, t, t0 + 0.12, { on: this.o.on, size, align: align as 'left', base: base as 'middle', alpha: a * (1 - clamp(o.rough ?? 0)) });
    }
    return q;
  }

  /**
   * A range ring: everything within `km` of a place (a reach, a latency radius), its circle drawn on from t0
   * over DUR.hero and a faint fill under it; in the accent, or the type's colour with `quiet`.
   */
  range(c: CanvasRenderingContext2D, v: GeoFrame, p: LonLat, km: number, t: number, t0: number | undefined, o: { quiet?: boolean } = {}) {
    logEnter('ring', 'draw', t0, (t0 ?? 0) + DUR.hero, { via: 'range', km: Math.round(km) });
    if (t0 === undefined || t < t0 || !(km > 0) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return;
    const rho = Math.min(km / EARTH_KM, Math.PI / 2 - 0.01), k = ease.inOutCubic(clamp((t - t0) / DUR.hero)), sw = swatch(this.o.on ?? 'ink');
    const colour = (a: number) => (o.quiet ? sw.type(a) : sw.accent(a));
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (v instanceof GeoFlat) {
      const ring = circleRing(p, rho, 180), pts: LonLat[] = [];
      for (let i = 0; i < ring.length; i += 3) pts.push(lonLatOf(ring[i]!, ring[i + 1]!, ring[i + 2]!));
      const fill = v.shape(`range|${p.join(',')}|${km}`, () => ({ type: 'Polygon', coordinates: [pts] }));
      const lines = v.polylines(`range|${p.join(',')}|${km}`, () => ({ type: 'LineString', coordinates: pts }));
      const shape = this.flatShape(fill, lines);
      if (shape) { c.fillStyle = colour(0.12 * k); c.fill(fill); c.strokeStyle = colour(1); c.lineWidth = 3 / (Math.hypot(c.getTransform().a, c.getTransform().b) || 1); c.stroke(shape.outline(k)); }
    } else {
      const ring = circleRing(p, rho, 180);
      c.fillStyle = colour(0.12 * k); c.fill(capPath(v, p, rho));
      const s = new Float64Array(ring.length / 3).map((_, i) => i / (ring.length / 3 - 1));
      const line = new Path2D();
      lineInto(line, null, penOf(v), ring, s, -Infinity, k);
      c.strokeStyle = colour(1); c.lineWidth = 3; c.stroke(line);
    }
    c.restore();
  }

  /**
   * A sea's or a coast's name set along a stretch of coast (geo.coastAlong) with textAlong, on the water's side
   * of it (the side it finds sea on, looking past the line), `shift` px off it (default 40). Returns
   * textAlong's box.
   */
  coastName(c: CanvasRenderingContext2D, v: GeoFrame, text: string, coast: LonLat[], t: number, t0: number | undefined, o: AlongOpts = {}) {
    const path = v instanceof GeoView ? v.path(coast) : coast.map((q) => v.project(q)).filter((q): q is P => q !== null);
    if (path.length < 2) return textAlong(c, text, path, t, t0, o);
    // the side textAlong calls above (left of the run as it reads, left to right), looked past on both sides at
    // a quarter, half and three quarters of the way along: the name goes on the side with less land
    const run = path[path.length - 1]![0] < path[0]![0] ? [...path].reverse() : path, n = run.length;
    const gap = Math.abs(o.shift ?? 40), d = gap + (o.size ?? 40) / 2;
    let above = 0;
    for (const f of [0.25, 0.5, 0.75]) {
      const i = Math.round(f * (n - 1)), a = run[Math.max(0, i - 2)]!, b = run[Math.min(n - 1, i + 2)]!, q = run[i]!;
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      const land = (k: number) => { const p = v.unproject(q[0] + (dy / l) * d * k, q[1] - (dx / l) * d * k); return p ? this.geo.isLand(p) : false; };
      above += Number(land(1)) - Number(land(-1));
    }
    return textAlong(c, text, path, t, t0, { on: this.o.on, ...o, shift: above > 0 ? -gap : gap });
  }

  /**
   * A scale bar true at the view's centre, its left end at (x, y): the longest round distance (1, 2 or 5 times
   * a power of ten, km) under `max` px (default 240), in two blocks, drawn out over DUR.move from t0, its
   * value typed after (40 px). On a globe it is true only near the centre: use it from scale ~1500 up.
   */
  scaleBar(c: CanvasRenderingContext2D, v: GeoView, x: number, y: number, t: number, t0: number | undefined, o: { max?: number } = {}) {
    logEnter('mark', 'draw', t0, (t0 ?? 0) + DUR.move, { via: 'scaleBar' });
    if (t0 === undefined || t < t0) return null;
    const per = v.kmPerPx, max = o.max ?? 240, raw = per * max, p10 = 10 ** Math.floor(Math.log10(raw));
    const km = [5, 2, 1].map((m) => m * p10).find((d) => d <= raw) ?? p10, w = km / per, k = EASE.enter(clamp((t - t0) / DUR.move));
    const sw = swatch(this.o.on ?? 'ink');
    c.save();
    c.fillStyle = sw.type(1); c.strokeStyle = sw.type(1); c.lineWidth = 2;
    c.fillRect(x, y - 5, (w / 2) * Math.min(1, k * 2), 10);
    c.strokeRect(x, y - 5, w * k, 10);
    for (const f of [0, 0.5, 1]) if (k >= f) { c.beginPath(); c.moveTo(x + w * f, y - 14); c.lineTo(x + w * f, y + 5); c.stroke(); }
    c.restore();
    const text = `${km >= 1 ? km.toLocaleString('en-US') : km} km`;
    return label(c, text, x + w + 18, y, t, t0 + DUR.move, { on: this.o.on, size: 40, align: 'left', base: 'middle' });
  }
}

