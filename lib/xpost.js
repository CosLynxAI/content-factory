/**
 * The source X post: captured as X's public embed shows it, and the photos and videos attached to it,
 * from X's public syndication endpoint (no login, no key); a post the scout names, its words and date from there.
 */
const fs = require("fs");
const { CAPTURE_DEADLINE_MS, withDeadline, openTab, navigate, boxesFile, measureBoxes } = require("./captureBrowser");
const { MAX_VIDEO_BYTES } = require("./mediaDownload");

/**
 * The source X post, rendered by X's public embed page (no login needed) and cut out along the
 * card, corners transparent, so a film can lay the real post over anything. `page` (the post's own address
 * on x.com) shoots it there instead, cut out along its first `article`: a login wall shows none, and throws.
 */
async function capturePost(cdp, post, file, { page = "", tz } = {}) {
  const shot = { width: 550, height: 900, dpr: 3, mobile: false };
  const run = async () => {
    const tab = await openTab(cdp, shot, true, { tz });
    try {
      await navigate(cdp, tab, page || `https://platform.twitter.com/embed/Tweet.html?id=${post.id}&theme=dark&dnt=true`, shot);
      // The card is drawn after the embed fetches the post: on a slow line that is seconds after
      // the load event. Wait for it (and its avatar) before measuring.
      const { result } = await tab.s("Runtime.evaluate", {
        returnByValue: true,
        awaitPromise: true,
        expression: `(async () => { const box = () => { const el = document.querySelector('article'); if (!el) return null; const r = el.getBoundingClientRect(); return r.width >= 200 && r.height >= 80 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; }; const end = Date.now() + 12000; while (!box() && Date.now() < end) await new Promise((ok) => setTimeout(ok, 250)); const imgs = [...document.querySelectorAll('article img')]; while (imgs.some((i) => !i.complete) && Date.now() < end) await new Promise((ok) => setTimeout(ok, 250)); return box(); })()`,
      }, 20000);
      const box = result && result.value;
      if (!box || box.width < 200 || box.height < 80) throw new Error("the post did not render (deleted or protected?)");
      await tab.s("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
      // (its parts, from the card's corner: captureBrowser.measureBoxes)
      const boxes = await measureBoxes(tab, [box.x, box.y, box.width, box.height], shot.dpr);
      const { data } = await tab.s("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...box, scale: 1 } }, 45000);
      fs.writeFileSync(file, Buffer.from(data, "base64"));
      fs.writeFileSync(boxesFile(file), JSON.stringify(boxes));
      return { width: Math.round(box.width * shot.dpr), height: Math.round(box.height * shot.dpr) };
    } finally {
      await tab.close();
    }
  };
  return withDeadline(run(), CAPTURE_DEADLINE_MS, `capture of post ${post.id}`);
}

const POST_VIDEO_HOSTS = /(^|\.)video\.twimg\.com$/i;
/** The token X's public embed sends with a post id (the same one react-tweet uses). */
const syndicationToken = (id) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");

/** The best MP4 of a post video: the sharpest one that stays under the size cap. */
function bestPostVariant(info, maxBytes = MAX_VIDEO_BYTES) {
  const seconds = (Number(info?.duration_millis) || 0) / 1000;
  const mp4 = (info?.variants || []).filter((v) => v && v.content_type === "video/mp4" && v.url);
  const fits = (v) => !seconds || !v.bitrate || (v.bitrate * seconds) / 8 < maxBytes * 0.9;
  return mp4.filter(fits).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] || null;
}

/** The photos and videos attached to the post, from X's public syndication endpoint (no login, no key). */
async function postMedia(post) {
  const res = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${post.id}&token=${syndicationToken(post.id)}&lang=en`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  const photos = [];
  const videos = [];
  for (const m of j.mediaDetails || []) {
    if (m.type === "photo" && m.media_url_https) photos.push(`${m.media_url_https}?name=large`);
    if ((m.type === "video" || m.type === "animated_gif") && m.video_info) {
      const v = bestPostVariant(m.video_info);
      if (v) videos.push({ url: v.url, gif: m.type === "animated_gif" });
    }
  }
  return { photos, videos };
}

/** One key per twimg image, so ?format=jpg&name=small and .jpg?name=large are the same photo. */
const twimgKey = (u) => { try { const x = new URL(u); return x.pathname.replace(/\.(jpe?g|png|webp)$/i, ""); } catch { return u; } };

module.exports = { POST_VIDEO_HOSTS, postMedia, twimgKey, capturePost };
