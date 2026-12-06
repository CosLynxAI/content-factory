#!/usr/bin/env node
/**
 * Checks what a copy gets before a release: every file library/store.json lists (what the backend serves) has a
 * verdict in library/release.json that ships (keep or attribution: a third-party item is a recipe, library/recipes.json,
 * never a store file), and every verdict that ships names its licence, a licence file that is on disk and travels with
 * the copy (git-tracked, or inside a repository bundle that ships too) and a credit that THIRD_PARTY.md carries, a sound
 * or a track only under CC0 or as our own; and
 * that nothing a run or the film agent reads names a library file a copy can never have (gaps). Prints
 * each problem and exits 1 when there is one.
 *
 *   node scripts/release-check.js
 */
const fs = require("fs");
const path = require("path");
const store = require("../lib/store");
const recipes = require("../lib/recipes");

const ROOT = path.resolve(__dirname, "..");
const VERDICTS = ["keep", "attribution", "replace", "drop"];
// A sound or a track ships only under CC0 or as our own (review/sfx-taxonomy.md, the sourcing rule): a CC BY sound is
// rendered from the user's own fetch, never carried by a copy.
const SOUND = /^(sfx|music)\//, SOUND_LICENCE = /^(cc0|own)/i;

/**
 * The problems, as lines ([] when the release is clean), and what ships: {problems, shipped: [store paths]}.
 * `root` is the factory folder, `files` store.json's files, `verdicts` release.json's, `thirdParty` THIRD_PARTY.md's text.
 */
function check({ root = ROOT, files = JSON.parse(fs.readFileSync(store.MANIFEST, "utf8")).files || {}, verdicts = store.verdicts(), thirdParty = fs.readFileSync(path.join(root, "THIRD_PARTY.md"), "utf8") } = {}) {
  const problems = [];
  for (const [key, v] of Object.entries(verdicts)) {
    if (!VERDICTS.includes(v?.verdict)) { problems.push(`${key}: verdict "${v?.verdict}" is not one of ${VERDICTS.join(", ")}`); continue; }
    if (!store.shippable(key, verdicts)) continue;
    if (!String(v.licence || "").trim()) problems.push(`${key}: ships with no licence named`);
    else if (SOUND.test(key) && !SOUND_LICENCE.test(v.licence)) problems.push(`${key}: a sound ships only under CC0 or as our own, not ${v.licence}`);
    const file = String(v.licenceFile || "").trim();
    if (!file) problems.push(`${key}: ships with no licence file`);
    else {
      // (a licence inside a repository travels only when that repository's bundle ships; a fresh clone has the bundle in
      // the store, not yet on disk)
      const repo = /^library\/repos\/([^/]+)\//.exec(file);
      if (repo && !store.shippable(`repos/${repo[1]}.json.gz`, verdicts)) problems.push(`${key}: its licence file ${file} is in repos/${repo[1]}, which does not ship`);
      else if (!fs.existsSync(path.join(root, file)) && !(repo && files[`repos/${repo[1]}.json.gz`])) problems.push(`${key}: its licence file ${file} is not on disk`);
    }
    const credit = String(v.credit || "").trim();
    if (!credit) problems.push(`${key}: ships with no credit`);
    else if (!thirdParty.includes(credit)) problems.push(`${key}: THIRD_PARTY.md does not credit it ("${credit}")`);
  }
  const shipped = [];
  for (const rel of Object.keys(files)) {
    if (!store.verdictOf(rel, verdicts)) problems.push(`${rel}: in library/store.json with no verdict in library/release.json`);
    else if (store.shippable(rel, verdicts)) shipped.push(rel);
    else problems.push(`${rel}: in library/store.json, but release.json withholds it: a third-party item is a recipe (library/recipes.json), never a file the backend serves`);
  }
  return { problems, shipped };
}

/**
 * Every place the content a copy runs on sends a run or the film agent to a library file a copy can
 * never have (neither a file that ships nor one its recipe makes), and every such file in the library a run reads, as
 * lines ([] when there is none). The owner's factory and a user's are one system: what only the owner may have (the
 * third-party films' prompts, kits benched against frames that never ship) lives in owner/, which no run reads and no
 * release carries. `root` is the factory folder (a release tree, for make-release), `verdicts` and `items` its
 * release.json's and recipes.json's (read from `root` when not given), `library` lib/library.js (its need lines and
 * repositories). (The bench is the owner's alone and never ships: what it reads is not a user's.)
 */
