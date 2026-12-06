// The reel's form (lib/forms.js; config.js channel.form, or an audience's own): each form's fields, the target's grammar
// laid over it, and the job spec a make is held to.
require("./_env");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { withConfig } = require("./_env");
const forms = require("../lib/forms");

test("forms: formFor reads a story's audience; each form's fact count is a range", () => {
  assert.equal(forms.formFor({}).name, "explainer");
  for (const f of Object.values(forms.FORMS)) {
    assert.equal(f.panel, undefined, `${f.name}: no panel question (nothing reads one)`);
    assert.ok(Array.isArray(f.factCount) && f.factCount[0] <= f.factCount[1], f.name);
  }
});

test("the target's grammar sets the reel's: formFor lays article.grammar over the form; a bad field is left out", () => withConfig({ "channel.form": "launch" }, () => {
  const base = forms.formFor({});
  const g = forms.formFor({ grammar: { narrated: !base.narrated, words: [20, 40], close: "the mark, held", pace: "slow, then fast", use: true, reveal: false } });
  assert.deepEqual([g.narrated, g.words, g.close, g.pace, g.use, g.reveal], [!base.narrated, [20, 40], "the mark, held", "slow, then fast", true, false]);
  assert.equal(g.name, "launch", "the form stays the form");
  const bad = forms.formFor({ grammar: { words: [40, 20], close: " ", use: "yes", narrated: "no" } });
  assert.deepEqual([bad.words, bad.close, bad.use, bad.narrated], [base.words, base.close, base.use, base.narrated]);
  assert.deepEqual(forms.formFor({ grammar: [] }), base, "a grammar that is no object changes nothing");
}));

test("story: its fields are the owner's own story's, and only its voice says \"I\"", () => {
  const s = forms.FORMS.story;
  assert.deepEqual([s.subject, s.narrated, s.firstPerson, s.reveal, s.use, s.claims, s.ends], ["story", true, "owner", false, false, false, ""]);
  assert.match(s.facts, /owner's own words from their story: shortened, never added to/);
  assert.match(s.arc, /^the problem .*the pursuit .*the payoff .*safe .*real .*raw/);
  for (const f of Object.values(forms.FORMS)) assert.equal(f.firstPerson === "owner", f.name === "story", f.name);
  assert.equal(withConfig({ "channel.form": "story" }, () => forms.formFor({}).name), "story");
});

test("a direct job's brief form decides the form; one the house does not allow falls back", () => {
  assert.equal(forms.formFor({ brief: { form: "teaser" } }).name, "teaser");
  assert.equal(forms.formFor({ brief: { form: "nonsense" } }).name, "explainer");
});

test("a reel's length: the form's, else a make's own", () => {
  assert.deepEqual([forms.lengthOf(forms.FORMS.explainer), forms.lengthOf(forms.FORMS.launch)], [{ min: 30, max: 120 }, { min: 30, max: 120 }]);
  const was = process.env.FACTORY_CAMPAIGN;
  process.env.FACTORY_CAMPAIGN = JSON.stringify({ brief: "x", make: true, frames: ["4:5"], seconds: 40, voice: "off" });
  try {
    assert.deepEqual(forms.lengthOf(forms.FORMS.explainer), { min: 34, max: 40 });
  } finally {
    if (was === undefined) delete process.env.FACTORY_CAMPAIGN; else process.env.FACTORY_CAMPAIGN = was;
  }
});
