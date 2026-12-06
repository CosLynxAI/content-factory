/**
 * Phone alerts, optional and off until the owner sets one in the studio (Home, Posting and alerts; kept in
 * state/studio-settings.json), only through their own channel: an ntfy topic (a topic on ntfy.sh, or the full https
 * address of a topic on their own server) and/or a Telegram bot and its chat. An alert is one line of plain words saying
 * what waits, never a reel's title, facts or text: an ntfy topic is read by anyone who knows its name. Fire and forget:
 * one that fails is logged and never reaches the run.
 */
const { logger } = require("./util/log");

/** The requests an alert of `text` makes with these keys: [{ url, init }] (none for a channel not set, or set so it cannot send: problem() refuses it). */
function requests(text, keys) {
  const out = [];
  const topic = String(keys.ntfy || "").trim();
  if (topic) {
    const url = /^https:\/\//i.test(topic) && URL.canParse(topic) ? topic : /^[\w-]{1,64}$/.test(topic) ? `https://ntfy.sh/${topic}` : null;
    if (url) out.push({ url, init: { method: "POST", headers: { title: "Content factory", tags: "clapper" }, body: text } });
  }
  if (keys.telegramBot && keys.telegramChat) {
    out.push({ url: `https://api.telegram.org/bot${encodeURIComponent(keys.telegramBot)}/sendMessage`, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: keys.telegramChat, text }) } });
  }
  return out;
}

/** Why these keys ({ ntfy, telegramBot, telegramChat }, each a string) cannot be saved: a channel set that could not send; else "". */
function problem(keys) {
  if (Object.values(keys).some((v) => v.length > 200)) return "an alert setting is 200 characters at most";
  if (keys.ntfy && !requests("", { ntfy: keys.ntfy }).length) return "the ntfy topic is a topic's name (letters, digits, - and _, like my-studio-8f3k) or its full https address";
  if (!keys.telegramBot !== !keys.telegramChat) return "a Telegram alert needs both the bot's token and the chat id, or neither";
  return "";
}

/** Sends `text` to each channel the studio's settings name; resolves to how many took it, never throws. */
async function send(text, { keys = require("./checkpoints").alertKeys(), fetchFn = fetch } = {}) {
  let took = 0;
  await Promise.all(requests(text, keys).map(async ({ url, init }) => {
    try {
      const res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(10000) });
      if (res.ok) took++;
      else logger.warn(`Alert: ${new URL(url).host} answered ${res.status}`);
    } catch (e) {
      logger.warn(`Alert: ${new URL(url).host} could not be reached (${e.message})`);
    }
  }));
  return took;
}

module.exports = { send, requests, problem };
