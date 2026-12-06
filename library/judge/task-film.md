THE FILM to judge is in the folder {{FILM}}/ (a {{FORM}}).
{{ASK}}
THE OWNER'S CLASSES, scored as the axes of the same names:
{{CLASSES}}
{{CHOSEN}}
THE TELLS (what ai_look counts):
{{TELLS}}
{{MEASURED}}
{{EXAMPLES}}
THE ANCHORS:
{{ANCHORS}}
{{BEATS}}
{{REFS}}

Read with the Read tool (every folder is named by its full path; Read only, one file per call, several calls per message are fine):
1. {{FILM}}/info.txt, {{FILM}}/transcript.txt, {{FILM}}/motion.txt, {{FILM}}/sound.txt, then {{FILM}}/sheet-1.jpg (and any further sheet-K.jpg info.txt lists), {{FILM}}/hook.jpg, {{FILM}}/sound.jpg, then EVERY strip {{FILM}}/strip-01.jpg ... in order, then {{FILM}}/joins.txt and every joins-K.jpg it lists.
2. For each example and each anchor: its info.txt, transcript.txt, motion.txt and anchor.jpg (its first 60 s at one frame a second, over its first 3 s at 10 fps).

Then answer with only this JSON (no prose around it):
{"watched": "<the film beat by beat in 5-10 short timestamped lines, what is on screen and heard>",
 "felt": "<PREDICTED EXPERIENCE from the pack, 2-3 sentences: where a viewer likely finds it clear, surprising, flat or lost (seconds), and one other way to take it>",
 "ask": [{"clause": <n>, "delivered": <true or false>, "evidence": "<timestamps and what you saw; for a miss, the part missing>"}],
 "nearest": "<the rated film just above and what its viewer gets that this one does not give; the one just below>",
 "overall": <0-10 in the owner's units, may use .5>,
 "axes": {"hook": {"score": <0-10>, "evidence": "<timestamps and what you saw>", "fix": "<the change that lifts it, within THE OWNER'S ASK>"}, "story": {...}, "motion": {...}, "brand-world": {...}, "material": {...}, "frame-fill": {...}, "craft": {...}, "type": {...}, "sound": {...}, "legibility": {...}, "authenticity": {...}, "ai_look": {...}},
 "root_causes": [{"rank": 1, "beat": "<the beat id, when THE BEATS are listed>", "at": "<s-s>", "cause": "<the defect you saw>", "fix": "<the change, within THE OWNER'S ASK>"}]}
ask: one entry per numbered clause of THE OWNER'S ASK, in order ([] when there is none), judged from the film: a clause is delivered only when every part of it is on screen or heard; one no film could show either way is delivered.
root_causes: the film's defects, at most 5, ranked by how much each costs the film, each tied to timestamps; [] if none.
