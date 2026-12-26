/**
 * The product's own app, captured as its owner sees it (config.js channel.product.app): its address may be local
 * (http://localhost:8787) or behind a sign-in, which the guarded web capture (lib/captureBrowser.js on a fresh profile,
 * lib/captureProxy.js on public addresses only) never reaches. So it has its own path:
 *  - one Chrome profile the factory keeps, state/app-browser/ (never the user's own profile, never a debugging port):
 *    signed in once, in a window a person uses (node run.js --app-login), or by the capture's own steps
 *    (--do "type:password=..." "click:Sign in"); every capture after that runs headless on it;
 *  - the proxy lets exactly the app's host and port through, local or not; every other address stays public-only;
 *  - steps act on the app as a person would (lib/grab.js --do): click, hover, type, a key, a scroll, a wait, a page of
 *    it; each found by its words on screen, the pointer gliding to it, and each target's box and time returned, so the
 *    film draws its cursor landing exactly there;
 *  - a recording (--record): the tab's own frames (Page.startScreencast at the capture's pixel ratio), each held for its
 *    real duration and made a constant 30 fps mp4, the film engine's rate; plus the last frame as a still with its map
 *    of parts (boxes.json).
 * The session is the user's own, so a press whose words name a change (delete, send, pay, publish, sign out...), or a key that deletes, saves or sends, is
 * refused: a capture only looks. Unless the channel marks the signed-in account a test account (channel.product.demo
 * true): then a capture acts as a person would (an onboarding, a create, a send), refusing only ALWAYS (paying, buying,
 * a checkout, deleting or closing the account, signing out, changing a password). Either way, before any frame, every
 * email address on the page (and in a field) and every string in channel.product.hide is blurred (blurPrivate). A cookie the app sets for the session alone is kept beside the profile, so the next
 * capture is still signed in.
 * A public page (capturePage, grab --record/--do without --app) goes through the same steps and recorder, but logged out on
 * a fresh profile behind the public-only proxy, and only looked at (publicStepsOf, PUBLIC_REFUSE).
 */
const fs = require("fs");
const path = require("path");
const config = require("../config");
const browser = require("./captureBrowser");
const { originOf, assertCapturable } = require("./captureProxy");
const { STATE_DIR } = require("./util/paths");
const { ffmpeg } = require("./util/media");
const { removeTree } = require("./cleanup");
const { logger } = require("./util/log");
const store = require("./store");

const PROFILE = () => path.join(STATE_DIR, "app-browser");
const LOCK = () => path.join(STATE_DIR, "app-browser.lock");
const SESSION = () => path.join(PROFILE(), "factory-session-cookies.json");
// The app at a laptop's size, at twice its pixels: a push-in on one figure stays sharp on a 1920 px frame.
const SHOT = { width: 1440, height: 900, dpr: 2, mobile: false };
const FPS = 30;
const MAX_STEPS = 30;
const MAX_WAIT_MS = 10000;
const MAX_RECORD_S = 60;
// A figure that is only the moment's (a score, a run time, a count of steps done): "6/10", "2 h 20 min", "7 of 14", "18 min", "03:12".
const LIVE = /\b\d+\s*\/\s*\d+\b|\b\d+\s+of\s+\d+\b|\b\d+(?:[.,]\d+)?\s*(?:h|hr|hrs|hours?|min|mins|minutes?|sec|secs|seconds?|ms|days?)\b|\b\d{1,2}:\d{2}\b/i;
const LOCK_WAIT_MS = 3 * 60 * 1000;
// A press whose words name a change to the user's own account or data: never made by a capture. (A sign-in is no change.)
const CHANGE = /\b(create|delete|remove|destroy|erase|discard|send|pay|buy|purchase|checkout|publish|post|share|invite|submit|save|confirm|approve|archive|reset|revoke|disconnect|deactivate|transfer|withdraw|upgrade|downgrade|unsubscribe|cancel subscription|sign ?out|log ?out)\b/i;

// The presses refused even on a test account: money (a payment, a plan, an order, a price), the account itself, its
// password, and the way in; read in a press's words and its link's address.
const ALWAYS = /\b(pay|payments?|buy|purchase|check ?out|subscribe|upgrade|(?:place|submit) (?:the |my |your |an? )?order|order now|(?:delete|close|remove|deactivate|cancel) (?:my |your |the |this )?(?:account|subscription|plan)|sign ?out|log ?out|password)\b|[$€£¥₹]\s?\d/i;
// The presses a copy of this factory's own studio (a sandbox, a demo) is never filmed making: a paid reel, the research on the
// owner's Chrome, an install or an update (lib/studio/server.js refuses them there too).
const STUDIO_SPENDS = /\b(start the reel|start the research|research with claude in chrome|research again|update|install)\b/i;
// A public page is only looked at, logged out: never a press that signs in or up, downloads, follows or changes anything.
const PUBLIC_REFUSE = new RegExp(`${CHANGE.source}|${ALWAYS.source}|\\b(sign ?in|log ?in|sign ?up|register|download|follow|star|fork|comment|reply|vote)\\b`, "i");
/** True when the channel marks the signed-in account a test account (channel.product.demo true): presses that change it are made. */
const testAccount = () => config.channel.product?.demo === true;

