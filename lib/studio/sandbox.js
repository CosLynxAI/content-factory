/**
 * A sandbox studio (node run.js --studio --sandbox [<channel.json>] --port <n>): a second, real studio on a throwaway
 * state, for filming the factory itself (its onboarding, New reel, a reel's pages) by acting on it, while the owner's
 * own studio, state, channel and brand are never touched. enter() runs before anything reads the state folder: it makes
 * a folder in the system's temp and points FACTORY_STATE_DIR, FACTORY_CHANNEL_FILE and FACTORY_BRAND_DIR into it (every
 * process the studio starts inherits them), copies the channel given there (none: a fresh copy, so the onboarding
 * shows), and removes the folder when the process exits. Its key is its port's demoKey (lib/studio/server.js), so a
 * capture of its address signs in on its own; it is a test account by nature (set channel.product.demo true to act).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const PREFIX = "factory-sandbox-";
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

/** Enters a sandbox: returns its folder. `channel`: a channel.json to start from, or null for a fresh copy. */
function enter({ channel = null, env = process.env, tmp = os.tmpdir(), onExit = (fn) => process.on("exit", fn) } = {}) {
  const dir = fs.mkdtempSync(path.join(tmp, `${PREFIX}${process.pid}-`));
  Object.assign(env, { FACTORY_STATE_DIR: path.join(dir, "state"), FACTORY_CHANNEL_FILE: path.join(dir, "channel.json"), FACTORY_BRAND_DIR: path.join(dir, "brand"), FACTORY_SANDBOX: "1" });
  if (channel) fs.copyFileSync(path.resolve(channel), env.FACTORY_CHANNEL_FILE);
  const { removeTree } = require("../cleanup");
  // (a sandbox whose process was killed before its exit: removed by the next one)
  for (const name of fs.readdirSync(tmp)) {
    const pid = new RegExp(`^${PREFIX}(\\d+)-`).exec(name)?.[1];
    if (pid && !alive(Number(pid))) try { removeTree(path.join(tmp, name)); } catch { /* still held: the next one */ }
  }
  onExit(() => { try { removeTree(dir); } catch { /* the next sandbox removes it */ } });
  return dir;
}

module.exports = { enter, PREFIX };
