/**
 * A Figma file read through Figma's public REST API with your own token: the file's colour styles, text
 * styles, the faces it sets, and the logos it holds, for the brand kit (lib/brandKit.js fromFigma).
 *
 *   FIGMA_TOKEN   in .env: a personal access token (Figma > Settings > Security > Personal access tokens, scope
 *                 file_content:read). It is sent to api.figma.com in X-Figma-Token and nowhere else: the exported logos
 *                 are fetched from the address the API returns, with no header at all.
 *   parse(link)   { key, node } of a figma.com/design|file|board|proto link (`node-id=12-34` is the node 12:34)
 *   read(link)    GET /v1/files/<key> (or /nodes?ids= for a link to one frame): { name, pages, fills, texts, families, bg, ink, logos }
 *   exportLogos   GET /v1/images/<key>?format=svg for the logo nodes, then each picture's bytes: [{ id, name, svg }]
 *
 * Without a token every call refuses with the sentence that says how to make one, and calls nothing. `fetch` is injectable
 * (the tests' stand-in server), and the host is Figma's unless a test gives another.
 */
const API = "https://api.figma.com";
const KEY = /^[A-Za-z0-9]{10,40}$/;
const MAX_FILE_BYTES = 60 * 1024 * 1024;
const MAX_LOGO_BYTES = 1024 * 1024;
const MAX_NODES = 300000;

const NO_TOKEN = "a Figma file is read with your own Figma token: in Figma open Settings, Security, Personal access tokens, make one with the file_content:read scope, put FIGMA_TOKEN=<it> in .env, and send the link again";

/** The file key and the node (as "12:34") of a Figma link; throws the plain reason for anything else. */
function parse(link) {
  let u;
  try { u = new URL(String(link || "").trim()); } catch { throw new Error("that is not a Figma link: copy the file's address from Figma (figma.com/design/<file>/...)"); }
  const m = /^\/(?:design|file|board|proto)\/([A-Za-z0-9]+)/.exec(u.pathname);
  if (!/^(www\.)?figma\.com$/i.test(u.hostname) || !m || !KEY.test(m[1])) throw new Error("that is not a Figma file link: copy the file's address from Figma (figma.com/design/<file>/...)");
  const node = (u.searchParams.get("node-id") || "").replace("-", ":");
  return { key: m[1], node: /^\d+:\d+$/.test(node) ? node : "" };
}

/** The token (config.keys.figma, from .env), or the refusal that says how to make one. */
function token(value = require("../config").keys.figma) {
  const t = String(value || "").trim();
  if (!t) throw new Error(NO_TOKEN);
  return t;
}

