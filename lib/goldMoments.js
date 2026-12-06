/**
 * The shelf's gold moments, found by words (the `shelf moments` verb): every named moment of every shelf film's
 * breakdown.json (lib/breakdown.js: measured frame by frame and named), and where a film has none named yet, each row of
 * its study's beat sheet, ranked against the words by BM25 (`search`); `rank` is the same scorer for the toolbox's other
 * searches (shelf, music). The agent picks a moment and watches it; nothing here picks for it.
 */
const fs = require("fs");
const path = require("path");
const library = require("./library");

// a moment to watch is this long at most (s): a longer row of a beat sheet is no candidate
const MAX_SPAN = 4;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/**
 * A time as the index and the studies write it ("4.45-4.65", "~15-20", "1.4", "0.5-1.4, 8.6-10.4"): its first stretch as
 * [from, to] s (a lone second: 0.5 s before to 1 s after), or null for words ("beats 6, 16-21", a note naming another
 * film's seconds), never seconds.
 */
function spanOf(at) {
  const m = /^~?(\d+(?:\.\d+)?)(?:\s*s?\s*[-–]\s*~?(\d+(?:\.\d+)?))?/.exec(String(at || "").trim());
  if (!m) return null;
  const from = Number(m[1]);
  return m[2] === undefined ? [Math.max(0, from - 0.5), from + 1] : Number(m[2]) > from ? [from, Number(m[2])] : null;
}

/** Every markdown table of a study, each as { heading (the section it sits under), head: [column names], rows: [[cells]] }. */
function tablesOf(text) {
  const out = [];
  let heading = "";
  let table = null;
  for (const line of String(text).replace(/\r\n/g, "\n").split("\n")) {
    const h = /^#{2,4}\s+(.*)$/.exec(line);
    if (h) heading = h[1].trim();
    if (!line.trim().startsWith("|")) { table = null; continue; }
    const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    if (!table) { table = { heading, head: cells.map((c) => c.toLowerCase()), rows: [] }; out.push(table); continue; }
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    table.rows.push(cells);
  }
  return out;
}

// the column of a table that says when a row happens
const timeColumn = (head) => head.findIndex((c) => /^(time|when|window|timing|t)\b/.test(c));

/** A gold film's study tables (library.film's promptFile), or []. */
function studyTables(slug) {
  const v = library.film(slug);
  try { return v?.promptFile ? tablesOf(fs.readFileSync(v.promptFile, "utf8")) : []; } catch { return []; }
}

/** A study's text without its tables that have a time column (a row a moment: beat sheet, moments, type), header lines too. */
function withoutRows(text) {
  let timed = null;
  return String(text).split("\n").filter((line) => {
    if (!line.trim().startsWith("|")) { timed = null; return true; }
    if (timed === null) timed = timeColumn(line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().toLowerCase())) >= 0;
    return !timed;
  }).join("\n");
}

/** The rows of a gold film's study tables that fall in [from, to] s (a row's own time overlapping it), each table under its section's heading; "" for none. */
function studyRows(slug, from, to) {
  // (a sound design table stays in the study itself, library.studyOf)
  return studyTables(slug).filter((t) => !/^(?:\d+\.\s*)?Sound design/i.test(t.heading)).flatMap((t) => {
    const at = timeColumn(t.head);
    const rows = t.rows.filter((r) => { const s = at >= 0 && spanOf(r[at]); return s && s[0] < to && s[1] > from; });
    return rows.length ? [`## ${t.heading}\n| ${t.head.join(" | ")} |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}`] : [];
  }).join("\n");
}

