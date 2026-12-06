/**
 * The journey a render really took, read from its sidecar (scripts/render.ts writes it beside the film):
 * each timeline entry's medium, which the film agent names on the entry ({ medium: 'map' } in
 * src/timeline.ts) and which counts only when the entry's scene uses that medium's kit (lookprint.entryScenes),
 * the renderer's verdict on every carried cut (`handoffs`, handoff.ts). The joins themselves are lib/cuts.js's: each is
 * measured as a cut, never counted here.
 * Set against the treatment's plan (each line's medium, its cut and what the cut carries, lib/mediums.js) it
 * says how many kinds of picture the film shows, which entry declares a medium it does not build, which
 * planned medium never appears and which carried cut misses its mark or was never checked. Both counts are measured against
 * THE TARGET (lib/mediums.js targetGrammar; the house norms, COUNTS, only where it measures nothing) and are notes for the
 * judge, never a refusal: a film that stays in fewer kinds of picture than its plan needs (under two thirds of the plan's)
 * where THE TARGET moves through more than one look is `short`, and one whose picture changes (a new timeline entry) fewer
 * times every 30 s than THE TARGET's slowest film allows (its counts.minChangesPer30) is `flat`. A line the plan puts in a medium
 * the kit builds, whose seconds no scene builds with that medium's kit, is a note (evidence for the review: which
 * engine and which kit draw a line are the film agent's). A line planned in a board kit (lib/kits.js) is held to that
 * kit exactly instead: its seconds call what the kit's example calls (kits.keysOf), or out/steal.md records the kit it
 * was built in instead and why, and the build shows that one; otherwise a note says which (evidence for the review
 * and the send judge, never a pass of its own). A plan of four board kits or more (its lines' kits and layers) whose scenes
 * draw under two thirds of them shows fewer looks than it planned: a note too (fewer looks may sit closer to THE TARGET).
 */
const { COUNTS, MEDIUM_KEYS, customMedium, mediumOf, changeOf, targetGrammar, medium: mediumByKey } = require("./mediums");
const kits = require("./kits");
const { escapeRe } = require("./util/text");

// An entry shorter than this is a transition's own (a flash of the next picture), not a stretch of the film.
const MIN_ENTRY_S = 0.5;
// How many entries with no medium (or an unknown one) a note names before it counts the rest.
const NAMED = 3;

const has = (s, ...kit) => kit.some((k) => s.kit.includes(k));
const drawn = (s) => s.three || has(s, "3D stage", "lit set", "cutaway", "real 3D model", "scratchboard");
const REAL = "real material from public/media or footage/";
/**
 * What a scene of each medium is built with (lookprint's kit names; `three` a three.js mesh or camera of its
 * own, `media` real material drawn), and how a note names it: an entry that declares one of these mediums and
 * whose scene uses none of its kit is declared, not built. A scene that plays a HyperFrames beat's frames is
 * the medium its line declares; the other mediums (type, and objects: the story's own things,
 * which no kit holds for every subject) are drawn with the general kit and taken as declared.
 */
const BUILT_BY = {
  "3d": [drawn, "Stage, World, Cutaway or a three.js mesh"],
  cutaway: [drawn, "Cutaway, Stage, World or a three.js mesh"],
  map: [(s) => has(s, "map"), "GeoMap or MapCam"],
  flows: [(s) => has(s, "flows"), "Sankey"],
  network: [(s) => has(s, "network"), "Network"],
  field: [(s) => has(s, "field"), "ContourField"],
  circuit: [(s) => has(s, "circuit"), "ChipDie or Pcb"],
  cel: [(s) => has(s, "cel"), "the cel kit (celPaint, silhouette, sakuga, impactAt)"],
  collage: [(s) => has(s, "paper collage", "cut letters", "typed tiles", "paint and string", "word props"), "the paper kit or the word props kit"],
  code: [(s) => has(s, "agent run", "token stream"), "agentRun"],
  chart: [(s) => has(s, "chart", "chart regrow", "formula", "homing"), "Chart, barsOf and regrow on a real chart, Homing, or drawFormula"],
  matrix: [(s) => has(s, "heatmap"), "Heatmap"],
  units: [(s) => has(s, "unit grid", "point swarm", "count objects"), "drawUnits, Swarm, multiply, crowd, fillLevel or barOut"],
  mechanism: [(s) => has(s, "isometric mechanism", "turned parts", "machine rig"), "the rig (IsoRig, RigShot), iso, IsoList or paintSolid"],
  footage: [(s) => s.media, REAL],
  photo: [(s) => s.media, REAL],
  page: [(s) => s.media, REAL],
  screen: [(s) => has(s, "app screens", "voice wave"), "a screens.ts screen (lockScreen, appScreen, openApp, notification, smsCode) or voiceWave"],
  sketch: [(s) => has(s, "ink"), "the ink kit (drawInk, inkFill, inkWrite)"],
};
// A plan that names the camera moving: a push, a dolly, a pull back, a travel, an orbit.
const MOVE_WORDS = /\b(?:push(?:es|ed|ing)?|dolly|dollies|dollying|pull(?:s|ed|ing)?[- ](?:back|out)|pull-?(?:back|out)|travel(?:s|led|ling)?|orbit(?:s|ed|ing)?)\b/i;

