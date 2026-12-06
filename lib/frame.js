/**
 * The reel's frame (its job's, else config.js channel.frame: jobFrame) as its size and the zones words read in. Every size, prompt and safe area
 * reads it here; the film engine gets the same numbers written into its workspace's src/format.ts (filmEngine.js).
 *  - The long side is 1920 px: 9:16 1080x1920, 3:4 1440x1920, 4:5 1536x1920, 16:9 1920x1080.
 *  - Type scales with the frame's width (`k`, 1 at 1080 wide), because a feed fits the frame's width to the phone (about
 *    390 pt): a 60 px caption is 21.7 pt on 9:16 and, with `k` taken from the short side, was 12.2 pt on 16:9. `pt(n)` is n phone
 *    points in this frame's px (n x w / 390): the one unit type is measured in on every frame. (The film engine's own K stays the
 *    short side over 1080, the kits' scale for margins and layout; its type is sized by PT, src/format.ts.)
 *  - 9:16 is the full-screen reel: its safe area is the one every platform the reel is made for leaves clear
 *    (lib/platforms.js, channel.platforms: on Instagram alone x 90..930, y 250..1340: its own caption, handle and
 *    buttons cover what is under 1340). Every other frame gets a plain margin of 6% of the short side all round. A film placed
 *    as an ad (lib/campaign.js ad) also keeps clear of what an ad's button and label cover (the platform's `zones.ads`).
 *  - The caption band is the one place the film's captions sit, word by word (the look starter, lib/util/hf-kit: HF.BAND): two
 *    rows at the caption size (`caption`, 58 px on 9:16), low under the picture's hero (y 1366..1496 on 9:16, under the safe
 *    area's foot). The picture is not bound by it: the hero and its world run to every edge, the hero's focal part inside the
 *    safe area; the film's own words stay inside the safe area and above the band (Math.min(safe.bottom, captions.top)).
 *  - `uiTop` is where the platform's own UI begins on a reel (the safe area's foot, the band's): what is under it is
 *    covered in use. Null on every other frame: no platform's UI covers it.
 */
const fs = require("fs");
const path = require("path");
const { chosen, zoneOf, adZoneOf, named } = require("./platforms");

const FRAMES = Object.freeze({ "9:16": [1080, 1920], "3:4": [1440, 1920], "4:5": [1536, 1920], "16:9": [1920, 1080] });

/**
 * The test suite's render scale: FACTORY_TEST_RENDER=<n> (the stubbed reels' tests set it) divides every frame by n, its
 * zones and type with it, so a reel renders tiny through every step, join and check (6: 9:16 is 180x320). Unset, as on
 * every real run: 1, the frames above as they are.
 */
const testScale = () => Math.max(1, Number(process.env.FACTORY_TEST_RENDER) || 1);

/** An element's box, "<W>x<H>" px, each side even and 64-3840 (the encoders' 4:2:0 halves it). */
const BOX = /^([1-9]\d{1,3})x([1-9]\d{1,3})$/;
/** A box's [w, h], or null for none. */
const boxOf = (frame) => { const m = BOX.exec(String(frame)); const s = m && [Number(m[1]), Number(m[2])]; return s && s.every((n) => n >= 64 && n <= 3840 && n % 2 === 0) ? s : null; };

const jobFrames = new Map();
/**
 * The frame of the job whose workspace this process works in (`ws`, FACTORY_WORKSPACE: <job>/agent-pdoom, or the job folder):
 * its brief.json `frame`, which job new always writes, so a 16:9 job on a 9:16 channel is mixed, captioned and checked
 * 16:9; else (no job, or an older one with none) the channel's, config.js channel.frame.
 */
