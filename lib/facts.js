/**
 * A fact's check (node run.js facts): each fact's span is held to the story and the pages read, and every number it says
 * to its own span (checkFacts). Its number reading (counted, unstated) and the dose, cure or forecast a known fact never
 * is (DOSE_CURE_FORECAST) are here with it.
 */
const { escapeRe } = require("./util/text");
const { logger } = require("./util/log");
const GROUPED = /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/;
// A decimal comma, as Europe writes one before a magnitude, a percentage or a price: "3,5 millions", "12,5 %", "€3,50".
const DECIMAL_COMMA = /(?<![\d,])(\d+),(\d{1,2})(?![\d,])(?=\s*(?:%|[€£$]|(?:millions?|milliards?|billions?|mrd|mio|bn)(?![\p{L}])))|(?<=[€£$]\s*)(\d+),(\d{1,2})(?![\d,])/giu;
// A text as the gates compare it: lowercase, straight apostrophes (’, ‘ and ʼ), a thousands separator gone ("2,500" is
// 2500) and a decimal comma a point ("3,5 millions" is 3.5 million, never 35). Any other comma between digits stays:
// "10,20,30" is a list.
const norm = (s) => String(s || "").replace(/(?<![\d,])\d+(?:,\d+)+(?![\d,]*\d)/g, (run) => (GROUPED.test(run) ? run.replace(/,/g, "") : run))
  .replace(DECIMAL_COMMA, (all, a, b, c, d) => `${a ?? c}.${b ?? d}`).replace(/[’‘ʼ]/g, "'").toLowerCase();

/**
 * The article's title, its text and its research as shown to Opus, minus URLs and the research page
 * headers (a "github.com/org/repo/issues/8123" line is not a fact), with its capitals: where a name is a name.
 * The story only: its reference pages never widen a name or a quote.
 */
const SMALL = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SPELLED = new RegExp(String.raw`\b(?:(${TENS.join("|")})(?:[- ](${SMALL.slice(0, 9).join("|")}))?|(${SMALL.join("|")}))(fold)?\b`, "g");
// A decade in words: "the nineties" is "the 90s".
const DECADE_WORDS = new RegExp(String.raw`\b(${TENS.map((w) => w.slice(0, -1)).join("|")})ies\b`, "g");
/** One to ninety-nine in words, as digits ("forty percent" -> "40 percent", "threefold" -> "3-fold", "the nineties" -> "the 90s"); lowercase text. */
const spelledToDigits = (t) => t.replace(DECADE_WORDS, (_, tens) => `${(TENS.indexOf(`${tens}y`) + 2) * 10}s`)
  .replace(SPELLED, (_, tens, unit, small, fold) => `${tens ? (TENS.indexOf(tens) + 2) * 10 + (unit ? SMALL.indexOf(unit) + 1 : 0) : SMALL.indexOf(small) + 1}${fold ? "-fold" : ""}`);
