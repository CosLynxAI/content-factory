// The channel's series format (STD-14): proposed from the brand kit, held by the look checks, its parts staged and checked
// by the doctor. Nothing reaches the network.
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { withConfig, TMP_ROOT } = require("./_env");
const seriesFormat = require("../lib/seriesFormat");
const doctor = require("../lib/doctor");

const tmp = (name) => fs.mkdtempSync(path.join(TMP_ROOT, `${name}-`));
const write = (dir, rel, body) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), body); };

test("series format: proposed from the kit, held by the look checks, its parts staged, checked by the doctor", () => {
  const kit = { source: "", palette: [{ hex: "#0a0a0a", role: "ground" }, { hex: "#7c3aed", role: "accent" }, { hex: "#fafafa", role: "ink" }], faces: { display: { family: "Geist" } }, logo: {}, shots: [], files: [] };
  assert.deepEqual(seriesFormat.propose(require("../lib/brand").kit(kit)), { signature: { faces: ["Geist"], accent: "#7C3AED", neutrals: ["#0A0A0A", "#FAFAFA"] } });
  const brandDir = tmp("format-brand");
  write(brandDir, "format/sting.ts", "export const sting = 1;\n");
  const was = process.env.FACTORY_BRAND_DIR;
  process.env.FACTORY_BRAND_DIR = brandDir;
  try {
    const f = { signature: { faces: ["Anybody"], emphasis: "a lime bar", accent: "#FF5A1F", neutrals: ["#101114", "#F2EFE8"], joins: ["whip"] }, parts: [{ name: "sting", file: "format/sting.ts", what: "the opening sting" }] };
    assert.equal(doctor.formatRule(f), null, "a kept format passes the doctor");
    withConfig({ "channel.format": f }, () => {
      assert.ok(seriesFormat.owns({ face: "anybody" }) && seriesFormat.owns({ hex: "#FF5B20" }) && seriesFormat.owns({ card: "whip" }) && !seriesFormat.owns({ face: "Inter" }));
      assert.match(seriesFormat.block(), /^THE SERIES FORMAT \(the channel's signature, kept by its owner/);
      const ws2 = tmp("format-ws");
      assert.deepEqual(seriesFormat.stage(ws2), ["sting"]);
      assert.ok(fs.existsSync(path.join(ws2, "src/series/sting.ts")));
      // (the type repeat check never counts the signature's faces or emphasis)
      const { typeRepeats } = require("../lib/lookprint");
      {
        const type = { devices: [], accent: require("../lib/lookprint").hueFamily("#FF5A1F"), faces: "Anybody", emphasis: "Anybody key, 2x" };
        assert.deepEqual(typeRepeats(type, [{ type }, { type }, { type }]).map((r) => r.what), [], "faces, accent and emphasis are the format's");
      }
    });
  } finally { if (was === undefined) delete process.env.FACTORY_BRAND_DIR; else process.env.FACTORY_BRAND_DIR = was; }
});

test("series format: the doctor's rule names a bad shape", () => {
  const rule = (v) => doctor.formatRule(v);
  assert.equal(rule(undefined), null);
  assert.equal(rule({ signature: { faces: ["Geist"], accent: "#7C3AED" }, parts: [{ name: "sting", file: "format/sting.ts" }] }), null);
  assert.match(rule({ look: 1 }), /"look" is not one of them/);
  assert.match(rule({ signature: { accent: "violet" } }), /signature\.accent as #RRGGBB/);
  assert.match(rule({ parts: [{ name: "x", file: "../x.ts" }] }), /parts as a list/);
});

test("series format: a new job's workspace holds the channel's parts and its references/format.md carries the block", () => {
  const brandDir = tmp("format-job-brand");
  write(brandDir, "format/sting.ts", "export const sting = 1;\n");
  const format = { signature: { faces: ["Anybody"], emphasis: "a lime bar" }, parts: [{ name: "sting", file: "format/sting.ts", what: "the opening sting" }] };
  const jobs = tmp("format-jobs");
  const ds = require("../lib/directorSession");
  const { dir, ws } = ds.newJob({ title: "Formatted" }, { jobs, look: { channel: { ...structuredClone(require("../config").channel), format }, brandDir } });
  assert.equal(fs.readFileSync(path.join(ws, "src/series/sting.ts"), "utf8"), "export const sting = 1;\n");
  const text = fs.readFileSync(path.join(dir, "references", "format.md"), "utf8");
  assert.match(text, /^THE SERIES FORMAT/);
  assert.match(text, /part sting: src\/series\/sting\.ts, the opening sting/);
  assert.match(text, /faces: Anybody/);
  const plain = ds.newJob({ title: "No format" }, { jobs, look: { channel: { ...structuredClone(require("../config").channel), format: {} }, brandDir } });
  assert.ok(!fs.existsSync(path.join(plain.dir, "references", "format.md")) && !fs.existsSync(path.join(plain.ws, "src/series")), "no format, nothing staged");
  assert.deepEqual(require("../lib/util/agentPolicy").verifyWorkspace(ws, require("../lib/filmEngine").ENGINE_DIR, { formats: [require("../lib/filmEngine").framedFormat(require("../config").channel.frame)] }), [], "the staged parts leave the workspace intact");
});
