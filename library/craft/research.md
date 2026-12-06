# Market research rules

The rules for the factory's research stage, run through Claude in Chrome on the owner's own Chrome (the default profile, signed in as the owner). Most of it runs (lib/research.js, `node run.js research`); the lines below say what each part does and what does not run. There are two parts:

- the **base research**, once at setup and refreshed now and then: the channel's niche, competitors, formats and hooks;
- the **reel research**, once per reel: demand for its topic, its angle, and the real material that proves each claim.

The channel, its subject and its audiences come from `config.js` and `channel.json`, never from this file. The rules come from the owner's gold and info reels (studied frame by frame in 2026-10) and from Kallaway's page and talks.

## What runs, and what does not

- **Runs:** the base research at setup and the weekly outlier read. An outlier carries its views, the account's typical views (the median of the baseline reels it lists, kept with it), the ratio, its hook archetype, its engagement (under 2% is dropped, hidden likes are marked unknown), its first frame, its on-screen and caption hooks, its trigger, its topic, how many of the comments read repeat a phrase with the phrases verbatim, and the angle that would have served them better.
- **Runs:** the rivals' ads, read in the public ad libraries (Meta's, Google's, TikTok's top ads, LinkedIn's): each with its advertiser, page, start day, hook, format and why it holds, the longest-running first.
- **Runs:** the commission writes each topic's funnel stage (reach, trust or convert), its reach (broad or narrow), its demand (0-10 with the evidence), its story line and its contrast line ("Common belief / Reality / Proof"), and records stage and reach in the ledger. The channel's goal (`channel.goal`) and the mix of its last reels are read by the reframe, the panel and the final, and the slate keeps one broad and one narrow topic.
- **Runs:** the 7 angles by formats grid: the value brief (`angles`, seven lines, an angle strong reels already take marked overplayed) is shown to the story writers in the brief block, which picks the sharpest or finds one the grid lacks.
- **Does not run:** a screenshot of each outlier's counts (the session reads the counts off the screen and the evidence keeps them as read).

## What never happens

- No terms-of-service breaks. Only browse as a person would: open pages, scroll, read and look. Never use an API key, a scraper, a bulk download, a bot account, or more requests than a person would make.
- Never bypass a login, a paywall, a captcha or a rate limit. A page that asks for any of them is skipped and noted.
- Never type or send the owner's e-mail address, name, handle or contact into any form, search, message, header, URL or payload. Never post, like, follow, comment or DM.
- Media found on the web is for analysis only: a reel, a clip, a screenshot, a cover. Only material whose licence allows reuse (public domain, CC0, CC BY with its credit, the subject's own press kit, a page or UI captured as the claim's proof) ever goes into a film, and its source and licence are written beside it.
- Never copy a reel. Take its structure (its format, beat order, hook shape, pace) and improve at least one; never its words, title, look or voice, and its topic and its angle are the channel's own. A reel its viewers would call the same one is another idea.

## The base research (setup)

