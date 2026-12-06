// The factory's logger and sleep (its own: the factory runs alone or inside a host pipeline).
const winston = require("winston");
const path = require("path");
const { STATE_DIR } = require("./paths");

// logger.warn("Step failed:", err.message): extra arguments are folded into the message.
const SPLAT = Symbol.for("splat");
const foldExtras = winston.format((info) => {
  const extras = info[SPLAT];
  if (Array.isArray(extras) && extras.length) {
    const parts = extras
      .map((x) => (x instanceof Error ? x.stack || x.message : x && typeof x === "object" ? (() => { try { return JSON.stringify(x); } catch { return String(x); } })() : String(x)))
      .filter((p) => p && !String(info.message).includes(p));
    if (parts.length) info.message = `${info.message} ${parts.join(" ")}`;
  }
  return info;
});

const logger = winston.createLogger({
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  format: winston.format.combine(foldExtras(), winston.format.timestamp(), winston.format.json()),
  defaultMeta: { service: "factory" },
  transports: [
    // (test runs set NODE_TEST_CONTEXT: they never write the live logs)
    ...(process.env.NODE_TEST_CONTEXT ? [] : [new winston.transports.File({ filename: path.join(STATE_DIR, "logs", "factory.log"), maxsize: 5242880, maxFiles: 5 })]),
    new winston.transports.Console({ format: winston.format.combine(winston.format.colorize(), winston.format.simple()) }),
  ],
  exitOnError: false,
});
// A full disk or a held log file must never crash a long run.
logger.on("error", () => {});

/** A command whose stdout its caller reads (the watch tool, the toolbox): every log line goes to stderr instead. */
const toStderr = () => { for (const t of logger.transports) if (t.name === "console") t.stderrLevels = Object.fromEntries(Object.keys(logger.levels).map((l) => [l, true])); };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = { logger, sleep, toStderr };
