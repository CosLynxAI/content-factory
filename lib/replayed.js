/**
 * A video's Most Replayed and what is said there, for the research verb (lib/tools/verbs.js research): YouTube's heatmap
 * (webMaterial.videoInfo: about 100 buckets, each {start_time, end_time, value}, the value relative to that video's own
 * top bucket, so never compared across videos) and its captions. A peak is idea evidence, the question viewers replayed,
 * never material. No model call.
 */
// The first and last 5% skew (an intro skipped to, an end card replayed): never a peak.
const EDGE = 0.05;
// A neighbour this close to a peak's value is the same moment; a peak stands this far over the video's usual (median) level.
const SAME = 0.9;
const OVER = 1.25;
const r1 = (n) => Math.round(n * 10) / 10;
const clip = (s, n) => { const t = String(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The top `n` replayed moments of `heatmap` over a video `seconds` long, the hottest first: [{ from, to, heat }]; [] for none (a video with too few views has no heatmap). */
function peaksOf(heatmap, seconds, n = 3) {
  const b = (Array.isArray(heatmap) ? heatmap : []).filter((x) => [x?.start_time, x?.end_time, x?.value].every(Number.isFinite)).sort((x, y) => x.start_time - y.start_time);
  if (!b.length) return [];
  const len = seconds > 0 ? seconds : b.at(-1).end_time;
  const inside = (j) => b[j] && b[j].start_time >= len * EDGE && b[j].end_time <= len * (1 - EDGE);
  const all = b.map((_, i) => i).filter(inside), v = all.map((i) => b[i].value).sort((x, y) => x - y), usual = v[v.length >> 1] ?? 0;
  const used = new Set(), out = [];
  for (const i of all.filter((j) => b[j].value > usual * OVER).sort((x, y) => b[y].value - b[x].value)) {
    if (out.length >= n) break;
    if (used.has(i)) continue;
    let lo = i, hi = i;
    const same = (j) => inside(j) && !used.has(j) && b[j].value >= b[i].value * SAME;
    while (same(lo - 1)) lo -= 1;
    while (same(hi + 1)) hi += 1;
    // (the buckets either side are its shoulders: the next peak is another moment)
    for (let j = lo - 1; j <= hi + 1; j++) used.add(j);
    out.push({ from: r1(b[lo].start_time), to: r1(b[hi].end_time), heat: Math.round(b[i].value * 100) / 100 });
  }
  return out;
}

const secondsOf = (t) => { const p = t.split(":").map(Number); return p.reduce((a, x) => a * 60 + x, 0); };
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " };
/**
 * A WebVTT file's lines as said, in order, once each: [{ at, to, text }] (to: the end of the cue it first shows in). An
 * automatic caption repeats its last line in the next cue as it rolls, with word-timing tags: tags stripped, a line said
 * again just before is left out.
 */
function cuesOf(vtt) {
  const out = [], recent = [], T = "((?:\\d+:)?\\d{1,2}:\\d{2}(?:\\.\\d+)?)";
  for (const block of String(vtt || "").replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n"), k = lines.findIndex((l) => l.includes("-->"));
    const m = k < 0 ? null : new RegExp(`^${T}\\s+-->\\s+${T}`).exec(lines[k].trim());
    if (!m) continue;
    for (const raw of lines.slice(k + 1)) {
      const text = raw.replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ENTITY[e]).replace(/\s+/g, " ").trim();
      if (!text || recent.includes(text)) continue;
      out.push({ at: r1(secondsOf(m[1])), to: r1(secondsOf(m[2])), text });
      recent.push(text);
      if (recent.length > 3) recent.shift();
    }
  }
  return out;
}

/** What the `cues` on screen during `from` to `to` seconds say, one line, at most `n` characters ("" for nothing: never a guess). */
const saidIn = (cues, from, to, n = 300) => clip(cues.filter((c) => c.at < to && c.to > from).map((c) => c.text).join(" "), n);

/** m:ss (h:mm:ss past an hour). */
const stamp = (s) => { const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(t % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };

// A video this short gets its timed lines too: a reel's or a short's beats to map (hook, re-hook, proof, payoff).
const SHORT_S = 180;

/**
 * A video page as the research verb writes it (markdown): its title, channel, views and length, its Most Replayed peaks
 * with the words said at each, and a short video's lines with their seconds; null when yt-dlp cannot read it.
 */
async function videoPage(url) {
  const web = require("./webMaterial");
  const info = await web.videoInfo(url);
  if (!info.title) return null;
  const cues = cuesOf(await web.videoCaptions(url, info.language.split(/[-_]/)[0]).catch(() => ""));
  const peaks = peaksOf(info.heatmap, info.seconds);
  const said = (p) => saidIn(cues, p.from, p.to);
  return `${[
    `# ${info.title}`, "",
    `${url} (${[info.channel, info.views && `${info.views.toLocaleString("en")} views`, info.seconds && stamp(info.seconds)].filter(Boolean).join(", ")})`, "",
    "## Most Replayed: idea evidence (the moment viewers replayed), never material and never its words",
    peaks.length ? peaks.map((p) => `- ${stamp(p.from)}-${stamp(p.to)}, heat ${p.heat} of its own top${said(p) ? `: "${said(p)}"` : cues.length ? " (nothing said there)" : " (no captions)"}`).join("\n")
      : info.heatmap ? "No clear peak: its replays are flat, or high only at its start and end." : "None: the site shows no heatmap for this video (too few views).",
    ...(info.seconds && info.seconds <= SHORT_S && cues.length ? ["", "## Its lines, timed: map its beats", ...cues.map((c) => `[${stamp(c.at)}] ${c.text}`)] : []),
  ].join("\n")}\n`;
}

module.exports = { peaksOf, cuesOf, saidIn, stamp, videoPage, EDGE };
