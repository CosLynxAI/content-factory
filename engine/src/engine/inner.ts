// One scene inside another: any scene of src/scenes (a kit example or this film's own) loaded, prepared and drawn
// by the scene that holds it, on its own clock, into a target of its own. Its picture is then a texture like any
// layer's: composited over or under the outer scene's own kits, read as Media (targetMedia: a View, a grade, a lens, an
// engraving, a relook of it), or a seam's picture.
//
//   this.map = await Inner.load(this.ctx, 'example-map', { ... });   // in init()
//   prepare(t) { return this.map.prepare(t); }
//   release() { this.map.release(); }
//   const tex = this.map.render(f);                                   // in render(): the inner scene's picture
//   drawMedia(r, out, targetMedia(r, tex), { rect: [90, 400, 900, 900], radius: 24 });
import type * as THREE from 'three';
import { makeRT, releaseHeld } from './gl';
import type { Frame, PostOverrides, Scene, SceneClass, SceneCtx } from './scene';

// (the scenes are found when one is asked for, not when this module loads: Vite's glob, its loaders lazy)
const scenes = () => import.meta.glob<{ default: SceneClass }>('../scenes/*.ts');

export class Inner {
  /** The post overrides the inner scene asked for on its last frame (the outer scene may pass some on). */
  post: PostOverrides | void = undefined;
  private rt: THREE.WebGLRenderTarget | null = null;

  private constructor(readonly scene: Scene, readonly start: number) {}

  /** True when src/scenes holds `scene` ('example-map'). */
  static has(scene: string) { return !!scenes()[`../scenes/${scene}.ts`]; }

  /**
   * `scene` is a file of src/scenes ('example-map', or this film's 'route') or a Scene class; `params` its own;
   * `start` the film time its clock starts at (default the outer scene's start).
   */
  static async load(ctx: SceneCtx, scene: string | SceneClass, params: Record<string, any> = {}, o: { start?: number } = {}): Promise<Inner> {
    let Cls: SceneClass;
    if (typeof scene === 'string') {
      const load = scenes()[`../scenes/${scene}.ts`];
      if (!load) throw new Error(`Inner: no scene src/scenes/${scene}.ts`);
      Cls = (await load()).default;
    } else Cls = scene;
    const start = Number.isFinite(o.start) ? o.start! : ctx.start;
    const s = new Cls({ ...ctx, params, start });
    await s.init();
    return new Inner(s, start);
  }

  prepare(t: number) { return this.scene.prepare(t); }

  /** Lets go of what the inner scene loaded, its layers and its target (made again if it renders again: the outer scene's release()). */
  release() {
    this.scene.release();
    releaseHeld(this.scene);
    this.rt?.dispose();
    this.rt = null;
  }

  dispose() { this.scene.dispose(); this.rt?.dispose(); this.rt = null; }

  /** The frame as the inner scene sees it: its own clock, no overlap of its own. */
  frame(f: Frame): Frame {
    const s = this.start;
    return { ...f, start: s, lt: f.t - s, p: (f.t - s) / Math.max(1e-3, f.end - s), under: null, tin: 1, tout: 0 };
  }

  /** Draws the inner scene's frame into `to` (the whole target, as any scene's render does). */
  draw(f: Frame, to: THREE.WebGLRenderTarget): PostOverrides | void {
    this.post = this.scene.render(this.frame(f), to);
    return this.post;
  }

  /** Renders the inner scene's frame into its own target and returns that texture (linear HDR, premultiplied). */
  render(f: Frame): THREE.Texture {
    this.rt ??= makeRT();
    this.draw(f, this.rt);
    return this.rt.texture;
  }
}