function jobFrame(ws = process.env.FACTORY_WORKSPACE) {
  if (ws) {
    const job = path.basename(path.resolve(ws)) === "agent-pdoom" ? path.dirname(path.resolve(ws)) : path.resolve(ws);
    if (!jobFrames.has(job)) { try { const f = JSON.parse(fs.readFileSync(path.join(job, "brief.json"), "utf8")).frame; if (FRAMES[f]) jobFrames.set(job, f); } catch { /* no job */ } }
    if (jobFrames.has(job)) return jobFrames.get(job);
  }
  return require("../config").channel.frame;
}

/**
 * The frame `frame` (the job's when left out: jobFrame) for `platforms` (the channel's) as { frame, w, h, aspect, k, pt, vertical,
 * reel, safe, caption, captions, uiTop, apps }, `caption` the band's caption size, padding and lift off
 * the band's foot (px), `apps` the platforms by name; throws on another frame. A box "<W>x<H>" (BOX) is a frame too: a kit clip
 * drawn as an element of that size (node run.js kit --frame), its safe area the plain margin.
 */
function frameOf(frame = jobFrame(), platforms = chosen()) {
  const size = FRAMES[frame] || boxOf(frame);
  if (!size) throw new Error(`channel.frame "${frame}" is not one of ${Object.keys(FRAMES).join(", ")}`);
  const s = testScale(), z = (box) => (s === 1 || !box ? box : Object.fromEntries(Object.entries(box).map(([key, v]) => [key, Math.round(v / s)])));
  const [w, h] = size.map((n) => (s === 1 ? n : 2 * Math.round(n / s / 2))), k = w / 1080;
  const reel = frame === "9:16";
  const pt = (n) => (n * w) / 390;
  const m = Math.round(0.06 * Math.min(w, h));
  // (a film that is an ad, lib/campaign.js ad, also leaves clear what the ad's button and sponsored label cover)
  const ads = reel && require("./campaign").ad() ? z(adZoneOf(platforms)) : null;
  const own = reel ? z(zoneOf(platforms)) : { left: m, right: w - m, top: m, bottom: h - m };
  const safe = ads ? { left: Math.max(own.left, ads.left), right: Math.min(own.right, ads.right), top: Math.max(own.top, ads.top), bottom: Math.min(own.bottom, ads.bottom) } : own;
  // (the band, take 6's: rows of the caption size at line height 1.12. A tall frame's is two rows low under the picture's hero, its
  // foot at 78% of the frame (y 1366..1496 on 9:16); a wide one's is one row at 16 pt (79 px on 16:9) a tenth of the frame up from
  // the bottom, clear of a player's controls)
  const wide = w > h;
  const caption = { size: Math.round(wide ? pt(16) : 58 * k), pad: Math.round(12 * k), lift: Math.round(20 * k) };
  const band = Math.round((wide ? 1 : 2) * 1.12 * caption.size);
  const foot = Math.round((wide ? 0.9 : 1496 / 1920) * h);
  const captions = { top: foot - band, bottom: foot };
  return { frame, w, h, aspect: w / h, k, pt, vertical: h > w, reel, safe, caption, captions, uiTop: reel ? safe.bottom : null, apps: named(platforms) };
}

/**
 * A picture or clip of `w`x`h` px against frame `frame` (the job's when left out) at its real size, never the test scale: how far
 * it is enlarged to fill the frame edge to edge (from the crop of it in the frame's shape) and shown whole. One plain line, or ""
 * with no size. A part of a picture (watch --box) gives its own line: the enlargement of a phone in a press photo is its box's.
 */
function fillLine(w, h, frame = jobFrame()) {
  const size = FRAMES[frame];
  if (!size || !(w > 0 && h > 0)) return "";
  const [W, H] = size, cover = Math.max(W / w, H / h), whole = Math.min(W / w, H / h);
  const x = (k) => `${Number(k.toFixed(2))}x`;
  return `${w}x${h}: fills ${frame} (${W}x${H}) at ${x(cover)}, from a ${Math.round(W / cover)}x${Math.round(H / cover)} crop of it; shown whole at ${x(whole)}`;
}

module.exports = { FRAMES, boxOf, frameOf, jobFrame, fillLine };
