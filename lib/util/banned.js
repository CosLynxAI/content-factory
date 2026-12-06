// Words that mark text as machine-written (the host pipeline's list, kept with the factory). The offer line a
// channel sets is held free of them (lib/doctor.js).
const { escapeRe } = require("./text");
const BANNED_WORDS = [
  "delve", "testament", "tapestry", "unlock", "unlocking", "seamless", "game-changer",
  "revolutionary", "groundbreaking", "moreover", "furthermore", "in conclusion",
  "shines a light", "treasure trove", "leverage", "robust", "key takeaway",
  "elevate", "cutting-edge", "beacon", "look no further", "significant",
  "significantly", "significant shifts", "making waves", "next-gen", "wild",
  "sophisticated", "most powerful", "signaling", "broader reach",
  "push boundaries", "pushing boundaries", "extensibility", "masterclass",
  "paving the way", "incredible ways", "blurring lines", "deep dive",
  "supercharge", "supercharged", "supercharging", "paradigm shift",
  "synergy", "plethora", "myriad", "harness", "harnessing", "unleash", "unleashing",
  "reconceptualize", "demassification", "attitudinally", "judgmentally", "utilize", "utilizing",
  // Vocabulary markers of model-written prose
  "notably", "particularly", "comprehensive", "insights", "insight",
  "foster", "fostering", "landscape", "nuanced", "multifaceted", "holistic",
  "streamline", "streamlining", "streamlined", "empower", "empowering",
  "facilitate", "facilitating", "navigate", "navigating", "ecosystem",
  "fundamentally", "essentially", "ultimately", "crucially", "arguably",
  "undoubtedly", "certainly", "definitely",
  // Phrases that were once human idiom and now read as model-written
  "quietly", "built different", "load-bearing", "doing the heavy lifting",
  "let that sink in", "that's the real story", "the real question is",
  "what nobody tells you", "what most people miss", "this is where it gets interesting",
  "in the age of", "at the end of the day"
];

/**
 * A banned word in any common inflection, hyphen or no hyphen ("unlocks", "game changer"): a final e
 * drops before -ing ("delving", "leveraging"), and a y after a consonant becomes -ies ("synergies").
 */
const bannedRe = (w) => {
  const body = escapeRe(w).replace(/-/g, "[-\\s]?");
  const inflected = /[^aeiou]y$/i.test(w) ? `${body.slice(0, -1)}(y|ies|ied)` : /e$/i.test(w) ? `${body.slice(0, -1)}(e|es|ed|ing)` : `${body}(s|es|ed|ing)?`;
  return new RegExp(`\\b${inflected}\\b`, "i");
};

module.exports = { BANNED_WORDS, bannedRe };
