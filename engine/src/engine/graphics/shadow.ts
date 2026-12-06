// Every 2D kit's shadow, from the shot's one light. A shadow is two layers (a tight contact shadow where the thing
// meets what is under it and a wide ambient one, both growing with its height), coloured as the ground's own shade
// (palette.ts shade: its hue, its chroma, darker) and multiplied onto it, never a black blur. Its direction and
// length come from SHOT_LIGHT, which Ground.render sets each frame from its light pool (a lightField's groundLight()
// lands there too) and the 3D World reads: every shadow in a frame falls the same way, away from the light.
import { W, H } from '../../format';
import { HEX, shade, css, parseColour, type Colour } from '../palette';
import { clamp } from '../util';

/** The shot's light: its pool's centre on screen (px), its radius, and the colour of the ground it lights. */
export interface ShotLight { at: [number, number]; r: number; ground: Colour }

/** The one light every shadow in the frame reads (a key up and to the left of the frame's middle until a ground sets it). */
export const SHOT_LIGHT: ShotLight = { at: [W / 2, H * 0.47], r: H * 0.55, ground: HEX.bone };

/** Sets the shot's light (Ground.render, each frame, before the kits draw over it). @internal */
export function setShotLight(at: [number, number], r: number, ground: Colour) {
  SHOT_LIGHT.at = [at[0], at[1]]; SHOT_LIGHT.r = r; SHOT_LIGHT.ground = ground;
  shotStamp++;
}
let shotStamp = 0;
/** How many times a ground has set the light: the 3D World follows it while a ground keeps setting it (stage.ts). @internal */
export const shotLightStamp = () => shotStamp;

/**
 * Where shadows fall under `light`: a unit direction on screen and a length factor. The key stands above and behind
 * the pool, up and left of it by default (shadows down and right); a pool off the frame's middle swings the key
 * with it and, lower and further off, lengthens every shadow. One answer per frame: all offsets agree.
 * @internal
 */
export function shadowDir(light: ShotLight = SHOT_LIGHT): [number, number, number] {
  const ux = (light.at[0] - W / 2) / W, uy = (light.at[1] - H / 2) / H;
  const dx = 0.58 - 1.4 * ux, dy = 0.81 - 0.6 * uy, l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l, 1 + clamp(Math.hypot(ux, uy), 0, 0.6)];
}

export interface ShadowOpts {
  /** How high the thing stands above what is under it: 0 flat on it, 0.25 a sheet on a sheet, 1 held above, 3 a card floating well off it. */
  height: number;
  /** The light (default the shot's). */
  light?: ShotLight;
  /** What it lands on, when not the shot's ground (a card on a panel: the panel's colour). */
  on?: Colour;
  /** Widens the ambient layer (px), for a border drawn round the shape. */
  grow?: number;
  /** The contact layer's strength (default 1; a flat thing pressed into paper 1.5-2). */
  contact?: number;
}

/** The two layers at height L: [offset px, blur px, alpha, shade k] (contact, then ambient). @internal */
export function shadowLayers(L: number, contact = 1, grow = 0): [number, number, number, number][] {
  const h = clamp(L, 0, 3);
  return [
    [1 + 1.6 * h, 1.4 + 2.6 * h, clamp(0.5 * contact * (1 - 0.15 * h), 0, 0.9), 0.5],
    [3 + 17 * h, 4 + 24 * h + grow, 0.32 + 0.06 * Math.min(h, 1.5), 0.4],
  ];
}

/**
 * Type drawn through many fillText calls: the ambient layer alone set as the context's shadow state (the ground's
 * shade, along the shot's light; `strength` scales its alpha), for every glyph drawn until the caller restores.
 */
export function shadowStyle(c: CanvasRenderingContext2D, o: ShadowOpts & { strength?: number }) {
  const light = o.light ?? SHOT_LIGHT, [dx, dy, len] = shadowDir(light), [off, blur, a, k] = shadowLayers(o.height, o.contact, o.grow)[1]!;
  const m = c.getTransform(), z = Math.hypot(m.a, m.b) || 1;
  c.shadowColor = css(parseColour(shade(o.on ?? light.ground, k)).lin, clamp(a * (o.strength ?? 1), 0, 1));
  c.shadowBlur = blur * z;
  c.shadowOffsetX = off * len * dx * z;
  c.shadowOffsetY = off * len * dy * z;
}

/**
 * Casts `shape`'s shadow (a Path2D filled, or `draw`, which fills or draws it) at the same size on screen under any
 * transform: the shape is drawn far off the canvas and only its shadow lands. Nothing of the shape itself is drawn.
 */
export function castShadow(c: CanvasRenderingContext2D, shape: Path2D | (() => void), o: ShadowOpts) {
  if (!(o.height >= 0)) return;
  const light = o.light ?? SHOT_LIGHT, [dx, dy, len] = shadowDir(light), on = o.on ?? light.ground;
  const m = c.getTransform(), z = Math.hypot(m.a, m.b) || 1, far = 9000 / z;
  const draw = typeof shape === 'function' ? shape : () => c.fill(shape);
  c.save();
  c.translate(far, 0);
  c.fillStyle = c.strokeStyle = '#000';
  // (multiplied: the ground's own shade darkens it in its hue, never a grey film over a coloured sheet)
  c.globalCompositeOperation = 'multiply';
  for (const [off, blur, a, k] of shadowLayers(o.height, o.contact, o.grow)) {
    c.shadowColor = css(parseColour(shade(on, k)).lin, a);
    c.shadowBlur = blur * z;
    c.shadowOffsetX = -m.a * far + off * len * dx * z;
    c.shadowOffsetY = -m.b * far + off * len * dy * z;
    draw();
  }
  c.restore();
}
