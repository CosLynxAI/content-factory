/**
 * What the film agent (a headless `claude -p` in acceptEdits mode) may touch, as Claude Code
 * permission rules, and the check that its workspace's executable surface is still the factory's.
 *
 * VERIFIED on Claude Code 2.1.287, Windows 11, headless (-p, --permission-mode acceptEdits), with
 * claude-haiku-4-5 and dummy files:
 *  - A path rule is POSIX-shaped: "//c/Users/<user>/dir/**" is the absolute path C:\Users\<user>\dir\** (drive
 *    letter lower case after "//"), "~/dir/**" is under the home folder, and "//c/** /.env" (no space)
 *    is every .env on drive C. Matching ignores case on Windows: C:\...\casedir\.ENV and
 *    C:\Users\<user>\FACTORY-PERM-TEST\notes.txt were refused by rules written in lower case.
 *  - A bare "Read" in --allowedTools lets Read open ANY path (a file outside cwd was read). Without it,
 *    Read, Glob and Grep work inside cwd and the --add-dir folders only: a file outside, and the same
 *    file through \\localhost\c$\... (a UNC path, which no deny rule matches), were refused. The same
 *    holds for Write: inside cwd and the add-dirs only, without a bare "Write"/"Edit" in the list.
 *  - "Edit(<path>)" in --disallowedTools refuses Edit AND Write there (a Write into a denied add-dir
 *    subfolder was refused), and a Bash output redirection into a denied path ("cmd > scripts/x.js")
 *    was refused too, while one into the workspace was allowed.
 *  - "Bash(node C:/abs/path/tool.js:*)" allows exactly that script with any arguments; "tool.jsx" and
 *    another script in the same folder were refused.
 * So the agent gets NO bare Read/Write/Edit/Glob/Grep (acceptEdits covers its workspace and the
 * library), and these deny rules on top: secrets everywhere, the library (read-only), and every file
 * in the workspace that bun, bunx or vite would execute or read as config.
 */
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

/** An absolute path as a Claude Code permission-rule path: C:\a\b -> //c/a/b, /home/a -> //home/a. */
function rulePath(abs) {
  const p = path.resolve(abs).split(path.sep).join("/").replace(/([*?[\]])/g, "\\$1");
  const m = /^([A-Za-z]):\/?(.*)$/.exec(p);
  return m ? `//${m[1].toLowerCase()}/${m[2]}`.replace(/\/$/, "") : `/${p}`.replace(/\/$/, "");
}
/** The drive of a path as a rule root ("//c"), or "/" on POSIX. */
const driveRoot = (abs) => { const m = /^([A-Za-z]):/.exec(path.resolve(abs)); return m ? `//${m[1].toLowerCase()}` : "/"; };

/**
 * Read and Edit deny rules for secrets: every .env / .env.* on the drives involved (the host repo's and
 * the factory's own included), all of Claude Code's own folder (credentials, transcripts, settings and
 * skills: the agent never loads a skill), the logged-in Chrome profile (~/chrome-debug, and the
 * configured one among `privateDirs`, whole folders the caller names), SSH and other keys.
 * (No config here: the agent's gates load this file, and the factory's .env must never reach them.)
 */
