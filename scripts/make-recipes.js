#!/usr/bin/env node
/**
 * Writes owner/recipes.json (lib/recipes.js; the owner's private recipes: library/recipes.json holds only the public ones, by hand) from the library on this machine: one recipe for every third-party item,
 * each with its public source, the steps that make our files from it, and what each file must measure (its size, its
 * perceptual print), measured here from the files on disk. Owner tooling: it never fetches anything. Then
 * library/store.json keeps only what the backend serves (the files library/release.json lets ship).
 *
 *   node scripts/make-recipes.js [--sources <json>]
 *
 * What it covers: every film folder (videos/<slug>/) whose files are not ours to send and whose meta.json names its
 * address, the trending tracks (music/...), the stills taken from others' films, and the withheld repositories. A film's
 * recipe names its page (where it is watched, lib/filmView.js), its download (where its video comes from with the
 * downloadFilms switch on: kept as it is, its video's measures taken again), its seconds and picture size, and the frames
 * each file shows, measured from the owner's own copy of the film when it is on this machine
 * (owner/media/videos/<slug>/video.mp4) and from the files already in the library; a track's, its source and cut, and
 * its seconds and loudness print from the owner's copy (owner/media/music/...). A technique's strip
 * (library/craft/techniques.json: a film and its seconds) is one of its film's files. A recipe already in recipes.json
 * keeps its source; --sources adds or replaces them, {key: {source, cut, at, from, crop, size, commit, download}} or
 * {key: {none: "what it was, and why no source is left"}}. An item no source covers goes under `none`, with what it was.
 * A file missing from disk keeps the measures it had.
 */
const fs = require("fs");
const path = require("path");
const recipes = require("../lib/recipes");
const store = require("../lib/store");
const { probe } = require("../lib/util/media");

const LIB = store.LIB;
const OWNER = path.join(require("../lib/util/paths").FACTORY_ROOT, "owner", "media");
const round = (n, d = 2) => Number(Number(n).toFixed(d));
const exists = (rel) => fs.existsSync(path.join(LIB, rel));
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
// The lyrics and the song's own alignment data a repository may carry are its song's authors', never MIT: left out.
const NOT_CODE = /(^|\/)lyrics(\/|\.)|(^|\/)data\/(lyrics|audio)[^/]*\.json$/i;

/** Every file of a folder as a Map of path -> bytes. */
function tree(dir, sub = "", out = new Map()) {
  for (const e of fs.readdirSync(path.join(dir, sub), { withFileTypes: true })) {
    const rel = sub ? `${sub}/${e.name}` : e.name;
    if (e.isDirectory()) tree(dir, rel, out);
    else if (e.isFile()) out.set(rel, fs.readFileSync(path.join(dir, rel)));
  }
  return out;
}

/** The owner's own copy of a film's video, where it is kept out of the library (else where it was), or null. */
const ownerVideo = (slug) => [path.join(OWNER, "videos", slug, "video.mp4"), path.join(LIB, "videos", slug, "video.mp4")].find((f) => fs.existsSync(f)) || null;

/** The contact sheet's way (lib/recipes.js CONTACT) that remakes this film's own from its video, or null. */
async function contactHow(video, sheet, seconds, work) {
  const own = await recipes.imagePrint(sheet);
  let best = null;
  for (const how of ["opening", "first9", "spread"]) {
    const off = recipes.printDistance(await recipes.imagePrint(recipes.makeContact(video, path.join(work, `contact-${how}.jpg`), how, seconds)), own);
    if (!best || off < best.off) best = { how, off };
  }
  return best;
}

/** Each film's technique stretches (techniques.json): {slug: [[from, to]]}. */
function stretches() {
  const { spanOf } = require("../lib/goldMoments");
  const out = {};
  for (const e of readJson(path.join(LIB, "craft", "techniques.json"), [])) {
    for (const f of e?.films || []) {
      const s = spanOf(f?.at);
      if (s && f.slug) (out[f.slug] ||= []).some((x) => x[0] === s[0] && x[1] === s[1]) || out[f.slug].push(s);
    }
  }
  return out;
}

/** The library key a withheld store path belongs to: its film's folder, its repository's folder, else itself. */
const keyOf = (rel) => /^videos\/[^/]+\//.exec(rel)?.[0] || (/^repos\/([^/]+)\.json\.gz$/.test(rel) ? `repos/${/^repos\/([^/]+)\.json\.gz$/.exec(rel)[1]}/` : rel);

// A source that is a film's raw video file, not a page.
const RAW_VIDEO = /\.(mp4|m4v|mov|webm)(\?|$)/i;
// Gallery sites whose film pages are gone (motionpromptgallery.com answers 402 since 2026-10): their films keep the
// video file their maker publishes.
const PAGE_GONE = /^https:\/\/(www\.)?motionpromptgallery\.com\//i;

