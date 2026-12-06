// EXAMPLE (a starting point, not a look): THE PHONE IN HAND, RUNNING THE APP (graphics/objects.ts heldPhone, graphics/screens.ts).
// A hand holds a phone at the frame's middle; its lock screen (lockScreen: the clock, the torch and camera, the home bar) takes a
// notification on its word, the thumb reaches the screen, and on the next word the app opens out of the banner it was tapped in
// (openApp, 0.4 s): its status bar and navigation bar with the large title (appScreen), and in its body a tape of prices
// looping without a seam, the hero symbol lit on its word (tickerTape). The screen is rebuilt from a capture of that app in
// the points a phone uses, never an interface of the kit's own and never passed off as a capture: a real capture goes on the glass (Phone, HF.world).
// also: `useIcons({ weight, radius, set })` once in init() sets the film's icons to its UI type's stem and corner radius (Lucide or
//   Phosphor, the stroke matched to the type beside them), for every icon the screens draw.
// params: { time?: string (the lock screen's clock, default '9:41'), date?: string, note: { title, body, word } (the banner;
//   `word` is when it drops), openWord?: string (the thumb taps the banner and the app opens), app: { title: string, large?:
//   string (the large title), items: { sym: string, price: number, change: number }[] (3-8, the tape), hero?: string
//   (the symbol lit), heroWord?: string, theme?: 'light' | 'dark' (the app's, default 'dark') }, skin?: string }
// Its only words are the app's own. The phone stands in the hero's room, from the safe top down to the frame's foot; the
// factory's captions cross its foot.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D, W, H } from '../engine/gl';
import { clamp, EASE } from '../engine/util';
import { Ground, heldPhone, lockScreen, notification, appScreen, openApp, tickerTape, type Skin, type UiTheme } from '../engine/graphics';

type Rect = [number, number, number, number];

export default class ExampleDevice extends Scene {
  private ground = new Ground({ kind: 'plain', polarity: 'ink' });
  private layer = new Layer2D();

  /** The tape's rows, checked before any frame: a missing list draws an empty tape, a non-number price throws mid-render. */
  override init() {
    const items = this.ctx.params.app?.items;
    if (!Array.isArray(items) || items.length < 3 || items.length > 8) throw new Error(`example-device: app.items needs 3-8 rows ({ sym, price, change }), got ${Array.isArray(items) ? items.length : 'none'}`);
    items.forEach((it: { sym?: unknown; price?: unknown; change?: unknown }, i: number) => {
      if (typeof it?.sym !== 'string' || !it.sym.trim()) throw new Error(`example-device: app.items[${i}].sym must be a non-empty string`);
      for (const k of ['price', 'change'] as const) if (typeof it[k] !== 'number' || !Number.isFinite(it[k])) throw new Error(`example-device: app.items[${i}].${k} must be a finite number, got ${JSON.stringify(it[k])?.slice(0, 40)}`);
    });
    const hero = this.ctx.params.app?.hero;
    if (hero !== undefined && !items.some((it: { sym: string }) => it.sym === hero)) console.warn(`example-device: app.hero '${String(hero).slice(0, 20)}' is not a symbol of app.items: nothing is lit`);
  }

  override dispose() { this.ground.dispose(); this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    const r = this.ctx.renderer, P = this.ctx.params, s = this.ctx.start;
    this.ground.render(r, out, { t: f.t, light: [W / 2, H * 0.3, 1300] });
    if (this.layer.stale(this.layer.at(f))) {
      const t = this.layer.at(f), c = this.layer.ctx, theme: UiTheme = P.app?.theme === 'light' ? 'light' : 'dark';
      const noteAt = this.said(P.note?.word) ?? s + 0.6, open = this.said(P.openWord) ?? noteAt + 1.8;
      const size = Math.min(H * 0.56, W * 1.45);
      // the thumb comes onto the screen for the tap: up just before the app opens, down after
      const thumb = EASE.move(clamp((t - open + 0.5) / 0.4)) * (1 - EASE.move(clamp((t - open - 0.4) / 0.4)));
      let banner: Rect = [0, 0, 0, 0];
      this.layer.clear();
      heldPhone(c, W / 2, H * 0.4, size, {
        on: 'ink', lit: 1, thumb, skin: P.skin as Skin | undefined,
        content: (g, rect) => {
          const col = lockScreen(g, rect, { time: P.time ?? '9:41', date: P.date });
          const n = notification(g, col, { title: String(P.note?.title ?? ''), body: String(P.note?.body ?? ''), at: noteAt }, t);
          if (n) banner = n.box;
          // the app grows out of the banner's own rect
          openApp(g, rect, t, open, banner[2] ? banner : [rect[0] + rect[2] * 0.05, rect[1] + rect[3] * 0.3, rect[2] * 0.9, rect[3] * 0.1], (g2, full) => {
            const body = appScreen(g2, full, { title: P.app?.title, large: P.app?.large, theme });
            const hero = P.app?.hero;
            tickerTape(g2, [body[0], body[1] + 20, body[2], 96], P.app.items, t, { theme, hero, heroAt: this.said(P.app?.heroWord) });
          }, { theme });
        },
      });
      this.layer.upload();
    }
    this.ctx.comp.draw(r, this.layer.texture, out);
    return { bloom: 0.05, bloomThreshold: 1.8 };
  }
}
