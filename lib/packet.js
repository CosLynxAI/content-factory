/**
 * What a beat's brief holds it to, as pictures (refsOf: the owner's examples and the library reel moments it names; the
 * judge verb hands them to the judges), and the system's pick of an idea in ask.md (STORY: the orientation leaves it out
 * past its room). Loads only fs and path.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
// (a reel moment a brief holds its beat to: `<name>@<from>-<to>` or `<name> at <from>-<to>`)
const MOMENT = /(?<![\w-])([a-z0-9][\w.-]{2,80}?)(?:\.(?:mp4|mov|webm|mkv))?(?:@| at )(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/gi;
// (the system's pick of an idea in ask.md, lib/campaign.js askOf)
const STORY = /^- (?:Idea|In hand from the pick|The research's ideas)\b.*\n?/gm;
const VIDEO = /\.(mp4|mov|webm|mkv)$/i, PICTURE = /\.(png|jpe?g)$/i;
// (a whole example's strip, when no moment of it is named: lib/watch.js MAX_WINDOW, its longest window)
const WHOLE = "8";
const libraries = () => [process.env.FACTORY_LIBRARY, process.env.FACTORY_LIBRARY_DIR, path.join(ROOT, "library")].filter(Boolean).map((p) => path.resolve(p));
const sec = (x) => String(Number(Number(x).toFixed(3)));
// (watch's name for a file: lib/watch.js resolve)
const nameOf = (f) => path.basename(f).replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 60);
const stripOf = (ws, name, from, to) => path.join(ws, "out", "watch", `${name}-${from}-${to}.jpg`);
const listOf = (d) => { try { return fs.readdirSync(d).map((f) => path.join(d, f)); } catch { return []; } };

/**
 * The owner's examples of workspace `ws`, the film's first bar: each video and picture in <ws>/examples/ and each file of
 * the workspace its job's brief.json lists in `examples` (footage given as an example), its sidecars left out.
 */
function exampleFiles(ws) {
  let listed = [];
  try { listed = JSON.parse(fs.readFileSync(path.join(path.dirname(ws), "brief.json"), "utf8")).examples || []; } catch { /* none */ }
  const inside = (f) => { const r = path.relative(ws, f); return r && !r.startsWith("..") && !path.isAbsolute(r); };
  const files = [...listOf(path.join(ws, "examples")), ...listed.filter((e) => typeof e === "string" && !/^https?:/i.test(e)).map((e) => path.resolve(ws, e)).filter(inside)];
  return [...new Set(files)].filter((f) => (VIDEO.test(f) || (PICTURE.test(f) && !/\.sheet\.jpe?g$/i.test(f))) && fs.existsSync(f));
}

/**
 * What brief text `text` holds its beat to, as pictures in workspace `ws`: { examples, moments }, each [{ label, strip,
 * watch }]. `examples`: the owner's (exampleFiles), each by the moment the text names of it, else whole (its study's
 * <name>.sheet.jpg, else its first WHOLE seconds' strip); a picture as itself. `moments`: each library reel moment the
 * text names, once. `strip` is the picture to Read; `watch` ({ what, from, to }, null for a picture already there) the
 * `watch` that writes it (lib/watch.js: <name>-<from>-<to>.jpg in out/watch).
 */
function refsOf(text, ws) {
  const named = [...String(text || "").matchAll(MOMENT)].map(([, name, a, b]) => ({ name, from: sec(a), to: sec(b) })).filter((m) => Number(m.to) > Number(m.from));
  const seen = new Set(), once = (k) => !seen.has(k) && seen.add(k);
  const examples = exampleFiles(ws).flatMap((f) => {
    const what = path.relative(ws, f).split(path.sep).join("/"), base = path.basename(f).replace(/\.[^.]+$/, ""), label = `your example ${path.basename(f)}`;
    if (PICTURE.test(f)) return [{ label, strip: f, watch: null }];
    const at = named.filter((m) => m.name.toLowerCase() === base.toLowerCase() && once(`${what}@${m.from}`));
    if (at.length) return at.map((m) => ({ label: `${label} ${m.from}-${m.to} s`, strip: stripOf(ws, nameOf(f), m.from, m.to), watch: { what, from: m.from, to: m.to } }));
    const sheet = f.replace(/\.[^.]+$/, ".sheet.jpg");
    return [fs.existsSync(sheet) ? { label: `${label}, whole`, strip: sheet, watch: null } : { label: `${label}, its first ${WHOLE} s`, strip: stripOf(ws, nameOf(f), "0", WHOLE), watch: { what, from: "0", to: WHOLE } }];
  });
  const moments = named.filter((m) => /^[a-z0-9][a-z0-9-]*$/.test(m.name) && libraries().some((l) => fs.existsSync(path.join(l, "videos", m.name))) && once(`${m.name}@${m.from}`))
    .map((m) => ({ label: `${m.name} ${m.from}-${m.to} s`, strip: stripOf(ws, m.name, m.from, m.to), watch: { what: m.name, from: m.from, to: m.to } }));
  return { examples, moments };
}

module.exports = { STORY, refsOf };
