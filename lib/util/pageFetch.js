/**
 * Fetches the page a post links to and reduces it to readable text, so a story is researched from the
 * real announcement instead of a 40-word post: plain HTTP, public hosts only, size and time limits; a page that
 * blocks it is tried by the fetch ladder's next step (a headless browser: see "the fetch ladder").
 * Every failure returns null and the caller falls back to the post alone. getRaw() reads a public feed or
 * API answer (RSS, Atom, JSON) under the same host rules, as it comes; wikiExtract() reads an encyclopedia page
 * as plain text through it.
 *
 * Also the factory's one rule for which hosts are public (resolvePublic, isLocalName): page captures
 * and downloads (assets.js) use it too.
 */

const dns = require("dns");
const dnsPromises = dns.promises;
const http = require("http");
const https = require("https");
const net = require("net");
const { Readable } = require("stream");
const cheerio = require("cheerio");
const { logger } = require("./log");

const MAX_BYTES = 1500000;
const TIMEOUT_MS = 10000;
const MAX_REDIRECTS = 5;
const MIN_TEXT_CHARS = 400;
const MAX_TEXT_CHARS = 6000;
// The links a page's result keeps (where research looks for the primary source a write-up cites).
const MAX_LINKS = 100;
// The pictures and videos a page's result lists (the scout grabs one by its address).
const MAX_MEDIA = 20;
const { userAgent } = require("./paths");
const config = require("../../config");
const USER_AGENT = userAgent("Mozilla/5.0 (compatible; ");
const AIC_AGENT = userAgent();

// Hosts that never yield article text (login walls, video, social shells).
const SKIP_HOST_RE = /(^|\.)(x\.com|twitter\.com|youtube\.com|youtu\.be|instagram\.com|facebook\.com|fb\.com|tiktok\.com|linkedin\.com|lnkd\.in|discord\.com|discord\.gg|open\.spotify\.com|twitch\.tv|t\.me|reddit\.com|pbs\.twimg\.com)$/i;
// Interstitials and walls that look like pages but carry no content.
const WALL_RE = /(enable javascript|javascript is (?:disabled|required)|verify you are (?:a )?human|are you a robot|just a moment|access denied|sign in to (?:continue|view|read)|log in to (?:continue|view|read)|subscribe to (?:continue|read)|403 forbidden|404 not found|page not found|captcha)/i;
// github.com/<first>/<second> is a repo only when <first> is a user or org, not one of GitHub's own sections.
const GITHUB_RESERVED = new Set(["features", "orgs", "topics", "collections", "sponsors", "marketplace", "settings", "pricing", "enterprise", "about", "login", "join", "explore", "notifications", "organizations", "users", "apps", "search", "security", "customer-stories", "readme", "resources", "solutions", "trending"]);
const TEXT_TYPES = /^(text\/html|application\/xhtml\+xml|text\/plain|text\/markdown)\b/i;

// Eight 16-bit groups of an IPv6 address (handles "::" and an embedded dotted IPv4 tail).
function ipv6Groups(ip) {
  let text = ip.toLowerCase().split("%")[0];
  const tail = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    const o = tail[1].split(".").map(Number);
    text = text.slice(0, -tail[1].length) + ((o[0] << 8) | o[1]).toString(16) + ":" + ((o[2] << 8) | o[3]).toString(16);
  }
  const [head, rest] = text.split("::");
  const h = head ? head.split(":") : [];
  const t = rest !== undefined && rest !== "" ? rest.split(":") : [];
  const fill = rest === undefined ? [] : Array(Math.max(0, 8 - h.length - t.length)).fill("0");
  const groups = [...h, ...fill, ...t].map((g) => parseInt(g || "0", 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

function isPrivateV4(a, b, c) {
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    return isPrivateV4(a, b, c);
  }
  if (net.isIPv6(ip)) {
    const g = ipv6Groups(ip);
    if (!g) return true;
    const v4 = (hi, lo) => isPrivateV4(hi >> 8, hi & 255, lo >> 8);
    if (g.slice(0, 6).every((x) => x === 0)) return true; // ::, ::1 and the deprecated IPv4-compatible block
    if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return v4(g[6], g[7]); // IPv4-mapped
    if (g.slice(0, 4).every((x) => x === 0) && g[4] === 0xffff && g[5] === 0) return true; // IPv4-translated (::ffff:0:0/96)
    if (g[0] === 0x64 && g[1] === 0xff9b) return true; // NAT64: reaches whatever the embedded IPv4 is
    if (g[0] === 0x2002) return true; // 6to4
    if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8)) return true; // Teredo, documentation
    if (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // discard prefix
    // Unique-local, link-local, deprecated site-local (fec0::/10), multicast.
    return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00;
  }
  return true;
}

