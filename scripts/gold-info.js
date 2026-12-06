/**
 * An info reel (node run.js --gold <url> --kind info|both): it explains an idea, and the idea becomes edits to the factory's
 * knowledge, never a library entry ("reels the owner sends to explain an idea: study, implement, delete"). An agent reads the
 * factory's map (docs/ARCHITECTURE.md and the file list), picks the files where the idea belongs, reads them and proposes
 * exact edits; each must match its file once and leave a .js file that still parses and its code unchanged; a second
 * reading drops what contradicts a rule, a third what the craft already carries. scripts/gold-intake.js then writes the
 * edits to the knowledge files (ALLOWED) and leaves every other one as a proposal for the owner.
 */
const vm = require("vm");
const { parseJson } = require("../lib/util/json");
const { sharedRun, untrusted } = require("./gold-intake");

// (each reading one gold-study session, lib/directorSession.js ask: every one answers one JSON object)
const text = (s) => s;
async function chat({ system, content }) {
  try { return parseJson(await require("../lib/directorSession").ask("gold-study", { system: `${system}\n\nAnswer with the JSON object only.`, prompt: content.join("\n\n"), timeoutMs: 30 * 60 * 1000 })) || {}; } catch (e) {
    if (e?.code === "ABORTED") throw e;
    return {};
  }
}
const direction = (note) => String(note || "").trim()
  ? `THE OWNER'S DIRECTION (from the factory's owner, who sent this reel; follow it: it says what to focus on, which part of the reel matters, or what to take from it)\n${String(note).trim()}`
  : "THE OWNER'S DIRECTION: none given; judge for yourself what matters most in this reel.";

// Where an idea may land: what an agent reads, the skills' steps, the stage code, the craft cards, the kit cards and the
// engine's guide. Not docs/: no stage reads them, so a lesson there changes nothing.
const EDITABLE = /^(lib\/[^/]+\.js|lib\/studio\/[^/]+\.js|library\/craft\/[^/]+\.(md|json)|engine\/ENGINE\.md|engine\/kits\/[^/]+\.md|\.agents\/skills\/[^/]+\/[^/]+\.md)$/;
// What the intake writes by itself: the craft's cards and techniques. An edit anywhere
// else (a skill's step, a kit card, a prompt in lib/, the engine's guide, the craft's README) is a proposal the owner
// approves first.
const ALLOWED = /^library\/craft\/(devices|menu|techniques)\.json$/;
const MAX_FILES = 6;
const MAX_FILE_CHARS = 120_000;
// The words one edit may add: a lesson is a sentence or two (a craft card, a whole JSON entry, is longer).
const MAX_ADDED = { text: 60, json: 160 };

/** A .js file read once: `text`, its string and template literals' text; `code`, the rest but comments and whitespace, each literal one \u0001. */
function scan(src) {
  const s = String(src);
  let out = "", code = "";
  const subs = []; // brace depth inside each open ${...}
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") { const j = s.indexOf("\n", i); i = j < 0 ? s.length : j; continue; }
    if (c === "/" && s[i + 1] === "*") { const j = s.indexOf("*/", i + 2); i = j < 0 ? s.length : j + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < s.length && s[j] !== c && s[j] !== "\n") j += s[j] === "\\" ? 2 : 1;
      out += `${s.slice(i + 1, j)}\n`;
      code += "\u0001";
      i = j + 1;
      continue;
    }
    if (c === "`" || (c === "}" && subs.at(-1) === 0)) {
      if (c === "}") subs.pop();
      let j = i + 1;
      while (j < s.length && s[j] !== "`" && !(s[j] === "$" && s[j + 1] === "{")) j += s[j] === "\\" ? 2 : 1;
      out += `${s.slice(i + 1, j)}\n`;
      code += "\u0001";
      if (s[j] === "$") { subs.push(0); i = j + 2; } else i = j + 1;
      continue;
    }
    if (subs.length && c === "{") subs[subs.length - 1]++;
    if (subs.length && c === "}") subs[subs.length - 1]--;
    if (!/\s/.test(c)) code += c;
    i++;
  }
  return { text: out, code };
}