/**
 * Marks the parts of a capture's map whose words are a live figure (LIVE) `live: true`: the film frames the
 * app's rows and controls and crops these out, so a score or a run time that is only that moment's is never a claim.
 * Returns how many parts were marked; the map is left as it was when it cannot be read.
 */
function markLive(file) {
  try {
    const boxes = JSON.parse(fs.readFileSync(file, "utf8"));
    let n = 0;
    for (const b of boxes) if (LIVE.test(String(b?.text || ""))) { b.live = true; n++; }
    if (n) fs.writeFileSync(file, JSON.stringify(boxes));
    return n;
  } catch { return 0; }
}

/** The address captures run on (channel.product.app); "" when the channel names none. */
const appUrl = () => String(config.channel.product?.app || "").trim();

/**
 * `url` as the browser opens it: with the key of a local demo studio added at capture time (lib/studio/server.js
 * captureKey), since no saved address keeps one (lib/channelFile.js noToken); any other app's as it is.
 */
async function signedIn(url, keyOf = (u) => require("./studio/server").captureKey(u)) {
  const key = await keyOf(url);
  return key ? `${url.replace(/#.*$/, "")}#token=${key}` : url;
}

/** True when `url` is on the app's own origin (scheme, host and port). */
function onApp(url, app = appUrl()) {
  if (!app) return false;
  try { return new URL(url).origin === new URL(app).origin; } catch { return false; }
}

/**
 * The --do steps as { kind, arg } (click, hover, type with its field and text, key, scroll, wait, go), checked: at most
 * MAX_STEPS, a wait of at most MAX_WAIT_MS, a scroll in px, a key a combo of named keys, a page of the app's own origin.
 */
function stepsOf(list, app = appUrl(), changes = testAccount()) {
  const out = [];
  for (const raw of list || []) {
    if (/\|\s*(click|hover|type|key|scroll|wait|go):/.test(raw)) throw new Error(`one step a --do: --do scroll:1500 --do wait:800 (got "${String(raw).slice(0, 60)}")`);
    const m = /^(click|hover|type|key|scroll|wait|go):([\s\S]+)$/.exec(String(raw).trim());
    if (!m) throw new Error(`--do takes click:<words>, hover:<words>, type:<field>=<text>, key:<keys>, scroll:<px>, wait:<ms> or go:<page> (got "${String(raw).slice(0, 60)}")`);
    const [, kind, arg] = m;
    if (kind === "type") {
      const at = arg.indexOf("=");
      if (at < 1) throw new Error(`type takes <field>=<text> (got "${arg.slice(0, 40)}")`);
      out.push({ kind, field: arg.slice(0, at).trim(), text: arg.slice(at + 1) });
    } else if (kind === "wait" || kind === "scroll") {
      const n = Number(arg);
      if (!Number.isFinite(n) || (kind === "wait" && (n < 0 || n > MAX_WAIT_MS)) || (kind === "scroll" && Math.abs(n) > 20000)) throw new Error(`${kind} takes ${kind === "wait" ? `0-${MAX_WAIT_MS} ms` : "a number of px"} (got "${arg}")`);
      out.push({ kind, n });
    } else if (kind === "key") {
      const k = keyOf(arg);
      // (a key that deletes, saves or sends is a change made without words to read: refused as such a press is; a plain
      // Enter or Space sends a typed message or presses the focused button)
      if (!changes && (["Delete", "Backspace", "Enter", " "].includes(k.key) || (k.modifiers & 6 && /^s$/i.test(k.key)))) throw new Error(`key:${arg.trim()} deletes, saves or sends: a capture only looks, so it never presses it`);
      out.push({ kind, arg: arg.trim() });
    } else if (kind === "go") {
      const u = new URL(arg.trim(), app || undefined);
      if (!onApp(u.href, app)) throw new Error(`go takes a page of the app itself (${app || "no app is set"}), not ${u.origin}`);
      out.push({ kind, url: u.href });
    } else out.push({ kind, arg: arg.trim() });
  }
  if (out.length > MAX_STEPS) throw new Error(`at most ${MAX_STEPS} steps: split a longer flow into takes (the app keeps its state between them)`);
  // (waits alone past a recording's length: refused before Chrome starts, not after a minute of acting)
  if (out.reduce((s, x) => s + (x.kind === "wait" ? x.n : 0), 0) > MAX_RECORD_S * 1000) throw new Error(`the waits add up to over ${MAX_RECORD_S} s, a recording's most: split it into takes`);
  return out;
}

