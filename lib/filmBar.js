/**
 * THE BAR: one list of the failure classes the owner named in his verdicts, defined once. The makers read it (the
 * film brief's THE BAR, craft/BAR.md in the workspace), the judges read its classes less the code measures, the notes
 * notes' `kind`, the named gates and the run's scorecard (lib/scorecard.js) use its ids. Each class names its
 * question, the evidence a judge reads for it, the code measure that feeds it, and the film judge's axis it counts on (lib/filmJudge.js AXES: material, frame-fill and brand-world are axes of their own). A class is added when the owner names a new failure, never removed silently.
 *
 * THE TARGET: the one film a reel is held to, frozen in <job>/target/target.json when the direction is approved
 * (the owner's pick at the concepts, or the judges' in Autopilot). Every later judge's "closest" defaults to it.
 */
const fs = require("fs");
const path = require("path");
const events = require("./events");
// The one wording of a film's world: the bar's brand-world class, which the judge scores as its axis of the same name.
const WORLD = "Each scene in the medium, technique and look its job needs, handing on to the next (its last shape, motion or colour the next one's first), with a thread the story chooses carried from the first frame to the last (an object, a type system, an accent; the brand's palette, faces and mark where it has a kit). A change of medium, style or grade is never a fault; a scene that hands nothing on and carries nothing is, and so is one screen or composition repeated scene after scene: sameness is no world.";
const FILM_BAR = [
  { id: "form-grammar", title: "Form grammar", axis: "story", question: "Does it serve its form (frame, length, grammar) as THE TARGET does, or better?", evidence: "the film's sheet beside the target's", measure: "the form's own checks and its bar (lib/forms.js judge, read by every judge)" },
  { id: "story", title: "Story", axis: "story", question: "Does the story hold a stranger: stakes felt, a turn, a last beat paying off the first?", evidence: "the muted read's retell, then the spine", measure: "the story gates (one climax, the last beat resolves)" },
  { id: "hook", title: "Hook", axis: "hook", question: "Would a stranger stop on frame 0 and stay through the first 3 s?", evidence: "frame 0 and the hook strip beside the target's", measure: "the hook's points (lib/forms.js HOOK); on the subject's layers only, its speed over frames 0-3 and its first change beside THE TARGET's opening (filmCheck.hookNotes)" },
  { id: "brand-world", title: "Brand world", axis: "brand-world", question: `${WORLD} Is every frame in that world?`, evidence: "the brand sheet", measure: "THE BRAND MEASURES (the brand sheet's colours, type and logo, read from the frames)" },
  { id: "frame-fill", title: "Frame fill", axis: "frame-fill", question: "Is the whole frame designed, or do panels sit on a ground with dead areas?", evidence: "the sheet and frame 0 with THE GRID", measure: "dead-area share (filmCheck)" },
  { id: "camera", title: "Camera", axis: "motion", question: "Does the camera serve each beat as THE TARGET's does, or better: travel, depth, sourced light?", evidence: "the motion strip beside the target's", measure: "camera travel share (motionPrint)" },
  { id: "cuts", title: "Cuts", axis: "motion", question: "Does every join carry something across, motivated by its pictures, on the best card for them?", evidence: "THE CUT SHEET: each join, 2 frames before to 2 after", measure: "the cut print per join (lib/cuts.js)" },
  { id: "speed", title: "Motion: speed variety and physics", axis: "motion", question: "Does motion serve each beat as THE TARGET's does, or better: speed varied as the beat asks, things moving with weight as bodies do (wound up, carried on arcs, trailing their lead, settling with no overshoot), motion video rather than a web page's fade-ins, hover pops and UI transitions?", evidence: "the motion strip and the cue sheet", measure: "ease mix, speed changes, holds (motionPrint, the cue sheet)" },
  { id: "material", title: "Real material", axis: "material", question: "Is every scene built of real parts (the person the line names cut out, the object, footage, the product in use) on a ground in the film's world, layered in depth, never a page or screenshot alone (a page only where it is the news)?", evidence: "the sheet; the parts each line fetched", measure: "stand-ins on claim beats" },
  { id: "ui", title: "UI", axis: "material", question: "Is every interface shown the real, current one, captured, never redrawn or dated?", evidence: "the frames that show an interface", measure: "captures used where a UI is shown" },
  { id: "type", title: "Type", axis: "type", question: "Is the type cast for this reel (a scene of its own style may carry its own face) and set with craft: breaks that keep a phrase whole, kerning, a hierarchy, readable in its time and at phone size, no collisions?", evidence: "the type proof (each block and caption page at 1:1) and the type table", measure: "the type table: reading time, crowding, collisions, faces; the breaks the renderer notes" },
  { id: "template", title: "Template", axis: "ai_look", question: "Is it free of template repeats THE TARGET does not make: one composition, a header held across beats, one device beat after beat, picked unprompted? What THE TARGET itself holds (one look, a held frame, one device carried through) is its grammar, never a repeat.", evidence: "the sheet beside THE TARGET's", measure: "tells by the beats they span; the newest reel's looks against this one's, on rendering only where the brand owns the ground and hues (sameLooks)" },
  { id: "claims", title: "Claims", axis: "story", question: "Is every number, name and quote on screen held by a fact, or the product's own words?", evidence: "the frames beside THE FACTS and THE PRODUCT'S OWN WORDS", measure: "things on screen no fact or own word holds" },
  { id: "sound", title: "Sound", axis: "sound", question: "Is designed sound audible and on its picture: hits where things land, a bed that breathes?", evidence: "the sound strip, the cue sheet and this mix against its references", measure: "the sound read against its 3 closest references (lib/soundRead.js: hits a second, hits on the beat, designed sounds' level, builds on a cut, music edits, silences, voice share, I/TP/LRA)" },
  { id: "voice", title: "Voice", axis: "sound", question: "Does the voice sound natural, at the pace its words need, never read out?", evidence: "the voice read", measure: "words a minute against the band" },
  { id: "finish", title: "Finish", axis: "craft", question: "Is it finished to a studio's standard: grade, grain, edges, no artefacts?", evidence: "frames at full size", measure: "the finish read (finish.js)" },
  // (a gate only for forms whose close hands the viewer an act, form.use: never an axis of its own)
  { id: "use", title: "Use", axis: "story", question: "Does the close land: does the viewer leave seeing, able to check or to do something they could not before (an act only where the reel hands one)?", evidence: "the close", measure: "-", gateOnly: true },
];
// The kinds whose own text claims nothing (and any piece flagged `showcase`: a sample of what the product makes).
const OWN_TEXT_KINDS = ["app", "app-video", "page", "page-recording", "desktop", "card", "mobile"];
/** Whether the words inside `asset` are its own (a capture, or a showcase sample), never this reel's claim. */
const ownText = (a) => a?.showcase === true || OWN_TEXT_KINDS.includes(a?.kind);

