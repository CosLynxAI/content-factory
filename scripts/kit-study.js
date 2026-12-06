#!/usr/bin/env node
/**
 * Studies a selected kit once into its parts, engine/kits/functions/<kit>.json, for builders who never see its demo: each
 * part its move and the kinds it takes (lib/kits.js MOVES, KINDS), its job as a relation, where it fails, its code (an HF
 * move, a file and function to port, a `kit <id> --alpha` element), what it composes with; then, for the audit only, the
 * demo's own particulars (carry, read by hfguard.js reskinNotes) and its look. A gold-study session (directorSession.ask,
 * config.js models.tasks) reads the kit's cards, their plates or strips and its code; the answer is checked here and sent
 * back once with its problems named, and a second failure writes nothing. Generator output: never edit a file by hand.
 *
 *   node scripts/kit-study.js <kit> ...          those kits (a kit as `node run.js kits` names it in its mark column)
 *   node scripts/kit-study.js --all [--force]    every selected kit in batches of 4; studied and unchanged kits skipped
 */
const fs = require("fs");
const path = require("path");
const K = require("../lib/kits");
const { parseJson } = require("../lib/util/json");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "engine", "kits", "functions");
const HFKIT = path.join(ROOT, "lib", "util", "hf-kit", "hfkit.js");
const ENGINE = path.join(ROOT, "engine", "src", "engine");
const CAPS = { job: 18, fails: 24, look: 30 };
const BATCH = 4;

const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const words = (s) => String(s || "").split(/\s+/).filter(Boolean).length;
// (a coverage name matched as a builder would read it: "type window" is typeWindow, "HF.rack" is rack)
const squash = (s) => String(s).toLowerCase().replace(/^hf\./, "").replace(/[^a-z0-9]/g, "");
const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");

/** The hfkit.js header (the move list a builder reads) and every HF.<fn> the kit defines. */
function hfkit() {
  const src = read(HFKIT), header = src.slice(0, src.indexOf("*/") + 2);
  return { header, fns: new Set([...src.matchAll(/\bHF\.(\w+)\s*=/g), ...header.matchAll(/\bHF\.(\w+)/g)].map((m) => m[1])) };
}

/**
 * What kit `kit`'s study must cover, each named once: [{ name, from }], every CALLS item, MOVE function and ALSO IN THIS
 * MODULE call (its backticked names) of its cards, and every HF move a card names that no other kit's card owns (the
 * catch-all prose: a move studied nowhere stays catch-all). PLUMBING and the capitalised tables (HF.EASE) are no parts.
 */