/** The --do steps on a public page, checked before Chrome starts: scroll, wait and a click whose words sign in, pay, download or change nothing. */
function publicStepsOf(list) {
  for (const raw of list || []) if (!/^(scroll|wait|click):/.test(String(raw).trim())) throw new Error(`a public page takes --do scroll:<px>, wait:<ms> and click:<words> only (got "${String(raw).slice(0, 60)}"): it is looked at logged out, never typed into`);
  const steps = stepsOf(list, "", false);
  const bad = steps.find((s) => s.kind === "click" && PUBLIC_REFUSE.test(s.arg));
  if (bad) throw new Error(`click:${bad.arg} signs in, buys, downloads or changes something: a public page is only looked at`);
  return steps;
}

const MODS = { alt: 1, control: 2, ctrl: 2, meta: 4, cmd: 4, command: 4, shift: 8 };
const NAMED = { enter: [13, "Enter", "Enter"], escape: [27, "Escape", "Escape"], esc: [27, "Escape", "Escape"], tab: [9, "Tab", "Tab"], backspace: [8, "Backspace", "Backspace"], delete: [46, "Delete", "Delete"], space: [32, " ", "Space"], arrowup: [38, "ArrowUp", "ArrowUp"], arrowdown: [40, "ArrowDown", "ArrowDown"], arrowleft: [37, "ArrowLeft", "ArrowLeft"], arrowright: [39, "ArrowRight", "ArrowRight"], home: [36, "Home", "Home"], end: [35, "End", "End"], pageup: [33, "PageUp", "PageUp"], pagedown: [34, "PageDown", "PageDown"], "/": [191, "/", "Slash"] };
/** A combo ("Control+K", "Cmd+K", "Escape") as { modifiers, key, code, vk, text }; throws on a key it does not know. */
function keyOf(combo) {
  const parts = String(combo).split("+").map((p) => p.trim()).filter(Boolean);
  const last = parts.pop() || "";
  let modifiers = 0;
  for (const p of parts) {
    if (!MODS[p.toLowerCase()]) throw new Error(`key: "${p}" is not a modifier (Control, Cmd, Alt, Shift)`);
    modifiers |= MODS[p.toLowerCase()];
  }
  const named = NAMED[last.toLowerCase()];
  if (named) return { modifiers, vk: named[0], key: named[1], code: named[2], text: named[1] === " " ? " " : "" };
  if (/^[a-z0-9]$/i.test(last)) {
    const up = last.toUpperCase(), shift = modifiers & 8;
    return { modifiers, vk: up.charCodeAt(0), key: shift ? up : last.toLowerCase(), code: /\d/.test(up) ? `Digit${up}` : `Key${up}`, text: shift ? up : last.toLowerCase() };
  }
  throw new Error(`key: "${last}" is not a key it knows (a letter, a digit, Enter, Escape, Tab, Space, an arrow, Home, End, PageUp, PageDown, Backspace, Delete, /)`);
}

/**
 * Runs IN THE PAGE: the part a step names, by its words, scrolled into view: { x, y, w, h (CSS px in the viewport),
 * text, password } or null. A field (`field` true) by its label, placeholder, name, id, aria-label or type; anything
 * else by what it says (a button, link, tab or menu item first; then the smallest element whose words are those),
 * an exact match before a start before a part.
 */
