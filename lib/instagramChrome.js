/**
 * Posting a reel through Claude in Chrome (`claude -p --chrome`), on the owner's own default Chrome and the Instagram
 * login it already has: no browser of the factory's own, no login of its own. The one Claude in Chrome session the
 * factory lets act, and the only way it posts: its tools are only what posting needs (the tabs, reading and clicking a
 * page, the file upload, the page's JavaScript; Read only for the upload, of the session's own folder, which holds
 * copies of the reel and its cover and nothing else), and its steps, the post skill's Post the reel (lib/directorSession.js
 * browserSession), keep it to www.instagram.com and the one local gate below; this file gives it its data (postInput).
 *
 * The two decisions that matter are taken here in Node, not by the session:
 *  - The gate: before Share the session runs CHECK in the Instagram tab, which reads the caption the composer will
 *    post (instagram.readComposerCaption) and turns it into an address of a one-shot server on 127.0.0.1 holding its
 *    hash. Opening it is the session's only way to a GO: the caption must be the reel's (else CAPTION_UNVERIFIED for
 *    one that cannot be read, a failed step for another caption), the factory must not be stopping, and onBeforeShare
 *    (the ledger's "sharing" mark, state/shared.json first) runs right then. A dry run's gate checks the caption and
 *    answers DRY RUN: Share is never clicked and the draft is discarded.
 *  - From the GO on, the reel may be live: anything short of the session's word that Instagram said it was shared is
 *    unconfirmed, never retried. A session that clicked Share with no GO (against its rules) is taken as live too.
 *  - Before the GO, a failure that says nothing about the reel uses up none of its attempts: no browser, logged out,
 *    another account, the file never given to the page, or a UI_CHANGED step (a button the steps name not on the page).
 *  - The daily cap, the spacing and the posting hours are publishNow's (instagram.canPostNow).
 *  - A reel cut to a trending track attached at posting goes up as its twin without the CC0 bed (agentFinish TWIN), and the session attaches the track from
 *    Instagram's own music library at the planned start; when the composer cannot give that track, it posts the reel with its bed and says so.
 * The session runs once (browserSession, opus.runOnce): a plan limit is a failure, never a second session that could post again.
 *
 * Feasibility, tried on a local page only: file_upload puts a local mp4 into a hidden <input type=file>
 * when the file is in the session's working folder and Read is in its tool set; tabs never carry over between two
 * sessions (each sees only its own tab group), so the gate, not a second session, holds the Share click.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const config = require("../config");
const { frameOf } = require("./frame");
const opus = require("./opus");
const { logger } = require("./util/log");
const { fence, DATA_RULE } = require("./util/fence");
const { parseJson } = require("./util/json");
const { account: handleOf } = require("./channel");
const { readComposerCaption, SEL, DEBUG_DIR } = require("./instagram");
const { removeTree } = require("./cleanup");
const { TWIN } = require("./agentFinish");

const CHROME = "mcp__claude-in-chrome__";
// Only what posting needs; Read is in the tool set (file_upload refuses a file the session may not read) and never
// allowed past the session's folder.
const POST_TOOLS = ["list_connected_browsers", "select_browser", "tabs_context_mcp", "tabs_create_mcp", "tabs_close_mcp", "navigate", "read_page", "get_page_text", "find", "computer", "file_upload", "javascript_tool"].map((t) => CHROME + t);
const ERRORS = ["logged_out", "account", "ui_changed", "refused", "other"];

const abortedError = () => Object.assign(new Error("the factory is shutting down; nothing was shared"), { code: "ABORTED" });
const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** A caption as two of the same are compared: its spacing aside. Self-contained (runs in the page too). */
const normCaption = (s) => String(s || "").replace(/\s+/g, " ").trim();
/** A 53-bit hash of a caption (cyrb53), as base-36 text. Self-contained (runs in the page too). */
const captionHash = (s) => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};
// (one line: the session hands it to javascript_tool as given)
const oneLine = (fn) => String(fn).replace(/\/\*.*?\*\//g, "").replace(/\s+/g, " ");

/** The CHECK script: run in the Instagram tab, it returns the gate's address with the hash of the caption the composer will post ("none" when it cannot be read). */
const checkScript = (gate) => `(() => { const read = ${oneLine(readComposerCaption)}; const norm = ${oneLine(normCaption)}; const hash = ${oneLine(captionHash)}; const c = read(${JSON.stringify(SEL.share[0])}); const n = c === null ? "" : norm(c); return ${JSON.stringify(`${gate}/`)} + (n ? hash(n) : "none"); })()`;

/**
 * The brand's Instagram handle (config.js channel.accounts.instagram): the only account the factory posts as or reads
 * the numbers of. Unset or not a handle: an IG_ACCOUNT error (reason "unset" or "invalid").
 */
function igAccount() {
  const account = handleOf("instagram");
  if (!/^[\w.]{1,30}$/.test(account)) throw Object.assign(new Error(account ? `channel.accounts.instagram "${account}" is not an Instagram handle` : "channel.accounts.instagram is not set: the factory posts only as the account it names (the studio's Channel page)"), { code: "IG_ACCOUNT", reason: account ? "invalid" : "unset" });
  return account;
}

/**
 * THE POST, the posting session's data (the post skill's Post the reel holds its rules and steps): the account, the
 * reel's crop, its cover, the track to attach, the AI label, the CHECK script with the gate's address in it, and the
 * caption's lines fenced.
 */
function postInput({ account, cover, lines, gate, music = null, aiLabel = require("./checkpoints").settings().aiLabel, frame = null }) {
  const at = music ? `${Math.floor(music.start / 60)}:${String(Math.floor(music.start % 60)).padStart(2, "0")}` : "";
  return [
    "THE POST:",
    `- Account: @${account}, its profile https://www.instagram.com/${account}/`,
    `- Crop: ${frame || frameOf().frame}`,
    `- Cover: ${cover ? "yes, cover.jpg" : "none"}`,
    music ? `- MUSIC: search ${JSON.stringify(`${music.title} ${music.artist}`.trim())}, the track exactly ${JSON.stringify(music.title)} by ${JSON.stringify(music.artist)}, start at ${at}` : "- Track: none (skip step 4b)",
    `- AI label: ${aiLabel ? "on" : "off"}`,
    "- CHECK script:",
    checkScript(gate),
    "",
    DATA_RULE,
    `THE CAPTION (the lines to type, in order, as a JSON list; "" is an empty line) ${fence("CAPTION", JSON.stringify(lines))}`,
  ].join("\n");
}

/** The session's reply, checked at the trust boundary: { browser, stage, uploaded, coverSet, shareClicked, shared, error, detail }. */
function replyOf(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    browser: r.browser === "none" ? "none" : "connected",
    stage: clip(r.stage, 40),
    uploaded: r.uploaded === true,
    coverSet: r.coverSet === true,
    shareClicked: r.shareClicked === true,
    shared: r.shared === true,
    error: ERRORS.includes(r.error) ? r.error : raw && typeof raw === "object" ? "" : "other",
    music: clip(r.music, 140),
    detail: clip(r.detail, 300) || (raw && typeof raw === "object" ? "" : "the session gave no reply that reads"),
  };
}