function entriesOf(kit, { cards = K.cardsOf(kit), index = K.moveIndex() } = {}) {
  const out = new Map();
  const add = (name, from) => { const k = squash(name); if (k && !out.has(k)) out.set(k, { name, from }); };
  for (const id of cards) {
    const t = K.cardText(id);
    for (const item of (/^CALLS: (.*)$/m.exec(t)?.[1] || "").split(/,\s*/)) if (item && !/^\(.*\)$/.test(item.trim())) add(item.trim(), `${id} CALLS`);
    for (const m of t.matchAll(/^MOVE \(HF\.(\w+)/gm)) add(`HF.${m[1]}`, `${id} MOVE`);
    // shortcut: ALSO entries are its backticked names only; an unticked call in its prose is not required, tick it on the card to require it
    for (const m of (/^ALSO IN THIS MODULE[^:]*: (.*)$/m.exec(t)?.[1] || "").matchAll(/`([A-Za-z_$][\w$.]*)/g)) add(m[1], `${id} ALSO`);
    for (const m of t.matchAll(/\bHF\.([a-z]\w*)/g)) {
      const owner = index.own[m[1]];
      if (!K.PLUMBING.has(m[1]) && !(owner && K.choiceOf(owner)?.kit !== kit)) add(`HF.${m[1]}`, `${id} names it`);
    }
  }
  return [...out.values()];
}

/** Every exported name of the engine's modules: { name: "engine/src/engine/<file>" } (the first file that exports it). */
function exportIndex(dir = ENGINE, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "vendor" && e.name !== "glsl") exportIndex(f, out); continue; }
    if (!/\.ts$/.test(e.name) || /\.d\.ts$/.test(e.name)) continue;
    for (const m of read(f).matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class|type|interface)\s+([A-Za-z_$][\w$]*)/gm)) out[m[1]] ??= rel(f);
  }
  return out;
}

/** The kit's code as the study reads it: its scene files whole, and where each name they import from the engine is. */
function codeOf(kit) {
  const scenes = K.scenesOf(kit), idx = exportIndex();
  const names = [...new Set(scenes.flatMap((f) => [...read(f).matchAll(/^import\s+\{([^}]*)\}\s+from\s+'\.\.\/engine\/[^']+'/gm)].flatMap((m) => m[1].split(",").map((s) => s.replace(/^\s*type\s+/, "").trim().split(/\s+as\s+/)[0]))))].filter((n) => idx[n]);
  return { scenes: scenes.map((f) => ({ file: rel(f), text: read(f) })), where: names.map((n) => `${idx[n]} ${n}`) };
}

/** Each card's text, a line any earlier card already gave said as "(as above)": the cards of one scene share their CALLS. */
function cardsText(cards) {
  const seen = new Set();
  return cards.map((id) => K.cardText(id).split("\n").map((l) => (l.length > 80 && seen.has(l) ? `${l.split(":")[0]}: (as above)` : (seen.add(l), l))).join("\n")).join("\n\n");
}

/** One picture a card: its motion strip where its point is time, else its plate (9:16). */
const imagesOf = (cards) => cards.map((id) => K.stripOf(id, "9:16") || path.join(K.PLATES, `${id}.jpg`)).filter((f) => fs.existsSync(f));

const TASK = ({ kit, entries }) => `Study kit ${kit} for builders who will never see its demo. Its cards are below; its plates and motion strips are your images, one a card in the cards' order; its code follows the cards. List its parts: each thing it can do that a beat could use alone or inside another kit's frame. Cover every entry of THE ENTRIES in a part's "covers" (its name as given), or name it in "not_parts" as {"call", "why"}.

Per part: "part" (a short id, lowercase), "move" (one of ${K.MOVES.join(", ")}), "takes" (of ${K.KINDS.join(", ")}), "job" (at most ${CAPS.job} words, as "the viewer notices <what> because <relation>": no colour, face, ground, layout or demo word), "fails" (when it reads wrong and the plain cut or hold that does better, at most ${CAPS.fails} words), "code" (references joined by " | ": "HF.<fn>" for a move of lib/util/hf-kit/hfkit.js, "<file> <name>" for a file and the function in it to port, from THE CODE's list, or "kit <card id> --alpha" for the kit rendered as one element), "composes" (what it can ride or carry, from any kit or the beat's own material, a few short strings: never the order its demo plays in or the moves its demo pairs it with), "covers" (the entries it answers). Then, for the audit only, never shown to a builder: "carry" (the demo's own particulars, each copied exactly from a card's RECIPE or PLATE line: its phrases, names, picture files, faces and hex colours, what a page holds only by copying the demo, never a lone common word) and "look" (its layout and order, at most ${CAPS.look} words).

Answer with one JSON object alone: {"parts": [...], "not_parts": [...]}.

THE ENTRIES (${entries.length}): ${entries.map((e) => e.name).join("; ")}`;

/** The problems of a study's answer `a` for kit `kit` ([] when it holds). */
function check(a, kit, { entries = entriesOf(kit), cards = K.cardsOf(kit), hf = hfkit(), faces = faceNames() } = {}) {
  const problems = [], parts = Array.isArray(a?.parts) ? a.parts : [], not = Array.isArray(a?.not_parts) ? a.not_parts : [];
  if (!parts.length) return ["no parts"];
  const demo = cards.map((id) => K.cardText(id).split("\n").filter((l) => /^(RECIPE|PLATE)\b/.test(l)).join("\n")).join("\n");
  const seen = new Set();
  for (const p of parts) {
    const at = `part ${p?.part || "(no id)"}`;
    if (!/^[a-z][a-z0-9-]*$/.test(String(p?.part || ""))) problems.push(`${at}: its id must be lowercase letters, digits and hyphens`);
    if (seen.has(p?.part)) problems.push(`${at}: twice`);
    seen.add(p?.part);
    if (!K.MOVES.includes(p?.move)) problems.push(`${at}: move "${p?.move}" is not one of ${K.MOVES.join(", ")}`);
    const takes = Array.isArray(p?.takes) ? p.takes : [];
    if (!takes.length || takes.some((x) => !K.KINDS.includes(x))) problems.push(`${at}: takes must be one or more of ${K.KINDS.join(", ")}`);
    for (const [f, cap] of Object.entries(CAPS)) if (words(p?.[f]) > cap) problems.push(`${at}: ${f} is ${words(p[f])} words (${cap} at most)`);
    if (!/^the viewer notices .+ because .+/i.test(String(p?.job || ""))) problems.push(`${at}: job must read "the viewer notices <what> because <relation>"`);
    if (!String(p?.fails || "").trim()) problems.push(`${at}: no fails`);
    for (const f of ["composes", "covers", "carry"]) if (!Array.isArray(p?.[f])) problems.push(`${at}: ${f} must be a list`);
    const job = String(p?.job || "");
    if (/#[0-9a-f]{3,8}\b/i.test(job)) problems.push(`${at}: its job holds a hex colour`);
    const face = faces.find((x) => job.toLowerCase().includes(x.toLowerCase()));
    if (face) problems.push(`${at}: its job names the face ${face}`);
    for (const c of Array.isArray(p?.carry) ? p.carry : []) {
      if (!demo.includes(String(c))) problems.push(`${at}: carry "${c}" is not in any card's RECIPE or PLATE line (copy it exactly)`);
      if (K.carryOf({ carry: [c] }).length && job.toLowerCase().includes(String(c).toLowerCase())) problems.push(`${at}: its job holds the demo's "${c}"`);
    }
    const refs = String(p?.code || "").split("|").map((s) => s.trim()).filter(Boolean);
    if (!refs.length) problems.push(`${at}: no code`);
    for (const r of refs) {
      let m;
      if ((m = /^HF\.(\w+)/.exec(r))) { if (!hf.fns.has(m[1])) problems.push(`${at}: HF.${m[1]} is no move of hfkit.js`); }
      else if ((m = /^kit ([\w-]+)/.exec(r))) { if (!K.cardText(m[1])) problems.push(`${at}: kit ${m[1]} is no card`); }
      else if ((m = /^(\S+\.\w+) ([\w$.]+)/.exec(r))) { const t = read(path.join(ROOT, m[1])); if (!t) problems.push(`${at}: no file ${m[1]}`); else if (!t.includes(m[2].split(".")[0])) problems.push(`${at}: ${m[1]} has no ${m[2]}`); }
      else problems.push(`${at}: code "${r}" is none of HF.<fn>, <file> <name>, kit <id> --alpha`);
    }
  }
  const covered = new Set([...parts.flatMap((p) => (Array.isArray(p?.covers) ? p.covers : [])), ...not.map((n) => n?.call)].map(squash));
  const missing = entries.filter((e) => !covered.has(squash(e.name)));
  if (missing.length) problems.push(`not covered and not in not_parts: ${missing.map((e) => e.name).join("; ")}`);
  for (const n of not) if (!String(n?.why || "").trim()) problems.push(`not_parts ${n?.call}: no why`);
  return problems;
}

function faceNames() { try { return JSON.parse(read(path.join(ROOT, "engine", "fonts", "fonts.json"))).faces.map((f) => f.face).filter((f) => f.length > 3); } catch { return []; } }

/** The kit's study written to engine/kits/functions/<kit>.json: the file, or throws with why nothing was written. */
async function study(kit, { ask = require("../lib/directorSession").ask } = {}) {
  const cards = K.cardsOf(kit);
  if (!cards.length) throw new Error(`no card is marked into the kit ${kit} (node run.js kits: the mark column)`);
  const entries = entriesOf(kit, { cards }), code = codeOf(kit), hf = hfkit();
  const prompt = [`THE CARDS (${cards.join(", ")}):\n${cardsText(cards)}`,
    `THE CODE: the HF moves (lib/util/hf-kit/hfkit.js, its header):\n${hf.header}`,
    ...code.scenes.map((s) => `===== ${s.file} =====\n${s.text}`),
    `Where each name the scenes import is (a "<file> <name>" code reference):\n${code.where.join("\n")}`].join("\n\n");
  const system = TASK({ kit, entries }), imageFiles = imagesOf(cards), timeoutMs = 40 * 60 * 1000;
  let answer = parseJson(await ask("gold-study", { system, prompt, imageFiles, timeoutMs })) || {};
  let problems = check(answer, kit, { entries, cards, hf });
  if (problems.length) {
    answer = parseJson(await ask("gold-study", { system, prompt: `${prompt}\n\nYour last answer:\n${JSON.stringify(answer)}\n\nIt does not hold:\n- ${problems.join("\n- ")}\n\nAnswer again with the whole JSON object, every problem fixed.`, imageFiles, timeoutMs })) || {};
    problems = check(answer, kit, { entries, cards, hf });
  }
  if (problems.length) throw new Error(`kit ${kit}: the study failed its checks twice, nothing written:\n- ${problems.join("\n- ")}`);
  const keep = ["part", "move", "takes", "job", "fails", "code", "composes", "covers", "carry", "look"];
  const out = { kit, cards, hash: K.studyHash(kit), parts: answer.parts.map((p) => Object.fromEntries(keep.map((k) => [k, p[k]]))), not_parts: (answer.not_parts || []).map((n) => ({ call: n.call, why: n.why })) };
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${kit}.json`);
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
  return file;
}

async function main(argv) {
  const all = argv.includes("--all"), force = argv.includes("--force");
  const kits = all ? [...K.moveIndex().kits].sort().filter((k) => force || K.functionsOf(k)?.hash !== K.studyHash(k)) : argv.filter((a) => !a.startsWith("--"));
  if (!kits.length) { console.log(all ? "every selected kit is studied and unchanged (--force to study again)" : "usage: node scripts/kit-study.js <kit> ... | --all [--force]"); return 0; }
  let failed = 0;
  for (let i = 0; i < kits.length; i += BATCH) {
    const batch = kits.slice(i, i + BATCH);
    console.log(`studying ${batch.join(", ")} (${i + batch.length} of ${kits.length})`);
    for (const r of await Promise.allSettled(batch.map((k) => study(k)))) {
      if (r.status === "fulfilled") console.log(`wrote ${rel(r.value)}`);
      else { failed++; console.error(String(r.reason?.message || r.reason)); }
    }
  }
  return failed ? 1 : 0;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e?.stack || e); process.exit(1); });

module.exports = { entriesOf, check, codeOf, cardsText, imagesOf, TASK, study };