function findInPage(words, field) {
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
  // (a link's address as words, so one to /logout or /billing/checkout is refused as its words would be, as a go: is)
  const hrefWords = (href) => { try { const u = new URL(href); return decodeURIComponent(u.pathname + u.search + u.hash).replace(/[/?#=&_.-]+/g, " ").trim(); } catch { return ""; } };
  const want = norm(words);
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width >= 2 && r.height >= 2 && (!e.checkVisibility || e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })); };
  const sayOf = field
    ? (e) => [e.labels && e.labels[0] && e.labels[0].innerText, e.placeholder, e.name, e.id, e.getAttribute("aria-label"), e.type].map(norm)
    : (e) => [e.innerText, e.getAttribute("aria-label"), e.getAttribute("title"), e.value && e.type !== "password" ? e.value : ""].map(norm);
  const pool = field
    ? [...document.querySelectorAll("input:not([type=hidden]), textarea, select, [contenteditable=true], [role=textbox], [role=searchbox], [role=combobox]")]
    : [...document.querySelectorAll("button, a, summary, label, select, [role=button], [role=tab], [role=link], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio], input[type=submit], input[type=button], [onclick], [tabindex]"), ...document.querySelectorAll("body *")];
  let best = null;
  for (const e of pool) {
    if (!seen(e)) continue;
    const says = sayOf(e).filter(Boolean);
    const rank = says.includes(want) ? 0 : says.some((s) => s.startsWith(want)) ? 1 : says.some((s) => s.includes(want)) ? 2 : -1;
    if (rank < 0) continue;
    const r = e.getBoundingClientRect(), area = r.width * r.height;
    // (fields that say the same, a list's rows: the first still empty, so "Their name" twice fills row 1, then row 2)
    const full = field && Boolean(e.value || (e.isContentEditable && e.textContent.trim()));
    if (!best || rank < best.rank || (rank === best.rank && (full < best.full || (full === best.full && area < best.area)))) best = { e, rank, area, full };
  }
  if (!best) return null;
  const r0 = best.e.getBoundingClientRect();
  if (r0.top < 0 || r0.bottom > innerHeight || r0.left < 0 || r0.right > innerWidth) best.e.scrollIntoView({ block: "center", inline: "center" });
  const r = best.e.getBoundingClientRect();
  // (what the press at its centre lands on, and the words of the control that takes it: a found span's button, an icon
  // button's title, an overlay over the part, all read, as the press is the control's and not the words')
  const CONTROL = "a[href], button, summary, select, input, [role=button], [role=tab], [role=link], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio], [onclick]";
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const wordsOf = (e) => (e ? [e.innerText, e.getAttribute("aria-label"), e.getAttribute("title"), e.type !== "password" ? e.value : ""].map((s) => norm(s).slice(0, 200)).join(" ") : "");
  const said = [...new Set([best.e, best.e.closest(CONTROL), top, top && top.closest(CONTROL)])].map(wordsOf).join(" ").trim();
  return { x: r.left, y: r.top, w: r.width, h: r.height, text: norm(best.e.innerText || best.e.getAttribute("aria-label") || best.e.placeholder || "").slice(0, 80), said, covered: !top || !(best.e.contains(top) || top.contains(best.e)), password: best.e.type === "password", href: hrefWords(best.e.closest("a[href]")?.href),
    // (what a public page's click may not be: a form or a field, a download, or no link or button at all)
    form: Boolean(best.e.closest("form, input, textarea, select, label, [contenteditable=true], [role=textbox], [role=searchbox], [role=combobox]")), download: Boolean(best.e.closest("a[download]")),
    control: Boolean(best.e.closest("a[href], button, summary, [role=button], [role=tab], [role=link], [role=menuitem], [aria-expanded]")) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The app's page `url` loaded in `tab`, left to settle (no overlay is dropped: the app's own dialogs are its material). */
async function load(cdp, tab, url) {
  let onLoad;
  const loaded = new Promise((resolve) => {
    onLoad = (msg) => { if (msg.sessionId === tab.sessionId && msg.method === "Page.loadEventFired") resolve(); };
    cdp.on(onLoad);
    setTimeout(resolve, 25000);
  });
  try {
    const nav = await tab.s("Page.navigate", { url }, 25000);
    if (nav.errorText) throw new Error(`${url} did not open (${nav.errorText}): is the app running?`);
    await loaded;
  } finally {
    cdp.off(onLoad);
  }
  await sleep(1500);
}

/**
 * Acts out `steps` in `tab`: the pointer glides from where it was to each part (14 moves over about 0.4 s, eased),
 * so hovers light as a person's would. Returns each step with its target's box in the capture's px and the clock
 * second it acted at (the press, the first key or the first letter).
 */
async function act(cdp, tab, steps, { refuse = testAccount() ? ALWAYS : CHANGE, studio = false, look = false, shot = SHOT } = {}) {
  const d = shot.dpr;
  let at = [shot.width / 2, shot.height / 2];
  const mouse = (type, [x, y], extra = {}) => tab.s("Input.dispatchMouseEvent", { type, x, y, button: "none", ...extra });
  const glide = async (to) => {
    for (let i = 1; i <= 14; i++) {
      const k = i / 14, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      await mouse("mouseMoved", [at[0] + (to[0] - at[0]) * e, at[1] + (to[1] - at[1]) * e]);
      await sleep(30);
    }
    at = to;
  };
  const find = async (words, field) => {
    const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `(${findInPage})(${JSON.stringify(words)}, ${field})` });
    if (!result?.value) throw new Error(`no ${field ? "field" : "part"} says "${words}" on the app's page now`);
    await sleep(250);
    return result.value;
  };
  const done = [];
  for (const s of steps) {
    const rec = { do: s.kind === "type" ? `type:${s.field}` : `${s.kind}:${s.arg ?? s.n ?? s.url}` };
    if (s.kind === "wait") await sleep(s.n);
    else if (s.kind === "go") {
      // (a page whose address signs out, pays or ends the account is that press)
      const u = new URL(s.url), words = decodeURIComponent(u.pathname + u.search + u.hash).replace(/[/?#=&_.-]+/g, " ");
      if (refuse.test(words)) throw new Error(`go:${s.url} ${refuse === ALWAYS ? "pays, ends the account or its sign-in: never opened, even on a test account" : "names a change to the account: a capture only looks"}`);
      rec.t = Date.now() / 1000;
      await load(cdp, tab, s.url);
    }
    else if (s.kind === "scroll") {
      rec.t = Date.now() / 1000;
      // (a real, smooth scroll at a reader's pace, as the page eases it: never a jump)
      await tab.s("Input.synthesizeScrollGesture", { x: at[0], y: at[1], yDistance: -s.n, speed: 900, gestureSourceType: "mouse" }, 30000);
      await sleep(300);
    } else if (s.kind === "key") {
      const k = keyOf(s.arg), plain = !(k.modifiers & 6) && k.text;
      rec.t = Date.now() / 1000;
      await tab.s("Input.dispatchKeyEvent", { type: plain ? "keyDown" : "rawKeyDown", modifiers: k.modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, ...(plain ? { text: k.text } : {}) });
      await tab.s("Input.dispatchKeyEvent", { type: "keyUp", modifiers: k.modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.vk });
      await sleep(400);
    } else {
      const part = await find(s.kind === "type" ? s.field : s.arg, s.kind === "type");
      if (s.kind === "click" && part.covered) throw new Error(`"${s.arg}" (${part.text || "the part"}) is covered by another part at its centre: a press there would land on that, so it is not pressed`);
      if (s.kind === "click" && refuse.test(`${s.arg} ${part.text} ${part.said} ${part.href}`)) throw new Error(`"${s.arg}" (${part.text || "the part"}) ${refuse === ALWAYS ? "pays, ends the account or its sign-in: never pressed, even on a test account" : look ? "signs in, buys, downloads or changes something: a public page is only looked at" : "names a change to the account: a capture only looks, so it never presses it (a test account, channel.product.demo true, allows it)"}`);
      if (s.kind === "click" && look && (part.form || part.download || !part.control)) throw new Error(`"${s.arg}" (${part.text || "the part"}) is ${part.form ? "a form or a field" : part.download ? "a download" : "no link or button"}: a public page takes a click on a link or a button that opens or expands only`);
      if (s.kind === "click" && studio && STUDIO_SPENDS.test(`${s.arg} ${part.text}`)) throw new Error(`"${s.arg}" (${part.text}) on this factory's own studio starts a paid reel, the owner's Chrome or an update: never pressed in a film (the sandbox refuses it too). Film New reel filled in up to Start; a reel at work comes from the owner's recordings or a demo of a job`);
      const mid = [part.x + part.w / 2, part.y + part.h / 2];
      await glide(mid);
      rec.box = [part.x, part.y, part.w, part.h].map((v) => Math.round(v * d));
      if (s.kind === "hover") { rec.t = Date.now() / 1000; await sleep(600); }
      else {
        rec.t = Date.now() / 1000;
        await mouse("mousePressed", mid, { button: "left", clickCount: 1 });
        await sleep(70);
        await mouse("mouseReleased", mid, { button: "left", clickCount: 1 });
        if (s.kind === "type") {
          await sleep(150);
          // (text that holds an address or a hidden word is blurred from its first letter, not from its @)
          const hide = (config.channel.product?.hide || []).filter((w) => typeof w === "string" && w);
          if (/@/.test(s.text) || hide.some((w) => s.text.toLowerCase().includes(w.toLowerCase()))) await tab.s("Runtime.evaluate", { expression: `(() => { const e = document.activeElement; if (e && e.style) { e.setAttribute("data-factory-blur", ""); e.style.setProperty("filter", "blur(max(10px, 0.6em))", "important"); } })()` });
          // (a password's letters never reach the record: only that it was typed)
          for (const ch of Array.from(s.text)) { await tab.s("Input.insertText", { text: ch }); await sleep(55); }
          rec.text = part.password ? "(a password)" : s.text;
        } else rec.text = part.text;
        await sleep(350);
      }
    }
    done.push(rec);
  }
  return done;
}

/**
 * Runs IN THE PAGE, from its first byte (Page.addScriptToEvaluateOnNewDocument): blurs every element whose words hold
 * an email address or one of `hide` (channel.product.hide), and every email field and field whose value holds one, as
 * the page changes, before it paints: no frame of a capture shows them.
 */
function blurPrivate(hide) {
  const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
  const words = hide.map((w) => String(w).toLowerCase()).filter(Boolean);
  const parts = words.flatMap((w) => w.split(/\s+/)).filter((p) => p.length >= 3);
  const hit = (s) => { s = String(s || ""); return EMAIL.test(s) || words.some((w) => s.toLowerCase().includes(w)); };
  // (the blur grows with the type: 8 px left a 44 px address readable)
  const mark = (e) => { if (e && e.style && !e.hasAttribute("data-factory-blur")) { e.setAttribute("data-factory-blur", ""); e.style.setProperty("filter", "blur(max(10px, 0.6em))", "important"); } };
  // (an address or a name split over elements, <b>bob</b>@example.com: the nearest small part holding it whole)
  const whole = (n) => {
    const t = n.nodeValue.toLowerCase();
    if (!t.includes("@") && !parts.some((p) => t.includes(p))) return null;
    for (let e = n.parentElement, i = 0; e && i < 4; e = e.parentElement, i++) if (e.textContent.length < 400 && hit(e.textContent)) return e;
    return null;
  };
  const roots = new Set([document]);
  const observer = new MutationObserver(() => soon());
  // (a same-origin frame's words are on screen too: swept and watched like the page's; a cross-origin
  // frame throws on access and stays out — its pixels cannot be checked, said where the capture is taken)
  const framesIn = (root) => {
    for (const f of root.querySelectorAll("iframe")) {
      try { const d = f.contentDocument; if (d && !roots.has(d)) { roots.add(d); observer.observe(d, { subtree: true, childList: true, characterData: true }); } } catch { /* cross-origin: unreadable */ }
    }
  };
  const sweep = () => {
    for (const root of [...roots]) {
      framesIn(root);
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n; (n = walk.nextNode());) {
        // (an open shadow root's words are on screen too: swept and watched like the page's)
        if (n.nodeType === 1) { if (n.shadowRoot && !roots.has(n.shadowRoot)) { roots.add(n.shadowRoot); observer.observe(n.shadowRoot, { subtree: true, childList: true, characterData: true }); } continue; }
        if (hit(n.nodeValue)) mark(n.parentElement);
        else mark(whole(n));
      }
      // (an email field from its first letter: its words before the @ are already the address; any field from its @, as
      // "grace@e" is typed and before it is a whole address)
      for (const e of root.querySelectorAll("input, textarea")) if (e.type !== "password" && (e.type === "email" || /e-?mail/i.test(`${e.name} ${e.id} ${e.autocomplete} ${e.placeholder}`) || String(e.value).includes("@") || hit(e.value))) mark(e);
    }
  };
  let due = 0;
  const soon = () => { if (!due) due = requestAnimationFrame(() => { due = 0; sweep(); }); };
  observer.observe(document, { subtree: true, childList: true, characterData: true });
  document.addEventListener("input", sweep, true);
  sweep();
}

/** `s` with every email address and channel.product.hide word dotted out, as blurPrivate blurs them on screen. */
function scrub(s) {
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // (and an address split over elements, <b>bob</b>@example.com: its domain)
  let out = String(s).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "•••@•••").replace(/@[\w-]+(?:\.[\w-]+)+/g, "@•••");
  for (const w of (config.channel.product?.hide || []).filter((x) => typeof x === "string" && x.trim())) out = out.replace(new RegExp(esc(w.trim()), "gi"), "•••");
  return out;
}
/** Every text file in `paths` (files or folders: .json, .html, .css, .txt) scrubbed in place. */
function scrubFiles(paths) {
  for (const p of paths) {
    let files = [];
    try { files = fs.statSync(p).isDirectory() ? fs.readdirSync(p, { recursive: true }).map((f) => path.join(p, f)) : [p]; } catch { continue; }
    for (const f of files.filter((x) => /\.(json|html?|css|txt)$/i.test(x))) {
      const t = fs.readFileSync(f, "utf8"), c = scrub(t);
      if (c !== t) fs.writeFileSync(f, c);
    }
  }
}