/** Whether the camera print `p` stands still over `span` {start, end}: no move to a new place and under a fifth of its steps drifting. */
function cameraStill(p, span) {
  const cam = Array.isArray(p?.camera) ? p.camera : [], per = p?.seconds > 0 ? cam.length / p.seconds : 0;
  if (!per) return false;
  const steps = cam.slice(Math.floor(span.start * per), Math.ceil(span.end * per)).filter((x) => x >= 0);
  return steps.length > 0 && !steps.includes(2) && steps.filter((x) => x === 1).length / steps.length < 0.2;
}

/**
 * The stills (a photo or a capture: `stills` [{ id, from, to }], the seconds the engine logged them drawn) that sit dead:
 * on screen for a second or more with nothing moving at all in the film (the motion print's holds): a flat card with no scale,
 * position, depth or parallax. A flat card that moves (a collage, a sticker, a slide-in print) is no hold and passes. Ledger notes.
 */
function deadStills(stills, p) {
  const holds = Array.isArray(p?.holds) ? p.holds : [];
  return (stills || []).flatMap((s) => {
    const hold = holds.map((h) => ({ from: Math.max(h.from, s.from), to: Math.min(h.to, s.to) })).filter((h) => h.to - h.from >= 1).sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    return hold ? [{ kind: "camera", seconds: Math.floor(hold.from), change: `${Math.floor(hold.from)}-${Math.ceil(hold.to)} s: ${s.id} sits as a flat card, nothing in the frame moves for ${(hold.to - hold.from).toFixed(1)} s: give it scale, position, depth or parallax; a collage piece or a print sliding in counts` }] : [];
  });
}

/** Whether entry `e`'s scene (`scene`: from lookprint.entryScenes, null when unknown) builds its declared medium. */
const builds = (e, scene) => !scene || scene.hf || !BUILT_BY[e.medium] || BUILT_BY[e.medium][0](scene);

const finite = (x) => typeof x === "number" && Number.isFinite(x);

/**
 * The kit each line was built in, as out/steal.md records it (its "<n>. ... | kit: <id>, <why>" lines): { n: { kit,
 * why } }, the kit a board id or "custom: <the look>" (lower case), `why` what follows it ("" for none).
 */