// Every unit a claim may carry, by kind: how a source may spell it (lowercase, one spelling per "|") and how a
// gate names it ("one" when a single one reads otherwise). A number with a unit is only in the source with the
// same kind of unit, in any of its spellings: "70%" needs "70%", "70 percent" or "70 per cent" (not any 70);
// "10x" needs "10x", "10×", "10 times" or "10-fold"; "$4B" needs "4B", "4bn" or "4 billion" (not "$4 million");
// "40 ms" is not "40 seconds"; "6 degrees" needs "6°", "6 °C", "6 °F" or "6 degrees", while "200°F" needs
// Fahrenheit ("200°C" is another heat, and a bare "200 degrees" names no scale); "2 g" is not "2 kg". A spelling
// two kinds share reads as the first ("m" is a million: see ALSO for the other readings of a lone letter).
const UNITS = {
  percent: { says: "%|percent|per cent", label: "%" }, times: { says: "x|×|times|fold", label: "x" },
  thousand: { says: "k|thousand|thousands", label: " thousand" }, million: { says: "m|mn|million|millions", label: " million" },
  billion: { says: "b|bn|billion|billions", label: " billion" }, trillion: { says: "t|tn|trillion|trillions", label: " trillion" },
  lakh: { says: "lakh|lakhs|lac|lacs", label: " lakh" }, crore: { says: "crore|crores|cr", label: " crore" },
  ms: { says: "ms|msec|msecs|millisecond|milliseconds", label: " ms" }, sec: { says: "s|sec|secs|second|seconds", label: " s" },
  min: { says: "min|mins|minute|minutes", label: " min" }, hour: { says: "h|hr|hrs|hour|hours", label: " h" },
  day: { says: "day|days", label: " days", one: " day" }, week: { says: "week|weeks", label: " weeks", one: " week" },
  month: { says: "month|months", label: " months", one: " month" }, year: { says: "yr|yrs|year|years", label: " years", one: " year" },
  kb: { says: "kb|kib|kilobyte|kilobytes", label: " KB" }, mb: { says: "mb|mib|megabyte|megabytes", label: " MB" },
  gb: { says: "gb|gib|gigabyte|gigabytes", label: " GB" }, tb: { says: "tb|tib|terabyte|terabytes", label: " TB" },
  celsius: { says: "°c|℃|c|celsius|degrees celsius|degree celsius|degrees c|degree c", label: "°C" },
  fahrenheit: { says: "°f|℉|f|fahrenheit|degrees fahrenheit|degree fahrenheit|degrees f|degree f", label: "°F" },
  degree: { says: "°|deg|degree|degrees|°c|°f|℃|℉|c|f", label: "°" },
  mcg: { says: "mcg|µg|μg|microgram|micrograms", label: " mcg" }, mg: { says: "mg|milligram|milligrams", label: " mg" },
  g: { says: "g|gram|grams|gramme|grammes", label: " g" }, kg: { says: "kg|kgs|kilo|kilos|kilogram|kilograms", label: " kg" },
  tonne: { says: "t|tonne|tonnes|ton|tons", label: " tonnes", one: " tonne" }, lb: { says: "lb|lbs", label: " lb" }, oz: { says: "oz|ounce|ounces", label: " oz" },
  ml: { says: "ml|millilitre|millilitres|milliliter|milliliters", label: " ml" }, litre: { says: "l|litre|litres|liter|liters", label: " l" },
  cup: { says: "cup|cups", label: " cups", one: " cup" }, tbsp: { says: "tbsp|tbsps|tablespoon|tablespoons", label: " tbsp" }, tsp: { says: "tsp|tsps|teaspoon|teaspoons", label: " tsp" },
  mm: { says: "mm|millimetre|millimetres|millimeter|millimeters", label: " mm" }, cm: { says: "cm|centimetre|centimetres|centimeter|centimeters", label: " cm" },
  metre: { says: "m|metre|metres|meter|meters", label: " m" }, km: { says: "km|kph|kilometre|kilometres|kilometer|kilometers", label: " km" },
  inch: { says: "inch|inches", label: " in" }, foot: { says: "ft|foot|feet", label: " ft" }, mile: { says: "mi|mph|mile|miles", label: " miles", one: " mile" },
  kcal: { says: "kcal|cal|cals|calorie|calories", label: " kcal" }, kwh: { says: "kwh|kilowatt-hour|kilowatt-hours", label: " kWh" },
  kw: { says: "kw|kilowatt|kilowatts", label: " kW" }, watt: { says: "w|watt|watts", label: " W" },
  hz: { says: "hz|hertz", label: " Hz" }, mhz: { says: "mhz|megahertz", label: " MHz" }, ghz: { says: "ghz|gigahertz", label: " GHz" },
};
// A lone letter after a space is too often a word or a name ("the 3 H's", "grade 5 C") to read as its unit: glued, it
// is one ("24h", "2l", "40C" as the BBC writes a heat).
const GLUED_ONLY = new Set(["h", "l", "w", "mi", "c", "f"]);
// The nouns an x starts that are no multiple: "2 x-rays", "the 2 x-axes".
const X_WORD = String.raw`-(?:rays?|axis|axes)\b`;
// A number glued to letters ("40s", "5000qps", "64KiB") is a magnitude; so is one followed by a unit, spaced or
// hyphenated ("4 billion", "a 10-minute wait", "6 °C", "2 grams"), and a count of people ("3 people"), whatever
// the subject. Digits inside a name ("H100", "Qwen2.5", "MI300X") are no number: the source check is letter-aware too,
// and so is a size or a grid ("1080x1920", "4x4": letters with a digit after them are no unit) and a noun an x
// starts ("2 x-rays"; "a 10x-faster thread" is still 10x).
const SPACED = Object.values(UNITS).flatMap((u) => u.says.split("|")).filter((s) => !GLUED_ONLY.has(s));
const NUMBER = new RegExp(String.raw`(?<![\p{L}\d.])(\d+(?:\.\d+)?)(?:([a-z%×]+)(?!\d)|-(fold)\b|(?:\s*|-)(${[...new Set([...SPACED, "users", "people"])].map(escapeRe).join("|")})(?![\p{L}\p{N}]|(?<=x)${X_WORD}))?`, "gu");
// "9 in 10", "3 out of 4": a share is a claim at any size (a year or a duration is not its base). A full
// stop after it ends the sentence ("It misses 1 in 5."); a decimal base is no share ("1 in 5.5").
const SHARE = /(?<![\p{L}\d.])(\d+)\s+(?:in|out of)\s+(\d+)(?!\d|\.\d)(?!\s*(ms|s|sec|seconds|min|minutes|hours?|days?|weeks?|months?|years?)\b)/gu;
/** A unit right after a number, spaced or hyphenated, in any of `words` (a "|" list), ending where its word ends. */
const unitAfter = (words) => String.raw`\s*(?:-\s*)?(${words.split("|").map(escapeRe).join("|")})(?![\p{L}\p{N}])`;
const UNIT_KIND = Object.fromEntries(Object.entries(UNITS).map(([k, u]) => [k, unitAfter(u.says)]));
const KIND_OF = Object.fromEntries(Object.entries(UNITS).map(([k, u]) => [k, new Set(u.says.split("|"))]));
const kindOf = (unit) => Object.keys(KIND_OF).find((k) => KIND_OF[k].has(unit || "")) || "";
const inSource = (n, source, kind = "") => new RegExp(String.raw`(?<![\p{L}\p{N}.])${escapeRe(n)}${kind ? UNIT_KIND[kind] : String.raw`(?!\d|\.\d)`}`, "u").test(source);
const MAGNITUDE = { thousand: 1e3, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9, trillion: 1e12 };
// A lone letter can mean another unit: "32 B" of a struct is 32 bytes, "5m" may be 5 minutes (never
// after a currency sign: "$4B" is money).
const ALSO = { b: "byte|bytes", m: "min|mins|minute|minutes|metre|metres|meter|meters", t: "tonne|tonnes|ton|tons" };
/** An amount the source states in any spelling: "4 million" is also "4,000,000", and "4000" is also "4k". */
function stated(n, source, kind = "", unit = "") {
  if (inSource(n, source, kind) || (ALSO[unit] && new RegExp(String.raw`(?<![\p{L}\p{N}.])${escapeRe(n)}${unitAfter(ALSO[unit])}`, "u").test(source))) return true;
  const v = Number(n);
  const decimals = (n.split(".")[1] || "").length;
  if (MAGNITUDE[kind]) return decimals <= Math.log10(MAGNITUDE[kind]) && inSource(String(Math.round(v * MAGNITUDE[kind])), source);
  if (kind || !Number.isInteger(v) || v < 1000) return false;
  return Object.entries(MAGNITUDE).some(([k, m]) => v >= m && v % (m / 1000) === 0 && inSource(String(v / m), source, k));
}