/** The app's session-only cookies, kept beside the profile when the browser closes and laid back when it opens. */
async function keepSession(cdp, host) {
  const { cookies = [] } = await cdp.send("Storage.getCookies").catch(() => ({}));
  const own = cookies.filter((c) => c.session && (host === c.domain.replace(/^\./, "") || host.endsWith(c.domain.startsWith(".") ? c.domain : `.${c.domain}`)));
  fs.writeFileSync(SESSION(), JSON.stringify(own));
}
async function restoreSession(cdp) {
  let cookies = [];
  try { cookies = JSON.parse(fs.readFileSync(SESSION(), "utf8")); } catch { return; }
  if (Array.isArray(cookies) && cookies.length) await cdp.send("Storage.setCookies", { cookies: cookies.map(({ session, size, ...c }) => c) }).catch(() => {});
}

/**
 * The app's profile in a Chrome of its own, one process at a time (Chrome opens a profile once): `fn(cdp)` with it,
 * then it is closed and its session kept. Throws when no app is set, or another capture holds it for LOCK_WAIT_MS.
 */
async function withApp(fn, { headless = true, app = appUrl() } = {}) {
  if (!app) throw new Error("no app is set (config.js channel.product.app, or node run.js --make --app <address>)");
  const until = Date.now() + LOCK_WAIT_MS;
  while (!store.lock(LOCK())) {
    if (Date.now() > until) throw new Error("another capture of the app has held its browser for 3 minutes");
    await sleep(1000);
  }
  let cdp = null;
  try {
    cdp = await browser.launch({ profile: PROFILE(), allow: app, headless, scale: headless ? SHOT.dpr : 0 });
    await restoreSession(cdp);
    return await fn(cdp);
  } finally {
    if (cdp) {
      if (!cdp.isDead()) await keepSession(cdp, originOf(app).hostname).catch(() => {});
      await cdp.close();
    }
    fs.rmSync(LOCK(), { force: true });
  }
}

