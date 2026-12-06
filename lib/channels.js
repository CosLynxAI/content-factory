/**
 * More than one brand in one studio: the current channel is channel.json, as ever; every other is parked in
 * channels/<id>.json (git-ignored, like channel.json). Switching parks the current one and puts the chosen one in its place,
 * and the studio reads it at once (lib/channelFile.js refresh); a new brand parks the current channel and leaves none, so the
 * studio offers its onboarding. A channel's format, taste (keyed by its id: lib/taste.js) and reels stay apart: the format
 * is in its file, and each ledger item carries the brand it was made for (`brand`, set by queue.add), the studio listing the
 * current brand's. Nothing switches while a run, a post or an update is going on.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const channelFile = require("./channelFile");
const { slugify } = require("./util/text");

// (beside the channel file: the factory's own folder, or wherever FACTORY_CHANNEL_FILE is)
const dirOf = () => path.join(path.dirname(channelFile.fileOf() || path.join(__dirname, "..", "channel.json")), "channels");
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** A channel's id: its name as a slug ("brand" for a nameless one). */
const idOf = (c) => slugify(String(c?.name || "").trim() || "brand");
const stateFile = () => path.join(dirOf(), "current.json");
/** The current channel's id: the one it was given when it was first parked or switched in (a rename never changes it), else its name's. */
function currentId() {
  // (FACTORY_CHANNEL_FILE=none reads no channel file, so no saved brand either: config.js's own channel)
  return (channelFile.fileOf() ? reconcile() : "") || idOf(config.channel);
}
/**
 * Heals a switch that died mid-flight (its target still parked): when the live channel file is byte-identical to one parked
 * brand, that brand is the active one (a rename or an edited channel matches no parked file, so those are never "healed" away).
 * Returns the saved id, healed or not, or "" when there is none.
 */
function reconcile() {
  let saved = "";
  try { saved = JSON.parse(fs.readFileSync(stateFile(), "utf8")).id; } catch { /* none yet */ }
  try {
    const live = fs.readFileSync(channelFile.fileOf(), "utf8");
    // (a switch is unfinished only while its target is still parked, and identical bytes under two ids prove neither: only a lone match heals)
    const same = ID.test(saved) && fs.existsSync(parked(saved)) ? fs.readdirSync(dirOf()).filter((f) => f !== "current.json" && f.endsWith(".json") && fs.readFileSync(path.join(dirOf(), f), "utf8") === live) : [];
    if (same.length === 1 && same[0].slice(0, -5) !== saved) {
      remember(same[0].slice(0, -5));
      return same[0].slice(0, -5);
    }
  } catch { /* the channel file is the authority as it stands */ }
  if (ID.test(saved)) return saved;
  const id = idOf(config.channel);
  if (channelFile.fileOf() && config.channelFile?.data) try { remember(id); } catch { /* best effort */ }
  return id;
}
function remember(id) {
  // (the switch fails when the id cannot persist: never a channel without its name)
  fs.mkdirSync(dirOf(), { recursive: true });
  fs.writeFileSync(stateFile(), JSON.stringify({ id }));
}

const parked = (id) => path.join(dirOf(), `${id}.json`);

/** The brands this studio holds: the current one first, then the parked, each { id, name, current }. */
function list() {
  const out = config.channelFile?.data ? [{ id: currentId(), name: String(config.channel.name || "Your brand"), current: true }] : [];
  for (const f of fs.existsSync(dirOf()) ? fs.readdirSync(dirOf()).filter((n) => /\.json$/.test(n) && n !== "current.json").sort() : []) {
    const id = f.replace(/\.json$/, "");
    if (!ID.test(id) || out.some((x) => x.id === id)) continue;
    const name = channelFile.read(path.join(dirOf(), f)).data?.channel?.name;
    out.push({ id, name: String(name || id), current: false });
  }
  return out;
}

/** The ledger's items made before brands were told apart are the current brand's: tagged with it before another takes the studio. */
function tag(id) {
  const queue = require("./queue");
  const state = queue.load();
  const untagged = state.items.filter((it) => !it.brand);
  for (const it of untagged) queue.update(it.key, { brand: id });
}

/** Parks the current channel (channel.json) as channels/<its id>.json, replacing an older park of it; its reels are tagged with it. Returns its id, or "" when there is none. */
function park() {
  const file = channelFile.fileOf();
  if (!file || !fs.existsSync(file) || !config.channelFile?.data) return "";
  const id = currentId();
  fs.mkdirSync(dirOf(), { recursive: true });
  fs.copyFileSync(file, parked(id));
  tag(id);
  return id;
}

/** Makes brand `id` the current channel; throws a sentence when there is no such brand. */
function switchTo(id) {
  if (!ID.test(String(id)) || !fs.existsSync(parked(id))) throw new Error("no such brand");
  const file = channelFile.fileOf();
  if (!file) throw new Error("this copy reads no channel file");
  park();
  remember(id);
  fs.copyFileSync(parked(id), file);
  fs.rmSync(parked(id), { force: true });
  channelFile.refresh(config);
}

/** Parks the current channel and leaves none: the studio then offers its onboarding for a new brand. */
function add() {
  const file = channelFile.fileOf();
  if (!file) throw new Error("this copy reads no channel file");
  if (!park()) throw new Error("set up your first brand before adding another");
  fs.rmSync(file, { force: true });
  fs.rmSync(stateFile(), { force: true });
  channelFile.refresh(config);
}

module.exports = { list, switchTo, add, currentId, idOf, tag };