// Money: a currency named right before the number (its sign or its code: "$5", "US$5", "USD 500", "Rs. 500") or
// right after it and its magnitude (its sign, word or code: "5€", "5 dollars", "500 million US dollars", "EUR"; a
// glued "50p" or "5c" for pence and cents). A price is only stated in its own currency, in any of those forms: "£25"
// is never "$25", nor "25 October". Cents and pence are also a hundredth of their currency ("5 cents" is "$0.05"),
// and "pounds" after a number may be a weight: "10 pounds" is stated by "£10" or by "10 lb".
const CURRENCIES = {
  dollar: { sign: "$", codes: "usd", words: "(?:us )?dollars?|usd|bucks" },
  euro: { sign: "€", codes: "eur", words: "euros?|eur" },
  pound: { sign: "£", codes: "gbp", words: "pounds?(?: sterling)?|gbp|quid" },
  rupee: { sign: "₹", codes: String.raw`rs\.?|inr`, words: "(?:indian )?rupees?|inr" },
  yen: { sign: "¥", codes: "jpy|cny|rmb", words: "yen|yuan|renminbi|jpy|cny|rmb" },
  cent: { sign: "¢", words: "cents?", glued: "c", minor: ["dollar", "euro"], label: " cents" },
  penny: { sign: "", words: "pence|pennies", glued: "p", minor: ["pound"], label: "p" },
};
// How a claim's own text names each currency: right before its number, or right after its number and magnitude.
const CURRENCY_FORMS = Object.entries(CURRENCIES).map(([k, c]) => {
  const before = [c.sign && escapeRe(c.sign), c.codes && String.raw`(?<![\p{L}\p{N}])(?:${c.codes})`].filter(Boolean).join("|");
  // (never across a line break: "...: 2" and the next line's "$270" are not $2)
  const after = [String.raw`[^\S\n]*(?:-[^\S\n]*)?(?:${c.words})(?![\p{L}\p{N}])`, c.sign && String.raw`[^\S\n]*${escapeRe(c.sign)}`].filter(Boolean).join("|");
  return { k, before: new RegExp(String.raw`(?:${before || "(?!)"})[^\S\n]*$`, "u"), after: new RegExp(String.raw`^(?:${after})`, "u") };
});
/** The currency the text names around the number at [at, end) ({ money, word }: its key and the word after it, if any). */
function currencyAt(t, at, end) {
  const before = t.slice(Math.max(0, at - 6), at);
  const named = CURRENCY_FORMS.find((f) => f.before.test(before));
  if (named) return { money: named.k, word: "" };
  for (const f of CURRENCY_FORMS) {
    const m = t.slice(end, end + 30).match(f.after);
    if (m) return { money: f.k, word: m[0].replace(/^[\s-]+/, "") };
  }
  return { money: "", word: "" };
}
// An amount as a source writes it next to its currency: digits and a magnitude after them, glued, spaced or
// hyphenated ("4bn", "4 billion", "a 4-million", "5 crore").
const AMOUNT_NUMBER = String.raw`\d+(?:\.\d+)?(?:\s*(?:-\s*)?(?:k|mn|m|bn|b|tn|t|thousand|million|billion|trillion|lakhs?|lacs?|crores?|cr)s?(?![\p{L}\p{N}]))?`;
/**
 * The amounts a source (normalised) gives in one currency, one a line, as stated() reads them: "$4bn", "USD 4bn",
 * "4 billion dollars" and "4,000,000,000 dollars" are each a line of their own, without the currency.
 */