/** In the page: why it reads as the app's sign-in page (a password field on screen, a sign-in address or title), or "". */
function signInIn() {
  if ([...document.querySelectorAll('input[type="password"]')].some((e) => e.offsetWidth > 0 && e.offsetHeight > 0)) return "a password field is on screen";
  const said = /\b(sign[\s_-]?in|log[\s_-]?in|signin|login|auth)\b/i;
  if (said.test(location.pathname + location.hash)) return `its address is ${location.pathname}${location.hash}`;
  if (said.test(document.title)) return `its title is "${document.title}"`;
  // (a page that says its session is gone: a studio opened with no key or an old one shows "Not signed in". Only a
  // sparse page counts: a full page that lists another site's login as "Logged out", as the studio's own logins do, is
  // the app signed in)
  const text = document.body ? document.body.innerText : "";
  const gone = text.trim().length < 600 && /\b(not signed in|not logged in|signed out|logged out|session (?:has )?expired|(?:sign|log) ?in to continue)\b/i.exec(text);
  if (gone) return `it says "${gone[0]}"`;
  return "";
}

/**
 * The app's page `url` after `steps`, as `<out>.jpg` with its map of parts (and with `record`, the steps as they
 * happened, `<out>.mp4` at FPS, and the steps' boxes and seconds in it). `dark`: true or false for a theme, null for
 * the app's own. Returns the grab record's fields. Throws (code SIGNED_OUT) when the page after the steps is the app's
 * sign-in page: a capture of it is never "the app".
 */
