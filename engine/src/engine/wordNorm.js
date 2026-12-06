// A spoken word as the narration's queries and the factory's edit plan match it (lib/edit.js requires this file too, so
// the plan's anchors and the film's cuts find the same word): its letters, marks and digits in any script, in any case,
// and its parentheses; punctuation and spaces go ('46%,' finds "46"). NFC first, so a decomposed accent is its composed letter.
export const norm = (s) => String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}()]/gu, '');