function moneyIn(source, currency) {
  const { sign, codes, words, glued } = CURRENCIES[currency];
  const named = [sign && escapeRe(sign), codes && String.raw`(?<![\p{L}\p{N}])(?:${codes})`].filter(Boolean).join("|");
  const forms = [String.raw`(?<![\p{L}\p{N}.])(${AMOUNT_NUMBER})\s*(?:-\s*)?(?:${words})(?![\p{L}\p{N}])`];
  if (named) forms.push(String.raw`(?:${named})\s*(${AMOUNT_NUMBER})`);
  if (sign) forms.push(String.raw`(?<![\p{L}\p{N}.])(${AMOUNT_NUMBER})\s*${escapeRe(sign)}`);
  if (glued) forms.push(String.raw`(?<![\p{L}\p{N}.])(\d+(?:\.\d+)?)(?:${glued})(?![\p{L}\p{N}])`);
  return forms.flatMap((f) => [...source.matchAll(new RegExp(f, "gu"))].map((m) => m[1])).join("\n");
}
// "24/7" (and "24/7/365", "24x7") says always: it is no figure.
const ALWAYS = /(?<![\p{L}\p{N}.,/])24\s*(?:\/|x|×)\s*7(?:\s*\/\s*365)?(?![\p{L}\p{N}/]|[.,]\d)/gu;
// "One day", "in one second", "one year later": a single span of time in words tells a story, it claims nothing.
const IDIOM = /^(second|minute|hour|day|week|month|year)$/;
// What joins the two ends of a range: an unspaced dash ("2-5x", "1–2 hours") or " to " ("1 to 2 hours"), never across
// a line, and "from 2 to 40%" is a change, not a range. "Step 3 — 90% skip it" is a step and a share.
const RANGE = /^(?:[-–]|[ \t]+to[ \t]+)$/;
/** Whether a claim counts: a number with a unit, money, a decimal, or one over 10 (a bare whole number 0-10 counts things). */
const isClaim = (c) => (c.unit && !(c.n === "1" && IDIOM.test(c.unit))) || c.money || c.n.includes(".") || Number(c.n) > 10;
/**
 * The numbers a text claims ({ n, kind, unit, money, word, decade, upTo }), read from normalised text with its spelled
 * numbers as digits: a number with a unit, money, a decimal, or one over 10. A bare whole number 0-10 counts
 * things, unless it opens a range whose other end is a claim: then it is one in that end's unit ("2-5x" claims 2x).
 * A decade ("the 1990s", "the 90s", "the '90s", "the 90's") is a decade, not seconds; "the 90s" alone may be either.
 */
