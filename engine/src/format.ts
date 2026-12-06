// The film's frame. Scenes lay out in these logical px at every output scale (?scale=2 doubles the
// physical size); FPS is the export rate, and frameIdx() / the engine's frame step follow it.
// The factory writes the channel's frame (config.js channel.frame, lib/frame.js) over W, H, SAFE and CAPTIONS
// in each workspace; as shipped they are an Instagram Reel's: 9:16, 1080x1920 at 30 fps. A scene lays out from W
// and H (and K for margins and layout, PT for type), never from 1080 and 1920.
export const W = 1080;
export const H = 1920;
export const FPS = 30;
/** The channel's language (config.js channel.language, a BCP 47 tag), written by the factory: figures are set in its separators and units. */
export const LANG = 'en';
/** The short side over 1080: margins and layout drawn for a 1080 px wide reel scale by it. */
export const K = Math.min(W, H) / 1080;
/** The width over 1080: a type size drawn in px for a 1080 px wide reel, scaled to this frame (1 on 9:16, 1.78 on 16:9): a label drawn at 40 px reads at 14.4 pt on every frame. K stays the layout's scale. */
export const TK = W / 1080;
/** n phone points in this frame's px: type is sized in these on every frame (a feed fits the frame's width to the phone, about 390 pt). */
export const PT = (n: number) => (n * W) / 390;
/** The scale that fits a picture drawn for the 1080x1920 frame inside this one (1 on 9:16, 3:4 and 4:5; 0.5625 on 16:9). */
export const FIT = Math.min(W / 1080, H / 1920);
/** True on Instagram's own reel frame (9:16), whose app covers the bands outside SAFE. */
export const REEL = W === 1080 && H === 1920;
/**
 * Where words read (on 9:16, the box every platform the reel is made for leaves clear, lib/platforms.js: Instagram's
 * header covers the top 250 px, its caption the area below 1340, its buttons the right 150; another frame keeps a
 * plain margin all round).
 */
export const SAFE = { left: 90, right: 930, top: 250, bottom: 1340 };
/** The one band where the film's captions sit, word by word (lib/frame.js, hfkit.js HF.BAND): the picture runs under it, the film's own words stay above it and inside SAFE. */
export const CAPTIONS = { top: 1366, bottom: 1496 };
/** The foot of where words read: inside SAFE and above the caption band (SAFE.bottom on 9:16, the band's top on every other frame). A scene's words, and a hero's room, end above it. */
export const READ_FOOT = Math.min(SAFE.bottom, CAPTIONS.top);
