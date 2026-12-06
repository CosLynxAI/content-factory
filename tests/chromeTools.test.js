// The Claude in Chrome tools a read-only browser session gets (lib/chromeTools.js): the reading ones, and never one
// that writes, uploads, runs a page script or reads the signed-in session's network and console.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const { READ_TOOLS, DENIED_TOOLS } = require("../lib/chromeTools");

test("chrome tools: reading tools only; every write, upload, page script, batch and session read is denied", () => {
  const C = "mcp__claude-in-chrome__";
  assert.ok(READ_TOOLS.includes(`${C}resize_window`), "a view change, never a write");
  for (const t of ["navigate", "read_page", "get_page_text", "computer", "list_connected_browsers"]) assert.ok(READ_TOOLS.includes(C + t), t);
  for (const t of ["form_input", "file_upload", "upload_image", "javascript_tool", "browser_batch", "shortcuts_execute", "gif_creator", "read_network_requests", "read_console_messages", "switch_browser"]) {
    assert.ok(DENIED_TOOLS.includes(C + t), t);
    assert.ok(!READ_TOOLS.includes(C + t), t);
  }
  assert.ok([...READ_TOOLS, ...DENIED_TOOLS].every((t) => t.startsWith(C)));
});

test("chrome tools: Prep and its material scouts read in the owner's Chrome with the same tools, never a denied one", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const ds = require("../lib/directorSession");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "chrome-film-"));
  const args = ds.sessionArgs(dir, "prep");
  const allowed = args.slice(args.indexOf("--allowedTools") + 1, args.indexOf("--disallowedTools"));
  const denied = args.slice(args.indexOf("--disallowedTools") + 1);
  assert.ok(args.includes("--chrome") && !args.includes("--strict-mcp-config"));
  const settings = JSON.parse(fs.readFileSync(args[args.indexOf("--settings") + 1], "utf8"));
  assert.equal(settings.disableClaudeAiConnectors, true, "the account's claude.ai connectors stay out of a browser session");
  assert.ok(READ_TOOLS.every((t) => allowed.includes(t)) && DENIED_TOOLS.every((t) => denied.includes(t) && !allowed.includes(t)));
  // (a Claude Code subagent with a tools list gets an MCP tool only when the list names it)
  const tools = /^tools: (.+)$/m.exec(fs.readFileSync(path.join(__dirname, "..", ".claude", "agents", "material-scout.md"), "utf8"))[1].split(/,\s*/);
  assert.ok(READ_TOOLS.every((t) => tools.includes(t)) && !DENIED_TOOLS.some((t) => tools.includes(t)));
});