/**
 * The publisher lib/index.js publishNow drives: publish(), and after a failure `uploaded` (the file had reached
 * Instagram) and `shareClicked` (a Share click may have landed).
 */
class ChromePublisher {
  constructor({ run = opus.runOnce } = {}) {
    this.run = run;
  }

  /**
   * One session posts `piece` ({files, caption, cover, frame}); with `dryRun` it stops at the gate and discards the draft.
   * onBeforeShare runs at the gate's GO, right before the session may press Share; shouldStop is asked there too.
   */
  async publish(piece, { dryRun, onBeforeShare = () => {}, shouldStop = () => false }) {
    Object.assign(this, { uploaded: false, shareClicked: false, shared: false });
    for (const f of piece.files) if (!fs.existsSync(f)) throw new Error(`upload file is missing: ${f}`);
    if (shouldStop()) throw abortedError();
    const account = igAccount();
    // (no character past the Basic Multilingual Plane: the writer's gates ban emoji, and the composer is typed line by line)
    const caption = String(piece.caption || "").replace(/[\u{10000}-\u{10FFFF}]/gu, "");
    const want = captionHash(normCaption(caption));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-post-"));
    const gate = { said: "", text: "", why: null };
    const nonce = crypto.randomBytes(16).toString("hex");
    const server = http.createServer((req, res) => {
      const m = new RegExp(`^/gate/${nonce}/([0-9a-z]+)/?$`).exec(new URL(req.url, "http://gate.invalid").pathname);
      if (!m) { res.writeHead(404); return res.end(); }
      const answer = this.answer(m[1], { want, dryRun, onBeforeShare, shouldStop, gate });
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end(answer);
    });
    try {
      // (an Instagram track, music.js: the reel without its CC0 bed goes up and the track is attached in the composer; the
      // reel with its bed only when the composer cannot give the track. The twin must be this reel's: a retained one
      // from an earlier render is refused, never uploaded as the new film.)
      const twin = path.join(path.dirname(piece.files[0]), TWIN);
      const twinOk = (() => {
        try {
          if (!fs.existsSync(twin)) return false;
          const bound = JSON.parse(fs.readFileSync(path.join(path.dirname(piece.files[0]), "reel.nobed.json"), "utf8")).reel;
          return !!bound && bound === require("./util/hash").fileHash(piece.files[0])?.sha1;
        } catch { return false; }
      })();
      if (piece.music?.instagram && piece.music.title && fs.existsSync(twin) && !twinOk) logger.warn("Instagram: the retained film-without-music cut (reel.nobed.mp4) is not this reel's: the reel goes up with its bed.");
      const music = piece.music?.instagram && piece.music.title && twinOk ? { title: String(piece.music.title), artist: String(piece.music.artist || ""), start: Math.max(0, Number(piece.music.start) || 0) } : null;
      fs.copyFileSync(music ? twin : piece.files[0], path.join(dir, "reel.mp4"));
      if (music) fs.copyFileSync(piece.files[0], path.join(dir, "reel-bed.mp4"));
      const cover = !!piece.cover && /\.jpe?g$/i.test(piece.cover) && fs.existsSync(piece.cover);
      if (cover) fs.copyFileSync(piece.cover, path.join(dir, "cover.jpg"));
      await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok); });
      const url = `http://127.0.0.1:${server.address().port}/gate/${nonce}`;
      const lines = caption.split("\n");
      fs.mkdirSync(DEBUG_DIR, { recursive: true });
      let text = "";
      try {
        ({ text } = await require("./directorSession").browserSession("post", dir, { section: "Post the reel", input: postInput({ account, cover, lines, gate: url, music, frame: piece.frame, aiLabel: require("./checkpoints").aiLabelFor(path.dirname(piece.files[0])) }), allow: POST_TOOLS, upload: true, timeoutMs: opus.minutes(config.budgets.taskMinutes), logFile: path.join(DEBUG_DIR, `${Date.now()}-chrome-post.json`), run: this.run }));
      } catch (e) {
        // (after a GO the reel may be live, whatever ended the session)
        if (this.shareClicked) throw new Error(`the posting session ended after the gate's GO without Instagram's word (${clip(e.message, 160)})`);
        if (e?.code === "ABORTED" || opus.isAborted()) throw abortedError();
        throw e;
      }
      return this.outcome(replyOf(parseJson(text)), { dryRun, onBeforeShare, gate, wantCover: cover });
    } finally {
      server.close();
      try { removeTree(dir); } catch { /* a temp folder left behind costs nothing */ }
    }
  }

  /**
   * The gate's answer to the hash `got` of the caption the composer would post (the decisions of the header). It
   * answers once: a second visit hears the first answer, so a STOP never turns into a GO.
   */
  answer(got, { want, dryRun, onBeforeShare, shouldStop, gate }) {
    if (gate.said) return gate.text;
    const say = (said, text, why = null) => Object.assign(gate, { said, text, why }).text;
    const stop = (why, how) => say("STOP", `STOP: ${why}. Do not press Share: discard the draft.`, Object.assign(new Error(why), how));
    if (shouldStop()) return stop("the factory is shutting down", { code: "ABORTED" });
    this.uploaded = true;
    if (got === "none") return stop("the caption Instagram would post cannot be read", { code: "CAPTION_UNVERIFIED" });
    if (got !== want) return stop("the caption Instagram would post is not the reel's", {});
    if (dryRun) return say("DRY RUN", "DRY RUN: the caption is the reel's. Do not press Share: discard the draft.");
    try {
      onBeforeShare();
    } catch (e) {
      return say("STOP", "STOP: the reel is not to be posted now. Do not press Share: discard the draft.", e);
    }
    this.shareClicked = true;
    return say("GO", "GO: the caption is the reel's. Press Share once now.");
  }

  /** What the session's reply `r` comes to: { shared } or a dry run's result, else a failure publishNow knows how to weigh. */
  outcome(r, { dryRun, onBeforeShare, gate, wantCover = false }) {
    if (r.browser === "none") throw Object.assign(new Error("no browser is connected to Claude in Chrome: open Chrome with the Claude extension signed in"), { code: "NO_BROWSER" });
    this.uploaded ||= r.uploaded;
    if (!this.shareClicked && (r.shareClicked || r.shared)) {
      // (against its rules: Share with no GO; the reel may be live, so it is recorded as the GO would have)
      try { onBeforeShare(); } catch { /* held or stopped meanwhile: it is still taken as live */ }
      this.shareClicked = true;
    }
    if (this.shareClicked) {
      if (r.shared) {
        // (a share without its designed cover is a mismatched asset, not a clean post: fail it, never record it)
        if (wantCover && !r.coverSet) throw new Error("Instagram confirmed the share but the reel's cover was not set: re-post it with its cover.");
        this.shared = true;
        logger.info(`Instagram: reel shared (Claude in Chrome)${r.music ? `; its track: ${r.music}${/^attached/i.test(r.music) ? "" : " (it went up with its CC0 bed)"}` : ""}.`);
        return { shared: true, ...(r.music ? { music: r.music } : {}) };
      }
      throw new Error(`Instagram did not confirm the share (${r.detail || r.stage || "no word"}).`);
    }
    if (gate.why) throw gate.why;
    if (r.error === "account") throw Object.assign(new Error(`the Chrome Claude in Chrome uses is not logged in to Instagram as @${handleOf("instagram")} (channel.accounts.instagram): log in as that account there, or fix the handle on the studio's Channel page`), { code: "IG_ACCOUNT", reason: "other" });
    if (r.error === "logged_out") throw new Error("Instagram is not logged in in the Chrome Claude in Chrome uses: log in there once.");
    if (r.error === "ui_changed") throw Object.assign(new Error(`Instagram step "${r.stage}" failed: its element is not on the page (${r.detail}).`), { code: "UI_CHANGED" });
    if (dryRun && gate.said === "DRY RUN") {
      logger.info(`Instagram DRY RUN (Claude in Chrome): the reel was ready to share, with its caption checked; not shared. ${r.detail}`);
      return { shared: false, dryRun: true, screenshot: null };
    }
    throw new Error(`Instagram step "${r.stage || "unknown"}" failed: ${r.detail || r.error || "no reason given"}.`);
  }
}

module.exports = { ChromePublisher, igAccount, postInput, replyOf, checkScript, captionHash, POST_TOOLS };
