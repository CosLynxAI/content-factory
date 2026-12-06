"use strict";

const fs = require("fs");
const path = require("path");

// (a line that sets one of these makes a .env a host pipeline's: an unrelated one, ~/.env say, is never read or written)
const HOST_KEY = /^\s*(?:export\s+)?(FACTORY_ENABLED|FACTORY_HOST_DIR)\s*=/m;

/**
 * The .env the factory reads (config.js) and setup writes (lib/setup.js): its own (<root>/.env); when it has none,
 * the one in the folder above only when it is a host pipeline's (it sets FACTORY_ENABLED or FACTORY_HOST_DIR); else
 * its own, new. No dependencies: config.js reads it before anything else loads.
 */
function envFile(root = path.resolve(__dirname, "../..")) {
  const own = path.join(root, ".env");
  const host = path.join(root, "..", ".env");
  if (fs.existsSync(own)) return own;
  try { return HOST_KEY.test(fs.readFileSync(host, "utf8")) ? host : own; } catch { return own; }
}

module.exports = { envFile };
