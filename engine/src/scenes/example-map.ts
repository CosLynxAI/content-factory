// EXAMPLE (a starting point, not a look): A ROUTE ACROSS THE WORLD. One request travelling from a phone in one
// city to a data centre on another continent, on a globe drawn as an engraved chart (graphics/map.ts): the real
// coasts with the sea's waterlines, the borders, the land hatched along its parallels, the graticule, a key
// light. The globe turns from the phone's city toward the route as a hot pen draws the great circle (lifted
// like a flight, its ground track dashed under it, its name riding along it), the true distance rolls in as
// the figure, a packet rides the arc, and the place it lands in floods with the accent out from the city;
// then the camera dives to the coast in one move, the map drawn coarse while it travels (its coasts only) and its
// fine finish easing in as it lands (the 1:10m coasts, the US state lines, the city's name, now on the land), and
// a scale bar and the sea's name are set along the coast.
// Its default places (Mumbai to Ashburn, Virginia) and words only exercise the API: build the route your
// story names.
// also: `arcPoints(cx, cy, r, a0, a1, n)` (along.ts: the points of a circular arc in screen degrees, for a path the text
//   or a mark runs along)
// with: something travelling the route: `map.route(...)` returns its `head` and `path`, so a plane, a parcel
//   (objects.ts) or a sticker rides the head; a name along a coast or route: `textAlong(c, name, path, t, t0)`; the
//   brand's logo or a photo pinned at a place: `cam.anchor(t, place)` gives its `{x, y, box}` each frame; a flat map on
//   a tracked wall or screen: `GeoFlat` drawn into a `planeLayer`, then `drawOnPlane` on `trackAt`; the dive as the
//   cut: the next beat opens on `cam.disc(t)` or a key's `centre`; the globe as a `cover` or `into({shape})` mask; hero
//   places lit in the channel's accent (`map.lit`).
// options: GeoMap {on, light 'studio' | ..., graticule (hairline meridians), waterlines (offshore lines when close),
//   hatch (land's tooth), borders, states (dashed US states), see (the far side's coasts, faint)}; map.route {dur, lift
//   (an arc off the globe, a flight), dash (a sea cable), width, quiet (in the type's colour), ticks (every n km),
//   packet, track (the ground track under a lift), until (undrawn from then)}.
// params: { title?: string (at most 6 words) + titleWord?: string, emphasis?: string[], from?: [lon, lat] (the
//   start, default Mumbai) + fromLabel?: string, to?: [lon, lat] (the end, default Ashburn) + toLabel?: string,
//   region?: string (the country or US state lit where it lands, default 'Virginia'), routeLabel?: string (set
//   along the route), coastLabel?: string + coastAt?: [lon, lat] (a coast near the end, named along it),
//   drawWord?: string (the route draws on it), landWord?: string (the region lights), diveWord?: string (the
//   camera dives), unit?: string (default 'km') }
// Without the words: the route draws at 0.9 s, the region lights as the packet lands, the dive follows 1.6 s
// later. Every word sits above y 1340: the factory captions the narration in y 1366..1496. The globe and the route
// are framed between the title and SAFE.bottom (the safe area's foot); only the paper (and the dive's map) runs on under it.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { SAFE, READ_FOOT } from '../engine/spoken';
import { clamp, DUR } from '../engine/util';
import { W, H, FIT } from '../format';
import { F } from '../engine/type';
import { Ground, drawStatement, keyWordsSaid, fitKeyWords, statementBox, drawFigure, rollValue, textAlong, loadGeo, greatCircle, geoKm, GeoMap, MapCam, type Geo, type LonLat, type StatementStyle } from '../engine/graphics';

const MUMBAI: LonLat = [72.88, 19.08], ASHBURN: LonLat = [-77.49, 39.04];
type Rect = [number, number, number, number];
/** The room under the title (its foot `top`) down to SAFE.bottom: the start's globe filling its height, centred in it. */
const globeIn = (top: number) => ({ scale: Math.min(500 * FIT, (SAFE.bottom - top) / 2), at: [W / 2, (top + SAFE.bottom) / 2] as [number, number] });
/** The box the whole route is fitted into: under the figure (top + 150) and over SAFE.bottom. */
const routeIn = (top: number): Rect => [SAFE.left + 120, top + 260, SAFE.right - SAFE.left - 150, SAFE.bottom - top - 260];

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: Rect; top: number; ground: Rect }> {
  const g = globeIn(SAFE.top), [x, y, w, h] = routeIn(SAFE.top);
  return {
    globe: { hero: [g.at[0] - g.scale, g.at[1] - g.scale, g.at[0] + g.scale, g.at[1] + g.scale], top: SAFE.top, ground: [0, 0, W, H] },
    route: { hero: [x, y, x + w, y + h], top: SAFE.top, ground: [0, 0, W, H] },
  };
}

