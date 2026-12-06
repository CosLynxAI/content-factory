const PLATFORMS = Object.freeze({
  instagram: {
    name: "Instagram",
    // Header over the top 250, caption and handle under 1340, buttons right of 930: as measured on the app, the zone
    // the factory has always kept (lib/frame.js before this table).
    safe: { left: 90, right: 930, top: 250, bottom: 1340 },
    // Reels ads keep 14% at the top, 35% at the foot (the CTA button and the sponsored label) and 6% each side clear
    // (Meta's Reels ad guidance as adnova.ai and coinis.com read it): y 269..1248, x 65..1015.
    zones: { ads: { left: 65, right: 1015, top: 269, bottom: 1248 } },
    // 2,200 characters (help.instagram.com, "caption"); 5 hashtags a post (Instagram's limit since December 2025).
    caption: 2200, hashtags: 5,
    // A link in a caption is not clickable: the link is in the bio, or an offer keyword sends it. A reel takes 3 minutes
    // from the camera roll (Instagram, January 2025).
    link: "bio", seconds: 180, frames: ["9:16", "4:5"],
    // The profile grid shows a 3:4 centre crop of a reel's cover (y 240..1680 of 1920; hopperhq.com, planoly.com), and the
    // main feed shows a reel in a 4:5 window (y 285..1635; frameo.ai, invideo.io, growthscribe.com).
    grid: { top: 240, bottom: 1680 }, feed: { top: 285, bottom: 1635 },
    // The first line before "more" is cut by a phone at about 60 characters.
    lead: 60,
  },
  tiktok: {
    name: "TikTok",
    // 160 top, 480 bottom, 120 each side: TikTok Ads Manager's 9:16 safe-zone template (as sovran.ai and poster.ly
    // read it); the button rail sits right of x 940 (upload-post.com's checker).
    safe: { left: 120, right: 940, top: 160, bottom: 1440 },
    // The ad template: 240 top, 660 foot, 120 each side, the rail at 940 (coinis.com).
    zones: { ads: { left: 120, right: 940, top: 240, bottom: 1260 } },
    // 2,200 characters: the Content Posting API's caption (developers.tiktok.com; the app itself takes 4,000). TikTok
    // sets no hashtag count: 5, the writer's own most, as on Instagram.
    caption: 2200, hashtags: 5,
    // No clickable link in a post: the bio's. Video from the camera takes 10 minutes (60 uploaded; sociality.io, 2026).
    link: "bio", seconds: 600, frames: ["9:16"],
    lead: 80,
  },
  youtube: {
    name: "YouTube",
    // 288 top, 672 bottom, 48 left, 192 right: Google's vertical-video safe zone for YouTube, which Shorts use
    // (services.google.com/fh/files/misc/universalsafezones-youtube.pdf, as revid.ai and socialync.io read it).
    safe: { left: 48, right: 888, top: 288, bottom: 1248 },
    zones: {},
    // Title 100 characters, description 5,000 (support.google.com/youtube/answer/57404); past 60 hashtags YouTube
    // ignores them all and shows 3 by the title (answer/6390658): 5, the writer's own most.
    caption: 5000, hashtags: 5, title: 100,
    // The description's first line carries the link. A Short takes 3 minutes (October 2024, square or taller); a wide
    // video 15 minutes without a verified account (support.google.com/youtube/answer/71673). A custom thumbnail is
    // 1280x720 (support.google.com/youtube/answer/72431). A video of 25 s or more may carry an end screen in its last
    // 5-20 s (support.google.com/youtube/answer/6388789).
    link: "description", seconds: { "9:16": 180, other: 900 }, frames: ["16:9", "9:16"],
    // (YouTube lets the creator place the end screen's elements anywhere: the room kept clear is the factory's, the outer fifth of the width each side, for the last 5 s)
    endScreen: { minSeconds: 25, lastSeconds: [5, 20], frame: "16:9", clear: 0.2 },
    lead: 100,
  },
  x: {
    name: "X",
    // Bottom 400 and right 140 under the immersive viewer's post text and buttons (socialk.it's X video sizes); it names no top or left band, so they keep the 6% margin the factory gives a plain frame.
    safe: { left: 65, right: 940, top: 65, bottom: 1520 },
    zones: {},
    // 280 characters without Premium (X's "counting characters" guide); no more than 2 hashtags a post (X's own
    // advice, help.x.com "how to use hashtags").
    caption: 280, hashtags: 2,
    // The link goes in the first reply (a link in the post costs its reach). 140 s on a standard account, 2 hours on
    // Premium (superx.so, circleboom.com). The composer takes no thumbnail: the poster is the video's first frame.
    link: "reply", seconds: 140, frames: ["16:9", "9:16"],
    lead: 280,
  },
  linkedin: {
    name: "LinkedIn",
    // 108 top, 320 bottom, 60 left, 120 right: LinkedIn's 2025 mobile layout (aicarousels.com's LinkedIn safe-zone
    // checker); LinkedIn publishes no template of its own.
    safe: { left: 60, right: 960, top: 108, bottom: 1600 },
    zones: {},
    // 3,000 characters a post (LinkedIn Help, "post character limit"); it sets no hashtag count: 5, as on Instagram.
    caption: 3000, hashtags: 5,
    // The link goes in the first comment (a link in the post lowers its reach). 10 minutes from a phone, 15 from a desktop
    // (tella.com, sendspark.com). A custom thumbnail is allowed on a video post.
    link: "comment", seconds: 600, frames: ["16:9", "4:5", "9:16"],
    // The text before "see more" is about 140 characters on a phone.
    lead: 140,
  },
});