- Collect **40-100 competitors** in two sets: accounts in the channel's niche and next to it, with 10K-1M followers (leave out the giants: their hits ride on their name), and the products sold for what the channel's product does, found by searching its category as buyers say it on the social platforms and the web.
- For each competitor record: the handle, followers, posts in the last 3 months, the median views of its last 10 or more reels of one format with the pinned ones left out (the grid's top row is hand-picked and skews it; under 10, skip the account, unless it is rising: its first reel on the subject under 60 days old, measured on 5), and its formats (one line each).
- Only count posts from the last 2-6 months (7-14 days for a news niche).
- Read each rival's **ads** where it advertises: the libraries are public and need no login. An advertiser keeps paying only for an ad that works, so one still running after many weeks has a hook and a format worth reading; one launched this week proves nothing. Keep the longest-running first, each with the hook as the library shows it.
- An **outlier** is a reel at **2x or more** of that median (`MIN_RATIO` in `lib/research.js`). Rank by this ratio, never by raw views; a follower count is no baseline.
- Skip a post whose reach was paid for: a paid-partnership label, a boost or a giveaway. A comment keyword ("comment LINK and I'll DM you") is a funnel, not bought reach: keep the post and mark it gated (it also inflates its comments). A low engagement is kept as read; where the likes are hidden, mark it unknown; never leave it out.
- Keep **topic, angle and format apart** for every outlier, so a topic can be reused under another angle and a format under another topic.
  - Topic: 3-5 words, never a category ("text hooks beat spoken hooks", never "hooks").
  - Angle: the lens on the topic (the mechanism, a second-order effect, a contrarian take, a "category of one").
  - Format: the picture's form (talking head over collage, a split board, a screen-capture walk-through, a 3D diorama).
- Cluster the outliers into 8-15 topic clusters, and rank the clusters by their mean outlier ratio.
- Formats, edit styles and hook shapes may come from outside the niche; topics come from inside it. A format counts once 3 reels of different accounts beat their medians with it; one is a topic.
- Save a screenshot of each outlier's view count and of its creator's follower count, as evidence.

## The hooks database

Each outlier gives one row:

- the on-screen text in its first frame;
- frame 0, in one line (what is seen and what moves by 3 s);
- the hook archetype: fortuneteller, experimenter, teacher, magician, investigator or contrarian;
- the format and the topic;
- the outlier ratio;
- the comments: "N of the M read" and the phrases that repeat, verbatim (the audience's exact words are what hooks and captions need), each with its likes (a like is a vote), never one loud comment, the keyword or spam;
- the URL.

Rules for the database:

- A writer may reuse a hook's charge and grammar with new words; never its exact words, and never a shape whose grammar breaks with the new subject.
- Mark the power phrases that recur across several outliers ("turns out", "you've been told", "this only became possible").

## The funnel

- Tag every outlier and every planned reel with its funnel stage:
  - **reach**: a broad topic, for strangers;
  - **trust**: a mechanism or a proof, for followers;
  - **convert**: a use or an offer, for the ready.
- Plan the channel's mix across the three stages. A run of reach-only reels builds no trust.

## The reel research (per reel)

- **Demand first:** a topic needs demand evidence before it is commissioned: an outlier on it, a search trend, or a question people keep asking in comments. A topic with none needs its reason written down. The edit cannot rescue a topic nobody wants.
- Score demand 0-10, with the evidence listed: the competitor posts on it, their outlier ratios, and the repeated comment questions.
- **The Story Lens:**
  - Collect 3-6 existing reels on the topic and name the angle each one takes. These are the obvious angles.
  - Mark the angles that strong reels already cover as overplayed.
  - Pick the angle that answers both questions: "what about this is genuinely interesting?" and "what seems obvious that most people are missing?"
  - Drop the topic if only overplayed angles remain.
- **7 angles x formats:** write 7 angles for the topic and, for each, the 1-2 formats it fits. The concept round picks from this grid.
- **The contrast:** write "Common belief: X. Reality: Y. Proof: Z." before anything else. Take the widest gap that is still believable.
- **Applies to:** say in one line who the reel changes something for, and who it does not. Flag a topic that fits only a narrow group as narrow before it is commissioned.
- **One real artefact per claim**, each of a different kind where possible, each with its URL and the date it was captured:
  - the page that states the claim (the claim's sentence will be highlighted on it);
  - the product's real UI, captured;
  - a filmed moment;
  - a document;
  - a named photo.
- **Said = checked:** check every number the reel will say against the page it comes from (`facts`). A number that does not match its page is cut or corrected, never rounded up.
- A page or UI goes to the reel's material only when the page itself is the news (with its part map); proof stays in the facts, never on screen.
- Record the packaging of the reels studied apart from their topic: the cover text, the title, frame 0 and the angle. Packaging ranks second only to the topic.

## What research hands on

To the commission:

- the topic, its demand score and evidence, its angle, the contrast, the applies-to line and its funnel stage.

To the concept round:

- the 7 x formats grid;
- the obvious angles to avoid;
- 3-5 hooks from the database that fit the topic.

To the treatment and the film:

- the artefact for each claim, with its source, licence, and the exact sentence to highlight;
- the number checks.