export default class ExampleMap extends Scene {
  private ground = new Ground();
  private mapLayer = new Layer2D();
  private markLayer = new Layer2D();
  private typeLayer = new Layer2D();
  private geo!: Geo;
  private map!: GeoMap;
  private cam!: MapCam;
  private title: ReturnType<typeof keyWordsSaid> | null = null;
  private style: StatementStyle = { size: 96, x: SAFE.left, y: SAFE.top + 6, maxWidth: SAFE.right - SAFE.left, on: this.ground.on, unsaid: 'hidden' };
  private top = SAFE.top;
  private from: LonLat = MUMBAI;
  private to: LonLat = ASHBURN;
  private coast: LonLat[] = [];
  private times = { draw: 0, dur: 0, ride: 0, land: 0, dive: 0, landed: 0 };

  override async init() {
    const p = this.ctx.params, s = this.ctx.start;
    // (a route is drawn where it says: longitude lives in -180..180, latitude in -90..90. An absent
    // pair takes the default; an explicit malformed one is refused, never silently replaced.)
    const lonLat = (x: unknown, d: LonLat, name: string): LonLat => {
      if (x === undefined) return d;
      if (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite)) throw new Error(`example-map: ${name} must be a [longitude, latitude] pair, got ${JSON.stringify(x)?.slice(0, 40)}: fix the coordinates instead of rendering the default route`);
      const [lo, la] = [Number(x[0]), Number(x[1])];
      if (!(lo >= -180 && lo <= 180 && la >= -90 && la <= 90)) throw new Error(`example-map: ${name} [${lo}, ${la}] is no place on earth (longitude -180..180, latitude -90..90)`);
      return [lo, la];
    };
    this.from = lonLat(p.from, MUMBAI, 'from');
    this.to = lonLat(p.to, ASHBURN, 'to');
    // (coordinates without their names keep the sample labels: a custom route named Mumbai/Ashburn is a false
    // geography, so it says so instead of rendering quietly)
    if (p.from !== undefined && p.fromLabel === undefined) console.warn('example-map: custom from coordinates keep the sample label \'Mumbai\': set fromLabel to the real place');
    if (p.to !== undefined && p.toLabel === undefined) console.warn('example-map: custom to coordinates keep the sample label \'Ashburn, VA\': set toLabel to the real place');
    if ((p.from !== undefined || p.to !== undefined) && p.region === undefined) console.warn('example-map: custom coordinates keep the sample region \'Virginia\': set region to the real territory, or the wrong land lights up');
    this.geo = await loadGeo({ states: true });
    this.map = new GeoMap(this.geo, this.opts('GeoMap', { on: this.ground.on }));
    // the title builds word by word as it is said (from its cue word when one is given)
    if (p.title) {
      const cue = typeof p.titleWord === 'string' && p.titleWord ? this.said(p.titleWord) : undefined;
      if (typeof p.titleWord === 'string' && p.titleWord && cue === undefined) console.warn(`example-map: titleWord '${p.titleWord.slice(0, 40)}' is not said: the title builds on its own words`);
      this.title = keyWordsSaid(String(p.title), this.ctx.lyrics, cue ?? s, this.ctx.end);
      this.style.size = fitKeyWords(this.title, this.style, { lines: 2, min: 72, max: 96 });
      this.top = statementBox(this.title, this.style)[3];
    }
    // the route's pen takes its length's time; the packet rides it once drawn; the place lights as it lands
    const draw = this.said(p.drawWord) ?? s + 0.9, dur = clamp(geoKm(this.from, this.to) / 6000, DUR.hero, 2.4);
    const ride = draw + dur + 0.1, land = this.said(p.landWord) ?? ride + 1.1, dive = this.said(p.diveWord) ?? land + 1.6;
    const landed = dive + 1.4;
    this.times = { draw, dur, ride, land, dive, landed };
    // three framings: the start's city; the whole route, fitted under the figure and seen from south of its
    // middle so its arc bows across the globe (the globe turning while the pen draws); the coast at its end,
    // the end east of the frame's middle so the route leaves it clear of the words
    const mid = greatCircle(this.from, this.to, 2)[1]!, route = greatCircle(this.from, this.to, 24);
    const keys = [
      { t: s, centre: [this.from[0] - 8, this.from[1] - 6] as LonLat, ...globeIn(this.top) },
      { t: draw + dur + 0.2, fit: route, centre: [mid[0], mid[1] - 34] as LonLat, into: routeIn(this.top), pad: 0.04, move: dur + 0.2 },
      { t: landed, centre: [this.to[0] - 1.0, this.to[1] - 0.75] as LonLat, scale: 7500 * FIT, at: [W / 2, (this.top + SAFE.bottom) / 2] as [number, number], move: 1.4 },
    ];
    this.cam = new MapCam(this.geo, keys, { creep: 0.012 });
    await this.geo.detail(this.cam);
    const near = lonLat(p.coastAt, [this.to[0] + 2.25, this.to[1] - 1.1], 'coastAt');
    this.coast = this.geo.coastAlong(near, 280);
  }

  override dispose() { this.ground.dispose(); for (const l of [this.mapLayer, this.markLayer, this.typeLayer]) l.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, p = this.ctx.params, s = this.ctx.start, { draw, dur, ride, land, landed } = this.times;
    this.ground.render(r, out, { t: f.t, light: [W / 2, (H * 1060) / 1920, 1000] });
    const tf = this.markLayer.at(f);
    // the map itself: drawn once a hold (the creep carried by the compositor); while the camera dives, only its
    // coarse version, each frame on the marks' layer, the hold's map under it while it comes in and as it gives way
    const still = this.cam.still(tf), rough = this.cam.rough(tf);
    if (rough < 1 && this.mapLayer.stale(still)) {
      this.mapLayer.clear();
      this.map.draw(this.mapLayer.ctx, this.cam.view(still), tf, { calm: this.cam.calm(tf) });
      this.mapLayer.upload();
    }
    // on the map, each frame: the place it lights, the route, its places and their names, the sea's name, a scale bar
    if (this.markLayer.stale(tf)) {
      const c = this.markLayer.ctx, v = this.cam.view(tf);
      this.markLayer.clear();
      this.map.rough(c, v, rough);
      this.map.lit(c, v, [{ place: String(p.region ?? 'Virginia'), t0: land, hero: true, from: this.to }], tf, { rough });
      const route = this.map.route(c, v, this.from, this.to, tf, draw, { lift: 0.1, dur, ticks: 1000, packet: { t0: ride, dur: land - ride } });
      // the route's name rides along its arc once the pen has passed its middle
      if (route.path.length > 1) textAlong(c, String(p.routeLabel ?? 'one request'), route.path, tf, draw + dur * 0.62, { size: 42, shift: 34, on: this.ground.on, alpha: clamp((landed - 0.4 - tf) / 0.3) });
      this.map.place(c, v, this.from, tf, s + 0.3, { label: String(p.fromLabel ?? 'Mumbai'), side: 'left', quiet: true });
      // (its name below it on the globe, and at the coast to its west, on the land clear of the shore and the
      // marker: it gives way through the dive)
      const name = tf < landed ? { side: 'below' as const } : { side: 'left' as const, gap: 40 };
      this.map.place(c, v, this.to, tf, land, { label: String(p.toLabel ?? 'Ashburn, VA'), ...name, rough });
      // at the coast: the sea's name along it, on the water; a scale bar
      if (tf > landed) this.map.coastName(c, v, String(p.coastLabel ?? 'Atlantic'), this.coast, tf, landed + 0.5, { size: 44, shift: 30, tracking: 8, family: F.grotesk(100, 500) });
      this.map.scaleBar(c, v, SAFE.left + 20, READ_FOOT - 30, tf, landed + 0.3);
      this.markLayer.upload();
    }
    if (this.typeLayer.stale(this.typeLayer.at(f))) {
      const c = this.typeLayer.ctx;
      this.typeLayer.clear();
      if (this.title) drawStatement(c, this.title, tf, this.style);
      // the true great-circle distance, rolling in as the pen lands (miles when asked: the number converts, not just the label)
      const km = Math.round(geoKm(this.from, this.to));
      const rawUnit = String(p.unit ?? 'km'), miles = /^(mi|miles?)$/i.test(rawUnit), knownKm = /^(km|kilomet(re|er)s?)$/i.test(rawUnit);
      if (!miles && !knownKm) console.warn(`example-map: unit '${rawUnit.slice(0, 20)}' is not km or mi: the figure stays kilometres`);
      const figure = miles ? Math.round(km * 0.621371) : km;
      drawFigure(c, rollValue(tf, draw + dur, figure), { x: SAFE.left, y: this.top + 150, size: 130, commas: true, unit: miles ? 'mi' : knownKm ? rawUnit : 'km', target: figure, on: this.ground.on });
      this.typeLayer.upload();
    }
    if (rough < 1) this.ctx.comp.draw(r, this.mapLayer.texture, out, this.cam.smear(f.t, still));
    this.ctx.comp.draw(r, this.markLayer.texture, out, this.cam.smear(f.t, tf));
    this.ctx.comp.draw(r, this.typeLayer.texture, out);
    return { bloom: 0 };
  }
}
