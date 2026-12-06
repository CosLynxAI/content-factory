// THIS PIECE's look: edit the values, keep the keys. The engine's GLSL constants (C_INK, C_BONE,
// C_SIGNAL...), LIN.<key> and rgba('<key>') all read these roles, so a palette is always:
//   ink       the dark (near black or a deep colour; a brand's darkest tone, lib/brandKit.js engineRoles), never a light
//             one: a kit on a light ground takes it from its own ground param (a paper or plain sheet, drawn in bone)
//   ink2      raised surface (panels, cards)
//   graphite  dim lines, secondary text
//   ash       mid grey
//   bone      primary type and paper (stays below the bloom threshold: crisp, never glowing)
//   signal    the ONE accent: the spoken word, the number that matters (blooms when pushed past ~0.85 linear)
//   ember     a hotter, lighter accent for cores and highlights
//   blood     the accent's deep shadow
//   acid      a rare second accent owned by one moment (or the same as signal)
export const PALETTE = {
  ink: '#0A0A0B',
  ink2: '#151517',
  graphite: '#5B5F5A',
  ash: '#999E97',
  // bone: a cool grey-green newsprint, not the warm cream generated design lands on (#F4F1EA, the old seed's #EEE9DF:
  // its tell), nor pure white or a framework slate. The ground stays P(doom)'s near-black: the bloom and grade are tuned
  // on it. These are defaults so every kit renders, never this film's choice (its distance from them is measured).
  bone: '#D8DCD3',
  signal: '#FF4D12',
  ember: '#FF8A3D',
  blood: '#C21D0B',
  acid: '#D8FF3C',
};

// THIS PIECE's type: the roles every kit sets its words in (graphics/statement.ts and the kits read TYPE; the
// HyperFrames kit's 'HF Cond' and 'HF Sans' take key and label), so a film's faces live in one place. Values are font()
// family keys of the type library (public/fonts/fonts.json) or an EXTRA_FONTS family. The values below are the plates'
// look: a film's workspace starts with the brand's own faces cast and every other role '' (uncast), and a kit, beat or
// caption set in an uncast role stops, saying so, until the director casts it from the film's content.
//   key       the ONE stressed word of a line (drawStatement's emphasis: set in this face at keyScale, in the accent).
//             How a word is stressed is this film's choice, per beat: size, weight or width in one family, a colour, a
//             bar or a box behind it, a face change, light inside the glyphs, a state change (fill to outline), or a
//             device the film invents. Italic is a change of voice (a quote, a thought), cut in a real italic face.
//             Repeated headline after headline, any one of them is the template
//   claim     the rest of a headline and the figures
//   label     kickers, connectors, units, chips, leaders: a face that reads small (at least PT(14): 39 px on 9:16, 69 on 16:9)
//   tag       the face of typeTag's 'script' tag, for the beat whose idea a written note, a tag or a sticker says
//             (typeTag 'hand' writes it with a marker), picked per beat like any device
//   keyScale  the key word's size over the claim's, the film's ratio: about 3 seeded (the gold's 1:3: one huge word
//             over a small line, the frame's hierarchy at a glance); 2-2.5 a key word in a second face under a small
//             line (the glow-bar gold's serif at 2.2x its sans); 1.3-1.6 a calm lockup, one option where the beat is
//             quiet on purpose; more when the word IS the picture (a monument or fitStatement sets that on its own)
//   keyWidth  the share of the safe width a plate's key word or figure spans: the frame's dominant element, never a
//             polite poster (JIZURA's display word holds about 40% of a 16:9 frame, a 9:16 one wants most of its width)
//   monument  a monument key word or figure's width over the safe width: cropped past both edges of the frame
//   ghost     the chromatic ghost beside the accent as a word arrives or leaves (JIZURA's ghost colour)
export const TYPE = {
  key: 'Anybody-1125-900',
  claim: 'Anybody-875-900',
  label: 'Anybody-1000-500',
  tag: 'Script',
  keyScale: 3,
  keyWidth: 0.95,
  monument: 1.45,
  ghost: '#39C6E0',
};

// THIS PIECE's grade: one look held over every beat and every source (footage, stills, UI captures, the kits' own
// pictures), applied in the final pass after each beat's own post; a beat adds to it, never replaces it. Neutral as
// shipped: cast the film's own from its footage, its ground and its channel colour.
//   temp, tint     white balance: + warmer (amber) / magenta, - cooler (blue) / green, about -1..1
//   contrast       around mid grey (1 as drawn; 1.15 punchier, 0.85 flatter)
//   saturation     colour (1 as drawn; 0.85 calmer)
//   split          the shadows and the highlights pulled toward two colours, { shadows: '#RRGGBB', highlights: '#RRGGBB', amount: 0..1 }, or null
//   black, white   the colours the picture's black and white become ('#RRGGBB' or null): a blue-black ground, a cream white; type and paper
//                  take them, so a pure #FFFFFF is never laid over a graded film (the captions' ink reads them)
//   lut, lutMix    a .cube file under public/ ('media/grade.cube'), sRGB in and out, mixed in by lutMix (0..1)
export const GRADE = {
  temp: 0,
  tint: 0,
  contrast: 1,
  saturation: 1,
  split: null as { shadows: string; highlights: string; amount: number } | null,
  black: null as string | null,
  white: null as string | null,
  lut: null as string | null,
  lutMix: 1,
};

// THIS BRAND's motion language: the curves its own films move on, written by the factory from the brand kit's
// `motion` (lib/brandKit.js: the brand's published films measured, else its Figma Motion export). The engine's EASE tokens
// (motion.ts) take a brand curve over the house one; null keeps the house curve. A token's name never changes, only its curve.
//   curves  cubic-bezier [x1, y1, x2, y2] per role: enter (EASE.enter, an arrival), exit (EASE.exit), move (EASE.move, a move
//           between rests and the camera's), pop (EASE.pop, the overshoot: y2 over 1 goes past the mark)
//   pace    the brand's tempo over the house's: every DUR and STAGGER scales by it (1: the house; 0.8 snappier; 1.3 slower)
export const MOTION: { curves: Record<'enter' | 'exit' | 'move' | 'pop', [number, number, number, number] | null>; pace: number } = {
  curves: { enter: null, exit: null, move: null, pop: null },
  pace: 1,
};

// Extra faces beside the type library (public/fonts/fonts.json): put the .ttf/.otf in public/fonts/ and list it here,
// then use font('<family>', px). Never a face on the library's banned list (the generic faces generated design defaults to),
// except the BRAND's own: the factory lists the faces of THE BRAND's kit here (public/fonts/brand/, `weight` the one a variable
// file is drawn at), and a film sets the brand's own beats in them (its name, its UI, its type cards, the end card).
export const EXTRA_FONTS: { family: string; file: string; features?: string; weight?: number }[] = [];
