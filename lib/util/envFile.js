"use strict";

const path = require("path");

/**
 * The .env the factory reads (config.js) and setup writes (lib/setup.js): its own, <root>/.env, never one in another
 * folder. No dependencies: config.js reads it before anything else loads.
 */
const envFile = (root = path.resolve(__dirname, "../..")) => path.join(root, ".env");

module.exports = { envFile };