const claimsIn = (text) => {
  const counted = text.replace(ALWAYS, (m) => " ".repeat(m.length));
  const found = [...counted.matchAll(NUMBER)].map((m) => {
    const end = m.index + m[0].length;
    let unit = m[2] || m[3] || m[4];
    const decade = (unit === "s" || (!unit && counted.startsWith("'s", end))) && /^(?:(?:1[89]|20)\d0|\d0)$/.test(m[1]);
    let { money, word } = currencyAt(counted, m.index, end);
    // (a glued "p" under a pound is pence: "50p"; "1080p" is a screen)
    if (unit === "p" && !money && Number(m[1]) < 100) [money, unit] = ["penny", ""];
    return {
      n: m[1], unit, decade, money, word, at: m.index, end,
      // (a year's decade, or one an apostrophe marks, is never seconds: "the 1990s", "the '90s", "the 90's")
      kind: decade && (m[1].length === 4 || unit !== "s" || counted[m.index - 1] === "'") ? "" : kindOf(unit),
    };
  });
  return found.map((c, i) => {
    const next = found[i + 1];
    const joint = next ? counted.slice(c.end, next.at) : "";
    if (isClaim(c) || !next || !isClaim(next) || !(next.unit || next.money) || !RANGE.test(joint)) return c;
    if (/to/.test(joint) && /\bfrom\s+$/.test(counted.slice(Math.max(0, c.at - 8), c.at))) return c;
    return { ...c, kind: next.kind, unit: next.unit, money: next.money, word: next.word, upTo: next.n };
  }).filter(isClaim);
};
// "Pounds" said after a number: money, or a weight.
const POUNDS = /^pounds?$/;
// A count of people or users, the base of a share the source states, is how a share is drawn ("1,000 people, 1 lit").
const CROWD = /^(?:users|people)$/;
/** A claim as the gates name it ("40 s", "70%", "1 day", "£25", "5 cents", "90s", "4000 users"). */
function claimLabel(c) {
  if (c.decade) return `${c.n}s`;
  const label = `${c.n}${(c.n === "1" && UNITS[c.kind]?.one) || UNITS[c.kind]?.label || ""}`;
  const money = CURRENCIES[c.money];
  if (!money) return CROWD.test(c.unit || "") ? `${label} ${c.unit}` : label;
  if (c.money === "pound" && POUNDS.test(c.word)) return `${label} pounds`;
  return money.label ? `${label}${money.label}` : `${money.sign}${label}`;
}
/** Whether a source states a decade as a decade: "1990s" as "1990s", "1990's" or "'90s"; "90s" as "1990s", "2090s" or "90s". */
const decadeStated = (n, source) => new RegExp(String.raw`(?<![\p{L}\p{N}.])(?:${n.length === 4 ? n.slice(0, 2) : "19|20"}|')?${n.slice(-2)}'?s(?![\p{L}\p{N}])`, "u").test(source);
/** Whether a source states a range as its claim does ("2-5x", "2 to 5x"). */
const rangeStated = (c, source) => new RegExp(String.raw`(?<![\p{L}\p{N}.])${escapeRe(c.n)}(?:[-–]|\s+to\s+)${escapeRe(c.upTo)}(?!\d|\.\d)`, "u").test(source);
/** Whether a source states a price in its currency, or a hundredth of it in the larger one ("5 cents" as "$0.05"). */
function moneyStated(c, source) {
  if (stated(c.n, moneyIn(source, c.money), c.kind)) return true;
  const hundredth = Number(c.n) / 100;
  return !c.kind && (CURRENCIES[c.money].minor || []).some((k) => {
    const amounts = moneyIn(source, k);
    return stated(String(hundredth), amounts) || stated(hundredth.toFixed(2), amounts);
  });
}
/**
 * Whether a source (normalised, spelled numbers as digits) states the claim, with its unit: a price in its own
 * currency ("10 pounds" may be a weight), a decade as a decade (a two-digit one may be seconds, unless an apostrophe
 * says otherwise), the low end of a range in its unit or as the same range, and a crowd as the base of a share.
 */
