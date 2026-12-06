require("./_env"); // isolated even when run on its own
// The owner's own Claude drives the running studio (lib/studio/client.js, skills/content-factory): what waits, the page
// opened at it, and an answer in chat that lands exactly as the click on the page does.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { tmp } = require("./_fixtures");
const events = require("../lib/events");
const checkpoints = require("../lib/checkpoints");
const control = require("../lib/studio/control");
const client = require("../lib/studio/client");
const { createStudio } = require("../lib/studio/server");
const { withFactoryLock } = require("../lib/lock");

test("the client lists the checkpoint a studio run waits at, opens the studio on its reel's page, and its chat answer is the click's decision", async () => {
  const jobs = tmp("jobs");
  const dir = path.join(jobs, "2026-10-30-reel-chat-000000");
  fs.mkdirSync(dir);
  const studio = createStudio({ token: () => control.studioKey(), jobs, spawnRun: () => 999999 });
  await studio.listen(0);
  const port = studio.port();
  const before = process.env.FACTORY_RUN_BY;
  process.env.FACTORY_RUN_BY = "app";
  fs.writeFileSync(checkpoints.SETTINGS, JSON.stringify({ mode: "copilot" }));
  try {
    await withFactoryLock("cycle", async () => {
      events.begin({ who: "app" });
      events.job(dir);
      try {
        const waiting = checkpoints.ask("film", { choices: ["approve"], fallback: "approve", timeoutMs: 20000, poll: 20 });
        await new Promise((r) => setTimeout(r, 100));
        const { status, body } = await client.call("/api/waits", undefined, { port });
        assert.equal(status, 200);
        assert.deepEqual(body.waits.map(({ job, checkpoint, choices, page }) => ({ job, checkpoint, choices, page })),
          [{ job: path.basename(dir), checkpoint: "film", choices: ["approve"], page: `#/job/${path.basename(dir)}` }]);
        const { wait } = body.waits[0];
        assert.match(wait, /^film-[0-9a-f]{12}$/, "each wait has its id");
        const opened = [];
        const shown = await client.open(body.waits[0].page, { port, opener: (u) => opened.push(u) });
        assert.equal(shown, `http://127.0.0.1:${port}/#/job/${path.basename(dir)}`, "the address said in chat carries no key");
        assert.equal(opened[0], `${shown}&token=${control.studioKey()}`, "the browser gets the key beside the route, as the page takes it");
        assert.equal(await client.open("#C:/Program Files/Git/job/" + path.basename(dir), { port, opener: () => {} }), shown, "a page Git Bash rewrote opens the same page");
        assert.equal((await client.call("/api/decide", { job: path.basename(dir), checkpoint: "film", choice: "approve" }, { port })).status, 400, "never without the wait's id");
        const decided = await client.call("/api/decide", { job: path.basename(dir), wait, choice: "approve" }, { port });
        assert.equal(decided.status, 200);
        assert.deepEqual(await waiting, { choice: "approve", by: "owner", wait }, "the run goes on as from a click, with the wait's id");
        assert.equal(JSON.parse(fs.readFileSync(checkpoints.fileOf(dir, wait), "utf8")).by, "owner");
        assert.deepEqual((await client.call("/api/waits", undefined, { port })).body.waits, [], "a decided checkpoint waits no more");
        await assert.rejects(client.call("not/a/call"), /not a studio call/);
        assert.equal((await client.call("C:/Program Files/Git/api/waits", undefined, { port })).status, 200, "a path Git Bash rewrote still reaches the studio");
        await assert.rejects(client.open("javascript:alert(1)", { port, opener: () => {} }), /not a studio page/);
      } finally {
        events.end();
      }
    });
  } finally {
    if (before === undefined) delete process.env.FACTORY_RUN_BY; else process.env.FACTORY_RUN_BY = before;
    fs.rmSync(checkpoints.SETTINGS, { force: true });
    await studio.close();
  }
  await assert.rejects(client.call("/api/state", undefined, { port }), /the studio is not running on port/);
});