async function captureApp(url, out, { steps = [], record = false, dark = null } = {}) {
  if (!onApp(url)) throw new Error(`${url} is not the app (${appUrl() || "none is set"}): --app takes a page of the product's own app`);
  return withApp(async (cdp) => {
    const tab = await browser.openTab(cdp, SHOT, dark);
    await tab.s("Page.addScriptToEvaluateOnNewDocument", { source: `(${blurPrivate})(${JSON.stringify((config.channel.product?.hide || []).filter((w) => typeof w === "string"))})` });
    try {
      // (a key added: the app is a copy of this factory's own studio, a sandbox or a demo)
      const opened = await signedIn(url), studio = opened !== url;
      await load(cdp, tab, opened);
      // (pixels the DOM blur cannot reach — canvas paint and cross-origin frames — are named, not assumed clean)
      try {
        const { result: risky } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `({ canvases: document.querySelectorAll("canvas").length, frames: [...document.querySelectorAll("iframe")].filter((f) => { try { return !f.contentDocument; } catch (e) { return true; } }).length })` });
        const hidden = (config.channel.product?.hide || []).filter((w) => typeof w === "string").length;
        if (risky && hidden && (risky.canvases || risky.frames)) logger.warn(`Factory: the app capture holds ${risky.canvases} canvas(es) and ${risky.frames} unreadable frame(s): private words painted there are not blurred; check the stills for account addresses and hidden phrases before using them.`);
      } catch { /* the capture goes on with the DOM blur */ }
      return await take(cdp, tab, out, { steps, record, kinds: ["app", "app-video"], how: { studio }, after: (why) => { throw Object.assign(new Error(`the app shows its sign-in page after the steps (${why}): sign in once with node run.js --app-login, or give the sign-in as steps (--do "type:password=..." "click:Sign in")`), { code: "SIGNED_OUT" }); } });
    } finally {
      await tab.close();
    }
  });
}

/**
 * A public page as a logged-out visitor sees it, after `steps` (publicStepsOf), with `record` recorded as the app is: on a
 * fresh profile behind the public-only proxy (no app let through, no kept sign-in), its overlays dropped as a page
 * capture's are. A wall or an error page throws (PAGE_REFUSED), and so does a sign-in page the steps reach. `dark` as a
 * page capture's; `shot` its viewport (one of a page capture's, grab --page), else the app's. Kind "page", recorded "page-recording".
 */
