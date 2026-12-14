#!/usr/bin/env node
/**
 * The one privacy scan: no file path, file content or commit message carries an identity or a local path.
 * Identity patterns live in owner/scan-patterns.txt (git-ignored, one regex a line, a "text:" prefix limits a pattern to text
 * files); without that file (a contributor's clone) only the local paths below are checked.
 *   node scripts/privacy-scan.js --staged            staged paths and staged contents (the pre-commit hook)
 *   node scripts/privacy-scan.js --message <file>    a commit message file (the commit-msg hook)
 *   node scripts/privacy-scan.js --all               every tracked file
 * Exits 1 with `path:line: what` per hit. A hit never prints the pattern's source, only its place (the release's own scan,
 * which names the pattern for its maintainer, calls scan() directly).
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const NL = String.fromCharCode(10);

// Local paths: never in a shipped file or file name. Names, handles and addresses are in owner/scan-patterns.txt, never listed here.
// A <placeholder> after Users\, /Users/, or /home/ is documentation.
const LOCAL_PATHS = [/[A-Za-z]:\\+Users\\+(?![\\<])/i, /\/Users\/(?!<)[^/\s]+\//, /\/home\/(?!<)[^/\s]+\//];

/**
 * The identity patterns of `file` (one regex a line, case-insensitive; blank lines and # comments skipped; a "text:" prefix
 * limits a pattern to text files, since a short name turns up by chance in compressed bytes), as {text, binary} lists
 * with the local paths added. Throws when it is missing, unless `test`.
 */
function loadPatterns(file, test = false) {
  if (!fs.existsSync(file)) {
    if (test) return { text: LOCAL_PATHS, binary: LOCAL_PATHS };
    throw new Error(`${file} is missing: it holds the identity patterns the release is scanned for (one regex a line)`);
  }
  const lines = fs.readFileSync(file, "utf8").split(NL).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const all = lines.map((l) => (l.startsWith("text:") ? [new RegExp(l.slice(5), "i"), true] : [new RegExp(l, "i"), false]));
  return { text: [...all.map(([re]) => re), ...LOCAL_PATHS], binary: [...all.filter(([, t]) => !t).map(([re]) => re), ...LOCAL_PATHS] };
}

/** Each hit of `names` in the paths and contents of `entries` ({rel, buf}), as {rel, where, re}; where is "path", "binary" or a line number. */
function scanEntries(entries, names) {
  const hits = [];
  for (const { rel, buf } of entries) {
    for (const re of names.text) if (re.test(rel)) hits.push({ rel, where: "path", re });
    const binary = buf.subarray(0, 8000).includes(0);
    const text = buf.toString(binary ? "latin1" : "utf8");
    // (the tests' made-up paths, C:/Users/<anyone>, are examples: only identity patterns apply to tests/)
    for (const re of (binary ? names.binary : names.text).filter((r) => !(rel.startsWith("tests/") && LOCAL_PATHS.includes(r)))) {
      const m = re.exec(text);
      if (m) hits.push({ rel, where: binary ? "binary" : text.slice(0, m.index).split(NL).length, re });
    }
  }
  return hits;
}

/** Each place one of `files` (paths in `dir`) matches `names`, in its path or contents, as "path:line: pattern". */
function scan(dir, names, files) {
  return scanEntries(files.map((rel) => ({ rel, buf: fs.readFileSync(path.join(dir, rel)) })), names).map((h) => `${h.rel}:${h.where}: ${h.re.source}`);
}

const git = (...args) => execFileSync("git", args, { cwd: ROOT, maxBuffer: 1 << 30 });
const paths = (out) => out.toString("utf8").split("\0").filter(Boolean);

function main(argv) {
  const [mode, arg] = argv;
  const names = loadPatterns(path.join(ROOT, "owner", "scan-patterns.txt"), true);
  let hits;
  if (mode === "--message") {
    if (!arg) throw new Error("--message needs the message file");
    hits = scanEntries([{ rel: "commit message", buf: fs.readFileSync(arg) }], { text: names.text, binary: names.text }).filter((h) => h.where !== "path");
  } else if (mode === "--staged" || mode === "--all") {
    const rels = mode === "--staged" ? paths(git("diff", "--cached", "--name-only", "--diff-filter=d", "-z")) : paths(git("ls-files", "-z"));
    hits = scanEntries(rels.map((rel) => ({ rel, buf: mode === "--staged" ? git("show", `:${rel}`) : fs.readFileSync(path.join(ROOT, rel)) })), names);
  } else throw new Error("usage: privacy-scan.js --staged | --message <file> | --all");
  for (const h of hits) console.error(`${h.rel}:${h.where}: matches an identity or local-path pattern`);
  return hits.length ? 1 : 0;
}

if (require.main === module) {
  try { process.exit(main(process.argv.slice(2))); } catch (e) { console.error(e.message); process.exit(2); }
}

module.exports = { LOCAL_PATHS, loadPatterns, scan, scanEntries };