function claimStated(c, source) {
  // (no blanket zero exemption: a claimed 0 must appear in its source like any other number)
  if ((c.decade && decadeStated(c.n, source)) || (c.upTo && rangeStated(c, source))) return true;
  if (c.decade && !c.kind && c.n.length === 2) return false;
  if (CROWD.test(c.unit || "") && sharesIn(source).some(([, base]) => base === c.n)) return true;
  if (c.money) return moneyStated(c, source) || (c.money === "pound" && POUNDS.test(c.word) && stated(c.n, source, "lb"));
  return stated(c.n, source, c.kind, c.unit);
}
/** The shares a text says ("9 in 10"), as [a, b] (a year is no base). */
const sharesIn = (counted) => [...counted.matchAll(SHARE)].filter((m) => !(Number(m[2]) >= 1900 && Number(m[2]) <= 2100)).map((m) => [m[1], m[2]]);
/** Whether a source states the share, "in" or "out of". */
const shareStated = ([a, b], source) => new RegExp(String.raw`(?<![\p{L}\p{N}.])${a}\s+(in|out of)\s+${b}(?!\d|\.\d)`, "u").test(source);
/** A text's numbers as the gates read them: lowercase, spelled numbers as digits. */
const counted = (t) => spelledToDigits(norm(t));
/**
 * The numbers a text claims that `source` (counted) does not state, as the gates name them ("30 s", "1 in 5"): one
 * rule for a fact against its span.
 */
const unstated = (text, source) => [...new Set([
  ...claimsIn(counted(text)).filter((c) => !claimStated(c, source)).map(claimLabel),
  ...sharesIn(counted(text)).filter((s) => !shareStated(s, source)).map(([a, b]) => `${a} in ${b}`),
])];

