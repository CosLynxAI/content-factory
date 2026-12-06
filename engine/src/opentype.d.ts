// Types for opentype.js 2.0, which ships none (@types/opentype.js describes 1.3): the surface the engine
// (type.ts) and scenes use through ot(family). Font.getPath / getPaths run the font's GSUB lookups, which
// crash on a face's ccmp: set text as outlines with textPath2D / textPathCommands (type.ts) instead.
declare module 'opentype.js' {
  export type PathCommand =
    | { type: 'M'; x: number; y: number }
    | { type: 'L'; x: number; y: number }
    | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { type: 'Q'; x1: number; y1: number; x: number; y: number }
    | { type: 'Z' };

  /** Path data output: a number is the decimal places (the 1.x signature, still accepted). */
  export type PathDataOptions = number | { decimalPlaces?: number; optimize?: boolean; flipY?: boolean; flipYBase?: number };

  export interface RenderOptions {
    kerning?: boolean;
    letterSpacing?: number;
    tracking?: number;
    hinting?: boolean;
    features?: Record<string, boolean>;
    script?: string;
    language?: string;
    /** A variable font's axis coordinates ({ wdth: 87.5, wght: 650 }): its outlines and advances at that instance. */
    variation?: Record<string, number>;
  }

  export class BoundingBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isEmpty(): boolean;
    addPoint(x: number, y: number): void;
    addX(x: number): void;
    addY(y: number): void;
  }

  export class Path {
    commands: PathCommand[];
    fill: string | null;
    stroke: string | null;
    strokeWidth: number;
    constructor();
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
    bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
    quadTo(x1: number, y1: number, x: number, y: number): void;
    quadraticCurveTo(x1: number, y1: number, x: number, y: number): void;
    close(): void;
    closePath(): void;
    extend(pathOrCommands: Path | PathCommand[] | BoundingBox): void;
    getBoundingBox(): BoundingBox;
    draw(ctx: CanvasRenderingContext2D): void;
    toPathData(options?: PathDataOptions): string;
    toSVG(options?: PathDataOptions): string;
    toDOMElement(options?: PathDataOptions): SVGPathElement;
  }

  export interface Metrics {
    xMin: number;
    yMin: number;
    xMax: number;
    yMax: number;
    leftSideBearing: number;
    rightSideBearing: number;
  }

  export class Glyph {
    index: number;
    name: string | null;
    unicode: number | undefined;
    unicodes: number[];
    advanceWidth: number | undefined;
    leftSideBearing: number | undefined;
    xMin?: number;
    yMin?: number;
    xMax?: number;
    yMax?: number;
    path: Path;
    getPath(x?: number, y?: number, fontSize?: number, options?: RenderOptions, font?: Font): Path;
    getBoundingBox(): BoundingBox;
    getMetrics(): Metrics;
    draw(ctx: CanvasRenderingContext2D, x?: number, y?: number, fontSize?: number, options?: RenderOptions): void;
    toPathData(options?: PathDataOptions): string;
  }

  export class Font {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    numGlyphs: number;
    outlinesFormat: string;
    names: Record<string, any>;
    /** The font's parsed tables (os2: fsType, the embedding permission; sCapHeight). */
    tables: { os2?: { fsType?: number; sCapHeight?: number } } & Record<string, any>;
    glyphs: { length: number; get(index: number): Glyph };
    charToGlyph(c: string): Glyph;
    charToGlyphIndex(c: string): number;
    hasChar(c: string): boolean;
    /** What a glyph's getPath(..., font) is drawn with unless told otherwise (a variable font's `variation`). */
    defaultRenderOptions: RenderOptions;
    stringToGlyphs(s: string, options?: RenderOptions): Glyph[];
    getKerningValue(left: Glyph | number, right: Glyph | number): number;
    getAdvanceWidth(text: string, fontSize?: number, options?: RenderOptions): number;
    getPath(text: string, x: number, y: number, fontSize: number, options?: RenderOptions): Path;
    getPaths(text: string, x: number, y: number, fontSize: number, options?: RenderOptions): Path[];
    forEachGlyph(text: string, x: number, y: number, fontSize: number, options: RenderOptions | undefined, callback: (glyph: Glyph, x: number, y: number, fontSize: number, options?: RenderOptions) => void): number;
    draw(ctx: CanvasRenderingContext2D, text: string, x?: number, y?: number, fontSize?: number, options?: RenderOptions): void;
  }

  /** Parses a font file (TTF, OTF, WOFF). */
  export function parse(buffer: ArrayBuffer | Uint8Array, opt?: { lowMemory?: boolean }): Font;
}