/** One GET of the API as JSON: Figma's own words for the refusals you can fix. */
async function call(pathname, { token: t, fetch: fetchFn = globalThis.fetch, host = API } = {}) {
  let res;
  try { res = await fetchFn(`${host}${pathname}`, { headers: { "X-Figma-Token": t }, signal: AbortSignal.timeout(90000) }); } catch (e) { throw new Error(`Figma could not be reached (${String(e.message).slice(0, 120)})`); }
  if (res.status === 403) throw new Error("Figma refused the token: it needs the file_content:read scope and access to this file (check FIGMA_TOKEN in .env)");
  if (res.status === 404) throw new Error("Figma has no such file: check the link, and that your account can open it");
  if (res.status === 429) throw new Error("Figma says too many requests: try again in a minute");
  if (!res.ok) throw new Error(`Figma answered ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_FILE_BYTES) throw new Error("this Figma file is too large to read whole: send a link to one frame (right-click it, Copy link to selection)");
  try { return JSON.parse(text); } catch { throw new Error("Figma's answer was not JSON"); }
}

const hexOf = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
/** The first visible solid fill of a node as #RRGGBB, or "". */
const solid = (n) => { const f = (Array.isArray(n.fills) ? n.fills : []).find((x) => x?.type === "SOLID" && x.visible !== false && x.color); return f ? hexOf(f.color) : ""; };
const most = (counts) => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
const LOGO = /\b(logo|logos|wordmark|logotype|brandmark|logomark)\b/i;
const LOGO_TYPES = new Set(["COMPONENT", "FRAME", "GROUP", "INSTANCE", "VECTOR", "BOOLEAN_OPERATION", "SECTION"]);

/**
 * What a file's tree holds for a brand, read as Figma documents it: `docs` the DOCUMENT (or the requested nodes), `styles`
 * the style id -> { name, styleType } map.
 * { name, pages, fills: [{ name, hex }] (the colour styles), texts: [{ name, family, weight, size }] (the text styles),
 *   families: [[family, uses]], bg (the artboards' commonest fill), ink (the text's), logos: [{ id, name, type }] }
 */
function summarise(docs, styles = {}, name = "") {
  const fills = new Map(), texts = new Map(), families = new Map(), frames = new Map(), inks = new Map(), pages = [], logos = [];
  let seen = 0, capped = false;
  const walk = (root, depth, inLogo) => {
    const stack = [[root, depth, inLogo]];
    while (stack.length && seen < MAX_NODES) {
      const [n, d, logoAbove] = stack.pop();
      if (!n || typeof n !== "object") continue;
      seen++;
      if (n.type === "CANVAS") pages.push(n.name);
      const hex = solid(n), sid = n.styles || {};
      if (hex && sid.fill && styles[sid.fill]?.styleType === "FILL" && !fills.has(sid.fill)) fills.set(sid.fill, { name: styles[sid.fill].name, hex });
      if (n.type === "TEXT") {
        const s = n.style || {};
        if (s.fontFamily) {
          families.set(s.fontFamily, (families.get(s.fontFamily) || 0) + 1);
          if (sid.text && styles[sid.text]?.styleType === "TEXT" && !texts.has(sid.text)) texts.set(sid.text, { name: styles[sid.text].name, family: s.fontFamily, weight: s.fontWeight || 400, size: s.fontSize || 0 });
        }
        if (hex) inks.set(hex, (inks.get(hex) || 0) + 1);
      } else if (hex && (n.type === "FRAME" || n.type === "COMPONENT" || n.type === "SECTION") && d <= 3) frames.set(hex, (frames.get(hex) || 0) + 1);
      const isLogo = !logoAbove && LOGO_TYPES.has(n.type) && LOGO.test(n.name || "");
      if (isLogo) logos.push({ id: n.id, name: n.name, type: n.type });
      for (const c of Array.isArray(n.children) ? n.children : []) stack.push([c, d + 1, logoAbove || isLogo]);
    }
    // (nodes left on the stack were never walked: the summary below is partial, said as such)
    if (stack.length) capped = true;
  };
  for (const d of docs) walk(d, 0, false);
  const canvas = docs.flatMap((d) => (d?.type === "CANVAS" ? [d] : d?.children || [])).find((c) => c?.backgroundColor);
  return {
    name, pages, fills: [...fills.values()], texts: [...texts.values()], families: [...families].sort((a, b) => b[1] - a[1]),
    bg: most(frames) || (canvas ? hexOf(canvas.backgroundColor) : ""), ink: most(inks),
    // (the component before the frame that holds it: a COMPONENT is the file's own master of the logo)
    logos: logos.sort((a, b) => (b.type === "COMPONENT") - (a.type === "COMPONENT")).slice(0, 6),
    ...(capped ? { truncated: `the walk stopped at ${MAX_NODES} nodes with nodes unread: colours, text styles, faces and logos below the walked portion are missing` } : {}),
  };
}

/** The file (or the one node a link points at) read: summarise()'s answer. Refuses with no token, before any call. */
async function read(link, { token: value, fetch, host } = {}) {
  const { key, node } = parse(link);
  const t = token(value);
  const opt = { token: t, fetch, host };
  if (node) {
    const r = await call(`/v1/files/${key}/nodes?ids=${encodeURIComponent(node)}`, opt);
    const got = Object.values(r.nodes || {}).filter(Boolean);
    return { key, ...summarise(got.map((x) => x.document), Object.assign({}, ...got.map((x) => x.styles || {})), r.name || "") };
  }
  const r = await call(`/v1/files/${key}`, opt);
  return { key, ...summarise([r.document], r.styles || {}, r.name || "") };
}

/** The logo nodes `ids` exported as SVG, each picture's bytes fetched with no token: [{ id, svg }] (a node that would not export is left out). */
async function exportLogos(key, ids, { token: value, fetch: fetchFn = globalThis.fetch, host } = {}) {
  if (!ids.length) return [];
  const r = await call(`/v1/images/${key}?ids=${ids.map(encodeURIComponent).join(",")}&format=svg&svg_outline_text=true`, { token: token(value), fetch: fetchFn, host });
  const out = [];
  for (const id of ids) {
    const url = r.images?.[id];
    if (typeof url !== "string" || !/^https:\/\//i.test(url) && !host) continue;
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(30000) });
      const svg = res.ok && !(Number(res.headers.get("content-length")) > MAX_LOGO_BYTES) ? await res.text() : "";
      if (svg.length && svg.length <= MAX_LOGO_BYTES && /<svg[\s>]/i.test(svg.slice(0, 600))) out.push({ id, svg });
    } catch { /* the next logo */ }
  }
  return out;
}

module.exports = { parse, token, read, exportLogos, summarise, API };