/** A gold film's study section "Story and value" (its arc, what the viewer leaves knowing, why it is shared: the feelings it works), or "". */
function storyOf(slug) {
  try { return /^## (?:\d+\.\s*)?Story and value[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(fs.readFileSync(library.film(slug)?.promptFile || "", "utf8").replace(/\r\n/g, "\n"))?.[1] || ""; } catch { return ""; }
}

/** A gold film's breakdown.json moments (lib/breakdown.js), or null when it has none yet. */
function breakdownOf(slug) {
  if (!SLUG.test(String(slug))) return null;
  try {
    const b = JSON.parse(fs.readFileSync(path.join(library.LIB, "videos", slug, "breakdown.json"), "utf8"));
    return Array.isArray(b?.moments) ? b.moments.filter((m) => Array.isArray(m?.at) && m.at[1] > m.at[0]) : null;
  } catch { return null; }
}

// Words for matching: lower case, 3+ letters, a few endings folded, the commonest words dropped.
const STOP = new Set("the and with its a an of to in on as at by from into one each over for is are that this then while it his her their two three not but out off who what when where".split(" "));
const words = (s) => (String(s).toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, ""));

/** Every moment of the shelf's gold films a line can be matched to: [{ slug, from, to, words }]. */
function shelfMoments(slugs) {
  return slugs.filter((s) => SLUG.test(s)).flatMap((slug) => {
    // (each moment carries its film's story words too, so a search by what the viewer must feel finds it, not only a device's name)
    const moments = (breakdownOf(slug) || []).filter((m) => m.family), felt = words(storyOf(slug));
    if (moments.length) return moments.map((m) => ({ slug, from: m.at[0], to: m.at[1], words: [...words([m.family, ...(m.technique || []), JSON.stringify(m.construction || {}), JSON.stringify(m.traits || {}), ...(m.sound || []).map((x) => x.kind)].join(" ")), ...felt] }));
    const sheet = studyTables(slug).find((t) => /beat sheet/i.test(t.heading) && timeColumn(t.head) >= 0);
    if (!sheet) return [];
    const at = timeColumn(sheet.head);
    const said = sheet.head.findIndex((c) => c.startsWith("what is said"));
    return sheet.rows.map((r) => ({ slug, span: spanOf(r[at]), words: [...words(r.filter((_, i) => i !== at && i !== said).join(" ")), ...felt] }))
      // (a row longer than MAX_SPAN is a stretch of the film, not a moment to watch)
      .filter((x) => x.span && x.span[1] - x.span[0] <= MAX_SPAN).map(({ slug: s, span, words: w }) => ({ slug: s, from: span[0], to: span[1], words: w }));
  });
}

/** BM25 scores of `query`'s words against each moment's words. */
function scores(query, moments) {
  const n = moments.length;
  if (!n) return [];
  const df = new Map();
  for (const m of moments) for (const w of new Set(m.words)) df.set(w, (df.get(w) || 0) + 1);
  const avg = moments.reduce((a, m) => a + m.words.length, 0) / n || 1;
  const q = [...new Set(words(query))];
  return moments.map((m) => {
    const tf = new Map();
    for (const w of m.words) tf.set(w, (tf.get(w) || 0) + 1);
    return q.reduce((s, w) => {
      const f = tf.get(w);
      if (!f) return s;
      const idf = Math.log(1 + (n - df.get(w) + 0.5) / (df.get(w) + 0.5));
      return s + (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * m.words.length) / avg));
    }, 0);
  });
}

/**
 * `rows` ranked by how well `query`'s words match each one's `textOf(row)` (the same BM25 as the moments: any word counts,
 * the rarer the more), best first; a row no word matches is left out. The toolbox's searches (shelf, music) use it.
 */
function rank(query, rows, textOf = String) {
  const s = scores(query, rows.map((r) => ({ words: words(textOf(r)) })));
  return rows.map((r, i) => ({ r, s: s[i], i })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.r);
}

/**
 * The shelf's moments that best match `query` (the `shelf moments` verb): every moment of every shelf film, ranked
 * by BM25 over their words, at most `n`, as [{ slug, from, to }] for the agent to watch; [] for no match.
 */
function search(query, { n = 20, slugs = require("./shelf").load().films.map((f) => f.slug) } = {}) {
  const pool = shelfMoments(slugs);
  const s = scores(query, pool);
  return pool.map((m, k) => ({ m, s: s[k] })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map(({ m }) => ({ slug: m.slug, from: m.from, to: m.to }));
}

module.exports = { rank, search, spanOf, withoutRows, studyRows };
