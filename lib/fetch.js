#!/usr/bin/env node
/**
 * The factory's page reader for its agents, run from its real place in the factory (an agent cannot edit it):
 *   node <factory>/lib/fetch.js <url>
 * Prints the page as JSON ({url, title, publishedAt, truncated (only when cut), text, links}) or says why it could not be read. Every rule of
 * util/pageFetch holds: http(s) only, public hosts only (every redirect hop checked), 1.5 MB, 10 s, the text cut to
 * 6000 characters, login walls and video or social shells refused. It takes a URL and nothing else: no header, no
 * user agent, no body. A URL longer than MAX_URL is refused, so a query string cannot carry a workspace out.
 */
// The page code loads the factory's config, which reads the factory's .env into this process: drop those variables
// again at once (nothing here needs them).
const before = new Set(Object.keys(process.env));
const { fetchPage } = require("./util/pageFetch");
for (const k of Object.keys(process.env)) if (!before.has(k)) delete process.env[k];

const MAX_URL = 500;

/** Throws unless `raw` is an http(s) URL of at most MAX_URL characters. Returns it parsed. */
function checkUrl(raw) {
  const s = String(raw || "").trim();
  if (s.length > MAX_URL) throw new Error(`a URL is at most ${MAX_URL} characters (got ${s.length})`);
  let u;
  try { u = new URL(s); } catch { throw new Error(`not a URL: ${s.slice(0, 80)}`); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error(`only http(s) URLs (got ${u.protocol})`);
  if (u.username || u.password) throw new Error("no credentials in a URL");
  return u;
}

async function main(argv = process.argv.slice(2), fetch = fetchPage) {
  const url = argv.find((a) => !a.startsWith("--"));
  if (!url) throw new Error("usage: node fetch.js <url>");
  // (a page that blocks the plain request is rendered in the capture browser; a Claude in Chrome session of its own is never opened from an agent's session)
  const page = await fetch(checkUrl(url).href, { steps: ["headless"] });
  if (!page) throw new Error("no readable page there (a private or local address, a login wall, a video or social page, or too little text)");
  // (a page cut at the text limit says so: the reader never takes a prefix for the whole page)
  return { url: page.url, title: page.title || "", publishedAt: page.publishedAt || "", ...(page.truncated ? { truncated: true } : {}), text: page.text, links: (page.links || []).slice(0, 40) };
}

if (require.main === module) {
  main().then(
    (out) => { console.log(JSON.stringify(out, null, 1)); process.exit(0); },
    (e) => { console.error(`fetch failed: ${e.message}`); process.exit(1); },
  );
}

module.exports = { main, checkUrl, MAX_URL };
