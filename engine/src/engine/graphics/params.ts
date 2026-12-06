// Scene parameters arrive as JSON: a documented boolean must be an actual boolean,
// because the string "false" is truthy and would silently select the alternate treatment.
/** @internal */
export function boolParam(scene: string, path: string, value: unknown): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw new Error(`${scene}: ${path} must be a boolean, got ${JSON.stringify(value)?.slice(0, 40)}`);
  return value;
}
/** @internal */
export function isNum(value: unknown): value is number {
  if (value === null || typeof value === 'boolean' || (typeof value === 'string' && value.trim() === '')) return false;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n);
}
// A documented number must be an actual finite number: JSON null and blank strings convert to 0 through
// Number(), so a missing measurement would silently render as a real zero. A genuine zero still passes.
/** @internal */
export function numParam(scene: string, path: string, value: unknown, o: { min?: number; max?: number } = {}): number | undefined {
  if (value === undefined) return undefined;
  if (!isNum(value)) throw new Error(`${scene}: ${path} must be a number, got ${value === null ? 'null' : JSON.stringify(value)?.slice(0, 40)}`);
  const n = Number(value);
  if (o.min !== undefined && n < o.min) throw new Error(`${scene}: ${path} must be at least ${o.min}, got ${n}`);
  if (o.max !== undefined && n > o.max) throw new Error(`${scene}: ${path} must be at most ${o.max}, got ${n}`);
  return n;
}
// A documented enum: an unrecognized value falls back loudly, naming the valid options, instead of silently
// rendering a different mode.
/** @internal */
export function enumOf<T extends string>(scene: string, path: string, value: unknown, options: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T;
  console.warn(`${scene}: ${path} must be one of ${options.join(', ')}, got ${JSON.stringify(value)?.slice(0, 40)}: drawing '${fallback}' instead`);
  return fallback;
}
// A documented zero-based index into an authored list: a stale, negative or one-based number is refused naming its
// path, never clamped to the first or last item (which would mark or freeze on the wrong one). A fraction rounds.
/** @internal */
export function indexParam(scene: string, path: string, value: unknown, length: number): number | undefined {
  const n = numParam(scene, path, value);
  if (n === undefined) return undefined;
  const i = Math.round(n);
  if (i < 0 || i >= length) throw new Error(`${scene}: ${path} must be a zero-based index ${length ? `0..${length - 1}` : 'into a list that is empty'}, got ${n}`);
  return i;
}
// A label with a character cap: the cut is named out loud instead of ending mid-word unseen.
/** @internal */
export function capText(scene: string, path: string, text: string, max: number): string {
  if (text.length > max) console.warn(`${scene}: ${path} "${text.slice(0, 40)}" is cut to ${max} characters: keep it shorter`);
  return text.slice(0, max);
}
