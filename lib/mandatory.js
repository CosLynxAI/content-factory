/**
 * The creative brief's mandatories as code checks on the finished frames: each thing the brief says must be in
 * the film (the logo, the address, a price, a date, a legal line, any other text) is looked for in what the render says it
 * drew (its sidecar's typeCells: every key word and line up for 0.3 s or more, with when; media.drawn: the pictures and the
 * seconds they were drawn in). A miss is a ledger note of the brand-world class, so the self-check names it, the film segment's
 * exit holds it and the final judge is told it (filmMeasure.measureFilm exit notes).
 */
const path = require("path");

/** Letters and digits only, lower case: "$270, tax included" and "$270 Tax Included" are the same line. */
const compact = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The token run: punctuation kept as boundaries, so a partial word never satisfies an exact phrase. */
const tokens = (s) => String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const seqIn = (hay, needle) => needle.length > 0 && hay.some((_, i) => needle.every((w, j) => hay[i + j] === w));

/**
 * The notes ({ kind, change }) for the mandatories `creative` (lib/campaign.js creativeOf) that the render's `sidecar` does not
 * show. `assets`: the job's material, for the logo's file. [] with none asked or a render that logged no type (an old sidecar:
 * nothing can be said). A HyperFrames page beat draws its words into its own frames: its readable texts are read from the
 * texts.json its render wrote beside them (lib/util/hfguard.js) in the workspace `workDir`, each beat a scene of its own.
 */
function notesOf({ creative, sidecar, assets = [], workDir = "" }) {
  const list = Array.isArray(creative?.mandatories) ? creative.mandatories : [];
  const logged = Array.isArray(sidecar?.typeCells) ? sidecar.typeCells : null;
  if (!list.length || !logged) return [];
  const { assetPath } = require("./agentWorkspace");
  const drawn = sidecar.media?.drawn || {};
  // (a scene that loads its logo and composites it with its own drawImage stays `loaded`, never `drawn`:
  // either log line proves the file reached the render)
  const seen = new Set([...Object.keys(drawn), ...(Array.isArray(sidecar.media?.loaded) ? sidecar.media.loaded : [])]);
  const engineName = (a) => assetPath(a).replace(/^public\//, "");
  const stemOf = (name) => name.replace(/\.[^./]+$/, "");
  // (a HyperFrames page beat logs no type: its texts.json is read; a beat rendered before it had one leaves a missed line unverified)
  const pages = [...new Set([...seen].map((n) => /^media\/hf-([\w-]+)/.exec(n)?.[1]).filter(Boolean))], unread = [];
  const rows = [...logged, ...pages.flatMap((b) => {
    const texts = workDir ? require("./util/hf-tweens").pageTexts(workDir, b) : null;
    if (!texts) { unread.push(b); return []; }
    return texts.map((t) => ({ text: t?.text, from: t?.from, to: t?.to, scene: `hf-${b}` }));
  })];
  const stoodT = rows.map((r) => tokens(r.text));
  const unverified = [];
  const out = [];
  for (const m of list) {
    if (m.kind === "logo") {
      const logos = assets.filter((a) => a?.kind === "logo");
      if (!logos.length) out.push({ kind: "brand-world", change: `the brief says the logo must be in the film, and the material holds no logo file: fetch it (node run.js media or vault) and place it` });
      else if (!logos.some((a) => [...seen].some((u) => { const n = engineName(a), s = stemOf(n); return u === n || u === s || u.startsWith(`${s}.`); }))) out.push({ kind: "brand-world", change: `the brief says the logo must be in the film, and ${path.basename(assetPath(logos[0]))} is never drawn: place it as it is (loadImage), clear of the type, where the close holds it` });
      continue;
    }
    const want = compact(m.text);
    // (whole tokens in order, never substrings: "tax" does not match "taxi". Split rows only count when
    // they share a scene and a visible span, their tokens read in time order, so "$270" in one scene and
    // "tax included" later never passes as the readable phrase)
    const wantT = tokens(m.text);
    const together = wantT.length > 1 && (() => {
      const byScene = new Map();
      for (const r of rows) { const k = r.scene ?? ""; if (!byScene.has(k)) byScene.set(k, []); byScene.get(k).push(r); }
      return [...byScene.values()].some((rs) => {
        const from = Math.max(...rs.map((r) => Number(r.from ?? 0)));
        const to = Math.min(...rs.map((r) => (r.to === undefined ? Infinity : Number(r.to))));
        if (!(to > from)) return false;
        const stream = rs.filter((r) => Number(r.from ?? 0) < to && (r.to === undefined || Number(r.to) > from))
          .sort((a, b) => Number(a.from ?? 0) - Number(b.from ?? 0)).flatMap((r) => tokens(r.text));
        return seqIn(stream, wantT);
      });
    })();
    if (want && !stoodT.some((t) => seqIn(t, wantT)) && !together) {
      if (unread.length) { unverified.push(m.text); continue; }
      out.push({ kind: "brand-world", change: `${m.compliance ? "the channel's compliance says this line" : `the brief says ${m.kind === "text" ? "this" : `the ${m.kind === "legal" ? "legal line" : m.kind}`}`} must be in the film, legibly, as written: "${m.text}"; no frame of the render shows it. Set it in your own type exactly as written and hold it long enough to read (3 s or more)` });
    }
  }
  if (unverified.length) out.push({ kind: "brand-world", change: `the brief's must-show line${unverified.length > 1 ? "s" : ""} ${unverified.map((t) => `"${t}"`).join("; ")} ${unverified.length > 1 ? "are" : "is"} not in the render's logged type, and its page beats (${unread.join(", ")}) draw their words into their own frames unread (no texts.json): find each on their stills (out/hf/<beat>/) as written, legible, held 3 s or more` });
  return out;
}

/** A script's words, lower case, between spaces: a `when` word is matched whole ("invest" never inside "investing"). */
const spoken = (t) => ` ${String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/**
 * The channel's required compliance lines due in this film (config.js channel.compliance.lines: its `when` empty, or
 * the script says one of its words), as mandatories, so the render is held to showing each legibly as written, as the
 * script gate holds the last line's key words to them.
 */
function complianceDue(script = [], lines = require("../config").channel.compliance?.lines || []) {
  const said = spoken((Array.isArray(script) ? script : []).map((l) => `${l?.say || ""} ${l?.keyWords || ""}`).join(" "));
  return lines.filter(({ text, when = "" }) => text && (!String(when).trim() || String(when).split(",").some((w) => w.trim() && said.includes(spoken(w)))))
    .map(({ text }) => ({ kind: "legal", text, compliance: true }));
}

module.exports = { notesOf, complianceDue, compact };