/** The channel's platforms (config.js channel.platforms), known ones only, in the table's order; Instagram when none. */
function chosen(list = require("../config").channel.platforms) {
  const picked = Object.keys(PLATFORMS).filter((k) => (Array.isArray(list) ? list : []).includes(k));
  return picked.length ? picked : ["instagram"];
}

/** "Instagram", "Instagram and X", "Instagram, TikTok and X": the platforms by name, for the prompts. */
function named(list = chosen()) {
  const n = chosen(list).map((k) => PLATFORMS[k].name);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : n[0];
}

/** The safe zone every one of `list` leaves clear (the strictest: the narrowest box inside them all). */
function zoneOf(list = chosen()) {
  const z = chosen(list).map((k) => PLATFORMS[k].safe);
  return { left: Math.max(...z.map((s) => s.left)), right: Math.min(...z.map((s) => s.right)), top: Math.max(...z.map((s) => s.top)), bottom: Math.min(...z.map((s) => s.bottom)) };
}

/** The zone a film placed as a paid ad leaves clear on every one of `list` that has one (the narrowest box inside them all), else null. */
function adZoneOf(list = chosen()) {
  const z = chosen(list).map((k) => PLATFORMS[k].zones.ads).filter(Boolean);
  return z.length ? { left: Math.max(...z.map((s) => s.left)), right: Math.min(...z.map((s) => s.right)), top: Math.max(...z.map((s) => s.top)), bottom: Math.min(...z.map((s) => s.bottom)) } : null;
}

/** The longest film `platform` takes at `frame` ("9:16"...), in seconds. */
function secondsOf(platform, frame = "9:16") {
  const s = PLATFORMS[platform].seconds;
  return typeof s === "number" ? s : s[frame] ?? s.other;
}

/**
 * The end-screen room a film of `seconds` at `frame` leaves on `platform`, or null when the platform has none for it:
 * { from, clear }: from second `from` (the shortest end screen's start) the type stays inside the middle of the frame, `clear` (a share of
 * its width) free on each side.
 */
function endScreenOf(platform, frame, seconds) {
  const e = PLATFORMS[platform]?.endScreen;
  return e && frame === e.frame && seconds >= e.minSeconds ? { from: Math.max(0, +(seconds - e.lastSeconds[0]).toFixed(2)), clear: e.clear } : null;
}

module.exports = { PLATFORMS, chosen, named, zoneOf, adZoneOf, secondsOf, endScreenOf };
