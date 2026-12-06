// THE HOUSE RULES (STD-18, channel.house): the shape the doctor holds, the block the director reads, the exemption from
// look variety and the allowed forms. No Claude, no network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { withConfig } = require("./_env");
const channel = require("../lib/channel");
const house = require("../lib/house");
const doctor = require("../lib/doctor");

const PIP = { name: "Pip", images: ["brand/house/pip/pip.jpg"], appears: "hook" };
const RULES = { characters: [PIP], kits: { must: ["collage"] }, forms: ["explainer", "showreel"], theme: "every reel is set on a night train", rules: "never show a phone" };

test("the doctor holds the house rules' shape, warns of a missing picture and refuses a form they do not allow", () => {
  assert.equal(doctor.houseRule(undefined), null);
  assert.equal(doctor.houseRule(RULES), null);
  assert.match(doctor.houseRule({ mascot: 1 }), /only characters, kits, forms, theme and rules/);
  assert.match(doctor.houseRule({ characters: [{ name: "Pip" }] }), /each character/, "neither a picture nor a description");
  assert.match(doctor.houseRule({ characters: [{ name: "Pip", images: ["../x.png"] }] }), /each character/, "a picture outside brand/");
  assert.match(doctor.houseRule({ forms: ["vlog"] }), /forms as a list/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "house-brand-"));
  const was = process.env.FACTORY_BRAND_DIR;
  process.env.FACTORY_BRAND_DIR = dir;
  try {
    const got = doctor.houseProblems({ form: "product", audiences: [{ key: "a", form: "explainer" }], house: { ...RULES, kits: { must: ["collage", "no-such-kit"] } } });
    assert.ok(got.some((p) => p.level === "WARN" && p.path === "channel.house.characters[0].images[0]" && /upload the picture of "Pip" again/.test(p.problem)), "a missing picture says the fix");
    assert.ok(got.some((p) => p.level === "WARN" && /no-such-kit/.test(p.problem)));
    assert.ok(got.some((p) => p.level === "FAIL" && p.path === "channel.form"), "the Autopilot form must be allowed");
    assert.ok(!got.some((p) => p.path === "channel.audiences[0].form"), "an allowed audience form passes");
  } finally { if (was === undefined) delete process.env.FACTORY_BRAND_DIR; else process.env.FACTORY_BRAND_DIR = was; fs.rmSync(dir, { recursive: true, force: true }); }
});

test("THE HOUSE RULES block: empty with no rules, every rule printed", () => {
  withConfig({ "channel.house": {} }, () => assert.equal(channel.houseBlock(), ""));
  withConfig({ "channel.house": RULES }, () => {
    const b = channel.houseBlock();
    assert.match(b, /^THE HOUSE RULES \(the channel owner's own word/);
    for (const want of [/Character "Pip"/, /in the hook \(the first 3 s\)/, /Every reel uses these kits or mediums \(node run\.js kits\): collage/, /explainer, showreel/, /night train/, /never show a phone/]) assert.match(b, want);
    assert.ok(require("../lib/campaign").askOf({ brief: "x" }).includes(b), "every job's ask.md carries them");
  });
});

test("look variety never names a house kit as a repeat; the forms offered are the allowed ones", () => {
  const print = { ground: "dark", kit: ["paper collage", "chart"] };
  const { variety } = require("../lib/lookprint");
  const forms = require("../lib/forms");
  withConfig({ "channel.house": {} }, () => {
    assert.match(variety([print]).join("\n"), /built from: paper collage, chart/);
    assert.equal(forms.allowed().length, forms.NAMES.length);
  });
  withConfig({ "channel.house": RULES }, () => {
    assert.ok(house.exemptKeys().has("paper collage"));
    const rule = variety([print]).join("\n");
    assert.match(rule, /built from: chart\./);
    assert.ok(!rule.includes("paper collage"));
    assert.deepEqual(forms.allowed(), ["explainer", "showreel"]);
  });
});