const IDS = FILM_BAR.map((c) => c.id);
/**
 * THE BAR as text, one class a line. `use`: the form has the use gate. `measures`: each class's code measure, for the
 * makers (a judge gets the measured numbers in its own blocks, so its copy leaves them out: the judges' 30 KB).
 */
const barText = ({ use = true, measures = true } = {}) => FILM_BAR.filter((c) => use || !c.gateOnly)
  // (a title that only says the id again is left out, and a class nothing measures says nothing: the prompts' 30 KB)
  .map((c) => `- ${c.id} (${c.title.toLowerCase() === c.id ? "" : `${c.title}; `}axis ${c.axis}): ${c.question} Evidence: ${c.evidence}.${!measures || c.measure === "-" ? "" : ` Measured by: ${c.measure}.`}`).join("\n");

// ---- THE TARGET ----
const TARGET = path.join("target", "target.json");

/** THE TARGET of `job` (default: the job the run writes to now): { slug, by, why, at, cuts? (its cut grammar: lib/cuts.js studyOf) }, or null when none is frozen. */
function target(job = events.jobDir()) {
  if (!job) return null;
  try { const t = JSON.parse(fs.readFileSync(path.join(job, TARGET), "utf8")); return t?.slug ? t : null; } catch { return null; }
}

// THE BAR as the library ships it, for every session to open (library/craft/bar.md): made from FILM_BAR, never edited by hand.
const BAR_MD = path.join(require("./util/paths").LIBRARY_DIR, "craft", "bar.md");
const barDoc = ({ use = true } = {}) => `# THE BAR

The failure classes the owner named, the classes the judges read (lib/filmBar.js FILM_BAR; this file is made from it: node lib/filmBar.js). Every judge holds the film to them against THE TARGET, the film frozen when the direction was approved: as good as THE TARGET or better on each, by any means (differing from it is no fault on its own, REACH-5; the film still beats every gold film); every note in the ledger names one as its kind. The job's ask.md, the owner's own words, outranks every class: what it withholds or rules out is never a failure.

${barText({ use })}
`;

module.exports = { WORLD, FILM_BAR, IDS, target, ownText };

if (require.main === module) fs.writeFileSync(BAR_MD, barDoc());
