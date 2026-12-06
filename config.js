// ┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
// │  THE CONTENT FACTORY'S SETTINGS                                                                  │
// │                                                                                                  │
// │  Three files, one rule each:                                                                     │
// │    .env          what is secret or differs per machine and must never be committed: API keys,    │
// │                  the install token, a bought copy's release switch and the host wiring (posting is │
// │                  a studio switch; the Instagram account is in channel.json).                     │
// │    channel.json  your channel: what the reels are about, who they are for, the brand brief and   │
// │                  its sources. The studio's onboarding (npm start) writes it and its Channel page │
// │                  edits it; it is laid over section 1 and the sources in 4b (lib/channelFile.js), │
// │                  and an update never touches it. Section 1 here is only its empty template.      │
// │    config.js     how the system works, as plain values with their defaults: models, budgets,     │
// │                  quality checks, this machine. Edit a value, save, and the next run uses it.     │
// │                  Apart from the values marked (from .env), nothing here is read from the         │
// │                  environment.                                                                    │
// │                                                                                                  │
// │  `npm run doctor` checks every value here (types and ranges) and this machine's setup.           │
// │  Every Claude step runs through the local Claude Code CLI, on your Claude plan by default (or an │
// │  Anthropic API key, set on the studio's Machine page).                                           │
// └──────────────────────────────────────────────────────────────────────────────────────────────────┘

// .env: the factory's own (factory/.env); when it has none, the one in the folder above only when it is the host
// pipeline's (it sets FACTORY_ENABLED or FACTORY_HOST_DIR: never an unrelated ~/.env), lib/util/envFile.js.
// Values already in the environment win (a CI secret, a host that loaded its own .env first).
require("dotenv").config({ path: require("./lib/util/envFile").envFile(__dirname), quiet: true });
const env = (name) => String(process.env[name] ?? "").trim();

