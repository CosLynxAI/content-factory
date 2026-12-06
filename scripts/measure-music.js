#!/usr/bin/env node
/**
 * Adds trending tracks to the music catalog (lib/music.js measure): each recording in `<folder>/<mood>/<Title -
 * Artist>.mp3` is measured (tempo, loudness, energy, drops, its beat map) into library/music/catalog.json with its `rel`
 * and `instagram: true`, its hand-set fields kept. The recordings stay where they are (default owner/media/music, never
 * committed); each machine makes its own from the track's recipe (library/recipes.json) when a reel is given it.
 *
 *   node scripts/measure-music.js [folder]
 */
const fs = require("fs");
const path = require("path");
const music = require("../lib/music");
const { writeJsonAtomic } = require("../lib/util/json");

const dir = path.resolve(process.argv[2] || path.join(__dirname, "../owner/media/music"));
const file = path.join(__dirname, "../library/music/catalog.json");
const cat = JSON.parse(fs.readFileSync(file, "utf8"));
let n = 0;
for (const t of music.scanFiles(dir)) {
  try {
    cat.tracks[t.id] = music.measure(t, dir, cat.tracks[t.id]);
    n++;
    console.log(`ok     ${t.rel} (${cat.tracks[t.id].bpm} bpm, ${cat.tracks[t.id].beatMap.beats.length} beats)`);
  } catch (e) {
    console.log(`FAILED ${t.rel}: ${e.message}`);
  }
}
cat.tracks = Object.fromEntries(Object.keys(cat.tracks).sort().map((k) => [k, cat.tracks[k]]));
writeJsonAtomic(file, cat, { space: 1, newline: true });
console.log(`${n} trending tracks measured into library/music/catalog.json.`);
