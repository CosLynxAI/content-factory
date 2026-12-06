// The subject (config.js channel.subject, lib/subject.js): its word lists and the lines the prompts build from it,
// and the guard that keeps the configured subject's values out of the code. No Claude, no network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const childProcess = require("node:child_process");
const { withConfig } = require("./_env");
const fx = require("./_fixtures");
const config = require("../config");
const subject = require("../lib/subject");

// The channel config.js holds before any test changes it.
const BEFORE = structuredClone(config.channel);

// A word-list value as code would carry it: as written, as a whole word or phrase ("*" ends a stem).
const LETTER = "[\\p{L}\\p{N}_]";
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const asWritten = (w) => {
  const stem = w.endsWith("*");
  return new RegExp(`(?<!${LETTER})${escapeRe(stem ? w.slice(0, -1) : w)}${stem ? `${LETTER}*` : ""}(?!${LETTER})`, "u");
};
// Words the machinery itself needs in a prompt, whatever the subject: the agent's CLI, the platform, the host's
// repository host and the film engine's GPU lines.
const MACHINERY = new Set(["Claude", "Instagram", "GitHub", "GPU"]);
// ...and in its code: the browser it drives and renders in (Google Chrome), the system
// it runs on, the GPUs the engine renders with and the Graph API's Facebook Login.
const CODE_MACHINERY = new Set([...MACHINERY, "Google", "Chrome", "Windows", "GPUs", "Facebook"]);
/** A channel's distinctive values: its subject's class lines and phrases (a class key is often a plain word, "myth" or "scale": its line is what names it). */
const distinctive = (ch) => {
  const s = ch.subject;
  return [...new Set([
    ...Object.values(s.classes), s.scope, s.nearMisses, s.stakes, ...s.viewerWorld,
    ch.topic, ...ch.audiences.map((a) => a.who),
  ])].filter((w) => typeof w === "string" && w.trim() && !MACHINERY.has(w));
};
/** A prompt without its fenced data (a story's text, a page, a library line): what the code itself wrote. */
const unfenced = (text) => String(text).replace(/<<<([A-Z0-9_]+)-[0-9a-f-]{36}\n[\s\S]*?\n\1-[0-9a-f-]{36}>>>/g, " ");
const HERE = new RegExp(escapeRe(path.dirname(fx.ROOT).replace(/\\/g, "/")), "gi");
/** The `values` that `text`, outside its fenced data and its paths, carries as written, each with the words around it. */
const carried = (text, values) => {
  const own = unfenced(text).replace(/\\/g, "/").replace(HERE, "<here>");
  return values.flatMap((w) => {
    const m = asWritten(w).exec(own);
    return m ? [`${w}: ...${own.slice(Math.max(0, m.index - 80), m.index + m[0].length + 80).replace(/\s+/g, " ")}...`] : [];
  });
};

// ---- the matchers ------------------------------------------------------------------------------------------

// A small subject of its own (baking at home), so each matcher is read against values the test chose.
const BAKING = {
  scope: "baking at home", nearMisses: "restaurants, diets",
  commonWords: ["Bread", "dough"], viewerWorld: ["your oven", "your loaf"], stakes: "your bread, your oven or your money",
  classes: { "inside-the-oven": "what heat does to dough", "kitchen-myths": "a baking myth tested" },
};

test("the subject's lists: as config.js sets them, its common words taken out in any case (a phrase whole, a \"*\" stem with its endings), its class lines and the viewer's world", () => withConfig({ "channel.subject": BAKING }, () => {
  assert.equal(subject.get(), BAKING);
  assert.equal(subject.withoutCommon("BREAD and dough, never breadsticks").replace(/\s+/g, " "), " and , never breadsticks");
  assert.deepEqual(subject.classKeys(), ["inside-the-oven", "kitchen-myths"]);
  assert.equal(subject.classList(), "inside-the-oven (what heat does to dough), kitchen-myths (a baking myth tested)");
  assert.equal(subject.viewerWorld(), '"your oven", "your loaf"');
}));

test("the subject's common words make no two topics alike in a page's headline, a \"*\" stem and a phrase as much as a word", () => withConfig({ "channel.subject": { ...BAKING, commonWords: ["phone*", "skin care"] } }, () => {
  const { topicWords } = require("../lib/assets");
  assert.deepEqual([...topicWords("Skin care tips for phones and smartphones")].sort(), ["smartphone", "tip"], "a stem takes its endings, never a longer word");
}));

// ---- one system for everyone -------------------------------------------------------------------------------

test("guard: no code names the configured subject: its class lines and its anchors' titles live in config.js alone", { skip: !fx.inGitCheckout && "not a git checkout: the guard searches with git grep" }, () => {
  const s = config.channel.subject;
  // (and craft examples drawn from one subject alone, which a prompt never teaches with: its examples come from
  // varied subjects, labelled as examples)
  const CRAFT = ["packets racing", "dots bending over a face", "Tz database", "model card"];
  const values = [...new Set([...Object.values(s.classes), ...CRAFT])]
    .filter((w) => typeof w === "string" && w.replace(/\*$/, "").trim() && !CODE_MACHINERY.has(w));
  // (vendored third-party code, engine/src/engine/vendor, is not ours to word)
  const r = childProcess.spawnSync("git", ["grep", "-n", "-I", "-F", "-i", "--untracked", ...values.flatMap((w) => ["-e", w.replace(/\*$/, "")]), "--", "lib", "engine/src", ":(exclude)engine/src/engine/vendor", "run.js"],
    { cwd: fx.ROOT, encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  assert.ok(r.status === 0 || r.status === 1, `git grep failed (status ${r.status}): ${r.stderr}`);
  // (git grep finds each value in any case; a hit counts only as written, as a whole word: "callMark" is no Mark)
  const found = [];
  for (const line of r.stdout.split("\n")) {
    const m = /^([^:]+):(\d+):(.*)$/.exec(line);
    if (!m) continue;
    for (const w of values.filter((v) => asWritten(v).test(m[3]))) found.push(`${m[1]}:${m[2]}: ${w}`);
  }
  assert.deepEqual(found, [], "a subject's value in the code: make it a config.js value, or generic wording");
  assert.ok(values.every((w) => asWritten(w).test(values.join("\n"))), "the check finds each value where it is written");
});

test("a film's skills name no subject: the channel's own words reach them from config.js alone", () => {
  const text = ["prep", "build"].flatMap((s) => { const dir = path.join(fx.ROOT, ".agents", "skills", s); return fs.readdirSync(dir).filter((x) => x.endsWith(".md")).map((x) => fs.readFileSync(path.join(dir, x), "utf8")); }).join("\n");
  // (it drives the machinery, as the code does: the owner's Chrome, and its ban on "generic AI faces")
  const words = (ch) => distinctive(ch).filter((w) => !CODE_MACHINERY.has(w) && w !== "AI");
  assert.deepEqual(carried(text, words(BEFORE)), [], "a subject's words in the skill");
  assert.deepEqual(carried(text, words({ ...BEFORE, subject: fx.TECH_SUBJECT })), [], "or the tech subject's");
});