/** The text an agent can read in a .js file: its string and template literals (comments and code left out), joined. */
const literalsOf = (src) => scan(src).text;
/** A .js file's code without comments, whitespace or the literals' text; literals joined by , or + count as one, so a new list item leaves it as it was. */
const codeOf = (src) => scan(src).code.replace(/\u0001(?:[,+]\u0001)+/g, "\u0001");

/** What an edit adds: its replace text past what it shares with its find text at both ends. */
function addedText(find, replace) {
  let a = 0;
  while (a < find.length && find[a] === replace[a]) a++;
  let b = 0;
  while (b < find.length - a && b < replace.length - a && find[find.length - 1 - b] === replace[replace.length - 1 - b]) b++;
  return replace.slice(a, replace.length - b);
}

const wordCount = (t) => (String(t).match(/[\p{L}\p{N}']+/gu) || []).length;

const PRINCIPLES = `The owner's principles, which every edit keeps:
- Agents get goals and context, never point-to-point steps. Write what a stage should achieve and why (the viewer, the bar, the evidence), and leave the how to the agent. Never script its moves one by one.
- Never turn one reel's device into a hard rule. A reel shows one way to reach a goal; the lesson is the goal and the reason it works, offered as craft an agent may choose, never a requirement, a count or a banned alternative drawn from one example.
- No subject words in code. The factory serves any channel: its channel, subject and reel form come from config.js. Never write a topic, a niche, a brand, a creator or this reel's subject into a prompt or rule; write the craft in general terms.
- Change the fewest lines that carry the idea, in the place the code already says such a lesson belongs, in the voice and density of the text around it. Prefer extending an existing rule or sentence over adding a section. Never delete a rule to make room.
- Never name this reel, its creator, its address or its caption in the factory: the reel is deleted after this study and never enters the library.
- The factory's existing rules win. Before writing, find every rule in the given files on the same subject (what the screen carries, what the voice says, pacing, type, the bar), bans included. A lesson that contradicts one is either fitted beside it (when it serves a different case, say which) or left out, and the reasoning says so. Never weaken, reverse or quietly route around a rule.
- One idea, one place. Put the lesson where its stage reads it, once. Never repeat the same idea across several files or rules.
- Keep every existing sentence as it reads. The factory's tests pin some prompt lines word for word, so add a sentence beside a line rather than rewriting it.`;

const PICK = `You maintain the prompts and craft rules of a content factory that makes short-form reels with code for brands and channels, in whatever form each channel sets (explainers, product reels, launch stories, true stories, music-only showreels; no camera, no face, no AI images). The owner sent a reel that explains an idea the factory should learn. You are given the reel's study and the factory's map: its architecture document and the list of files you may edit.

${PRINCIPLES}

Where a lesson lands depends on what it is:
- an idea about what a stage should aim for (the topic, the writer's story, the hook, the judge's bar, the research): that stage's prompt in lib/, where the architecture says the stage is built;
- a story device the writer may choose (a hook, an arc, a turn, a payoff, a close): a card in library/craft/devices.json;
- a visual, motion or sound technique the film agent may choose: an entry in library/craft/techniques.json (or a card in menu.json); a number or a cause that governs one decision (pace, timing, reading) goes in the skill step that makes it (.agents/skills/<skill>/*.md), the kit card it times (engine/kits/<kit>.md), or a transition card in library/craft/cuts.json;
library/craft/README.md (below) gives every card's fields and limits. A reel far from the factory's format (landscape, no voice, a short test) can still teach a move: take the move and the reason it works, never the format.

Choose the files where the idea belongs, at most ${MAX_FILES}, most important first, and say for each what you expect to change there. Read the study's section 5 (what it teaches), 6 (its measured moments) and What makes it work against the factory as it is: a lesson the factory already carries is no edit. If the reel teaches nothing the factory should change, say so with an empty list.

Answer with one JSON object: {"files": [{"path", "why"}], "lesson": "the idea in two or three sentences, in general terms"}.`;

const EDIT = `You maintain the prompts and craft rules of a content factory that makes short-form reels with code for brands and channels, in whatever form each channel sets (explainers, product reels, launch stories, true stories, music-only showreels; no camera, no face, no AI images). The owner sent a reel that explains an idea the factory should learn. You are given the reel's study, the lesson drawn from it, and the full text of the files where it belongs.

${PRINCIPLES}

Propose the edits as exact replacements: "find" is a passage copied character for character from one file (long enough to occur exactly once in it, short enough to be only what changes plus a little context), "replace" is that passage as it should read. In a .js file, edit only the text an agent reads (the strings and template literals a prompt is built from), never a code comment: no model ever sees a comment, so a lesson put there changes nothing. Keep the code valid: mind template literals, quotes and escapes. No edit may add the reel's address, its creator or its subject. Each edit adds at most ${MAX_ADDED.text} words (a craft card in a .json file, written to the README's fields and limits, at most ${MAX_ADDED.json}); no two edits say the same thing, and none says what the files already say. Place each addition in the rule or section whose subject it is, and read that whole rule first: an addition must not allow what a clause of it forbids. Every claim in an edit is one the study shows the reel doing, and its "why" names the measured moments (their ids and seconds) or sound onsets it comes from: a card field the reel gives no evidence for (a timing, a count, a look) is "none", never a value invented to fill it (PRs #24 and #27 invented a hold of 1 s and a set held 2-3 s).

Answer with one JSON object: {"title": "a pull request title under 80 characters", "reasoning": "a few paragraphs for the owner: what the reel teaches, why the factory needs it, why these places and not others, and what you chose not to change", "edits": [{"path", "find", "replace", "why"}]}. An empty edits list (with the reasoning saying why) is a valid answer.`;

/**
 * The texts the factory's tests pin word for word in each given file: every plain string literal of 24+ characters in
 * tests/*.test.js (no escapes, no ${}) that occurs in that file. An edit that changes one fails the factory's suite.
 */
function pinsOf(originals, testTexts) {
  const literals = new Set();
  for (const t of testTexts) for (const m of String(t).matchAll(/"([^"\\\n]{24,})"|'([^'\\\n]{24,})'|`([^`\\$]{24,})`/g)) literals.add(m[1] ?? m[2] ?? m[3]);
  return Object.fromEntries(Object.entries(originals).map(([p, text]) => [p, [...literals].filter((l) => text.includes(l))]));
}

/** The edits applied to their files: {files: {path: new text}, problems: [lines]} (an edit that does not apply is a problem). */
function applyEdits(edits, originals, { forbidden = [], pins = {} } = {}) {
  const files = {};
  const problems = [];
  const added = [];
  for (const [i, e] of (Array.isArray(edits) ? edits : []).entries()) {
    const at = `edit ${i + 1} (${e?.path})`;
    if (!EDITABLE.test(String(e?.path)) || !(e.path in originals)) { problems.push(`${at}: not one of the files you were given`); continue; }
    if (typeof e.find !== "string" || !e.find || typeof e.replace !== "string" || e.find === e.replace) { problems.push(`${at}: find and replace must be two different non-empty texts`); continue; }
    const now = files[e.path] ?? originals[e.path];
    const n = now.split(e.find).length - 1;
    if (n !== 1) { problems.push(`${at}: its find text occurs ${n} times in the file (it must occur exactly once)`); continue; }
    const bad = forbidden.find((w) => w && e.replace.toLowerCase().includes(w.toLowerCase()) && !e.find.toLowerCase().includes(w.toLowerCase()));
    if (bad) { problems.push(`${at}: it writes "${bad}" (the reel's address, id or creator) into the factory`); continue; }
    const add = addedText(e.find, e.replace);
    const cap = e.path.endsWith(".json") ? MAX_ADDED.json : MAX_ADDED.text;
    if (wordCount(add) > cap) { problems.push(`${at}: it adds ${wordCount(add)} words (${cap} at most): a lesson is the goal and why it works in a sentence or two, never one reel's recipe step by step`); continue; }
    // One idea, one place: never the same words in two edits, nor words the given files already carry.
    const twin = added.find((x) => sharedRun(add, x.add, 8));
    if (twin) { problems.push(`${at}: it repeats edit ${twin.n}'s words ("${sharedRun(add, twin.add, 8)}"): put the idea in one place`); continue; }
    const echo = e.path.endsWith(".json") ? "" : Object.values(originals).map((o) => sharedRun(add, o, 10)).find(Boolean);
    if (echo) { problems.push(`${at}: the factory already says "${echo}": a lesson it carries is no edit`); continue; }
    added.push({ n: i + 1, add });
    files[e.path] = now.replace(e.find, () => e.replace);
  }
  for (const [p, t] of Object.entries(files)) {
    const broken = (pins[p] || []).find((pin) => !t.includes(pin));
    if (broken) { problems.push(`${p}: an edit changes text the factory's tests pin word for word ("${broken.slice(0, 160)}"): leave it exactly as it reads and add beside it`); delete files[p]; continue; }
    if (p === "engine/ENGINE.md" && t.split("\n").some((l) => l.length >= 800)) { problems.push(`${p}: a line reaches 800 characters (tests/engine.test.js): split it`); delete files[p]; continue; }
    if (p.endsWith(".json")) {
      try { JSON.parse(t); } catch (e) { problems.push(`${p}: the edited file is no longer valid JSON (${e.message})`); delete files[p]; }
      continue;
    }
    if (!p.endsWith(".js")) continue;
    // (compiled, never run: a syntax check of the CommonJS module as Node wraps it)
    try { new vm.Script(`(function (exports, require, module, __filename, __dirname) {${t}\n})`, { filename: p }); } catch (e) { problems.push(`${p}: the edited file no longer parses (${e.message})`); delete files[p]; continue; }
    // The reel's caption and transcript reach the model: an edit may change what an agent reads, never what the code
    // does, which the factory's CI runs on the PR.
    if (codeOf(t) !== codeOf(originals[p])) { problems.push(`${p}: an edit changes its code, not only the text inside its strings: change only what is between the quotes`); delete files[p]; continue; }
    // (a lesson in a comment changes nothing: no model reads one)
    if (literalsOf(t) === literalsOf(originals[p])) { problems.push(`${p}: its edits change no text an agent reads (only comments or code): put the lesson in the prompt's strings`); delete files[p]; }
  }
  return { files, problems };
}

const REVIEW = `You review proposed edits to the prompts and craft rules of a content factory that makes short-form reels with code for brands and channels, in whatever form each channel sets (explainers, product reels, launch stories, true stories, music-only showreels), before they reach the owner. You are given the lesson, the full text of the files and the edits.

${PRINCIPLES}

Judge each edit on its own. First read the whole rule, paragraph or prompt section it extends, and the rules on the same subject elsewhere in the given files. Drop an edit when it:
- contradicts, weakens or works around any rule already in the given files (read them whole, bans included), including a clause of the very rule it extends (a rule that narrows or forbids what the addition allows); name that clause in the reason;
- sits in a rule or section about something else (a render rule given a story lesson, a pacing rule given a type lesson);
- repeats an idea another kept edit or an existing rule already carries;
- turns this one reel's device into a requirement, a count or a banned alternative;
- scripts an agent's moves step by step instead of giving the goal and why;
- writes a subject, a niche, a brand or a creator into the factory.
Keep it when it adds craft the factory lacks, offered as a choice, in the place its stage reads.

Answer with one JSON object: {"verdicts": [{"edit": 1, "keep": true, "reason": "one sentence"}]}, one verdict per edit, numbered from 1 in the order given.`;

// The craft the factory already carries, matched by meaning: a paraphrased rule or card is one the 10-word
// check could not see.
const CRAFT = ["library/craft/devices.json", "library/craft/menu.json", "library/craft/techniques.json"];
const CARRIED = `You check whether a content factory already carries an idea. Each proposed addition below is listed with the factory's nearest existing cards and rules. An addition is carried when an existing card or rule already offers the same move for the same goal, in any words; it is new only when it gives an agent a choice the factory lacks (a different move, or the same move for a goal no card names). Answer with one JSON object: {"edits": [{"edit": 1, "carried": true or false, "by": "the id or rule that already says it, or empty", "reason": "one sentence"}]}, one entry per addition, numbered as given.`;

/** The factory's craft cards and rules as one-line entries ("id: name: line"), each with its content words. */
function craftEntries(texts) {
  const out = [];
  for (const [p, t] of Object.entries(texts)) {
    if (p.endsWith(".json")) {
      let list = [];
      try { list = JSON.parse(t); } catch { /* an unreadable file adds nothing */ }
      for (const c of Array.isArray(list) ? list : []) if (c?.id) out.push(`${c.id}: ${[c.name, c.line || c.for, c.build].filter(Boolean).join(": ")}`);
    } else for (const l of String(t).split("\n")) if (/^\s*(\d+\.|[-*]) \S/.test(l) && l.length > 40) out.push(`${p}: ${l.trim()}`);
  }
  return out;
}

const content = (t) => new Set((String(t).toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !/^(that|this|with|from|each|when|then|than|into|onto|over|what|which|their|there|they|them|only|also|more|most|while|where|every|never|once|reel|beat|beats)$/.test(w)));
/** The `n` entries sharing the most content words with `added`. */
function nearest(added, entries, n = 10) {
  const a = content(added);
  return entries.map((e) => [e, [...content(e)].filter((w) => a.has(w)).length]).filter(([, k]) => k > 0).sort((x, y) => y[1] - x[1]).slice(0, n).map(([e]) => e);
}

/** The edits whose idea the factory already carries, by a model's reading: {kept, dropped} as reviewed() gives them. */
async function notCarried(edits, entries) {
  if (!edits.length) return { kept: [], dropped: [] };
  const listed = edits.map((e, i) => `Addition ${i + 1} (${e.path}):\n${addedText(e.find, e.replace)}\nNearest in the factory:\n${nearest(addedText(e.find, e.replace), entries).map((x) => `- ${x.slice(0, 400)}`).join("\n") || "- (none)"}`).join("\n\n");
  const r = await chat({ system: CARRIED, json: true, maxTokens: 20_000, content: [text(listed)] });
  return reviewed(edits, (Array.isArray(r.edits) ? r.edits : []).map((v) => ({ edit: v?.edit, keep: v?.carried !== true, reason: `already carried${v?.by ? ` by ${v.by}` : ""}: ${v?.reason || ""}` })));
}

/** The review's verdicts on the edits: the kept ones and the dropped ones, each dropped with its reason. */
function reviewed(edits, verdicts) {
  const list = Array.isArray(edits) ? edits : [];
  const by = new Map((Array.isArray(verdicts) ? verdicts : []).map((v) => [Number(v?.edit), v]));
  const kept = [];
  const dropped = [];
  list.forEach((e, i) => (by.get(i + 1)?.keep === false ? dropped.push({ ...e, reason: String(by.get(i + 1).reason || "") }) : kept.push(e)));
  return { kept, dropped };
}

/**
 * The info reel's PR content from its analysis: {title, body, files: [{path, content}], lesson}, or files [] when the
 * model finds nothing to change. `repo` is the factory (read, files). Two rounds at most when edits do not apply.
 */
async function infoEdits({ analysis, transcript = "", note, repo, forbidden, url, notes = "" }) {
  const all = (await repo.files()).filter((p) => EDITABLE.test(p)).sort();
  const map = (await repo.read("docs/ARCHITECTURE.md")) || "";
  const craft = (await repo.read("library/craft/README.md")) || "";
  const study = `${untrusted("REEL STUDY", analysis)}\n\n${direction(note)}`;
  const pick = await chat({ system: PICK, json: true, maxTokens: 30_000, content: [text(`${study}\n\nThe factory's architecture:\n${map.slice(0, 60_000)}\n\nlibrary/craft/README.md:\n${craft.slice(0, 20_000)}\n\nFiles you may edit:\n${all.join("\n")}`)] });
  const chosen = [...new Set((pick.files || []).map((f) => f?.path).filter((p) => all.includes(p)))].slice(0, MAX_FILES);
  const lesson = String(pick.lesson || "").trim();
  if (!chosen.length) return { title: "", body: lesson, files: [], lesson };
  const originals = {};
  for (const p of chosen) originals[p] = (await repo.read(p)) ?? "";
  const testTexts = [];
  for (const p of (await repo.files()).filter((x) => /^tests\/[^/]+\.test\.js$/.test(x))) testTexts.push((await repo.read(p)) ?? "");
  const pins = pinsOf(originals, testTexts);
  // (a craft card is written to the README's fields and limits, so the README comes with any craft file)
  const readme = chosen.some((p) => p.startsWith("library/craft/")) && !chosen.includes("library/craft/README.md") ? [`===== library/craft/README.md (for reference, not to edit) =====\n${craft}`] : [];
  const given = [...chosen.map((p) => `===== ${p} =====\n${originals[p].slice(0, MAX_FILE_CHARS)}`), ...readme].join("\n\n");
  const why = (pick.files || []).filter((f) => chosen.includes(f?.path)).map((f) => `- ${f.path}: ${f.why}`).join("\n");
  const content = [text(`${study}\n\nThe lesson: ${lesson}\n\nWhy these files:\n${why}\n\n${given}`)];
  let out = await chat({ system: EDIT, json: true, maxTokens: 30_000, content });
  let applied = applyEdits(out.edits, originals, { forbidden, pins });
  if (applied.problems.length) {
    out = await chat({ system: EDIT, json: true, maxTokens: 30_000, content: [...content, text(`Your last answer:\n${untrusted("LAST ANSWER", JSON.stringify(out))}\n\nThese edits could not be applied:\n- ${applied.problems.join("\n- ")}\n\nAnswer again with the whole JSON object, every edit fixed.`)] });
    applied = applyEdits(out.edits, originals, { forbidden, pins });
  }
  if (applied.problems.length) throw new Error(`the proposed edits do not apply: ${applied.problems.join("; ")}`);
  // (a second reading, against the factory's own rules: an edit that contradicts one never reaches the owner)
  const proposed = (out.edits || []).map((e, i) => `Edit ${i + 1}, ${e.path}:\nFIND:\n${e.find}\nREPLACE:\n${e.replace}\nWHY: ${e.why || ""}`).join("\n\n");
  const review = await chat({ system: REVIEW, json: true, maxTokens: 30_000, content: [text(`The lesson: ${lesson}\n\n${given}\n\nThe edits:\n${proposed}`)] });
  const first = reviewed(out.edits, review.verdicts);
  const craftTexts = {};
  for (const p of CRAFT) craftTexts[p] = (await repo.read(p)) ?? "";
  const second = await notCarried(first.kept, craftEntries(craftTexts));
  const [kept, dropped] = [second.kept, [...first.dropped, ...second.dropped]];
  const dropNote = dropped.length ? `\n\n## Dropped by the review\n\n${dropped.map((e) => `- \`${e.path}\`: ${e.reason}`).join("\n")}` : "";
  if (!kept.length) return { title: "", body: `${lesson}${dropNote}`, files: [], lesson };
  applied = applyEdits(kept, originals, { forbidden, pins });
  if (applied.problems.length) throw new Error(`the reviewed edits do not apply: ${applied.problems.join("; ")}`);
  const files = Object.entries(applied.files).map(([path, content]) => ({ path, content }));

  const edits = kept.map((e) => `- \`${e.path}\`: ${e.why || ""}`).join("\n");
  // (the analysis and transcript go with the PR, so every lesson can be checked against what Claude read)
  const seen = `<details><summary>The analysis this lesson comes from, and the transcript</summary>\n\n${String(analysis).slice(0, 40_000)}\n\n### Transcript\n\n${String(transcript || "(no speech)").slice(0, 8_000)}\n\n</details>`;
  const body = `An info reel the owner sent explains an idea; this PR carries it into the factory's prompts and rules. The reel was studied and deleted: nothing of it enters the library.\n\nReel: ${url}\n\n${notes ? `${notes}\n\n` : ""}## The lesson\n\n${lesson}\n\n## Reasoning\n\n${String(out.reasoning || "").trim()}\n\n## Edits\n\n${edits}${dropNote}\n\n## Checks\n\n- Each edit matched its file exactly once; every edited .js file still parses; no line the factory's tests pin was changed; every edited .json file still parses; each .js edit changes text an agent reads (never only a comment); each edit adds at most 60 words (a craft card 160); no two edits share an 8-word run and none repeats 10 words the files already say.\n- A second reading checked each edit against the factory's own rules and dropped any that contradicted one, repeated an idea or hard-coded this reel's device; a third set each addition beside the factory's nearest craft cards and rules and dropped any whose idea they already carry, in any words.\n- CI runs the factory's whole suite (npm test) on this PR. Read the prompts as the agents will: goals and context, no point-to-point steps, no one reel's device as a rule, no subject words.\n\n${seen}`;
  return { title: String(out.title || `Info reel: ${lesson.slice(0, 60)}`).slice(0, 100), body, files, edits: kept, lesson };
}

module.exports = { ALLOWED, codeOf, applyEdits, nearest, reviewed, infoEdits };