async function main({ sourcesFile = "", log = console.log } = {}) {
  const was = readJson(recipes.OWNER_FILE, {});
  const items = { ...(was.items || {}) }, none = { ...(was.none || {}) };
  const given = sourcesFile ? readJson(path.resolve(sourcesFile), null) : {};
  if (!given) throw new Error(`${sourcesFile} cannot be read`);
  const files = store.manifest();
  const keys = new Set(Object.keys(items));
  for (const rel of Object.keys(files)) if (!store.shippable(rel)) keys.add(keyOf(rel));
  for (const slug of fs.readdirSync(path.join(LIB, "videos"))) {
    const meta = readJson(path.join(LIB, "videos", slug, "meta.json"), null);
    if (meta?.url && !store.shippable(`videos/${slug}/contact.jpg`) && (ownerVideo(slug) || items[`videos/${slug}/`])) keys.add(`videos/${slug}/`);
  }
  for (const k of Object.keys(given)) keys.add(k);
  const strips = stretches();
  const work = fs.mkdtempSync(path.join(require("os").tmpdir(), "make-recipes-"));
  const problems = [];
  try {
    for (const key of [...keys].sort()) {
      const kind = recipes.kindOf(key);
      // (a sound effect is never a recipe)
      if (!kind) { delete items[key]; continue; }
      const g = given[key] || {};
      if (g.none) {
        delete items[key];
        for (const rel of kind === "film" ? ["contact.jpg", "sheet16.jpg", "hook.jpg"].map((f) => key + f).filter(exists) : [key]) none[rel] = g.none;
        continue;
      }
      const r = { ...(items[key] || {}), ...g };
      if (kind === "film") {
        const slug = key.split("/")[1];
        const meta = readJson(path.join(LIB, key, "meta.json"), {});
        r.source ||= meta.url;
        // (a film is watched on its public page where it has one that is up, never at its raw video file)
        if (RAW_VIDEO.test(String(r.source)) && /^https:\/\//.test(String(meta.url || "")) && !RAW_VIDEO.test(meta.url) && !PAGE_GONE.test(meta.url)) r.source = meta.url;
        if (!/^https:\/\//.test(String(r.source || ""))) { problems.push(`${key}: no source`); continue; }
        // (an animated picture has no player to pause at a moment: nothing to watch)
        if (/\.(gif|webp|apng)(\?|$)/i.test(r.source)) {
          delete items[key];
          for (const n of ["contact.jpg", "sheet16.jpg", "hook.jpg"]) if (exists(key + n)) none[key + n] = `${key}: an animated picture (${r.source}), which no page lets be watched at a moment`;
          continue;
        }
        const video = ownerVideo(slug);
        const p = video ? probe(video) : null;
        const old = r.files || {};
        if (p) Object.assign(r, { seconds: round(p.seconds), size: `${p.width}x${p.height}` });
        // (its download: where its video comes from, kept; the video's measures from the owner's copy when it is here)
        r.download ||= { source: r.source, get: RAW_VIDEO.test(String(r.source)) ? "http" : "yt-dlp" };
        if (video) r.download = { ...r.download, video: { seconds: round(p.seconds), frames: recipes.frameCount(video), print: await recipes.videoPrint(video, p.seconds, work) } };
        else if (!r.seconds && old["video.mp4"]?.seconds) r.seconds = old["video.mp4"].seconds;
        if (!(r.seconds > 0)) { problems.push(`${key}: no seconds (no video here and none in its recipe)`); continue; }
        const filesOf = {};
        for (const name of ["contact.jpg", "sheet16.jpg", "hook.jpg"]) {
          const f = path.join(LIB, key, name);
          if (store.shippable(key + name)) continue;
          if (!fs.existsSync(f)) { if (old[name]) filesOf[name] = old[name]; continue; }
          const spec = { size: recipes.sizeOf(f), print: await recipes.imagePrint(f) };
          if (name === "contact.jpg") {
            spec.how = old[name]?.how;
            if (!spec.how && video) {
              const best = await contactHow(video, f, p.seconds, work);
              spec.how = best.how;
              if (best.off > 0.25) problems.push(`${key}contact.jpg: no contact step remakes it (best ${best.how}, ${Math.round(best.off * 100)}% off)`);
            }
          }
          filesOf[name] = name === "contact.jpg" ? { how: spec.how || "opening", size: spec.size, print: spec.print } : spec;
        }
        for (const [from, to] of strips[slug] || []) {
          const name = recipes.stripName(from, to);
          if (!(from < r.seconds)) continue;
          if (video) {
            const out = recipes.makeStrip(video, { ...r, files: {} }, name, path.join(work, name));
            filesOf[name] = { size: recipes.sizeOf(out), print: await recipes.imagePrint(out) };
          } else if (old[name]) filesOf[name] = old[name];
        }
        r.files = Object.fromEntries(Object.keys(filesOf).sort().map((n) => [n, filesOf[n]]));
        items[key] = Object.fromEntries(["source", "get", "seconds", "size", "cut", "files", "download"].map((k) => [k, k === "get" ? "view" : r[k]]).filter(([, v]) => v !== undefined));
      } else if (kind === "music") {
        if (!/^https:\/\//.test(String(r.source || ""))) { problems.push(`${key}: no source`); continue; }
        const own = [path.join(OWNER, key), path.join(LIB, key)].find((f) => fs.existsSync(f));
        if (own) Object.assign(r, { seconds: round(recipes.audioSeconds(own), 3), print: recipes.audioPrint(own) });
        items[key] = Object.fromEntries(["source", "at", "seconds", "print"].filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
      } else if (kind === "still") {
        if (!r.from) { none[key] ||= `${key}: no public source found`; delete items[key]; continue; }
        r.from = String(r.from).replace(/^(videos\/[^/]+\/)video\.mp4$/, "$1");
        if (exists(key)) Object.assign(r, { size: recipes.sizeOf(path.join(LIB, key)), print: await recipes.imagePrint(path.join(LIB, key)) });
        items[key] = Object.fromEntries(["from", "get", "at", "crop", "video", "size", "print"].map((k) => [k, k === "get" ? "view" : r[k]]).filter(([, v]) => v !== undefined));
      } else if (kind === "repo") {
        if (!r.source || !r.commit) { none[key] ||= `${key}: no public source found`; delete items[key]; continue; }
        if (exists(key)) {
          const t = tree(path.join(LIB, key));
          const keep = new Map([...t].filter(([p]) => !recipes.MEDIA.test(p) && !NOT_CODE.test(p)));
          Object.assign(r, { keep: [...keep.keys()].sort(), ...recipes.treePrint(keep) });
        }
        items[key] = Object.fromEntries(["source", "commit", "keep", "files", "print"].filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
      }
      for (const rel of recipes.outputs(key, items[key] || {})) delete none[rel];
    }
    // (a still's film needs its recipe: one whose film has none is had by no machine)
    for (const [key, r] of Object.entries(items)) if (recipes.kindOf(key) === "still" && /^videos\//.test(r.from) && !items[r.from]) { none[key] = `${key}: from ${r.from}, which has no recipe`; delete items[key]; }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  for (const rel of Object.keys(none)) if (!recipes.kindOf(keyOf(rel)) && !/^videos\//.test(rel)) delete none[rel];
  const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
  fs.mkdirSync(path.dirname(recipes.OWNER_FILE), { recursive: true });
  fs.writeFileSync(recipes.OWNER_FILE, `${JSON.stringify({
    note: "The library's third-party items as recipes (lib/recipes.js): never files of ours to send, each made on the machine that needs it from its public source. A film is downloaded (its download, with the downloadFilms switch on) and its frames made from it, else its frames are made by watching its public page (or, where that page is gone, the video file its maker publishes) in the user's own Chrome (lib/filmView.js); a trending track is downloaded for a film that is no ad; a repository's code comes from its GitHub archive. Each is checked against what its recipe measures. Written by node scripts/make-recipes.js. `none`: third-party items no machine can have.",
    steps: recipes.STEPS,
    items: sorted(items),
    none: sorted(none),
  }, null, 1)}\n`);
  // store.json: only what the backend serves
  const kept = Object.fromEntries(Object.entries(files).filter(([rel]) => store.shippable(rel)));
  fs.writeFileSync(store.MANIFEST, `${JSON.stringify({ note: "The library's files that are ours or freely licensed, as the backend serves them (lib/store.js): written by node run.js --store-upload. Everything third-party is a recipe (library/recipes.json).", files: kept }, null, 1)}\n`);
  log(`${Object.keys(items).length} recipes, ${Object.keys(none).length} items with no source; library/store.json keeps ${Object.keys(kept).length} of ${Object.keys(files).length} files.`);
  for (const p of problems) log(`WARN ${p}`);
  const off = recipes.offending(items);
  for (const o of off) log(`FAIL ${o}`);
  if (off.length) process.exitCode = 1;
  return { items, none, problems };
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--sources");
  main({ sourcesFile: i >= 0 ? argv[i + 1] : "" }).catch((e) => { console.error(`make-recipes: ${e.message}`); process.exitCode = 1; });
}

module.exports = { main };
