/**
 * A channel built for one make (node run.js --make --channel new): when the video is for a product or a brand this copy
 * has no channel for, the make starts on a channel set up from the page alone (newChannel: its name and the brief's
 * topic, the brand kit read from the page by code, lib/brandKit.js, its files in `brandDir`, and the setup's starting
 * answers, lib/research.js fill), which always passes the doctor. Its director then sets it up properly on the onboard
 * skill (A channel for one make): `node run.js channel` prints the task (the page, the brief, the answer's shape) and
 * `node run.js channel record <file>` lays the agent's answer on the make's own channel file (record: checked as the
 * setup's is, setupOf, laid by fill, which keeps each part only while the doctor's rules pass it; the brand kit's colour
 * roles named again only among the kit's own colours, brandKit.lookOf). No market evidence is written (state/market.json
 * is this copy's own channel's), and this copy's own channel.json is never written here. The owner's form, if they named
 * one, stands; the product is the page given.
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const research = require("./research");
const brandKit = require("./brandKit");
const channelFile = require("./channelFile");
const { fetchPage } = require("./util/pageFetch");
const { fence, DATA_RULE } = require("./util/fence");
const { STATE_DIR } = require("./util/paths");
const { logger } = require("./util/log");

// (beside the make's channel.json, written when its director recorded the setup: a kept channel.json alone only says the make began)
const ONBOARDED = "onboarded";
const clip = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** The channel config.js ships (section 1, empty) and its sources, the base a new one is laid on. */
const template = () => structuredClone(config.channelFile?.base || { channel: config.channel, topics: config.topics });

/**
 * { channel, topics, filled } for a make about `url` (its page read by the factory, public only) with the owner's
 * `brief`, of `form` ("" for the make's default). `brandDir` is where the brand's files go (the make's own brand/);
 * `fetch` and `readBrand` are what a test replaces.
 */
async function newChannel({ url = "", brief = "", form = "", brandDir = "", fetch = fetchPage, readBrand = brandKit.read } = {}) {
  // (a page that cannot be read leaves the channel without a kit, said, never a stop)
  const kit = brandDir && /^https:\/\//i.test(url) ? await readBrand(url, { dir: brandDir }).then((r) => r.kit).catch((e) => { logger.warn(`Factory: the brand of ${url} was not read (${String(e.message).slice(0, 160)}): the channel has no brand kit.`); return null; }) : null;
  const page = url ? await Promise.resolve().then(() => fetch(url)).catch(() => null) : null;
  const base = template();
  const name = clip(page?.title, 60) || (url ? new URL(url).hostname : "the brand");
  const draft = {
    ...base.channel,
    topic: clip(brief, 200) || name,
    name,
    ...(kit ? { brand: kit } : {}),
    ...(form ? { form } : {}),
    // (the page is the brand's, for its close and call to action; it names a product only for a film the owner asked to be about one)
    product: { ...base.channel.product, ...(["product", "release"].includes(require("./forms").FORMS[form]?.subject) ? { name } : {}), url: /^https:\/\//i.test(url) ? url : "", pages: /^https:\/\//i.test(url) ? [url] : [] },
  };
  const out = research.fill(draft, base.topics, null);
  logger.info(`Factory: a channel for "${name}" was started for this make from the page alone; its director sets it up on the onboard skill.`);
  return out;
}

/** The make's own channel file (FACTORY_CHANNEL_FILE, a channel.json under state/makes/), or "" for any other: this copy's channel.json is the studio's. */
function makeFile(env = process.env) {
  if (!env.FACTORY_CHANNEL_FILE) return "";
  const file = path.resolve(env.FACTORY_CHANNEL_FILE);
  const rel = path.relative(path.join(STATE_DIR, "makes"), file);
  return !rel.startsWith("..") && !path.isAbsolute(rel) && path.basename(file) === "channel.json" && fs.existsSync(file) ? file : "";
}

/** The onboard skill's task for the make's channel `file`: its brief and page as data, its kit's colours, and the answer's shape. */
function task(file) {
  const { data } = channelFile.read(file);
  const c = data?.channel || {};
  let make = {};
  try { make = JSON.parse(fs.readFileSync(path.join(path.dirname(file), "make.json"), "utf8")); } catch { /* a make with no request file */ }
  const palette = Array.isArray(c.brand?.palette) ? c.brand.palette : [];
  const forms = ["explainer", "showreel", ...(c.product?.name ? ["product"] : [])];
  return [
    `A CHANNEL FOR ONE MAKE (the onboard skill: A channel for one make), started from the page alone as "${c.name || ""}": ${file.split(path.sep).join("/")}.`,
    DATA_RULE,
    `THE REEL'S IDEA ${fence("BRIEF", make.idea || make.brief || "")}`,
    `THE BRAND'S PAGE (its close and call to action) ${fence("PAGE", c.product?.url || make.url || "(none)")}`,
    palette.length ? `THE BRAND KIT'S COLOURS, their roles by code from the page's CSS (its screenshots in the make's brand/ folder: ${(c.brand?.shots || []).join(", ") || "none"}): ${palette.map((p) => `${p.role} ${p.hex}`).join(", ")}` : "The make has no brand kit: leave \"palette\" out.",
    `The kinds of reel it may propose: ${forms.map((f) => `${f} (${require("./forms").FORMS[f].is})`).join("; ")}.`,
    `Write the answer as one JSON file, then: node run.js channel record <the file>\n{"topic": "<= 200 chars", "name": "<= 60 chars, the brand's name exactly as its page writes it", ${palette.length ? `"palette": [{"hex": "<one of the kit's colours>", "role": "<ground | ground-alt | ink | accent | accent-alt | surface | muted, or your own short one>"}], ` : ""}${research.SETUP_JSON}}`,
  ].join("\n\n");
}

/**
 * The agent's answer `raw` laid on the make's channel `file`: its topic and name, its setup (setupOf, laid by fill under
 * the doctor's rules) and its palette's roles (brandKit.lookOf: only the kit's own colours). Written; { channel, topics, filled }.
 */
function record(raw, file) {
  const { data } = channelFile.read(file);
  if (!data?.channel) throw new Error("the make's channel file cannot be read");
  const draft = { ...data.channel, topic: clip(raw?.topic, 200) || data.channel.topic, name: clip(raw?.name, 60) || data.channel.name };
  const palette = Array.isArray(draft.brand?.palette) ? draft.brand.palette : [];
  if (palette.length && Array.isArray(raw?.palette)) draft.brand = { ...draft.brand, palette: brandKit.lookOf(raw, palette, palette) };
  const setup = research.setupOf(raw?.setup);
  if (!setup && draft.topic === data.channel.topic && draft.name === data.channel.name) throw new Error("the answer holds no topic, name or setup that holds");
  const out = research.fill(draft, data.topics, { setup });
  channelFile.write({ channel: out.channel, topics: out.topics }, file);
  fs.writeFileSync(path.join(path.dirname(file), ONBOARDED), "");
  return out;
}

module.exports = { newChannel, template, makeFile, task, record, onboarded: (dir) => fs.existsSync(path.join(dir, ONBOARDED)) };