// Runs start() and settles with it, or rejects as soon as the signal aborts (never starts when already aborted).
function abortable(start, signal) {
  if (!signal) return start();
  if (signal.aborted) return Promise.reject(new Error("aborted"));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Error("aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    start().then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

// Names that are never a public site: localhost and the local, internal and LAN suffixes.
const LOCAL_NAME = /(^localhost$|\.localhost$|\.local$|\.internal$|\.lan$|\.home\.arpa$|\.corp$)/i;
/** A host as compared: no IPv6 brackets, no trailing dot ("localhost." is localhost), lowercase. */
const bareHost = (host) => String(host || "").replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
/** True for a name that is never a public site: a local suffix, or a single label (a LAN host). Address literals are isPrivateIp's. */
function isLocalName(host) {
  const bare = bareHost(host);
  return !bare || LOCAL_NAME.test(bare) || (!net.isIP(bare) && !bare.includes("."));
}

/**
 * Resolves a host to one public address, or throws: loopback, private, link-local and metadata
 * addresses are refused, and so are names that resolve to one, so a link can never point a fetch at
 * internal services. `signal` bounds the lookup.
 */
async function resolvePublic(host, signal) {
  const bare = bareHost(host);
  if (net.isIP(bare)) {
    if (isPrivateIp(bare)) throw new Error(`blocked address ${bare}`);
    return bare;
  }
  if (isLocalName(bare)) throw new Error(`blocked host ${bare}`);
  // dns.lookup takes no signal, so a stalled resolver is raced against the fetch budget.
  const records = await abortable(() => dnsPromises.lookup(bare, { all: true }), signal);
  if (!records.length || records.some((r) => isPrivateIp(r.address))) throw new Error(`blocked address for ${bare}`);
  return records[0].address;
}

// The address checked here is the address connected to: validating a name and then letting
// fetch() resolve it again would let a DNS answer change in between (rebinding).
function pinnedLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) return callback(new Error("blocked address"));
    if (options && options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

// A fetch()-shaped GET over http(s) with the pinned lookup. No redirects are followed here;
// getText() does that itself so every hop is validated.
function secureFetch(url, { headers = {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    // Node skips the lookup hook for literal IPs, so pinnedLookup alone would let 127.0.0.1 through.
    const literal = target.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(literal) && isPrivateIp(literal)) return reject(new Error("blocked address"));
    const transport = target.protocol === "https:" ? https : http;
    // (the Art Institute of Chicago's API and images answer only a client that names itself in this header, its API's rule)
    if (/(^|\.)artic\.edu$/i.test(target.hostname)) headers = { ...headers, "AIC-User-Agent": AIC_AGENT };
    const req = transport.request(target, { method: "GET", headers, lookup: pinnedLookup, signal }, (res) => {
      const status = res.statusCode || 0;
      // Node reads any three digits as a status, a Response takes 200..599 only: anything else is a failed
      // request here, never a throw in this callback (nothing could catch it: the process would die).
      if (status < 200 || status > 599) {
        res.destroy();
        reject(new Error(`HTTP ${status}`));
        return;
      }
      const out = new Headers();
      for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) out.append(k, Array.isArray(v) ? v.join(", ") : v);
      const empty = status === 204 || status === 205 || status === 304 || (status >= 300 && status < 400);
      // A redirect body is never read: close the socket instead of draining a body that may never end.
      if (empty) res.destroy();
      resolve(new Response(empty ? null : Readable.toWeb(res), { status, headers: out }));
    });
    req.on("error", reject);
    req.end();
  });
}

