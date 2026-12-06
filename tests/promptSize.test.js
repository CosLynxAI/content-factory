// The prompt budget: the skills stay short plain briefs, their formats in `node run.js help <verb>`. No
// Claude is called and nothing renders.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("the skills stay short briefs and true: each hand's skill, the story, prep and build skills 750 (the judge's calibrated one 1,400), build's arsenal 1,500, research, onboard and post 1,650 each, the step cards in library/craft 480 each; every file and verb they name is real", () => {
  const ROOT = path.join(__dirname, "..");
  const skills = path.join(ROOT, ".agents", "skills");
  const agents = path.join(ROOT, ".claude", "agents");
  const HANDS = ["beat-builder", "material-scout", "gold-study", "film-judge", "look-review"];
  const caps = [
    ...HANDS.map((n) => [path.join(skills, n, "SKILL.md"), n === "film-judge" ? 1400 : 750]),
    ...["story", "prep", "build"].map((n) => [path.join(skills, n, "SKILL.md"), 750]),
    [path.join(skills, "gold-study", "watch-page.md"), 900],
    [path.join(skills, "build", "arsenal.md"), 1500],
    ...["research", "onboard", "post"].map((n) => [path.join(skills, n, "SKILL.md"), 1650]),
    ...HANDS.map((n) => [path.join(agents, `${n}.md`), 100]),
    ...["story-tests", "type", "material", "motion", "infographics", "sound", "face"].map((n) => [path.join(ROOT, "library", "craft", `${n}.md`), 480]),
  ];
  const { VERBS } = require("../lib/tools/verbs");
  for (const [file, cap] of caps) {
    const text = fs.readFileSync(file, "utf8");
    const words = text.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= cap, `${path.basename(file)} is ${words} words, over ${cap}`);
    // (a skill is found by its name; a Claude Code subagent runs on the model its frontmatter names and reads its skill)
    if (file.startsWith(skills) && path.basename(file) === "SKILL.md") assert.match(text, new RegExp(`^---\nname: ${path.basename(path.dirname(file))}\ndescription: .+\n---\n`));
    if (file.startsWith(agents)) assert.match(text, new RegExp(`^---\nname: ${path.basename(file, ".md")}\ndescription: .+\ntools: .+\nmodel: (opus|sonnet)\neffort: (low|medium|high|xhigh)\n---\n[\\s\\S]*\\.agents/skills/${path.basename(file, ".md")}/SKILL\\.md`));
    for (const named of text.match(/`(?:lib|engine|library)\/[\w./-]+?`/g) || []) assert.ok(fs.existsSync(path.join(ROOT, named.slice(1, -1))), `${path.basename(file)} names ${named}, which is not there`);
    for (const [, verb] of text.matchAll(/run\.js ([a-z0-9]+)/g)) assert.ok(VERBS[verb] || verb === "help", `${path.basename(file)} runs node run.js ${verb}, no verb`);
  }
});