function secretRules({ home = os.homedir(), roots = [], privateDirs = [], claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude") } = {}) {
  const paths = [];
  const drives = [...new Set([home, ...roots].filter(Boolean).map(driveRoot))];
  for (const d of drives) paths.push(`${d}/**/.env`, `${d}/**/.env.*`);
  for (const r of roots.filter(Boolean)) paths.push(`${rulePath(r)}/.env`, `${rulePath(r)}/.env.*`);
  paths.push(`${rulePath(claudeDir)}/**`);
  for (const rel of [".claude.json", "chrome-debug/**", ".ssh/**", ".aws/**", ".config/**", ".docker/**", ".git-credentials", ".npmrc", ".netrc", "AppData/Local/Google/Chrome/User Data/**", "AppData/Roaming/npm/etc/**", "Library/Application Support/Google/Chrome/**", "Library/Keychains/**"]) paths.push(`${rulePath(home)}/${rel}`);
  for (const dir of privateDirs.filter(Boolean)) paths.push(`${rulePath(dir)}/**`);
  return [...new Set(paths)].flatMap((p) => [`Read(${p})`, `Edit(${p})`]);
}

/**
 * Files in a workspace that a command the agent may run executes or reads as config. The agent must
 * never write them: bun runs scripts/render.ts, which imports src/format.ts; bunx starts vite, which
 * picks vite.config.{js,mjs,ts,...} in that order and loads any postcss config; bun reads bunfig.toml
 * (preload scripts), .npmrc and tsconfig paths; .env files feed both. The session runs in the workspace: node runs its
 * command files (lib/directorSession.js shims), and Claude Code reads its .claude/ and .mcp.json as the project's.
 */
const SURFACE = [
  "run.js", "lib/**", ".claude/**", ".mcp.json", "package.json", "package-lock.json", "bun.lock", "bun.lockb", "tsconfig*.json", "node_modules/**", ".npmrc", ".yarnrc*", "bunfig.toml", ".bunfig.toml", ".env", ".env.*",
  "postcss.config.*", ".postcssrc*", "tailwind.config.*", "babel.config.*", ".babelrc*", "scripts/**", "vite.config.*", "src/format*", "src/format/**",
];

/**
 * The engine's own files that bun runs in Node (not in the browser): every module its scripts/*.ts and
 * vite.config.ts import at run time, followed through their imports ("import type" is erased and does
 * not count). As workspace-relative paths without extension ("src/format"), so a file that would
 * resolve first (src/format.tsx, src/format/index.ts) is covered too.
 */
function engineNodeImports(engineDir) {
  const bases = new Set();
  const seen = new Set();
  const resolve = (from, spec) => {
    const base = path.resolve(path.dirname(from), spec).replace(/\.(ts|tsx|js|mjs|cjs|jsx|mts|cts)$/i, "");
    for (const f of [`${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, path.join(base, "index.ts"), path.join(base, "index.js")]) if (fs.existsSync(f)) return { base, file: f };
    return { base, file: null };
  };
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch { return; }
    const specs = [
      ...[...text.matchAll(/^\s*(?:import|export)\s+(?!type\s)(?:[\s\S]{0,400}?\sfrom\s+)?['"](\.{1,2}\/[^'"\n]{1,200})['"]/gm)].map((m) => m[1]),
      ...[...text.matchAll(/\b(?:import|require)\(\s*['"](\.{1,2}\/[^'"\n]{1,200})['"]\s*\)/g)].map((m) => m[1]),
    ];
    for (const spec of specs) {
      const { base, file: f } = resolve(file, spec);
      const rel = path.relative(engineDir, base).split(path.sep).join("/");
      if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
      if (!rel.startsWith("scripts/")) bases.add(rel);
      if (f) visit(f);
    }
  };
  let scripts = [];
  try { scripts = fs.readdirSync(path.join(engineDir, "scripts")).filter((n) => /\.(ts|js|mjs)$/.test(n)).map((n) => path.join(engineDir, "scripts", n)); } catch { /* none */ }
  for (const f of [...scripts, path.join(engineDir, "vite.config.ts")]) visit(f);
  return [...bases].sort();
}

/** The edit-deny globs of a workspace: SURFACE, and every Node-side import of the engine in `engineDir`. */
function surfaceGlobs(engineDir = null) {
  const own = engineDir ? engineNodeImports(engineDir).flatMap((b) => [`${b}*`, `${b}/**`]) : [];
  return [...new Set([...SURFACE, ...own])];
}
const surfaceRules = (workDir, engineDir = null) => surfaceGlobs(engineDir).map((g) => `Edit(${rulePath(workDir)}/${g.replace(/([[\]])/g, "\\$1")})`);

/** The library is read-only for the agent: it is an --add-dir, which acceptEdits would otherwise let it write. */
const libraryRules = (lib) => [`Edit(${rulePath(lib)}/**)`];

// ---------------------------------------------------------------- the workspace check after a run

const sha = (f) => { try { return crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"); } catch { return null; } };
const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return null; } };

/** Files that must be byte-identical to the engine's, folders that must hold only its files, names that must not exist. */
const CHECKS = {
  same: ["scripts/render.ts", "vite.config.ts", "package.json", "bun.lock", "tsconfig.json", "tsconfig.scripts.json", "src/format.ts"],
  sameDir: ["scripts"],
  absent: [/^vite\.config\.(js|mjs|cjs|mts|cts|tsx|jsx)$/i, /^src\/format\.(?!ts$)[^/]+$/i, /^src\/format$/i],
};
const ABSENT_ANY = [/^\.npmrc$/i, /^\.yarnrc/i, /^\.?bunfig\.toml$/i, /^\.env(\..*)?$/i, /^postcss\.config\./i, /^\.postcssrc/i, /^tailwind\.config\./i, /^babel\.config\./i, /^\.babelrc/i];

/**
 * Problems with a workspace after the agent ran (empty when it is intact): an engine file that differs
 * from the source's, a file that would shadow one (vite.config.js before vite.config.ts), a config file
 * a runner would load, or a node_modules that is no longer the shared install.
 * @param {string} workDir
 * @param {string} sourceDir where the workspace was copied from (factory/engine)
 * @param {{formats?: string[]}} [o] the texts its src/format.ts may hold in place of the source's (the engine's with a
 *   frame written in: filmEngine.framedFormat)
 */
function verifyWorkspace(workDir, sourceDir, { formats = [] } = {}) {
  const problems = [];
  const framed = new Set(formats.map((t) => crypto.createHash("sha256").update(t).digest("hex")));
  const same = (rel) => { const got = sha(path.join(workDir, rel)); return got === sha(path.join(sourceDir, rel)) || (rel === "src/format.ts" && framed.has(got)); };
  for (const rel of CHECKS.same) {
    if (sha(path.join(sourceDir, rel)) === null) continue; // (the source has no such file)
    const got = sha(path.join(workDir, rel));
    if (!same(rel)) problems.push(`${rel} ${got === null ? "is missing" : "differs from the engine's"}`);
  }
  for (const rel of CHECKS.sameDir) {
    const list = (d) => { try { return fs.readdirSync(d).sort().join("|"); } catch { return null; } };
    if (list(path.join(workDir, rel)) !== list(path.join(sourceDir, rel))) problems.push(`${rel}/ holds other files than the engine's`);
  }
  const names = [];
  const add = (dir, prefix) => { try { for (const n of fs.readdirSync(path.join(workDir, dir))) names.push(`${prefix}${n}`); } catch { /* none */ } };
  add(".", "");
  add("src", "src/");
  for (const n of names) if ([...ABSENT_ANY, ...CHECKS.absent].some((re) => re.test(n))) problems.push(`${n} must not exist in the workspace`);
  // every module bun loads in Node: the engine's file byte for byte, and nothing that would resolve before it
  for (const b of engineNodeImports(sourceDir)) {
    for (const ext of [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".json", "/index.ts", "/index.js"]) {
      const rel = `${b}${ext}`;
      const inSource = fs.existsSync(path.join(sourceDir, rel));
      const inWork = fs.existsSync(path.join(workDir, rel));
      if (inSource && !same(rel)) problems.push(`${rel} ${inWork ? "differs from the engine's" : "is missing"}`);
      if (!inSource && inWork) problems.push(`${rel} must not exist in the workspace (it would load before the engine's ${b})`);
    }
  }
  const nm = path.join(workDir, "node_modules");
  if (fs.existsSync(nm) && real(nm) !== real(path.join(sourceDir, "node_modules"))) problems.push("node_modules is no longer the shared install");
  // (src/format.ts is both an engine file and one bun runs in Node: named once)
  return [...new Set(problems)];
}

module.exports = { rulePath, secretRules, surfaceRules, libraryRules, verifyWorkspace, engineNodeImports };