const config = {
  // ═══ 1. THE CHANNEL ═══════════════════════════════════════════════════════════════════════════════
  // The template of a channel: every value empty. You never edit it: the studio's onboarding (npm start) asks
  // about the channel and writes the answers to channel.json beside this file, which is laid over this section and the
  // sources in 4b, field by field (lib/channelFile.js), and its Channel page edits them after. Until channel.json
  // exists, the studio opens on the onboarding and every other command stops with a line that sends you there.
  // Every prompt reads the channel (lib/channel.js, lib/subject.js); no other file names a channel, a subject, an
  // audience or a site. The comments below say what each value takes (the doctor checks them).
  channel: {
    // What the channel is about, as the prompts name it ("a channel on <its platforms> about <topic>"); `subject` says in
    // detail what a reel may be about.
    topic: "",
    // The channel's name (the studio wears it).
    name: "",
    // The brand kit (lib/brandKit.js): the brand's own look, read from its site by the studio's Brand kit card (setup and the
    // Channel page), a new make and each reel's intake, and edited there. `palette`: [{ hex "#RRGGBB", role }], the role
    // "accent" the colour the reels wear (ground, ground-alt, ink, accent-alt, surface and muted are read too; any other
    // role is your word for a colour); `faces`: { display, text, mono } each { family, file, weight, licence }; `logo`:
    // { full, mark, onDark, onLight }; `shots`: the site's hero pictures; `files`: other brand files you sent. Every file
    // is in brand/ beside channel.json (a path "brand/..."). Empty: the film's own palette and type.
    brand: { source: "", palette: [], faces: {}, logo: {}, shots: [], files: [] },
    // The language of every spoken and on-screen word: a BCP 47 tag ("en", "fr", "pt-BR"), English unless you change it
    // here by hand (channel.json). The writers write in it, research pages that declare another language are left out (the
    // brand's own pages never are), Wikipedia is read in it, the page capture asks for it and the voice speaks it
    // (ElevenLabs' multilingual voices; the local Kokoro voice is English only, so with no narration key a reel in another
    // language is made unnarrated).
    language: "en",
    // What the law makes a reel carry or never say (regulated brands: finance, health, alcohol, legal, real estate).
    // `lines`: [{ text, when }]: `text` sits word for word in the caption and in the last line's key words; `when` is ""
    // (every reel) or words, comma separated, that make it due when the script says one of them. `forbid`: words and
    // phrases no line, key word or caption holds. The script's gates refuse a breach.
    compliance: { lines: [], forbid: [] },
    // What a reel is (lib/forms.js): "explainer" (one cause and effect shown working, landing on the reveal),
    // "product" (the product below is the hero: one thing it does for the viewer, shown working in its own world, its
    // interface where it has one, ending on its logo and address), "showreel" (no narration: one idea that keeps
    // transforming, cut to the music, ending on the brand's mark), "launch-story" (a short story whose cast carries the
    // product's newest release), "launch" (the product's own film, cut to its music, in a 16:9 master and a 9:16 cut),
    // "brandfilm" (the brand's worldview through one metaphor), "testimonial" (a customer's own story in their words),
    // "teaser" (a withheld reveal ending on a date) or "story" (one of your own true stories below, told in your own
    // words: the only form whose voice says "I"). A reel you ask for in New reel takes the form its brief picks; this is
    // the form Autopilot makes. An audience may name its own `form`. Empty until the owner picks one in the onboarding:
    // no form is assumed. Each form carries its own length, frames, voice, sound and offer (lib/forms.js).
    form: "",
    // Your own true stories, for a "story" reel: a folder (a path from this folder; "" = none) of .md or .txt files, one
    // story each, written by you in your own words (a first line that is a "# heading" is its title). Each sentence is a
    // fact the reel may shorten and never add to; a story made once is never made again.
    stories: "stories",
    // The product a "product" or "launch-story" reel is about ("" and [] while no form needs it): its name and its
    // https address (both on the last frame), its logo (a file path from this folder; shown as it is, never redrawn),
    // the https pages whose words are its facts, and the https feeds whose newest items are its releases. Its real
    // interface, the film's material: `app`, the address of the running app (http or https, a local one too, such as
    // "http://localhost:3000"; one sign-in with node run.js --app-login, or a demo account), captured and recorded in
    // use, sharp, by the factory's own Chrome profile (lib/appCapture.js); and `captures`, a folder (a path from this
    // folder) of your own screen recordings and screenshots of it. "" = none. `kind`: what it is, "software", "object", "place", "service" or
    // "person" ("" = unsaid), and `inUse`: what it looks like in use, in a line ("a barista pulling a shot"): the films
    // show the brand's real thing working, its interface where it has one (lib/forms.js). `demo`: true when the account
    // signed in at `app` is a test account (a demo workspace with example data, never your real one): the captures then
    // act on it as a person would (an onboarding, a create, a send), never paying, deleting the account, signing out or
    // changing its password; false = they only look. `hide`: words never shown in a capture (a name, a company), blurred
    // in every frame like every email address is.
    product: { name: "", url: "", logo: "", pages: [], feeds: [], app: "", demo: false, hide: [], captures: "", kind: "", inUse: "" },
    // Who the reels are for, 1-4 audiences, their shares adding up to 1; the first is the main one. Each: { key (a-z, 0-9 and "-"), share, who (as every prompt names them), insider (true: insider material
    // can become its reel), subreddits and feeds (extra sources read on its runs), and optionally form, profile ({ life, problem, tried,
    // objections, desires }, one line each) and awarenessStage ("unaware", "problem-aware", "solution-aware",
    // "product-aware" or "most-aware") }.
    audiences: [],
    // The reel's frame: "9:16" (Instagram's reel, 1080x1920), "3:4" (1440x1920), "4:5" (1536x1920) or "16:9"
    // (1920x1080). The film, its captions, the prompts and the safe areas follow it (lib/frame.js).
    frame: "9:16",
    // The platforms the reels are made for: any of "instagram", "tiktok", "youtube" (Shorts), "x" and "linkedin". On
    // 9:16 a reel keeps clear of every one's buttons and caption (the strictest safe area of them all), the factory
    // posts to Instagram only; the others you post yourself.
    platforms: ["instagram"],
    // What a reel may be about, in detail (docs/CONFIGURATION.md, "Make it about your subject"). Every prompt and check
    // that needs the subject reads it here; the code names none.
    subject: {
      scope: "", //        what a reel may be about
      nearMisses: "", //   tempting but off subject
      // so common in this subject that sharing one makes no two titles alike: each a word or a phrase matched whole
      // ("app" never matches "apple"), a final "*" standing for any further letters ("clock*")
      commonWords: [],
      viewerWorld: [], //  phrases of the viewer's own world ("your bill"), at least one: the payoff lands on them
      stakes: "", //       what makes a reel matter to the viewer
      classes: {}, //      the kinds of reel, { "key": "what a reel of the kind is about" }, at least one
    },
    // The brand brief, the same for every audience: tone, words, look, the topics the channel never covers and its
    // call to action, in markdown. "" = none; at most 4,000 characters.
    brief: "",
    // The writer's persona: the point of view every writer of the reels writes from. Never a character on screen; the
    // judges never read it. All optional: purpose,
    // worldview, pain, weakness, enemy and hooks (its hook style: how its openings work; at most 200 characters each,
    // worldview and hooks 240; the enemy a practice, a myth or a design, never a person or a company), and stances, at
    // most 5 lines of at most 140.
    persona: {},
    // The brand's story platform, drafted by the onboarding from the brand's own pages and accepted or edited by the
    // owner: customer (who), want, problem (outside) and feeling (under it); proposition (what the brand stands for, one
    // sentence); proofs (up to 5 lines in the brand's own words); origin (why it exists); before and after (the
    // transformation it promises); use and avoid (words to use and to leave out). All optional, never shown or quoted on
    // screen: the writers read it beside the persona and the story judge holds a story to its proposition and its voice.
    story: {},
    // The channel's series format (STD-14, lib/seriesFormat.js): its signature (faces, captions, emphasis, accent,
    // neutrals, grade, opener, sound set, joins) and fixed parts (brand/format/), proposed from the brand kit at onboarding,
    // then the owner's to edit or reset on the Channel page. Every new job stages its parts and reads it (references/format.md);
    // the novelty rules never count it as a repeat.
    format: {},
    // The channel's house rules (STD-18): the owner's word, binding every reel (lib/channel.js houseBlock, lib/house.js
    // checks them, every judge asks of them). Every field optional: characters [{ name, images: ["brand/house/..."] or
    // description, appears: "every" | "hook" | "close" | "director" }] (an uploaded one is cut out once into
    // brand/house/<name>/, a described one is drawn once by the first reel and kept there; both are placed, never
    // redrawn), kits { must: [kit ids or mediums every reel uses], only: [the only ones allowed] }, forms (the kinds of
    // reel allowed), theme (the world every story lives in) and rules (other must-dos and must-nots), in words.
    house: {},
    // What the channel's reels are for: "trust" (followers: a mechanism or a proof), "reach" (strangers: a broad topic) or
    // "both". The commission tags every topic broad or narrow, keeps one of each in its slate, and weighs the stage of the
    // reel (reach, trust, convert) against this and the stages of the last reels.
    goal: "both",
    site: {
      line: "", //  a plain line the caption can end with, naming the channel's site; "" = never
      every: 4, //  at most one posted reel in this many carries the line (0 = never; 1 = every reel) (0-50)
    },
    // A comment offer: a reel ends on `keyword`, and a viewer who comments it is sent `sends`, `how` (a link goes only
    // in that message, never in the caption or a comment). The factory sends nothing itself, so name one only when
    // someone sends it; with none (keyword ""), a reel promises nothing and its caption ends on a question.
    offer: {
      keyword: "", //  one word a viewer comments, 2-24 letters or digits, a letter among them ("GUIDE"); "" = no offer
      sends: "", //    what they are sent, needed with a keyword ("the one-page checklist")
      how: "", //      how, optional ("by DM within a day")
    },
    // The brand's caption look, when it keeps one: any field of a film's caption plan (engine/ENGINE.md section 8, for
    // example { face: "SchibstedGrotesk", weight: 700, case: "lower" }), held on every reel over the film's own plan, and a
    // caption look the brand locks is no repeat across reels. {} = none: each reel sets its captions for its own film.
    captions: {},
    // The brand's own accounts, one handle per platform, without the @ ("" = none there). Reels post to the instagram
    // one: before every post, and before its numbers are read, Claude in Chrome checks that your normal Chrome is logged
    // in as that account. The onboarding's research reads them all for the brand's own profile.
    accounts: { instagram: "", tiktok: "", youtube: "", x: "", linkedin: "" },
    // (what the research finds of the market, its competitors, their outlier reels, the formats and the market map, is
    // state, not a setting: state/market.json, lib/research.js)
  },

  // ═══ 2. API KEYS ══════════════════════════════════════════════════════════════════ (from .env) ═══
  keys: {
    openrouter: env("OPENROUTER_API_KEY"), //  narration (ElevenLabs models through OpenRouter) and its word timings
    elevenlabs: env("ELEVENLABS_API_KEY"), //  narration straight from ElevenLabs (tried before OpenRouter when set)
    store: env("FACTORY_STORE_KEY"), //       your free install token (npm run setup gets it from coslynx.com), sent with every library download and run report
    owner: env("FACTORY_OWNER_KEY"), //       the maintainer's upload key (node run.js --store-upload); leave it unset
    figma: env("FIGMA_TOKEN"), //            optional: your own Figma token, to read a Figma file's styles and logos for the brand kit (sent to api.figma.com only)
    anthropic: env("ANTHROPIC_API_KEY"), //   optional: an Anthropic Console API key, given only to the factory's claude -p calls when
    //                                       the studio's Machine page (or npm run setup) says to run on it, or past a plan limit
  },

  // ═══ 3. INSTAGRAM ═════════════════════════════════════════════════════════════════════════════════
  instagram: {
    graphToken: env("FACTORY_IG_GRAPH_TOKEN"), //               (.env) API token for the stats (optional)
    graphUser: env("FACTORY_IG_USER_ID") || "me", //            (.env) the account id with Facebook Login; "me" otherwise
    dailyCap: 2, //               most pieces published in any 24 hours (1-50)
    minGapMinutes: 180, //        least time between two published pieces, minutes (1-10080)
    postHours: "", //             local hours a post may go out, "17-23" (end excluded; "22-2" wraps midnight); "" = any time
    stats: "auto", //             how the posted pieces' numbers are read: "auto" (API with a token, else Claude in
    //                            Chrome on your own Chrome while the studio's posting switch is on), "api", "web" or "off"
    statsEveryHours: 20, //       a posted piece's numbers are read again at most this often, hours (1-8760)
    statsDays: 14, //             ...for this many days after it went out (1-3650)
    graphHost: "graph.instagram.com", // "graph.instagram.com" (Instagram Login) or "graph.facebook.com" (Facebook Login)
    graphVersion: "v25.0", //     the Graph API version in the request path ("" = the unversioned path)
  },

  // ═══ 4. WHAT EACH RUN MAKES ═══════════════════════════════════════════════════════════════════════
  production: {
    maxAttempts: 2, //            a story that failed this many times is not tried again automatically (1-10)
  },

  // ═══ 4b. TOPICS ═══════════════════════════════════════════════════════════════════════════════════
  // The channel's sources: channel.json gives them (the studio's onboarding and its Channel page), and the values here
  // are their empty defaults. The research reads them as the places the audience talks (lib/research.js asked).
  topics: {
    subreddits: [], //            subreddit names without r/ (an audience may add its own)
    feeds: [], //                 https RSS or Atom news feeds (an audience may add its own)
  },

  // ═══ 5. MODELS AND EFFORT ═════════════════════════════════════════════════════════════════════════
  // Every step runs `claude -p` on the machine, signed in with your Claude plan (or on keys.anthropic: the Machine page).
  // effort: "low" | "medium" | "high" | "xhigh" | "max". model: a Claude model id; "" = `model` below.
  // xhigh for the judgement and the writing, high for the plain jobs. No stage runs at max: it spends most of a call
  // thinking.
  models: {
    model: "claude-opus-5-5", //  the model of every stage that names none
    effort: "xhigh", //           the effort of a call that names no stage
    plan: "", //                  your Claude plan: "" = read from Claude Code's sign-in; "pro" runs every stage one step lower
    //                            (xhigh -> high, high -> medium) so a reel fits Pro's limits; "max" or "ultra" run as written
    maxOutputTokens: 128000, //   floor of Claude Code's per-response output cap (thinking counts against it) (16000-256000)
    director: { model: "", effort: "xhigh" }, //    the director session (node run.js --make, New reel): the story, the script and every call on the beats
    directorAgent: "", //         the agent the director session runs on when no chat is open: "" = Claude Code (claude -p on the
    //                            prep and build skills, on director's model and effort), the only agent supported today: another
    //                            agent's command runs with none of the factory's fence, so leave it "" (docs/CONFIGURATION.md)
    tasks: { model: "", effort: "high" }, //       a skill session the studio or run.js --task starts (research, onboard, post, gold-study): the agent
    //                            does the work on the skill, the factory checks and records its answer
    filmView: { model: "sonnet", effort: "low" }, //  watches a library film's public page in your browser (Claude in Chrome) for the frames its agents study: it only follows steps
  },

  // ═══ 6. TIME BUDGETS ══════════════════════════════════════════════ (minutes; each 1-360 unless noted) ═══
  // Caps: a call still running at its cap is stopped. Each cap is set so a call that is working is never cut off:
  // raise one before a stage is seen to be stopped mid-work, never to force a stage to hurry.
  budgets: {
    directorMinutes: 360, //     the director session's whole time: the story, the beats, both gates and their fixes, the mix (a
    //                            plan limit's wait is not counted)
    windowStop: 0.95, //          the 5-hour plan window's use (0.5-1, account-wide: the gauge cannot tell this reel's own
    //                            from the owner's other sessions) at which the director is paused until the window resets
    taskMinutes: 60, //           one skill session's whole time (research, onboard, post, gold-study; a plan limit's wait is not counted)
    voiceMinutes: 10, //          the whole narration stage, every take and provider
    renderMinutes: 30, //         one render or mix verb's whole time, the factory's own renders too (the agent's Bash
    //                            time-out sits a few minutes above it, so a verb inside it always answers)
    tools: { //                   the toolbox's paid verbs (node run.js <verb>, TOOLS.md), per make's workspace: past
      //                          this a call is refused
      voice: 12000, //            narration characters spoken (every take counts: config.voice.takes of the script, the audition's)
      transcribe: 60, //          clips transcribed (ElevenLabs Scribe is a cent or so a clip with an OpenRouter key; local Whisper is free)
    },
  },

  // ═══ 7. SOURCES ═══════════════════════════════════════════════════════════════════════════════════
  sources: {
    maxGrabs: 150, //             files a workspace's grab may take, a capture's own pieces not counted (10-1000)
    assetPages: 4, //             the article's linked pages screenshotted as real material, a product reel's own pages
    //                            after them (0-20; 0 = none)
    web: { //                     real material from the web beyond the linked pages (no key; lib/webMaterial.js; a video
      //                          the story links is taken too while the studio's Web material from any site is on)
      github: true, //            a GitHub repo the story names: its page (name, stars, README top) and its README's
      //                          pictures (with Web material from any site off: only an open-licensed repo's own)
      xPosts: true, //            an X post the story links besides its own: as X shows it (its page, else its public
      //                          embed behind a login wall, else, with Web material from any site on, its first photo)
    },
  },

  // ═══ 8. VOICE ═════════════════════════════════════════════════════════════════════════════════════
  // Narration is required for every narrated form (all but the showreel): ElevenLabs takes of the whole script, read
  // as the writer directed it (a line's [tag], CAPS and ellipses reach ElevenLabs; code adds none; each line's perform
  // is what the takes are measured against), comped a sentence at a time, direct with an ElevenLabs key, else through
  // OpenRouter, its opening chosen from a few auditioned takes.
  voice: {
    orModels: ["elevenlabs/eleven-v4", "elevenlabs/eleven-v3"], // OpenRouter's ElevenLabs models, tried in order
    cast: ["jessica", "liam", "chris"], // the narrators auditioned when the treatment casts none: ElevenLabs premade
    //                            names (lib/voice.js VOICES), or, with an ElevenLabs key, your own voice ids
    hookTakes: 6, //              takes of the hook auditioned across the narrators cast, the best opening the reel
    //                            (0-12; under 2 = no audition: the first narrator cast). Each costs about a line's
    //                            narration (under half a cent through OpenRouter). lib/voiceRead.js measures each take
    //                            against its lines' direction and the gold narrators: no hearing model judges them
    takes: 3, //                  takes of the whole script (1-5), comped a sentence at a time from the take nearest each
    //                            line's direction (a VO session's best-of; direct ElevenLabs alternates stability
    //                            Creative and Natural across them)
    // The pace a film's read lands in, words a second over the read (its words over first word to last, pauses
    // closed as node run.js timeline closes them), one band a kind of film: faceless narration (the owner's best reel
    // read 3.29) and on camera (a person speaking in the footage: gold's talking heads read 3.4-4.3). The hook's
    // audition ranks against it, and timeline speeds or slows the read into it.
    pace: { faceless: [3.2, 3.6], camera: [3.4, 4.3] },
    alignModel: "elevenlabs/scribe-v2", // hears the take back for word timings (captions and cuts land on the word)
    model: "eleven_v4", //        the direct ElevenLabs model
    fallbackModels: ["eleven_v3", "eleven_multilingual_v2"], // tried in order when a direct model is refused
    // With no narration key, the voice is made on this machine: Kokoro-82M (Apache-2.0) on the CPU, its weights
    // (about 90 MB) downloaded from Hugging Face on first need and tested once. When it cannot run here, reels are
    // made unnarrated (music, effects and on-screen type). The doctor says which voice this machine uses.
    local: {
      model: "onnx-community/Kokoro-82M-v1.0-ONNX-timestamped", // "" = no local voice: no key means unnarrated reels
      // Each narrator in Kokoro's voice of their gender, accent and kind: a voice name, or a blend of two
      // ({ a, b, mix }: mix is b's share; a sets the accent). Grade A/B voices only (kokoro-js's table). Kokoro has no
      // Australian voice: charlie reads British, a touch of an American's warmth blended in. The narrow voices
      // (pitch p10-p90 measured here: am_michael 7.4, af_heart 8, af_bella 6.3, bf_emma 5.1, bf_isabella 5.6 st, against
      // 10.5-13 for am_fenrir, am_puck, bm_fable, af_kore and af_sarah) lead with a wide one or blend half toward one.
      // The brand's own (channel.json brand.voice.local, the same form) wins over this table.
      voices: {
        adam: "am_fenrir",
        alice: { a: "bf_emma", b: "af_kore", mix: 0.5 },
        bella: { a: "af_kore", b: "af_bella", mix: 0.3 },
        bill: { a: "am_fenrir", b: "am_michael", mix: 0.3 },
        brian: { a: "am_fenrir", b: "am_puck", mix: 0.25 },
        charlie: { a: "bm_fable", b: "am_fenrir", mix: 0.3 },
        chris: { a: "am_puck", b: "am_fenrir", mix: 0.5 },
        daniel: { a: "bm_george", b: "bm_fable", mix: 0.4, pace: 1.12 }, // (reads 3.2 words/s, at the faceless pace band's floor: voice.pace)
        dave: { a: "bm_fable", b: "am_puck", mix: 0.35 },
        eric: { a: "am_fenrir", b: "am_puck", mix: 0.2 },
        george: "bm_fable",
        jessica: { a: "af_kore", b: "af_heart", mix: 0.4 },
        jeremy: { a: "am_puck", b: "am_michael", mix: 0.3 },
        laura: { a: "af_kore", b: "af_nova", mix: 0.3 },
        liam: { a: "am_puck", b: "am_fenrir", mix: 0.35 },
        lily: { a: "bf_isabella", b: "af_kore", mix: 0.5 },
        matilda: { a: "af_sarah", b: "af_heart", mix: 0.3 },
        river: { a: "af_kore", b: "af_alloy", mix: 0.4 },
        roger: { a: "am_fenrir", b: "am_michael", mix: 0.15 },
        sarah: { a: "af_sarah", b: "af_kore", mix: 0.3 },
        will: { a: "am_puck", b: "am_fenrir", mix: 0.45 },
      },
      // The owner's footage and examples are heard (a talking head cut on its words) by Scribe with an OpenRouter key,
      // else by Whisper small on this machine (the local Whisper model, MIT; about 240 MB, downloaded on first need), free
      hear: "onnx-community/whisper-small_timestamped", // "" = no local transcriber: no key means no footage is heard
    },
  },

  // ═══ 9. FILM ENGINE AND RENDER ════════════════════════════════════════════════════════════════════
  film: {
    noveltyWindow: 15, //         recent pieces whose looks and topics a new film must not repeat (1-200)
    sameLooks: 0.6, //            a film this share of whose seconds is in the newest reel's looks is told so, with that reel's numbers (0 = off; 0-1)
    nearLook: 24, //              a film whose ground, paper (src/look.ts ink, bone; this RGB distance or nearer) and faces are mostly the engine's seed, or a recent reel's, is told so (0 = off; 0-100)
  },

  // ═══ 10. MUSIC ════════════════════════════════════════════════════════════════════════════════════
  // (The library itself, library/ with its films and craft notes, is in the repository; its films are tracked
  // with Git LFS.)
  music: {
    recentTracks: 8, //           tracks of the last this many pieces are not used again (0-100)
    loudnessLufs: -14, //         the final mix's integrated loudness, LUFS (-30 to -5; -14 is Instagram's own target)
    hushSeconds: 0.9, //          the music and the effects drop out this long before the payoff's hit, the voice
    //                            untouched, so the payoff lands out of a breath (0 = never; 0-1; gold's holes run 0.85-1.1 s)
    bedUnderVoiceDb: 13, //       under a voice the music holds this far under it, steady through the pauses, full band
    //                            (4-30): the gold reels' beds sit 8-16 dB under their voices and rise under 2.5 dB
    //                            in the gaps; a bed buried 25 dB and swelling in every pause reads as an auto-ducked edit
    voiceOverBedDb: 10, //        in each spoken window the voice clears the music and the effects by at least this
    //                            much in the speech band (300 Hz-4 kHz), else the bed ducks harder there (0-30). 10 dB:
    //                            the mixer's rule of thumb for a music bed under dialogue, short of the +15 dB
    //                            speech-to-noise ratio ASHA and ANSI/ASA S12.60 ask of a classroom (a phone speaker in a
    //                            noisy room is nearer a classroom than a studio)
    // (a trending track is cut to by its beat map and mixed into the reel; with the studio's Trending track switch off it
    // plays as a CC0 bed and is added from Instagram's own music library when the reel posts; a business account gets
    // none: library/music/README.md)
  },

  // ═══ 11. THIS MACHINE ═════════════════════════════════════════════════════════════════════════════
  // Paths: "~" is your home folder; a relative path is taken from this folder.
  machine: {
    claudeBin: "claude", //       the Claude Code CLI (a name on PATH or a full path)
    toolDirs: [], //              folders searched before PATH for ffmpeg, ffprobe, bun (and every other program the
    //                            factory and its agent start), e.g. ["C:/ffmpeg/bin", "~/.bun/bin"]; [] = PATH alone.
    //                            ffmpeg and ffprobe must be a full build (libx264, libsoxr for the narration)
    chromeBin: "", //             the Chrome program for posting and page captures; "" = Google Chrome where it installs,
    //                            else google-chrome on PATH
    renderWorkers: "", //         film-engine render workers: "auto", a number, or "" (the engine's own choice)
    renderAngle: "", //           film-engine GPU backend (ANGLE): "vulkan", "d3d11", "metal", "gl"...; "" = per OS
    stateDir: "state", //         the ledger, locks, voice cache, jobs and logs
    backend: "https://coslynx.com", // the site the vault, the install token and the run reports talk to
    libraryStore: "https://github.com/CosLynxAI/content-factory/releases/download/library", // the library's files that are ours or free
    //                            (library/store.json): GitHub Release assets named by sha256, downloaded from <it>/<sha256>
    //                            with no key, the first time a run needs each;
    //                            everything third-party is rebuilt here from its public source (library/recipes.json)
    cacheGB: 3, //                the cache of what is downloaded on first use (the library store's files and the asset
    //                            vault's): past it the least recently used vault files go (1-1000)
    minFreeGB: 25, //             the least free space, GB, on stateDir's disk for a run to make a reel (a render spools
    //                            up to 20 GB of frames); with less, the run only posts. 0 = not checked (0-1000)
  },

  // ═══ 12. QUALITY CHECKS ═══════════════════════════════════════════════════════════════════════════
  quality: {
    rounds: {
      publish: 2, //              more tries at posting a reel whose upload failed (0-2)
    },
  },


  // ═══ 13. ADVANCED ═════════════════════════════════════════════════════════════════════════════════
  advanced: {
    openrouterBaseUrl: "https://openrouter.ai/api/v1", // the OpenRouter API (or a compatible proxy)
    keepDays: { //               disk hygiene, days (each 1-3650)
      unpostedMedia: 21, //       media of jobs that never became a post
      workspaces: 21, //          agent workspaces and their logs
      quarantine: 14, //          library files set aside by the library guard
      debugShots: 14, //          Instagram debug screenshots
      voiceCache: 30, //          cached narration takes
    },
  },

  // ═══ HOST PIPELINE ═══════════════════════════════════════════════════════════════ (from .env) ═══
  // Only when the factory runs inside a host pipeline (which itself reads FACTORY_ENABLED).
  host: {
    dir: env("FACTORY_HOST_DIR"), //           the host repo; "" = the folder above this one
  },
};

// channel.json beside this file, when there is one, laid over section 1 and the topic sources (lib/channelFile.js):
// the channel the studio's Channel page edits, which an update never touches.
require("./lib/channelFile").apply(config);

module.exports = config;