function gaps({ root = ROOT, verdicts, items, library = require("../lib/library") } = {}) {
  const read = (rel, fallback) => { try { return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8")); } catch { return fallback; } };
  verdicts = verdicts || read("library/release.json", {}).verdicts || {};
  items = items || { ...read("library/recipes.json", {}).items, ...read("owner/recipes.json", {}).items };
  const ships = (rel) => store.shippable(rel, verdicts);
  const has = (rel) => ships(rel) || Boolean(recipes.recipeOf(rel, items));
  // (a path from the factory's root, its #term cut: a film's folder by its meta.json, a path in a repository by the
  // repository, a medium's file by itself, any other file as it is in the tree)
  const reach = (p) => {
    const s = String(p).replace(/#.*/, "");
    if (!s.startsWith("library/")) return fs.existsSync(path.join(root, s));
    const rel = s.slice("library/".length);
    const film = /^videos\/([^/]+)\/(.*)$/.exec(rel), repo = /^repos\/([^/]+)/.exec(rel);
    if (film) return film[2] ? has(rel) : ships(`videos/${film[1]}/meta.json`);
    if (repo) return ships(`repos/${repo[1]}.json.gz`) || Boolean(items[`repos/${repo[1]}/`]);
    return /^(music|sfx|sources|models)\//.test(rel) ? has(rel) : fs.existsSync(path.join(root, s));
  };
  const out = [];
  const need = (where, p) => { if (!reach(p)) out.push(`${where} names ${p}`); };
  for (const file of ["menu.json", "devices.json"]) for (const e of read(`library/craft/${file}`, [])) for (const p of e?.source || []) need(`library/craft/${file} (${e.id})`, p);
  for (const e of read("library/craft/techniques.json", [])) for (const f of e?.films || []) need(`library/craft/techniques.json (${e.id})`, `library/videos/${f?.slug}/`);
  for (const [, files] of [...library.NEEDS, ...library.HYPERFRAMES]) for (const [p, , optional] of files) if (!optional) need("LIBRARY.md", `library/${p}`);
  for (const dir of Object.keys(library.REPO_NOTES)) need("LIBRARY.md", `library/repos/${dir}/`);
  const shelf = read("library/shelf.json", {});
  for (const f of [...(shelf.films || []), ...(shelf.negative || [])]) need("library/shelf.json", `library/videos/${f?.slug}/`);
  // (a trending track is a catalog entry alone: its recording is made on each machine by its recipe, never a shipped file)
  for (const tr of Object.values(read("library/music/catalog.json", {}).tracks || {})) if (!tr?.instagram) need("library/music/catalog.json", `library/music/${tr?.rel}`);
  for (const name of Object.keys(read("library/sfx/catalog.json", {}))) need("library/sfx/catalog.json", `library/sfx/${name}`);
  // the library's own notes: a film's note that is neither ours to ship nor its recipe's is the owner's alone
  const videos = path.join(root, "library/videos");
  for (const slug of fs.existsSync(videos) ? fs.readdirSync(videos, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []) {
    for (const f of fs.readdirSync(path.join(videos, slug))) if (/\.(json|md|txt)$/i.test(f) && !has(`videos/${slug}/${f}`)) out.push(`library/videos/${slug}/${f} is a file a copy cannot have, in the library a run reads: move it to owner/`);
  }
  return out;
}

/**
 * Everything that would make the product hand out others' media, as lines ([] when clean): a recipe this system never
 * makes (lib/recipes.js offending: a film or still with no page, a sound effect, a download from no public address, a
 * repository keeping a media file), and a commercial recording committed to the library or listed in the store
 * (lib/music.js commercialInLibrary).
 */
function unlicensed({ items = recipes.list().items, music = require("../lib/music") } = {}) {
  return [...recipes.offending(items), ...music.commercialInLibrary()];
}

if (require.main === module) {
  const { problems, shipped } = check();
  problems.push(...gaps().map((g) => `the copy lacks what this sends a run to: ${g}`));
  problems.push(...unlicensed().map((u) => `not licence-clean: ${u}`));
  const bytes = (() => { const f = JSON.parse(fs.readFileSync(store.MANIFEST, "utf8")).files || {}; return shipped.reduce((s, rel) => s + (f[rel]?.bytes || 0), 0); })();
  const { items, none } = require("../lib/recipes").list();
  console.log(`${shipped.length} store files ship (${(bytes / 1e9).toFixed(2)} GB); ${Object.keys(items).length} recipes; ${Object.keys(none).length} third-party items with no source.`);
  for (const p of problems) console.log(`FAIL ${p}`);
  console.log(problems.length ? `${problems.length} problem(s): fix them before a release.` : "ok     every shipped entry has its verdict, licence file and credit");
  process.exitCode = problems.length ? 1 : 0;
}

module.exports = { check, gaps, unlicensed };
