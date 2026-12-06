// Noto emoji by character (lib/emoji.js): the file a character is named by, and a cached one read with no network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { noto, svg } = require("../lib/emoji");

test("a character maps to Noto's file name: FE0F dropped, a ZWJ sequence and a skin tone kept, a flag by its country", () => {
  const name = (c) => path.basename(noto(c));
  assert.equal(name("🔥"), "emoji_u1f525.svg");
  assert.equal(name("❤️"), "emoji_u2764.svg"); // U+2764 U+FE0F
  assert.equal(name("1️⃣"), "emoji_u0031_20e3.svg"); // the keycap: FE0F dropped, 4 digits
  assert.equal(name("👨‍👩‍👧"), "emoji_u1f468_200d_1f469_200d_1f467.svg");
  assert.equal(name("👍🏽"), "emoji_u1f44d_1f3fd.svg");
  assert.equal(noto("🇺🇸"), "third_party/region-flags/svg/US.svg");
  assert.throws(() => noto(""), /no emoji/);
});

test("an emoji is read from the library's noto-emoji repository; missing, it says what a film loses", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "emoji-"));
  try {
    fs.mkdirSync(path.join(dir, "2D", "svg"), { recursive: true });
    fs.writeFileSync(path.join(dir, "2D", "svg", "emoji_u1f525.svg"), '<svg viewBox="0 0 128 128"></svg>');
    assert.match(await svg("🔥", { dir }), /<svg/);
    await assert.rejects(svg("🤔", { dir }), /not in Noto Emoji \(2D\/svg\/emoji_u1f914\.svg\)/);
    await assert.rejects(svg("🔥", { dir: path.join(dir, "none") }), /library store has not sent its core pack.*draws no emoji.*Draw this icon in code/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