const DOSE_CURE_WORDS = ["dose", "doses", "dosage", "cure", "cures", "treat", "treats", "treatment for", "heal", "heals", "prevent", "prevents"];
const FORECAST_WORDS = ["forecast", "forecasts", "projected", "projection", "projections", "expected to", "will reach", "will hit", "will rise", "will fall", "will double", "will triple", "will grow"];
// (two of them name a mechanism as often as a cure: "treats a model as a black box", "prevents the plug from turning")
const NOT_A_CURE = { treat: String.raw`(?!\s+(?:\S+\s+){0,4}?(?:as|like)\b)`, prevent: String.raw`(?!\s+(?:\S+\s+){1,4}?from\b)` };
const DOSE_CURE_FORECAST = new RegExp(String.raw`\b(\d+(\.\d+)?\s*(mg|mcg|µg|ml|iu)\b|${[...DOSE_CURE_WORDS, ...FORECAST_WORDS].map((w) => w + (NOT_A_CURE[w.replace(/s$/, "")] || "")).join("|")}|by 20[3-9]\d)\b`, "i");

const ABBREVIATION = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|vs|e\.g|i\.e|[ap]\.m)\.$|(?<![\p{L}\p{N}'])\p{Lu}\.$/u;

/**
 * A story's sentences, each as written (its whitespace folded), of 3 words or more.
 * A wrapped line runs on and a blank line or a heading ends a paragraph; a sentence ends at ".", "!", "?" or "…" with
 * any closing quote, before a space or its paragraph's end ("$3.5" is no end), never after an abbreviation.
 */
function sentences(text) {
  const out = [];
  for (const p of String(text).replace(/\r\n?/g, "\n").replace(/^#+\s*(.*)$/gm, "$1\n").split(/\n\s*\n/)) {
    const para = p.replace(/\s+/g, " ").trim();
    let start = 0;
    for (const m of para.matchAll(/[.!?…]+["'”’)]*(?= |$)/g)) {
      const end = m.index + m[0].length;
      if (m[0] === "." && ABBREVIATION.test(para.slice(start, end))) continue;
      out.push(para.slice(start, end).trim());
      start = end;
    }
    out.push(para.slice(start).trim());
  }
  return out.filter((s) => s.split(" ").length >= 3);
}

const clip = (v, n = 320) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
// A span as compared: lowercase, thousands separators and curly quotes gone, every run of other characters one space.
const squash = (t) => ` ${String(t).toLowerCase().replace(/(\d),(?=\d)/g, "$1").replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const SPAN_MAX = 240;
const SPAN_MIN_WORDS = 3;
// A span the text does not hold is repaired from the sentence that holds this share of the fact's content words.
const SPAN_REPAIR = 0.6;

/**
 * The sentence of `text` that holds the most of `say`'s content words (4 letters or more, or a number), at least
 * SPAN_REPAIR of them: a fact whose span the model paraphrased still has its sentence. "" when none does, or when that
 * sentence is over SPAN_MAX; a wrong sentence is never attached.
 */
function spanFor(say, text) {
  const want = squash(say).trim().split(" ").filter((w) => w.length >= 4 || /\d/.test(w));
  if (want.length < 2) return "";
  let best = "", top = 0;
  for (const line of String(text).split("\n")) {
    for (const s of sentences(line)) {
      if (s.length > SPAN_MAX) continue;
      const have = new Set(squash(s).trim().split(" "));
      const share = want.filter((w) => have.has(w)).length / want.length;
      if (share > top || (share === top && best && s.length < best.length)) { best = s; top = share; }
    }
  }
  return top >= SPAN_REPAIR ? best : "";
}

/**
 * The numbers in a fact's words that its own span lacks: a
 * number with a unit, money at any size, a decimal, one over 10, or a share ("1 in 5"); "24/7" is no figure.
 */
const numbersOutside = (say, span) => unstated(say, counted(span));

/**
 * The facts of a reply that hold, each { say, tier, source, ref }; every other one is dropped and logged with its
 * reason. A story fact quotes the article's own text (its research); a known fact quotes the reference page it names
 * and is never a dose, a cure or a forecast; and every number a fact says is in its own span, with its unit. A fact that names the step of the reveal it backs
 * (`step`, 1-4) keeps it.
 */
function checkFacts(article, facts) {
  const story = squash(article.text || "");
  const pages = new Map((article.reference || []).map((r) => [String(r.title).trim().toLowerCase(), r]));
  const kept = [];
  for (const f of Array.isArray(facts) ? facts : []) {
    const fact = { say: String(f?.say ?? "").replace(/\s+/g, " ").trim(), tier: f?.tier === "known" ? "known" : f?.tier === "story" ? "story" : "", source: String(f?.source ?? "").replace(/\s+/g, " ").trim(), ref: "" };
    const page = fact.tier === "known" ? pages.get(String(f?.ref ?? "").trim().toLowerCase()) : null;
    if (page) fact.ref = page.title;
    // (the reveal step it backs, 1-4, when it backs one)
    if (Number.isInteger(f?.step) && f.step >= 1 && f.step <= 4) fact.step = f.step;
    // (a span its text does not hold is the sentence that does hold most of the fact's words, logged)
    const home = fact.tier === "story" ? { text: article.text || "", squashed: story } : page && fact.tier === "known" ? { text: page.text, squashed: squash(page.text) } : null;
    if (home && fact.say && !home.squashed.includes(squash(fact.source))) {
      const fixed = spanFor(fact.say, home.text);
      if (fixed) {
        logger.info(`Factory facts: the span of a ${fact.tier} fact for "${clip(article.title, 80)}" ("${clip(fact.say, 80)}") was not in its text: the sentence "${clip(fixed, 100)}" is its span.`);
        fact.source = fixed;
      }
    }
    const span = squash(fact.source);
    const outside = numbersOutside(fact.say, fact.source);
    const dose = (fact.say.match(DOSE_CURE_FORECAST) || fact.source.match(DOSE_CURE_FORECAST) || [])[0];
    // (a separate polarity stage: a negation the span carries but the claim drops — or the reverse — is a
    // contradiction, not support. Full semantic entailment still needs model review; this catches the flips.)
    const neg = (s) => (String(s).toLowerCase().match(/\b(not|never|no|none|nobody|nothing|neither|nor|without|cannot|unable|impossible|prevent|avoid|deny|refuse|reject|lack|fail[a-z]*|n't)\b/g) || []).length;
    const flip = neg(fact.say) !== neg(fact.source);
    const why = !fact.say || !fact.tier ? "no claim or no tier"
      : fact.say.length > SPAN_MAX ? `its claim is over ${SPAN_MAX} characters: shorten the claim itself, so no qualifier is cut away`
      : fact.source.length > SPAN_MAX ? `its span is over ${SPAN_MAX} characters`
      : span.trim().split(" ").length < SPAN_MIN_WORDS ? `its span is under ${SPAN_MIN_WORDS} words`
      : fact.tier === "story" && !story.includes(span) ? "its span is not in the story"
      : fact.tier === "known" && !page ? `"${clip(f?.ref, 80)}" is not one of its reference pages`
      : fact.tier === "known" && !squash(page.text).includes(span) ? `its span is not in "${page.title}"`
      : fact.tier === "known" && dose ? `it says "${dose}": a dose, a cure or a forecast is never a known fact`
      : flip ? `its span's negations do not match its claim's (a "not" the span carries but the claim drops, or the reverse, is a contradiction: reword the claim to what the span actually says)`
      : outside.length ? `it says ${outside.join(", ")}, which its span does not`
      : "";
    if (why) logger.info(`Factory facts: dropped a ${fact.tier ? `${fact.tier} ` : ""}fact for "${clip(article.title, 80)}" ("${clip(fact.say, 80)}"): ${why}.`);
    else kept.push(fact);
  }
  return kept;
}

/** The question's reveal, the steps the reel shows ("" when it has none: advice, or never recorded). */

module.exports = { checkFacts, counted, unstated, sentences };