// The page's declared charset: the Content-Type header, else a <meta> in the first bytes.
function detectCharset(type, bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return "utf-8";
  const header = (String(type).match(/charset\s*=\s*["']?([\w.:-]+)/i) || [])[1];
  if (header) return header;
  const head = bytes.subarray(0, 4096).toString("latin1");
  const meta = (head.match(/<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i) || [])[1] || "utf-8";
  return /^utf-?16/i.test(meta) ? "utf-8" : meta; // a page that could declare it in ASCII is not UTF-16
}

function decodeBody(bytes, type) {
  try {
    return new TextDecoder(detectCharset(type, bytes), { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes); // unknown label
  }
}

/** Lets a response's unread body go, so its socket closes now instead of when it is collected. Never throws. */
async function discardBody(response) {
  try { await response?.body?.cancel(); } catch { /* already read or closed */ }
}

/** The body as text in its own charset, cut at `maxBytes`. */
async function readText(response, type = "", maxBytes = MAX_BYTES) {
  const reader = response.body?.getReader?.();
  if (!reader) return decodeBody(Buffer.from(await response.arrayBuffer()).subarray(0, maxBytes), type);
  const chunks = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  try { await reader.cancel(); } catch { /* already closed */ }
  return decodeBody(Buffer.concat(chunks.map((c) => Buffer.from(c))).subarray(0, maxBytes), type);
}

const PAGE_HEADERS = { "User-Agent": USER_AGENT, Accept: "text/html,text/plain,text/markdown;q=0.9,*/*;q=0.1" };
/**
 * Follows redirects by hand so every hop is checked against the host rules. A page (the default) is never
 * read from a host that yields no article text, and only as text; a feed (`page: false`) is read from any
 * public host, whatever its type.
 */
async function getText(startUrl, { fetchImpl = secureFetch, signal, headers = PAGE_HEADERS, page = true, maxBytes = MAX_BYTES } = {}) {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error("unsupported protocol");
    if (page && hop > 0 && SKIP_HOST_RE.test(u.hostname)) throw new Error("skipped host");
    if (u.port && u.port !== "80" && u.port !== "443") throw new Error("blocked port"); // no probing of internal services
    await resolvePublic(u.hostname, signal);
    const res = await fetchImpl(url, { redirect: "manual", signal, headers });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await discardBody(res);
      url = new URL(res.headers.get("location"), url).toString();
      continue;
    }
    const type = res.headers.get("content-type") || "";
    const length = Number(res.headers.get("content-length"));
    const problem = !res.ok ? `HTTP ${res.status}` : page && !TEXT_TYPES.test(type) ? `unsupported content type ${type}` : length > maxBytes * 4 ? "page too large" : "";
    if (problem) {
      await discardBody(res); // an unread body would keep its socket open past the budget
      throw new Error(problem);
    }
    return { finalUrl: url, type, body: await readText(res, type, maxBytes) };
  }
  throw new Error("too many redirects");
}

/**
 * The raw text of a public feed or API (RSS, Atom, JSON): getText's public-IP and redirect checks (at most 5
 * redirects, http and https only, private addresses refused), without the hosts a page skips and without the
 * page-type filter. Never throws: null on any failure (a refusal, a time-out, a private address).
 * @returns {Promise<{url: string, type: string, text: string} | null>} the final URL, the content type and the body
 */
async function getRaw(rawUrl, { accept = "*/*", userAgent = USER_AGENT, maxBytes = 2_000_000, timeoutMs = 15000, fetchImpl = secureFetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const got = await getText(String(rawUrl).trim(), { fetchImpl, signal: controller.signal, headers: { "User-Agent": userAgent, Accept: accept }, page: false, maxBytes });
    return { url: got.finalUrl, type: got.type, text: got.body };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort(); // closes any request or body still open, however the fetch ended
  }
}

const decodeEntities = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// How deep, and through how many values, a page's JSON-LD is searched for its datePublished.
const LD_DEPTH = 6;
const LD_VALUES = 2000;
/** A date as an ISO string, or "" when the text does not read as one. */
const isoDate = (v) => {
  const t = Date.parse(String(v ?? "").trim());
  return Number.isFinite(t) ? new Date(t).toISOString() : "";
};

/**
 * The page's own publish date as it states it, as an ISO string: its article:published_time or og:published_time meta
 * tag, else the first datePublished in its JSON-LD (an object, a list or an @graph); "" when it states none that reads
 * as a date. Read before the scripts are dropped. (Whether that date makes the page news is the caller's to judge.)
 */
function publishDate($, meta) {
  const tagged = isoDate(meta("article:published_time")) || isoDate(meta("og:published_time"));
  if (tagged) return tagged;
  let seen = 0;
  const find = (v, depth) => {
    if (!v || typeof v !== "object" || depth > LD_DEPTH || ++seen > LD_VALUES) return "";
    const own = !Array.isArray(v) && typeof v.datePublished === "string" ? isoDate(v.datePublished) : "";
    if (own) return own;
    for (const x of Array.isArray(v) ? v : Object.values(v)) {
      const d = find(x, depth + 1);
      if (d) return d;
    }
    return "";
  };
  for (const el of $('script[type*="ld+json" i]').toArray()) {
    let data;
    try { data = JSON.parse($(el).text()); } catch { continue; }
    const d = find(data, 0);
    if (d) return d;
  }
  return "";
}

function extractHtml(html, base = "") {
  const $ = cheerio.load(html);
  const meta = (name) => ($(`meta[property="${name}"]`).attr("content") || $(`meta[name="${name}"]`).attr("content") || "").replace(/\s+/g, " ").trim();
  const title = (meta("og:title") || $("title").first().text() || $("h1").first().text()).replace(/\s+/g, " ").trim();
  const description = meta("og:description") || meta("description");
  const publishedAt = publishDate($, meta);
  const lang = ($("html").attr("lang") || meta("og:locale")).trim();

  // An accordion's (an FAQ's) answers are hidden until a click: each panel is kept, its control's words its heading.
  $("[aria-expanded][aria-controls]").each((_, el) => {
    const panels = String($(el).attr("aria-controls")).split(/\s+/).filter(Boolean).map((id) => $(`[id="${id.replace(/["\\]/g, "")}"]`)).filter((p) => p.length);
    const words = panels.map((p) => p.text()).join(" ").replace(/\s+/g, "");
    if (!words || panels.reduce((n, p) => n + p.find("a").text().replace(/\s+/g, "").length, 0) > words.length / 2) return;
    for (const p of panels) p.add(p.find("*")).removeAttr("hidden").removeAttr("aria-hidden");
    $(el).replaceWith($("<h4>").text($(el).text()));
  });

  $("script, style, noscript, svg, iframe, form, nav, header, footer, aside, button, select, template, [role=navigation], [role=banner], [aria-hidden=true], [hidden]").remove();
  // Junk-by-class removal must never take the article with it (a body or wrapper can
  // carry a class like "comments-open"), so skip containers that hold the page heading.
  $("[class*=cookie], [id*=cookie], [class*=consent], [id*=consent], [class*=newsletter], [class*=subscribe], [class*=sidebar], [class*=comment]").each((_, el) => {
    if (/^(html|body|main|article)$/i.test(el.tagName) || $(el).find("h1, article, main").length) return;
    $(el).remove();
  });
  // A list that is mostly links into the same site is a menu or a table of contents, whatever its tags (a docs site's
  // sidebar is often a plain div > ul inside <main>, and would fill the read before the article starts); a list of
  // links out (its sources) stays, and so does every list of a page that is only its links (an index).
  const host = (() => { try { return new URL(base).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  const own = (href) => { try { return new URL(href, base || "relative:/").hostname.replace(/^www\./, "") === host; } catch { return false; } };
  const letters = (x) => x.text().replace(/\s+/g, "").length;
  const menus = [];
  $("ul, ol").each((_, el) => {
    const list = $(el), a = list.find("a[href]");
    if (list.find("li").length < 4 || list.parents().toArray().some((p) => menus.includes(p))) return;
    if (letters(a) < letters(list) * 0.8 || a.filter((_, x) => own($(x).attr("href"))).length * 2 < a.length) return;
    menus.push(el);
  });
  const menuLinks = menus.reduce((n, el) => n + $(el).find("a[href]").length, 0);
  const kept = letters($("body")) - menus.reduce((n, el) => n + letters($(el)), 0) >= MIN_TEXT_CHARS;
  if (kept) for (const el of menus) $(el).remove();
  const cut = kept && menus.length ? `${menus.length} menu(s) left out (lists of ${menuLinks} links into the site)` : "";

  // The real content is the largest article/main block, not the first teaser <article>.
  let root = $("body");
  let best = 0;
  $("article, main, [role=main]").each((_, el) => {
    const len = $(el).text().replace(/\s+/g, " ").length;
    if (len > best) { best = len; root = $(el); }
  });
  if (best < 300) root = $("body");
  // (the content's own links, not the menus' and footers' removed above: where a write-up cites its source)
  const links = root.find("a[href]").toArray().map((el) => $(el).attr("href")).slice(0, MAX_LINKS * 4);
  // (the page's own pictures and videos by their file address, so `grab` takes one logged out: a lazy image's data-src,
  // a srcset's widest; its size as the page states it, an icon left out)
  const media = [];
  const widest = (set) => String(set || "").split(",").map((s) => s.trim().split(/\s+/)).map(([u, w]) => ({ u, w: parseInt(w, 10) || 0 })).filter((c) => c.u).sort((a, b) => b.w - a.w)[0];
  const addMedia = (src, { w = 0, h = 0, alt = "", kind = "image" } = {}) => {
    if (!src || /^data:/i.test(src) || (w && w < 64) || (h && h < 64) || media.some((m) => m.src === src) || media.length >= MAX_MEDIA) return;
    media.push({ src, kind, ...(w ? { w } : {}), ...(h ? { h } : {}), ...(alt ? { alt: alt.replace(/\s+/g, " ").trim().slice(0, 120) } : {}) });
  };
  addMedia(meta("og:video") || meta("og:video:url"), { kind: "video" });
  addMedia(meta("og:image"));
  root.find("img, video, video source").each((_, el) => {
    const e = $(el), set = widest(e.attr("data-srcset") || e.attr("srcset"));
    const video = el.tagName !== "img";
    addMedia(set?.u || e.attr("data-src") || e.attr("src"), { w: set?.w || parseInt(e.attr("width"), 10) || 0, h: set?.w ? 0 : parseInt(e.attr("height"), 10) || 0, alt: e.attr("alt") || e.attr("title") || "", kind: video ? "video" : "image" });
    if (video && e.attr("poster")) addMedia(e.attr("poster"));
  });
  const lines = [];
  const seen = new Set();
  // (a card's title and its body are blocks of their own: a newline after each, or text() glues "Judged before it postsScored against")
  root.find("div, p, h1, h2, h3, h4, h5, h6, li, br, td, th, dd, dt, section, blockquote").after("\n");
  root.find("h1, h2, h3, h4, p, li, pre, blockquote, td, dd").each((_, el) => {
    const isHeading = /^h\d$/i.test(el.tagName);
    const parts = (el.tagName === "pre" ? [$(el).text()] : $(el).text().split("\n")).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
    const text = parts.join(" ");
    // Short fragments are menu/button residue; headings and list items may be short.
    if (text.length < (isHeading ? 3 : el.tagName === "li" ? 20 : 40)) return;
    for (const part of parts) {
      if (seen.has(part)) continue;
      seen.add(part);
      lines.push(isHeading ? `## ${part}` : part);
    }
  });
  return { title, description, text: lines.join("\n"), publishedAt, links, lang, ...(cut ? { cut } : {}), ...(media.length ? { media } : {}) };
}

// A page is read this far (the research keeps 5000 chars of it): the patterns below then run on a
// bounded text, line by line, with bounded quantifiers, so a hostile page ("[" a million times, an
// unterminated "<!--") costs milliseconds instead of minutes of backtracking.
const MAX_PARSE_CHARS = 200000;
const MAX_LINE_CHARS = 20000;

/** Drops <!-- ... --> comments by scanning (an unterminated one runs to the end), never with a regex. */
function stripComments(s) {
  let out = "";
  let i = 0;
  for (;;) {
    const a = s.indexOf("<!--", i);
    if (a < 0) return out + s.slice(i);
    out += s.slice(i, a);
    const b = s.indexOf("-->", a + 4);
    if (b < 0) return out;
    i = b + 3;
  }
}

function markdownLine(line) {
  return line.slice(0, MAX_LINE_CHARS)
    .replace(/<[^<>\n]{0,400}>/g, " ")
    .replace(/\[!\[[^[\]\n]{0,200}\]\([^()\s]{0,800}\)\]\([^()\s]{0,800}\)/g, "") // badge: [![alt](img)](link)
    .replace(/!\[[^[\]\n]{0,200}\]\([^()\s]{0,800}\)/g, "")
    .replace(/\[([^[\]\n]{1,300})\]\([^()\s]{0,800}\)/g, "$1")
    .replace(/[ \t]{2,}/g, " ");
}

function extractMarkdown(markdown) {
  const src = stripComments(String(markdown).slice(0, MAX_PARSE_CHARS));
  const text = src
    .split(/\r?\n/)
    .map(markdownLine)
    .filter((l) => !/^\s*[-*_]{3,}\s*$/.test(l))
    .map((l) => decodeEntities(l).trim())
    .filter((l) => l.length >= 3)
    .join("\n");
  const heading = (src.match(/^#[ \t]+([^\n]{1,300})/m) || [])[1] || "";
  const links = [...src.matchAll(/\]\((https?:\/\/[^()\s]{1,800})\)/g)].map((m) => m[1]).slice(0, MAX_LINKS * 4);
  return { title: heading.replace(/[*_`]/g, "").trim(), description: "", text, links };
}

// The plain request: { url, title, text, publishedAt, links } (publishedAt: the page's own publish date, an ISO string, or "" when it
// states none; publishDate; links: the addresses its content links to, at most MAX_LINKS) or null when there is nothing
// worth reading.
// `verdict.why` is set when a block is why it gave nothing (a 403 or 429, blockOfBody): the ladder climbs on that.
async function fetchPlain(url, { fetchImpl, timeoutMs = TIMEOUT_MS, language = config.channel?.language || "en" } = {}, verdict = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { ...PAGE_HEADERS, "Accept-Language": language };
  try {
    // A bare GitHub repo URL: the README is the content, the HTML page is mostly chrome.
    const repo = url.hostname.replace(/^www\./, "") === "github.com" && url.pathname.match(/^\/([\w.-]+)\/([\w.-]+)\/?$/);
    if (repo && !GITHUB_RESERVED.has(repo[1].toLowerCase())) {
      try {
        const raw = await getText(`https://raw.githubusercontent.com/${repo[1]}/${repo[2]}/HEAD/README.md`, { fetchImpl, signal: controller.signal, headers });
        const page = extractMarkdown(raw.body);
        const done = finish(url.toString(), { ...page, title: page.title || `${repo[1]}/${repo[2]}` });
        if (done) return done;
      } catch (e) {
        // No README at that path: fall through and read the repository page itself.
      }
    }
    const got = await getText(url.toString(), { fetchImpl, signal: controller.signal, headers });
    if (SKIP_HOST_RE.test(new URL(got.finalUrl).hostname)) return null;
    const page = /html/i.test(got.type) ? extractHtml(got.body, got.finalUrl) : extractMarkdown(got.body);
    const done = finish(got.finalUrl, page);
    if (!done) verdict.why = blockOfBody(page, /html/i.test(got.type) ? got.body : "");
    return done;
  } catch (e) {
    verdict.why = /HTTP (403|429)\b/.exec(e?.message || "")?.[0] || "";
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort(); // closes any request or body still open, however the fetch ended
  }
}

// Drops tracking parameters so a cited URL is the clean, canonical address.
function cleanUrl(raw) {
  try {
    const u = new URL(raw);
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|mc_|pk_|hsa_)/i.test(key) || /^(fbclid|gclid|dclid|msclkid|igshid|ref|ref_src|ref_url|source|s|si|cmpid|trk)$/i.test(key)) u.searchParams.delete(key);
    }
    u.hash = "";
    return u.toString().replace(/\?$/, "");
  } catch (e) {
    return raw;
  }
}

/** A page's links as absolute http(s) addresses (relative ones read from the page's own), each once, at most MAX_LINKS. */
function absoluteLinks(hrefs, base) {
  const out = new Set();
  for (const href of hrefs || []) {
    try {
      const u = new URL(String(href).trim(), base);
      u.hash = "";
      if (/^https?:$/.test(u.protocol) && !u.username && !u.password) out.add(u.toString());
    } catch { /* not an address */ }
    if (out.size >= MAX_LINKS) break;
  }
  return [...out];
}

/** The page's media with absolute http(s) addresses (relative ones read from the page's own), each once. */
function mediaOf(media, base) {
  const out = [];
  for (const m of media) {
    try { const u = new URL(String(m.src).trim(), base); if (/^https?:$/.test(u.protocol) && !u.username && !u.password && !out.some((o) => o.src === u.href)) out.push({ ...m, src: u.href }); } catch { /* not an address */ }
  }
  return out;
}

function finish(finalUrl, { title, description, text, publishedAt = "", links = [], lang = "", cut = "", media = [] }, min = MIN_TEXT_CHARS) {
  const body = [description && !text.includes(description.slice(0, 60)) ? description : "", text].filter(Boolean).join("\n");
  if (body.length < min) return null;
  if (WALL_RE.test(body.slice(0, 700)) && body.length < 2500) return null;
  // "Real headline | Blog | Site" -> "Real headline"
  const headline = title.split(/\s[|·–—]\s/)[0].trim();
  return { url: cleanUrl(finalUrl), title: (headline.length >= 12 ? headline : title).slice(0, 120), text: body.slice(0, MAX_TEXT_CHARS), truncated: body.length > MAX_TEXT_CHARS, publishedAt, links: absoluteLinks(links, finalUrl), lang, ...(cut ? { cut } : {}), ...(media.length ? { media: mediaOf(media, finalUrl) } : {}) };
}

// A failure that passes (no answer at all: a dropped, refused or tunnelled connection, a name lookup, a time-out; a
// server's 5xx; a rate limit's 429) is tried again after each of RETRY_MS's waits; any other (a 404, a refused host,
// a page that is not there) is final at once. (the export's: a test waits none)
const RETRY_MS = [3000, 15000];
const NET_ERROR = /net::ERR_(TUNNEL_CONNECTION_FAILED|PROXY_CONNECTION_FAILED|CONNECTION_[A-Z_]+|TIMED_OUT|NETWORK_CHANGED|INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|ADDRESS_UNREACHABLE|EMPTY_RESPONSE)|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|fetch failed|TimeoutError|timed out/i;
const passing = (e) => e?.status === 0 || e?.status === 429 || e?.status >= 500 || NET_ERROR.test(`${e?.name} ${e?.message} ${e?.cause?.code || ""}`);
async function retrying(fn) {
  for (let k = 0; ; k++) {
    try { return await fn(); } catch (e) {
      const wait = module.exports.RETRY_MS[k];
      if (wait === undefined || !passing(e)) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

// ---- the fetch ladder ----------------------------------------------------------------------------------
// A plain request, then the capture browser (headless Chrome, no model), tried only when the plain request was blocked: a
// 403 or 429, a captcha or "verify you are human", an empty page that needs JavaScript. A walled site (a login shows a
// visitor nothing there) gives nothing: an agent with a browser of its own reads it there. Every step is logged in the
// run's events. `steps` (fetchPage's option) names the rungs above the plain one a caller may climb.

// Sites that show a visitor nothing without a login, and the paths of a login page anywhere.
const WALLED_RE = /(^|\.)(instagram\.com|x\.com|twitter\.com|tiktok\.com|linkedin\.com|lnkd\.in|facebook\.com|fb\.com)$/i;
const LOGIN_PATH_RE = /\/(log-?in|sign-?in|sign-?up|accounts\/login|auth)(\/|$)/i;
const walled = (url) => WALLED_RE.test(url.hostname.replace(/\.+$/, "")) || LOGIN_PATH_RE.test(url.pathname);

/** Why a body that gave no page is a block: a wall's words, or an empty page whose text a script draws; "" when it is simply empty. */
function blockOfBody(page, raw) {
  const body = [page.description, page.text].filter(Boolean).join("\n");
  if (WALL_RE.test(body.slice(0, 700)) && body.length < 2500) return "a wall";
  return body.length < MIN_TEXT_CHARS && /<script[\s>]/i.test(raw) ? "an empty page that needs JavaScript" : "";
}

// The rungs, and where each is logged; a test stands them in.
const io = {
  render: (url) => require("../captureBrowser").renderHtml(url),
  note: (data) => { try { const events = require("../events"); events.note(events.current() || "run", { fetch: data }); } catch { /* a log line never fails a read */ } },
};
const defaultSteps = () => (process.env.FACTORY_OFFLINE === "1" ? [] : ["headless"]);

/**
 * The page at `url` from the headless rung when `steps` names it, `why` being what the plain request met and `block`
 * whether that was a block; null when it gave no page.
 */
async function climb(url, why, block, { steps, renderImpl }) {
  const host = url.hostname.replace(/^www\./, "");
  const tell = (step, outcome) => {
    io.note({ url: `${host}${url.pathname}`.slice(0, 200), step, outcome: String(outcome).slice(0, 200) });
    logger.info(`Factory fetch: ${host}: ${step}: ${outcome}`);
  };
  if (steps.includes("headless")) {
    tell("headless browser", `the plain request gave nothing (${why}): rendering the page`);
    // (a render that is null is an error page, a wall, no Chrome or a render too slow)
    const got = await Promise.resolve().then(() => (renderImpl || io.render)(url.toString())).catch((e) => { if (e?.code === "ABORTED") throw e; return null; });
    const done = got?.html && !SKIP_HOST_RE.test(new URL(got.url || url).hostname.replace(/\.+$/, "")) ? finish(got.url || url.toString(), extractHtml(got.html, got.url || url.toString())) : null;
    if (done) { tell("headless browser", `read ${done.text.length} characters`); return done; }
    tell("headless browser", block ? "blocked too, or nothing to read" : "nothing to read");
  }
  return null;
}

/**
 * The page at `rawUrl` as readable text, by the ladder: the plain request (fetchPlain), and when a block is why it gave
 * nothing, the rungs of `steps` above it (climb). `render`: a page that must be had (a product's own) is rendered in the
 * capture browser whenever the plain request gave nothing, a block or not (`renderImpl` stands the render in for a test).
 * Never throws but for a stop.
 */
async function fetchPage(rawUrl, { steps = defaultSteps(), render = false, renderImpl, ...plain } = {}) {
  let url;
  try {
    url = new URL(String(rawUrl).trim());
  } catch (e) {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  // (t.co and other shorteners resolve through redirects; everything else is checked up front)
  if (walled(url) || SKIP_HOST_RE.test(url.hostname.replace(/\.+$/, ""))) return null;
  const verdict = {};
  const page = await fetchPlain(url, plain, verdict);
  if (page || !(verdict.why || render)) return page;
  return climb(url, verdict.why || "no readable text", Boolean(verdict.why), { steps: renderImpl ? [...new Set(["headless", ...steps])] : steps, renderImpl });
}

module.exports = { retrying, RETRY_MS, fetchPage, io, walled, getRaw, cleanUrl, isLocalName, resolvePublic, pinnedLookup, secureFetch, discardBody, extractHtml, extractMarkdown, WALL_RE };
