// EXAMPLE (a starting point, not a look): A CHART THAT BUILDS AS IT IS SAID, PLOTTED BY A HOT PEN OVER THE THING IT
// TRACKS, P(doom)'s loss chart (loss.ts, ported for any reading). A plain dark sheet with tooth; hairline axes
// shoot out of the origin, ticks and their numbers stagger in, dashed levels run across, the run header types in
// mono; then the pen sets off along the values as one noisy stroke, its fresh end white-hot and cooling fast to
// the accent, sparks off the nib, and it keeps growing until the shot ends, so every
// still catches it mid-stroke. The line rides the curve: each glyph springs up white-hot where the pen has passed,
// cooling to bone (over the curve where there is room, under it where there is not). A mark rings a reading and names
// it on a leader as the pen reaches it. Under the chart the measured subject is drawn as a line plate of its real
// parts (example-plotter's parts), each inked hot and named on a short leader, what it moves running as pulses.
// Ticks are clean steps fitted to the values (1, 2, 2.5 or 5 times ten to a power, a step of headroom on top; a log
// axis in decades); the axis titles sit apart from the tick numbers and the marks.
// params: { series: number[] (the observed values in order, 6-60 of them, spread evenly from x.from to x.to) |
//     [x, y][] (values at their own x), rough?: number (0..1: the pen's wobble, default 0.35),
//   x?: { from?: number, to?: number, label?: string ('time (s)': set in spaced mono capitals with an arrow) },
//   y?: { label?: string ('water (°C)', the unit in brackets), log?: boolean (decades, for values spanning them) },
//   line: string (2-4 words the narration says: they ride the curve as the pen draws, in heavy grotesque),
//   penWord?: string (the pen sets off on it: default as the scene opens),
//   run?: string (the mono header over the plot, at most 40 chars: 'kettle/temp   run: 1.7 L at 3 kW'),
//   marks?: { i: number (the value it rings, 0-based), text: string (at most 24 chars: 'boils: 100 °C'),
//     word?: string }[] (0-2),
//   parts: the measured subject as example-plotter draws it (5-12 connected real parts: rect | circle | ellipse | arc |
//     gear | pts, label, hero, dash, dim; the same units, fitted under the chart whole, in true proportion),
//   flow?: { pts, label } (what the subject moves: pulses run along it) }
// Words are read only in x 90..930, y 250..1340: the chart fills y 280..1000, the subject is drawn under it down to
// y 1740 with its names in the band above the captions (a name that finds no clear slot there is left out).
import ExamplePlotter from './example-plotter';

export default class ExamplePlot extends ExamplePlotter {
  protected override plotMode = true;
}
