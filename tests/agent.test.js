// The film workspace's guard against a tampered engine copy (lib/util/agentPolicy.js verifyWorkspace), and a gold
// moment's seconds as the index and the studies write them (lib/goldMoments.js spanOf).
require("./_env");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");

const write = (ws, rel, body) => { fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true }); fs.writeFileSync(path.join(ws, rel), body); };

test("a tampered workspace names each problem once (src/format.ts is both an engine file and one bun runs in Node)", () => {
  const { verifyWorkspace } = require("../lib/util/agentPolicy");
  const src = tmp("verify-src");
  const ws = tmp("verify-ws");
  for (const d of [src, ws]) {
    write(d, "scripts/render.ts", "import { W } from '../src/format';\n");
    write(d, "src/format.ts", "export const W = 1080;\n");
  }
  assert.deepEqual(verifyWorkspace(ws, src), []);
  write(ws, "src/format.ts", "export const W = 1;\n");
  assert.deepEqual(verifyWorkspace(ws, src), ["src/format.ts differs from the engine's"]);
});

test("a moment's seconds as the index and the studies write them: its first stretch, a lone second widened around it, nothing for none", () => {
  for (const [at, want] of [["1.4-4.2", [1.4, 4.2]], ["~15-20", [15, 20]], ["~11-~16", [11, 16]], ["0.5-1.4, 8.6-10.4", [0.5, 1.4]], ["~17, ~24", [16.5, 18]], ["~0.2", [0, 1.2]], ["", null], [undefined, null], ["9-3", null], ["beats 6, 16-21", null], ["(taught by films/roof 5.75-6.40)", null]]) assert.deepEqual(require("../lib/goldMoments").spanOf(at), want, String(at));
});
