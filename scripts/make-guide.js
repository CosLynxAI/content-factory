#!/usr/bin/env node
/**
 * Builds the guide we publish (docs/guide/Content-Factory-Guide.pdf) from its source: docs/guide/shell.html (the cover and
 * the contents), docs/guide/chapters/*.html in name order (each a section.unit), docs/guide/guide.css and the pictures
 * they name (the purple mesh in docs/guide/img; every figure is inline SVG in its chapter).
 *
 *   node scripts/make-guide.js
 *
 * It scales each picture down to what the page prints (sharp), writes each chapter's running head, renders every unit
 * alone once to learn where it starts, writes those page numbers into the contents, and prints the whole book with
 * puppeteer-core on this machine's Google Chrome, a headless instance of its own (its own profile, a pipe, no port).
 * Nothing it makes is kept but the PDF.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "docs", "guide");
const CHAPTERS = path.join(DIR, "chapters");
const OUT = path.join(DIR, "Content-Factory-Guide.pdf");

// Words that mark unfinished text: none may reach a reader.
const UNFINISHED = /\b(TODO|TBD|FIXME|XXX|lorem ipsum|placeholder)\b/i;

/** The chapter files, in order: [{ file, html }]. */
const chapters = () => fs.readdirSync(CHAPTERS).filter((f) => f.endsWith(".html")).sort()
  .map((f) => ({ file: path.join(CHAPTERS, f), html: fs.readFileSync(path.join(CHAPTERS, f), "utf8") }));

/** The book as one HTML string, its contents rows numbered "00" until the build knows the pages. */
function assemble() {
  const shell = fs.readFileSync(path.join(DIR, "shell.html"), "utf8");
  const body = chapters().map((c) => c.html).join("\n");
  const html = shell.replace("<!--CHAPTERS-->", body);
  return html.replace("<!--TOC-->", tocRows(units(html), {}));
}

/** Every unit (a page-starting section) in order: { id, kind, num, part, title, sub }. */
function units(html) {
  const out = [];
  for (const m of html.matchAll(/<section\s+([^>]*class="unit[^"]*"[^>]*)>/g)) {
    const attr = (k) => (m[1].match(new RegExp(`${k}="([^"]*)"`)) || [])[1] ?? "";
    const cls = attr("class");
    out.push({ id: attr("id"), kind: cls.includes("opener") ? "opener" : cls.includes("chapter") ? "chapter" : "front", num: attr("data-num"), part: attr("data-part"), title: attr("data-title"), sub: attr("data-sub") });
  }
  return out;
}

/** The pictures the book shows, as written (relative to docs/guide), each once. */
const imagesOf = (html) => [...new Set([...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]))];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const cssString = (s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")}"`;

/** The contents: a heading per part, a row per chapter with the page it starts on (`pages` by id; "00" unknown). */
function tocRows(list, pages) {
  const page = (id) => String(pages[id] ?? "00");
  return list.filter((u) => u.kind !== "front").map((u) => u.kind === "opener"
    ? `<div class="part">${esc(u.title)}<span class="p" data-for="${u.id}">${page(u.id)}</span></div>`
    : `<div class="row"><span class="n">${u.num ? String(u.num).padStart(2, "0") : ""}</span><span class="t">${esc(u.title)}</span><span class="s">${esc(u.sub)}</span><span class="p" data-for="${u.id}">${page(u.id)}</span></div>`).join("\n");
}

/** Each chapter's own named page, with its part on the left of the running head and its number and title on the right. */
function runningHeads(list) {
  const partName = { A: "Part A \u00B7 The story", B: "Part B \u00B7 The picture", C: "Part C \u00B7 Sound and the finish", D: "Part D \u00B7 Working with Claude Code" };
  const box = "font-family: \"Mono\"; font-size: 6.5pt; color: #737373; letter-spacing: 0.04em;";
  return list.filter((u) => u.kind === "chapter").map((u) => {
    const left = partName[u.part] || "Reels people send";
    const right = u.num ? `${u.num}  ${u.title}` : u.title;
    return `#${u.id} { page: p-${u.id}; }\n@page p-${u.id} { @top-left { content: ${cssString(left)}; ${box} } @top-right { content: ${cssString(right)}; ${box} color: #A78BFA; } }`;
  }).join("\n");
}

/** How wide a picture is printed from: a mesh ground full page, anything else a full text column. */
const widthFor = (src) => (/mesh-/.test(src) ? 1400 : 1800);

