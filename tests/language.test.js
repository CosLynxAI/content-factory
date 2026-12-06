// The channel's language (config.js channel.language) and compliance (channel.compliance): a page read with the
// language it declares and no filter by script, the voice and captions that follow the language, and the doctor's
// rules. No Claude, no network.
require("./_env"); // isolated even when run on its own
const test = require("node:test");
const assert = require("node:assert/strict");
const { withConfig } = require("./_env");
const config = require("../config");
const pageFetch = require("../lib/util/pageFetch");
const channel = require("../lib/channel");
const captions = require("../lib/captions");
const doctor = require("../lib/doctor");
const voice = require("../lib/voice");

const PUBLIC = "http://93.184.216.34/post";
const page = (lang, sentence) => `<html${lang ? ` lang="${lang}"` : ""}><head><title>A page about the harbour lights of the old town</title></head><body><article>${Array.from({ length: 12 }, (_, i) => `<p>${sentence} ${i + 1}. ${sentence} again, so the page is long enough to be read as an article.</p>`).join("")}</article></body></html>`;
const serve = (body) => async () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

test("a page in a script other than Latin is kept, with the language it declares; its Accept-Language is the channel's", async () => {
  const sentences = { ja: "この港の灯りは古い町の夜を照らしてきました", ar: "أضواء هذا الميناء تضيء ليل المدينة القديمة", hi: "इस बंदरगाह की रोशनी पुराने शहर की रात को रोशन करती है" };
  for (const [lang, sentence] of Object.entries(sentences)) {
    const got = await pageFetch.fetchPage(PUBLIC, { fetchImpl: serve(page(lang, sentence)) });
    assert.ok(got && got.text.includes(sentence), `${lang}: the page is read`);
    assert.equal(got.lang, lang);
  }
  let asked = "";
  await pageFetch.fetchPage(PUBLIC, { language: "pt-BR", fetchImpl: async (u, o) => { asked = o?.headers?.["Accept-Language"] || ""; return serve(page("pt", "O farol do porto"))(); } });
  assert.equal(asked, "pt-BR");
});




test("channelLanguage and channelIs: English says nothing more; another language is named to every writer", () => {
  assert.deepEqual(channel.channelLanguage("en"), { tag: "en", base: "en", name: "English", english: true, accept: "en-US,en" });
  assert.deepEqual(channel.channelLanguage("pt-BR"), { tag: "pt-BR", base: "pt", name: "Brazilian Portuguese", english: false, accept: "pt-BR,pt;q=0.9" });
  assert.equal(channel.channelLanguage(undefined).tag, "en");
  withConfig({ "channel.topic": "harbours", "channel.language": "en" }, () => assert.doesNotMatch(channel.channelIs(), /every spoken/));
  withConfig({ "channel.topic": "harbours", "channel.language": "fr" }, () => assert.match(channel.channelIs(), /every spoken and on-screen word is French/));
});

test("captions break by the language's own punctuation, with the English little-word rules for English only", () => {
  const words = (list, step = 0.2) => list.map((w, i) => ({ w, start: i * step, end: i * step + 0.15 }));
  const tokens = ["Das", "ist", "der", "Hafen", "und", "die", "Lichter", "der", "Stadt."];
  withConfig({ "channel.language": "en" }, () => {
    const pages = captions.pagesOf(words(["We", "walk", "to", "the", "old", "harbour", "of", "the", "town."]), { words: 4 });
    assert.ok(pages.every((p) => !/^(of|the|to)$/i.test(p.words[p.words.length - 1].w)), "English never ends a page on a little word");
  });
  withConfig({ "channel.language": "de" }, () => {
    const pages = captions.pagesOf(words(tokens), { words: 4 });
    assert.equal(pages[0].words.length, 4, "no English function-word carry in another language");
  });
  withConfig({ "channel.language": "ja" }, () => {
    const zh = words(["今日は。", "天気が", "とても", "いい", "ですね。"], 0.3);
    const pages = captions.pagesOf(zh, { words: 6, chars: 99 });
    assert.equal(pages[0].words.length, 1, "a full stop (。) ends a page");
    const six = (w) => captions.pagesOf(words(Array(6).fill(w), 0.05), { words: 6, chars: 14 }).length;
    assert.equal(six("abc"), 2, "three Latin letters take three cells: three words a page");
    assert.equal(six("今日は"), 3, "a Han or kana character takes two cells: two words a page");
  });
});

test("the voice: the local voice is English only, so a channel in another language with no key is unnarrated", () => {
  withConfig({ "channel.language": "fr" }, () => {
    const t = voice.voiceTier({});
    assert.equal(t.tier, "none");
    assert.match(t.why, /English only.*French/);
    assert.equal(voice.voiceTier({ openrouter: "k" }).tier, "openrouter", "a key voices any language");
  });
});

test("the voice: a spaceless script's line is its words, and a take of it is read against the script a character at a time", () => {
  const { readCheck } = require("../lib/voiceAlign");
  withConfig({ "channel.language": "ja" }, () => {
    assert.deepEqual(voice.wordsOf("[excited] 今日、あなたの一本を。"), ["今日、", "あなた", "の", "一本", "を。"]);
  });
  assert.deepEqual(voice.wordsOf("[sighs] Make yours today."), ["Make", "yours", "today."], "a spaced script is as it was");
  // (the live Japanese take was refused as "match 0.17" before: one script word a sentence against Scribe's words)
  const script = "ローンチ映像が完成しました。どのフレームもコードで描いた。";
  assert.equal(readCheck(script, "ローンチ 映像 が 完成 しま した 。 どの フレーム も コード で 描 い た 。").score, 1);
  assert.ok(readCheck(script, "ローンチ映像が完成しました。").tailMissing, "a take that stops after its first line is still caught");
});

test("the doctor: a language that is no BCP 47 tag, and a compliance of the wrong shape, are FAILs; a channel from before them passes", () => {
  const problems = (channel) => doctor.configProblems({ ...config, channel: { ...config.channel, ...channel } }).filter((p) => /^channel\.(language|compliance)/.test(p.path));
  assert.deepEqual(problems({}), []);
  assert.deepEqual(problems({ language: "fr" }), []);
  assert.deepEqual(problems({ language: "pt-BR" }), []);
  for (const language of ["english", "xx", "", 5]) assert.equal(problems({ language })[0]?.level, "FAIL", String(language));
  assert.deepEqual(problems({ compliance: { lines: [{ text: "Capital at risk.", when: "returns" }], forbid: ["guaranteed returns"] } }), []);
  for (const compliance of ["x", { lines: "x" }, { lines: [{ when: "" }] }, { forbid: [1] }, { other: [] }]) assert.equal(problems({ compliance })[0]?.level, "FAIL", JSON.stringify(compliance));
  const older = { ...config.channel };
  delete older.language;
  delete older.compliance;
  assert.deepEqual(doctor.configProblems({ ...config, channel: older }).filter((p) => /^channel\.(language|compliance)/.test(p.path)), [], "a channel.json from before them still passes");
});


