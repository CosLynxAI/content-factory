// The colours a 2D component draws with, by what it is drawn on:
//   'print'  into a PrintPlate's ink layer (channel-coded inks: the plate's shader colours them)
//   'ink'    on a dark ground or over footage (bone type, graphite rules, the accent)
//   'bone'   on a light ground (ink type, graphite rules, the accent's dark for type that must read)
import { rgba } from '../palette';
import { cssLinear, inkLinear } from '../legible';
import { INK } from './print';

export type Surface = 'print' | 'ink' | 'bone';

/**
 * The colour (linear) type drawn in `css` on `on` shows in, for the legibility check (markCanvas): on
 * 'print' a channel-coded ink as the plate prints it, otherwise the CSS colour itself.
 * @internal
 */
export const typeColor = (on: Surface | undefined, css: string): [number, number, number] =>
  (on === 'print' ? inkLinear(css) : cssLinear(css)) ?? [1, 1, 1];

export interface Swatch {
  /** Main type and figures. */
  type: (a?: number) => string;
  /** Rules, axes, secondary marks. */
  rule: (a?: number) => string;
  /** The accent: marks, the hero series, a stamp. */
  accent: (a?: number) => string;
  /** The accent as TYPE: legible on this surface (on a light one, the accent's dark). */
  accentType: (a?: number) => string;
  /** The ground itself (to knock out behind a label). */
  ground: (a?: number) => string;
}

/** The colours for drawing on `on` (functions of alpha, as CSS or channel-coded inks). */
export function swatch(on: Surface): Swatch {
  if (on === 'print') return { type: INK.type, rule: INK.print, accent: INK.accent, accentType: INK.accent, ground: () => 'rgba(0,0,0,1)' };
  if (on === 'bone') return { type: (a = 1) => rgba('ink', a), rule: (a = 1) => rgba('graphite', a), accent: (a = 1) => rgba('signal', a), accentType: (a = 1) => rgba('blood', a), ground: (a = 1) => rgba('bone', a) };
  return { type: (a = 1) => rgba('bone', a), rule: (a = 1) => rgba('graphite', a), accent: (a = 1) => rgba('signal', a), accentType: (a = 1) => rgba('signal', a), ground: (a = 1) => rgba('ink', a) };
}