/** Scales every picture into `tmp` as a JPEG and returns the HTML with each src pointing at its copy. */
async function scalePictures(html, tmp) {
  const sharp = require("sharp");
  let out = html;
  for (const src of imagesOf(html)) {
    const from = path.resolve(DIR, src);
    if (!fs.existsSync(from)) throw new Error(`the guide shows ${src}, which is not on disk (${from})`);
    const to = path.join(tmp, `${crypto.createHash("sha1").update(src).digest("hex").slice(0, 12)}.jpg`);
    const meta = await sharp(from).metadata();
    await sharp(from).resize({ width: Math.min(meta.width, widthFor(src)) }).jpeg({ quality: 82, mozjpeg: true }).toFile(to);
    out = out.split(`src="${src}"`).join(`src="${pathToFileUrl(to)}"`);
  }
  return out;
}

const pathToFileUrl = (p) => require("url").pathToFileURL(p).href;

/** This machine's Google Chrome, as the factory finds it (lib/util/chrome.js). */
function chromePath() {
  const { googleChrome, chromeProgram } = require("../lib/util/chrome");
  let exe = googleChrome();
  if (!exe) try { exe = chromeProgram(); } catch { exe = null; }
  if (!exe) throw new Error("no Google Chrome found: install it where its installer puts it, or set machine.chromeBin in config.js");
  return exe;
}

/** Pages in a PDF Chrome printed (its page objects; Chrome writes no object streams). */
const pageCount = (buf) => (Buffer.from(buf).toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) || []).length;

async function build() {
  const puppeteer = require("puppeteer-core");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guide-"));
  let browser;
  try {
    let html = assemble();
    const found = html.match(UNFINISHED);
    if (found) throw new Error(`the guide still says "${found[0]}": finish that text first`);
    const list = units(html);
    html = html.replace('<style id="running-heads"></style>', `<style id="running-heads">\n${runningHeads(list)}\n</style>`)
      .replace("<head>", `<head>\n<base href="${pathToFileUrl(DIR)}/">`);
    html = await scalePictures(html, tmp);
    const file = path.join(tmp, "guide.html");
    fs.writeFileSync(file, html);

    browser = await puppeteer.launch({
      executablePath: chromePath(), headless: true, pipe: true, userDataDir: path.join(tmp, "profile"),
      args: ["--allow-file-access-from-files", "--no-first-run", "--no-default-browser-check", "--disable-extensions"],
    });
    const page = await browser.newPage();
    await page.goto(pathToFileUrl(file), { waitUntil: "load", timeout: 120000 });
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
    const pdf = (more = {}) => page.pdf({ preferCSSPageSize: true, printBackground: true, timeout: 180000, ...more });

    // Each unit alone: its page count, so the contents can say where each starts.
    const counts = {};
    for (const u of list) {
      await page.evaluate((id) => document.querySelectorAll(".unit").forEach((el) => { el.style.display = el.id === id ? "" : "none"; }), u.id);
      counts[u.id] = pageCount(await pdf());
    }
    await page.evaluate(() => document.querySelectorAll(".unit").forEach((el) => { el.style.display = ""; }));
    const starts = {};
    let at = 1;
    for (const u of list) { starts[u.id] = at; at += counts[u.id]; }
    await page.evaluate((s) => document.querySelectorAll(".toc [data-for]").forEach((el) => { el.textContent = String(s[el.dataset.for]); }), starts);

    const book = await pdf({ outline: true, tagged: true });
    const total = pageCount(book);
    if (total !== at - 1) throw new Error(`the book printed ${total} pages, but its units alone add up to ${at - 1}: a unit breaks differently alone, so the contents would be wrong`);
    fs.writeFileSync(OUT, book);
    return { pages: total, bytes: book.length, starts, list };
  } finally {
    if (browser) await browser.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  build().then(({ pages, bytes, starts, list }) => {
    for (const u of list) console.log(`${String(starts[u.id]).padStart(4)}  ${u.num ? `${u.num}. ` : ""}${u.title}`);
    console.log(`\n${path.relative(ROOT, OUT)}: ${pages} pages, ${(bytes / 1048576).toFixed(1)} MB`);
  }).catch((e) => { console.error(`make-guide: ${e.message}`); process.exit(1); });
}

module.exports = { assemble, units, imagesOf, UNFINISHED, DIR, OUT };