function recordedKits(text) {
  const out = {};
  for (const line of String(text || "").split("\n")) {
    // (markdown around the label or the id, "**kit:** `chart`", is part of neither)
    const m = /^\s*(\d+)\.\s.*\|\s*\**kit\**\s*:\s*(.+)$/i.exec(line);
    if (!m) continue;
    const rest = m[2].replace(/[`*]/g, "").trim();
    const custom = /^custom:/i.test(rest);
    const id = custom ? rest.split(/[,;(]|\band\b|\bbecause\b/)[0].trim() : (/^[a-z0-9-]+/i.exec(rest) || [""])[0];
    if (id) out[Number(m[1])] = { kit: id.toLowerCase(), why: rest.slice(id.length).replace(/^[\s,;:(\u2013\u2014-]+|\)$/g, "").trim() };
  }
  return out;
}
const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] || "");
/** The board kits a plan builds in (each line's kit and its layers that a kit's example calls) and which of them `calls` (a kit's example call names, kits.keysOf) says are drawn. */
function kitsOf(script, calls, hfLine = () => false) {
  const of = (l) => [l?.kit, ...(Array.isArray(l?.layers) ? l.layers : [])];
  const planned = [...new Set(script.flatMap(of).filter((k) => kits.keysOf(k).length))];
  const drawn = planned.filter((k) => calls(k) || script.some((l, i) => of(l).includes(k) && hfLine(l, i)));
  return { planned, drawn };
}

/**
 * The note for a plan of four board kits or more whose scenes draw under two thirds of them; null otherwise. `what`
 * is "the film" or "the board". Evidence for the judge, never a refusal: the judge decides whether the film is worse for it.
 */
function collapseNote(what, { planned, drawn }) {
  return planned.length >= 4 && drawn.length < (planned.length * 2) / 3
    ? `${what}: its plan builds in ${planned.length} kits (${list(planned)}) and its scenes draw ${drawn.length} of them${drawn.length ? ` (${list(drawn)})` : ""}: it shows fewer looks than its plan, which is no fault on its own (fewer may sit closer to THE TARGET); where a line is weaker for it, its kit's plate and example are in THE PLAN, and a scene of the film's own says why in out/steal.md`
    : null;
}

const named = (ids) => `${ids.slice(0, NAMED).join(", ")}${ids.length > NAMED ? ` and ${ids.length - NAMED} more` : ""}`;

/**
 * The film's timeline as the sidecar keeps it, in time order: { id, start, end, medium } with `medium` the
 * key as written, lower case ("" for an entry that names none). Entries shorter than MIN_ENTRY_S, and layers, are left out.
 */
function entriesOf(sidecar) {
  const raw = Array.isArray(sidecar?.timeline) ? sidecar.timeline : [];
  return raw
    // (a layer runs over the beats, engine.ts TimelineEntry.layer: never a step of the journey)
    .filter((e) => e && typeof e.id === "string" && finite(e.start) && finite(e.end) && e.end - e.start >= MIN_ENTRY_S && !e.layer)
    .map((e) => ({ id: e.id, start: e.start, end: e.end, medium: typeof e.medium === "string" ? e.medium.trim().toLowerCase() : "" }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/**
 * The runs of one medium in time order (consecutive entries in the same medium joined): { medium, start, end }.
 * An entry with no medium breaks a run and starts none.
 */
function runsOf(entries) {
  const runs = [];
  for (const e of entries) {
    const last = runs[runs.length - 1];
    if (e.medium && last && last.medium === e.medium) last.end = Math.max(last.end, e.end);
    else runs.push({ medium: e.medium, start: e.start, end: e.end });
  }
  return runs.filter((r) => r.medium);
}

/**
 * What the render's journey shows against the treatment `t` (its script lines' mediums, cuts and carries):
 * `notes`, each a line for the ledger and the judges (a note about seconds starts with them, as the other measures'
 * do); `short` (it shows fewer kinds of picture than the plan needs, beside a target of more than one look), `flat` (its
 * picture changes more seldom than THE TARGET's: `grammar`, lib/mediums.js targetGrammar, else the house norm);
 * and `stats` for the ledger: the mediums it showed,
 * the plan's board kits and how many of them its scenes draw (`kits`: {planned, drawn}, null unless every entry's scene is
 * known), the entries declared but not built, the lines drawn without their planned medium's kit (`offPlan`), its returns, its
 * longest run of one medium in seconds, its carried cuts and its
 * entries by engine (`engines`: {kit, hf}, null unless every entry's scene is known).
 * `scenes` (lookprint.entryScenes) says what each entry's scene is built from; `print` is the film's motion print;
 * `lines` each script line's seconds in order ([{start, end}], the sections of public/data/audio.json); `material(n)` says
 * whether line n has real material of its own (director.ownMaterial; null takes every line to have it); `recorded`
 * the kit each line was built in as out/steal.md says (recordedKits): a line off its planned kit is `offKit`. `swaps`: the
 * swaps out/treatment.md declares ([{line}]): their lines are still counted, and get no note. `doms`: the product's own screens THE PLAN
 * hands to HyperFrames (director.productDoms): a line with one whose seconds play no HyperFrames beat is `offDom`.
 */
function journeyNotes(sidecar, t = null, { scenes = null, print = null, lines = null, material = null, recorded = {}, swaps = [], models = [], doms = [], grammar = targetGrammar() } = {}) {
  const n = grammar?.counts || COUNTS;
  const script = Array.isArray(t?.script) ? t.script : [];
  const all = entriesOf(sidecar);
  const sceneOf = (e) => (scenes ? scenes(e.id) : null);
  // (an entry whose scene does not use its medium's kit keeps its place in time but shows no kind of picture)
  const unbuilt = all.filter((e) => MEDIUM_KEYS.includes(e.medium) && !builds(e, sceneOf(e)));
  const entries = all.map((e) => (unbuilt.includes(e) ? { ...e, built: false } : e));
  const planned = [];
  script.forEach((l, i) => { const m = mediumOf(l); if (MEDIUM_KEYS.includes(m)) planned.push({ line: i + 1, medium: m }); });
  const plannedSet = [...new Set(planned.map((p) => p.medium))];
  // (the scenes drawing in a line's seconds, when every one there is known; null otherwise)
  const scenesIn = (span) => {
    if (!scenes || !(finite(span?.start) && finite(span?.end))) return null;
    const there = all.filter((e) => Math.min(e.end, span.end) - Math.max(e.start, span.start) >= MIN_ENTRY_S).map(sceneOf);
    return there.length && there.every(Boolean) ? there : null;
  };
  // shortcut: a kit counts as built when its seconds call any name its example calls, generic ones (a rolling figure) too;
  // hold a kit to its example's distinctive names if off-kit lines slip through
  const uses = (there, keys) => there.some((s) => s.hf || keys.some((k) => s.kit.includes(k)));
  // Each line planned in a board kit against what draws in its seconds: that kit's own calls, or the kit out/steal.md
  // says it was built in instead, with why. Evidence only: the film agent may build a line in another kit, and says so.
  const offKit = [];
  script.forEach((l, i) => {
    const keys = kits.keysOf(l?.kit);
    const span = Array.isArray(lines) ? lines[i] : null;
    const there = keys.length ? scenesIn(span) : null;
    if (!there || uses(there, keys)) return;
    const rec = recorded?.[i + 1] || null;
    const other = rec && rec.kit !== l.kit ? rec : null;
    // (another board kit swapped in with a reason, and built: the agent's call, said and shown; a custom look passes only as a declared SWAP)
    if (other?.why && kits.keysOf(other.kit).length && uses(there, kits.keysOf(other.kit))) return;
    offKit.push({ line: i + 1, kit: l.kit, span, keys, rec, files: [...new Set(there.map((s) => s.file))] });
  });
  // Each planned line against what draws in its seconds (only where every entry there has a known scene): the plan's
  // medium, never the entry's own label (a line planned in a board kit is held to the kit above). Evidence only: the
  // film agent may draw a line however it judges best.
  const offPlan = [];
  for (const p of scenes && Array.isArray(lines) ? planned : []) {
    const span = lines[p.line - 1];
    if (kits.keysOf(script[p.line - 1]?.kit).length) continue;
    if (!BUILT_BY[p.medium] || !(finite(span?.start) && finite(span?.end))) continue;
    // (a line planned in real material whose search found none is built in code, as THE PLAN tells it)
    if (BUILT_BY[p.medium][1] === REAL && material && !material(p.line)) continue;
    const there = all.filter((e) => Math.min(e.end, span.end) - Math.max(e.start, span.start) >= MIN_ENTRY_S).map(sceneOf);
    if (!there.length || !there.every(Boolean) || there.some((s) => s.hf || BUILT_BY[p.medium][0](s))) continue;
    offPlan.push({ ...p, span, files: [...new Set(there.map((s) => s.file))] });
  }
  // Each line the plan hands a real 3D model (the scout found the thing's own: THE PLAN's MATERIAL names its file)
  // against what draws in its seconds: a scene there loads one of them, or the line was built without it.
  const offModel = [];
  for (const line of [...new Set((Array.isArray(models) ? models : []).map((m) => m.line))]) {
    const files = models.filter((m) => m.line === line).map((m) => m.file), span = Array.isArray(lines) ? lines[line - 1] : null;
    const there = scenesIn(span);
    // (a dead string naming the model is not a load: only a loadModel() call taking that file counts as use)
    const loaded = (code, f) => new RegExp(String.raw`loadModel\s*\([^)]*${escapeRe(f)}`).test(String(code || ""));
    if (there && !there.some((s) => files.some((f) => loaded(s.code, f)))) offModel.push({ line, models: files, span, files: [...new Set(there.map((s) => s.file))] });
  }
  // Each line the plan hands the product's own screen to rebuild in HyperFrames (THE PLAN's ENGINE: the page snapshot its capture
  // saved) against what draws in its seconds: a HyperFrames beat plays there, or the line was built another way.
  const offDom = [];
  for (const d of Array.isArray(doms) ? doms : []) {
    const span = Array.isArray(lines) ? lines[d.line - 1] : null;
    const there = scenesIn(span);
    if (there && !there.some((s) => s.hf)) offDom.push({ ...d, span, files: [...new Set(there.map((s) => s.file))] });
  }
  // The plan's board kits (each line's kit and its layers) against what the film's seconds draw: a plan of many kits
  // drawn in a few has collapsed, whatever its mediums say (evidence for the review and the judge, never a pass of its own).
  const allScenes = scenes ? all.map(sceneOf) : [];
  const allKnown = allScenes.length > 0 && allScenes.every(Boolean);
  // (a kit counts as drawn where any scene calls it, or where a line planned in it plays a HyperFrames beat)
  const { planned: kitsPlanned, drawn: planDrawn } = kitsOf(script, (k) => allScenes.some((x) => x && !x.hf && kits.keysOf(k).some((y) => x.kit.includes(y))), (l, i) => (scenesIn(Array.isArray(lines) ? lines[i] : null) || []).some((x) => x.hf));
  const kitsDrawn = allKnown ? planDrawn : [];
  const verdicts = (Array.isArray(sidecar?.handoffs) ? sidecar.handoffs : []).filter((v) => v && typeof v.id === "string" && finite(v.t));
  const misses = verdicts.filter((v) => v.ok === false);
  const notes = allKnown ? [collapseNote("the film", { planned: kitsPlanned, drawn: kitsDrawn })].filter(Boolean) : [];
  const collapsed = notes.length > 0;
  const kitNotes = [];
  notes.push(...misses.map((v) => `${Math.floor(v.t)} s: the carried cut ${v.id} misses its mark: ${(Array.isArray(v.misses) ? v.misses : []).join("; ") || "the two sides do not meet"}`));
  // (a line whose swap out/treatment.md declares, lookprint.swapsOf, is the agent's call, said: counted, never noted)
  const said = new Set((Array.isArray(swaps) ? swaps : []).map((x) => x.line));
  for (const k of offKit.filter((x) => !said.has(x.line))) {
    const seconds = `${Math.floor(k.span.start)}-${Math.ceil(k.span.end)} s`;
    const drawnBy = `${k.files.length === 1 ? `its scene (${k.files[0]}) calls` : `its scenes (${k.files.join(", ")}) call`} none of it (${k.keys.join(", ")})`;
    const record = !k.rec ? "and out/steal.md records no kit it was built in instead, or why"
      : k.rec.kit === k.kit ? `though out/steal.md says it was built in ${k.kit}`
        : !k.rec.why ? `and out/steal.md names ${k.rec.kit} instead with no reason`
          : `and out/steal.md says ${k.rec.kit} (${k.rec.why}), which its scenes do not call either`;
    kitNotes.push(`${seconds}: line ${k.line} is planned in the ${k.kit} kit, ${drawnBy}, ${record}`);
    notes.push(kitNotes[kitNotes.length - 1]);
  }
  for (const m of offModel.filter((x) => !said.has(x.line))) notes.push(`${Math.floor(m.span.start)}-${Math.ceil(m.span.end)} s: line ${m.line}'s plan hands it the real 3D model of the thing (media/${m.models.join(", media/")}), and ${m.files.length === 1 ? `its scene (${m.files[0]}) never loads` : `its scenes (${m.files.join(", ")}) never load`} it: build the line on it (loadModel, its parts its own nodes: read its report with render.ts model), or say in out/treatment.md why it is swapped`);
  for (const d of offDom.filter((x) => !said.has(x.line))) notes.push(`${Math.floor(d.span.start)}-${Math.ceil(d.span.end)} s: line ${d.line} shows the product's own screen, and its plan hands it the page its capture saved (public/dom/${d.id}/) to rebuild live as a HyperFrames beat, and ${d.files.length === 1 ? `its scene (${d.files[0]}) plays` : `its scenes (${d.files.join(", ")}) play`} none: rebuild it in a beat (ENGINE.md section 13: its own faces, one action, the story's words in it), or say in out/treatment.md why it is swapped`);
  for (const p of offPlan.filter((x) => !said.has(x.line))) notes.push(`${Math.floor(p.span.start)}-${Math.ceil(p.span.end)} s: line ${p.line} is planned in ${p.medium}, and ${p.files.length === 1 ? `its scene (${p.files[0]}) draws` : `its scenes (${p.files.join(", ")}) draw`} it with none of that medium's kit (${BUILT_BY[p.medium][1]}): if the line is weaker for it, THE MEDIUMS' ${p.medium} kit is ${mediumByKey(p.medium)?.kit || BUILT_BY[p.medium][1]}`);
  // The lines whose plan names a camera move (push, dolly, pull back, travel, orbit) against the camera print in their seconds.
  const stood = Array.isArray(lines) && print ? script.flatMap((l, i) => {
    const said = MOVE_WORDS.exec(`${l?.technique || ""} ${l?.happens || ""} ${l?.camera || ""}`)?.[0], span = lines[i];
    return said && finite(span?.start) && finite(span?.end) && cameraStill(print, span) ? [{ line: i + 1, said, span }] : [];
  }) : [];
  const exit = [
    ...(collapsed ? [{ kind: "template", change: notes[0] }] : []),
    ...kitNotes.map((change) => ({ kind: "template", change })),
    ...stood.map((x) => ({ kind: "camera", seconds: Math.floor(x.span.start), change: `${Math.floor(x.span.start)}-${Math.ceil(x.span.end)} s: line ${x.line}'s plan names a camera move ("${x.said}") and the camera print is still there: build the move (the camera travels, with depth), or change the plan's line and say why` })),
  ];
  const stats = { kits: allKnown ? { planned: kitsPlanned.length, drawn: kitsDrawn.length } : null, drawnKits: allKnown ? kitsDrawn : null, tagged: false, mediums: 0, used: [], unbuilt: unbuilt.length, offPlan: offPlan.length, offKit: offKit.length, offModel: offModel.length, offDom: offDom.length, returns: 0, longest: 0, handoffs: verdicts.length, handoffMisses: misses.length, changesPer30: 0, engines: null };
  const cuts = script.slice(1).map((l, i) => ({ line: i + 2, ...changeOf(l) }));
  // the plan's cuts that carry something, with no hand-off checked (a sidecar that keeps the renderer's verdicts)
  const carried = cuts.filter((c) => c.carry);
  if (Array.isArray(sidecar?.handoffs) && !verdicts.length && carried.length) notes.push(`the film: its plan carries something across ${carried.length} cut${carried.length === 1 ? "" : "s"} (line${carried.length === 1 ? "" : "s"} ${list(carried.map((c) => String(c.line)))}), and the render checked no hand-off: declare each carried cut's Handoff beside it in src/timeline.ts and measure both sides (exitKeys and entryKeys, measureHandoff: ENGINE.md section 5), so the renderer checks that the carrier lands on its spot`);
  if (!all.length) return { notes, exit, short: false, flat: false, stats };
  const span = entries[entries.length - 1].end - entries[0].start;
  if (unbuilt.length) {
    const by = [...new Set(unbuilt.map((e) => e.medium))].map((m) => {
      const es = unbuilt.filter((e) => e.medium === m);
      const files = [...new Set(es.map((e) => sceneOf(e)?.file).filter(Boolean))];
      return `${named(es.map((e) => e.id))} say "${m}", but ${files.length === 1 ? `their scene (${files[0]}) uses` : `their scenes (${files.join(", ")}) use`} none of its kit (${BUILT_BY[m][1]})`;
    });
    notes.push(`the film: declared, not built: ${by.join("; ")}: they do not count as that medium; build each in its medium, or name the medium it is`);
  }
  stats.changesPer30 = span > 0 ? Math.round((entries.length / span) * 300) / 10 : 0;
  const flat = planned.length > 0 && span >= 10 && stats.changesPer30 < n.minChangesPer30;
  const pace = grammar?.changesPer30 ? `THE TARGET's picture (${grammar.films.filter((f) => f.changesPer30 !== null).map((f) => `${f.slug} ${f.changesPer30}`).join(", ")}) changes ${grammar.changesPer30[0]}-${grammar.changesPer30[1]} times every 30 s` : `in the hand-made films (the house norm: THE TARGET measured none) the picture (a new shot, medium, look or technique) changes about 8 times every 30 s, at least ${COUNTS.minChangesPer30}`;
  if (flat) notes.push(`the film: its picture changes ${stats.changesPer30} times every 30 s (${entries.length} timeline entries in ${span.toFixed(1)} s); ${pace}: where a line drags, its own beat and technique, joined by the cards THE PLAN names, moves it`);
  // (which engine draws each entry, read only when every entry's scene is known: the ledger's, never a rule)
  const known = scenes ? all.map(sceneOf) : [];
  if (known.length && known.every(Boolean)) stats.engines = { kit: known.filter((s) => !s.hf).length, hf: known.filter((s) => s.hf).length };

  const untagged = entries.filter((e) => !e.medium).map((e) => e.id);
  // (a "custom: <the picture>" entry is a medium of the plan's own, counted as one)
  const aMedium = (m) => MEDIUM_KEYS.includes(m) || customMedium(m);
  const unknown = entries.filter((e) => e.medium && !aMedium(e.medium));
  if (untagged.length === entries.length) {
    if (plannedSet.length) notes.push("the film: no timeline entry names its medium ({ medium: 'map' } on each entry in src/timeline.ts, the one its line takes in THE PLAN): the factory cannot see its journey across mediums");
    return { notes, exit, short: false, flat, stats };
  }
  stats.tagged = true;
  if (untagged.length) notes.push(`the film: ${untagged.length} timeline entr${untagged.length === 1 ? "y names" : "ies name"} no medium (${named(untagged)}): give each the medium its line takes`);
  if (unknown.length) notes.push(`the film: ${unknown.length === 1 ? "an entry's medium is" : `${unknown.length} entries' mediums are`} not one the factory knows (${named(unknown.map((e) => `${e.id}: "${e.medium}"`))}): name each as THE PLAN does (${MEDIUM_KEYS.join(", ")}, or "custom: <the picture>")`);

  const runs = runsOf(entries.filter((e) => aMedium(e.medium) && e.built !== false));
  const used = [...new Set(runs.map((r) => r.medium))];
  const left = new Set();
  let returns = 0;
  runs.forEach((r, i) => {
    if (i > 0) left.add(runs[i - 1].medium);
    if (left.has(r.medium)) returns++;
  });
  stats.mediums = used.length;
  stats.used = used;
  stats.returns = returns;
  stats.longest = runs.reduce((m, r) => Math.max(m, Math.round((r.end - r.start) * 10) / 10), 0);

  // (a film that collapsed to two or three kinds of picture where its plan moves through five or six has lost its plan,
  // unless THE TARGET holds one look: then fewer is closer to it)
  const short = plannedSet.length > 0 && n.minMediums > 1 && used.length < Math.ceil((plannedSet.length * 2) / 3);
  if (short) notes.unshift(`the film: it shows ${used.length} kind${used.length === 1 ? "" : "s"} of picture (${list(used)}), where its treatment moves through ${plannedSet.length} (${list(plannedSet)}): build each line in the medium its job takes, every cut carrying the object across`);
  const missing = planned.filter((p) => !used.includes(p.medium));
  const missingSet = [...new Set(missing.map((p) => p.medium))];
  if (missingSet.length && !short) notes.push(`the film: the treatment's ${list(missingSet.map((m) => `${m} (line ${missing.filter((p) => p.medium === m).map((p) => p.line).join(", ")})`))} never appear${missingSet.length === 1 ? "s" : ""} in its timeline`);
  return { notes, exit, short, flat, stats };
}

module.exports = { journeyNotes, kitsOf, deadStills, recordedKits, entriesOf, runsOf };
