// A Lottie animation in the film: a brand's own animation (its app's loader, a logo sting, a Figma Motion export) as
// media any kit draws: a MediaPlane in a 3D space (uiSpace), drawMedia on a frame, a plane of a stack. lottie-web's light canvas
// player (MIT, vendored in vendor/lottie, no expressions: nothing in it runs a clock or a random) draws the animation's frame
// for the film's time onto a canvas, so the same time always gives the same picture, the way the film's other kits are.
//
//   const spin = await LottieLayer.load(r, 'media/mark.json');   // in init(); the file in public/media
//   const m = spin.at(t - this.ctx.start);                         // Media for the animation `t` seconds in (held on its last frame, or `loop`)
//   drawMedia(r, out, m, { rect: [90, 400, 900, 600] });
import './vendor/lottie/lottie_light_canvas.min.js';
import type * as THREE from 'three';
import { Layer2D } from './gl';
import { targetMedia, type Media } from './media';

interface Player { goToAndStop(value: number, isFrame?: boolean): void; destroy(): void; isLoaded: boolean; addEventListener(name: string, fn: () => void): void }
interface Data { w: number; h: number; fr: number; ip: number; op: number }
const lib = () => (globalThis as unknown as { lottie: { loadAnimation(o: object): Player } }).lottie;

export class LottieLayer {
  private constructor(private r: THREE.WebGLRenderer, private anim: Player, private data: Data, private layer: Layer2D, private cv: HTMLCanvasElement, private box: HTMLElement) {}

  /** The animation in `url` (its JSON), drawn at its own size (`width` px across scales it: the layer is as sharp as it is wide). */
  static async load(r: THREE.WebGLRenderer, url: string, o: { width?: number } = {}): Promise<LottieLayer> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`LottieLayer: ${url} answered ${res.status}`);
    const data = (await res.json()) as Data;
    if (!(data.w > 0 && data.h > 0 && data.fr > 0 && data.op > data.ip)) throw new Error(`LottieLayer: ${url} is not a Lottie (w, h, fr, ip and op)`);
    const k = o.width ? o.width / data.w : 1, w = Math.round(data.w * k), h = Math.round(data.h * k);
    // (the player makes its own canvas in a container it is given; its frame is copied into a layer the kits can draw)
    // (on the page, out of sight: a detached element has no size, and the player sizes its canvas by its container; dpr 1, so the picture is the same on every machine)
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;left:-99999px;top:0;width:${w}px;height:${h}px`;
    document.body.appendChild(box);
    const anim = lib().loadAnimation({ container: box, renderer: 'canvas', loop: false, autoplay: false, animationData: data, rendererSettings: { clearCanvas: true, preserveAspectRatio: 'xMidYMid meet', progressiveLoad: false, dpr: 1 } });
    if (!anim.isLoaded) await new Promise<void>((ok) => anim.addEventListener('DOMLoaded', ok));
    const cv = box.querySelector('canvas') as HTMLCanvasElement;
    if (!cv) throw new Error(`LottieLayer: the player drew no canvas for ${url}`);
    return new LottieLayer(r, anim, data, new Layer2D(w, h, 1), cv, box);
  }

  get seconds() { return (this.data.op - this.data.ip) / this.data.fr; }
  get w() { return this.layer.w; }
  get h() { return this.layer.h; }

  /** The animation `t` seconds from its start as Media (held on its last frame; `loop` repeats it): the frame is a pure function of `t`. */
  at(t: number, o: boolean | { loop?: boolean } = false): Media {
    const loop = typeof o === 'boolean' ? o : !!o.loop, n = this.data.op - this.data.ip;
    const f = loop ? (((t * this.data.fr) % n) + n) % n : Math.min(Math.max(0, t * this.data.fr), n - 1);
    this.anim.goToAndStop(this.data.ip + f, true);
    this.layer.clear();
    this.layer.ctx.drawImage(this.cv, 0, 0, this.layer.w, this.layer.h);
    this.layer.upload();
    return targetMedia(this.r, this.layer.texture, { name: 'lottie' });
  }

  dispose() { this.anim.destroy(); this.box.remove(); this.layer.texture.dispose(); }
}