async function capturePage(url, out, { steps = [], record = false, dark = true, shot = SHOT, tz } = {}) {
  await assertCapturable(url);
  const cdp = await browser.launch({ scale: shot.dpr });
  try {
    const tab = await browser.openTab(cdp, shot, dark, { tz });
    try {
      // (a page a click opens has its overlays dropped as the first one's are, by navigate: twice, after it settles)
      await tab.s("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("load", () => { for (const ms of [1500, 1900]) setTimeout(() => { try { ${browser.CLEAR_OVERLAYS}; } catch (e) {} }, ms); })` });
      const info = await browser.navigate(cdp, tab, url, { ...shot, fullMax: 0 });
      const refused = browser.refusedPage(info);
      if (refused) throw Object.assign(new Error(`${url} answered with ${refused}`), { code: "PAGE_REFUSED" });
      return await take(cdp, tab, out, { steps, record, kinds: ["page", "page-recording"], how: { refuse: PUBLIC_REFUSE, look: true, shot }, after: (why) => { throw Object.assign(new Error(`the steps reached a sign-in page (${why}): a public page is recorded logged out`), { code: "SIGNED_OUT" }); } });
    } finally {
      await tab.close();
    }
  } finally {
    await cdp.close();
  }
}

/**
 * Acts out `steps` in the loaded `tab` (act, with `how`), with `record` recorded (the tab's screencast, encode), and takes
 * the still after them with its map of parts: the grab record's fields, its kind kinds[0] (kinds[1] recorded). `after(why)`
 * is called when the page after the steps reads as a sign-in page (signInIn).
 */
async function take(cdp, tab, out, { steps, record, kinds, how, after }) {
  const shot = how.shot || SHOT;
  const frames = [];
  let dir = null;
  let onFrame = null;
  try {
    if (record) {
      dir = fs.mkdtempSync(`${out}-rec-`);
      onFrame = (msg) => {
        if (msg.sessionId !== tab.sessionId || msg.method !== "Page.screencastFrame") return;
        const file = path.join(dir, `${String(frames.length + 1).padStart(5, "0")}.jpg`);
        fs.writeFileSync(file, Buffer.from(msg.params.data, "base64"));
        frames.push({ file, at: Date.now() / 1000 });
        tab.s("Page.screencastFrameAck", { sessionId: msg.params.sessionId }).catch(() => {});
      };
      cdp.on(onFrame);
      await tab.s("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: shot.width * shot.dpr, maxHeight: shot.height * shot.dpr, everyNthFrame: 1 });
      await sleep(500);
    }
    const t0 = record ? frames[0]?.at ?? Date.now() / 1000 : 0;
    const done = await browser.withDeadline(act(cdp, tab, steps, how), (MAX_RECORD_S + 30) * 1000, "the steps");
    const { result } = await tab.s("Runtime.evaluate", { returnByValue: true, expression: `(${signInIn})()` });
    if (result?.value) after(result.value);
    if (record) {
      await sleep(800);
      await tab.s("Page.stopScreencast").catch(() => {});
      cdp.off(onFrame);
      onFrame = null;
    }
    const still = `${out}.jpg`;
    const size = await browser.screenshot(tab, { ...shot, fullMax: 0 }, 0, still);
    // (the blur is on screen only: the map of parts, the page's components and the record get the words dotted out)
    scrubFiles([browser.boxesFile(still), browser.domFolder(still)]);
    const got = { kind: kinds[0], file: still, ...size, boxes: browser.boxesFile(still), steps: done.map(({ t, ...s }) => ({ ...s, ...(s.text ? { text: scrub(s.text) } : {}) })) };
    if (kinds[0] === "app") markLive(got.boxes);
    if (!record) return got;
    if (!frames.length) throw new Error("the recording caught no frame");
    const end = Date.now() / 1000;
    if (end - t0 > MAX_RECORD_S) throw new Error(`a recording runs ${MAX_RECORD_S} s at most: split it into takes (the app keeps its state between them)`);
    const video = encode(frames, end, `${out}.mp4`, dir);
    // (each step's second in the clip, as the film's cursor needs it: before the first frame is 0)
    return { ...got, kind: kinds[1], still, file: video.file, seconds: video.seconds, fps: FPS, steps: got.steps.map((s, i) => ({ ...s, ...(done[i].t ? { at: Number(Math.max(0, done[i].t - t0).toFixed(3)) } : {}) })) };
  } finally {
    if (onFrame) cdp.off(onFrame);
    if (dir) removeTree(dir);
  }
}

/**
 * The screencast's frames as a constant-rate mp4: each frame held from its arrival to the next one's (the last to
 * `end`), resampled to FPS. Returns { file, seconds }.
 */
function encode(frames, end, file, dir) {
  const lines = [];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].at : end;
    lines.push(`file '${path.basename(f.file)}'`, `duration ${Math.max(0.001, next - f.at).toFixed(4)}`);
  });
  // (the concat demuxer takes the last entry's duration only when the file is named once more; that repeat then adds
  // a second or more of its own, so the clip is cut at its real length: each step's second in it stays the clock's)
  lines.push(`file '${path.basename(frames[frames.length - 1].file)}'`);
  fs.writeFileSync(path.join(dir, "frames.txt"), `${lines.join("\n")}\n`);
  const seconds = Number((end - frames[0].at).toFixed(2));
  ffmpeg(["-f", "concat", "-safe", "0", "-i", "frames.txt", "-t", String(seconds), "-vf", `fps=${FPS},scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`, "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-movflags", "+faststart", path.resolve(file)], { cwd: dir, timeoutMs: 10 * 60 * 1000 });
  return { file, seconds };
}

/**
 * The window a person signs in to the app in (node run.js --app-login): the app's profile, visible, at its address;
 * returns when the window is closed, its session kept.
 */
async function login(url = appUrl()) {
  return withApp(async (cdp) => {
    await cdp.send("Target.createTarget", { url: await signedIn(url) });
    const { targetInfos = [] } = await cdp.send("Target.getTargets").catch(() => ({}));
    for (const t of targetInfos.filter((x) => x.type === "page" && x.url === "about:blank")) await cdp.send("Target.closeTarget", { targetId: t.targetId }).catch(() => {});
    // (the session is read while the window is open: once it closes, the browser is gone)
    const host = originOf(url).hostname;
    while (!cdp.isDead()) {
      await keepSession(cdp, host).catch(() => {});
      await Promise.race([cdp.exited, sleep(2000)]);
    }
  }, { headless: false, app: url });
}

module.exports = { PROFILE, SESSION, SHOT, FPS, CHANGE, ALWAYS, PUBLIC_REFUSE, LIVE, testAccount, scrub, markLive, appUrl, onApp, signedIn, stepsOf, publicStepsOf, keyOf, act, captureApp, capturePage, encode, login };
