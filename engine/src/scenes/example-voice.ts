// EXAMPLE (a starting point, not a look): A QUESTION ASKED OUT LOUD, HEARD LIVE AND ANSWERED OUT LOUD (graphics/voice.ts,
// video-shotcraft's voice-waveform-live, Apache 2.0, ported value for value in its afternoon 'sand' look). On a warm
// cream stage: the narration's own words from `word` to `untilWord` transcribed heavy as they are said, as large as
// fills the frame's upper half, standing on the capsule (each rising out of a blur, terracotta for an instant, then ink; the caret blinking in a pause);
// at the picture's foot (FLOOR, over the caption band) the capsule listening (the terracotta mic breathing with the voice, the live wave scrolling,
// the speaking time, the send button) with '<app> is listening' over it and a warm light pooled under it; on the send
// the transcript shrinks up into a terracotta bubble at the top with 'Sent to <app> · 0:03' under it and the capsule
// goes to rest; then the answer comes back the same way: the capsule wakes as its voice ('<app> is answering', a
// speaker in the disc, the wave its bursts, louder on a key fact, a stop square), and the answer is transcribed under
// the bubble as heavy as the question, in a model's bursts, each word rising out of a blur, its key facts staying
// terracotta, the caret after the newest burst. Words and capsule are the whole look, every frame: no card, no drawing.
// also: `voiceWave(c, rect, t, au, {words, bars, collapse})` alone in any rect: a quoted speaker's own word spans as a
//   live wave beside their clip or under a talking head's A-roll; `voicePill`'s reply makes the capsule speak;
//   `talkAt(words, s)` a voice level for any kit to breathe with; `transcript` and `voicePill` take any rect, so they sit in a heldPhone's content.
// params: { word?: string (the first word of the question; default the first said), untilWord: string (its last
//   word), sendWord?: string (default 0.35 s after the last), app?: string (the assistant's name, a made-up one;
//   default 'Assistant'), hint?: string (the capsule's prompt before the first word, 2-4 words), answer?: string (12-24
//   words, one or two whole sentences: how the subject works, its parts acting, with its real figures; its 1-3 key
//   facts in **...**, set in the terracotta: the figure or part the answer turns on, '2 to 8 °C', 'the cochlea';
//   a longer answer keeps the whole sentences that fit, from the first), answerWord?: string (when the answer starts
//   coming back; default 0.9 s after the send) }
// The question is the subject asked as a person would ask it (how does X do Y?), 6-14 words; the answer names the
// mechanism mid-action, never a definition, and every number in it is the subject's own.
// Timing: the words land as said, the send ~0.35 s after the last word, the answer comes back in a model's bursts
// until 1.4 s before the end. Its key beats: mid-question (most words up, the wave loud, a word still blurring in) and
// late in the answer (most of it in, its newest burst rising with the caret after it, the capsule speaking).
// Its words are the story's own; never a real company's name or mark.
import type * as THREE from 'three';
import { Scene, type Frame } from '../engine/scene';
import { Layer2D } from '../engine/gl';
import { READ_FOOT, SAFE } from '../engine/spoken';
import { logEnter } from '../engine/motionlog';
import { FPS, W, H, K, REEL } from '../format';
import { voiceStage, talkAt, voicePill, listening, transcript, transcriptLayout, fitTranscript, sentLine, fitReply, replyWords, type VoiceWord } from '../engine/graphics';
/** This scene's own floor: its words end 24 px over READ_FOOT (the safe area's foot on 9:16, over the caption band). */
const FLOOR = READ_FOOT - 24;

/**
 * The capsule (the source's 196 px tall, the frame's width less 60 px a side, at most 960 at a 1080 px short side):
 * on the picture's foot, over the caption band (only the stage runs on under it).
 */
const PILL_W = Math.min(W - 120, 960 * K), PILL_H = 196 * K;
const PILL: [number, number, number, number] = [(W - PILL_W) / 2, FLOOR - PILL_H, PILL_W, PILL_H];
/** The transcript's middle while it is said (its foot is set over the capsule), and its width: the safe area's, at most 940 px at a 1080 px short side. */
const LIVE: [number, number, number] = [(SAFE.left + SAFE.right) / 2, 800, Math.min(SAFE.right - SAFE.left, 940 * K)];
/** Where the said words stand, the capsule's label, and the sent bubble's top (on 9:16 tucked a little into Instagram's header band). */
const STAND = PILL[1] - 96 * K, LABEL_Y = PILL[1] - 46 * K, BUBBLE_TOP = SAFE.top - (REEL ? 60 : 0);
/** On a wide frame the bubble stands at the safe area's left and the answer beside it; on a tall one, under it. */
const WIDE = W > H;
/** The said words' greatest height: up to 760 px, from under the safe top's margin down to where they stand. */
const ROOM = Math.min(760 * K, STAND - SAFE.top - 60);
/** The answer's type: as large as fits, from the question's least size down to the 44 px a phone still reads. */
const REPLY_MAX = 84 * K, REPLY_MIN = 44 * K;

/** Where this kit's hero stands on screen at rest per view, its room's top and the box its ground covers (tests/heroRoom.test.js). */
export function heroRoom(): Record<string, { hero: [number, number, number, number]; top: number; ground: [number, number, number, number] }> {
  return {
    // (the question: the said words at their tallest standing on the capsule; the answer: the sent bubble, the answer
    // and the capsule speaking it)
    listening: { hero: [PILL[0], STAND - ROOM, PILL[0] + PILL[2], PILL[1] + PILL[3]], top: SAFE.top, ground: [0, 0, W, H] },
    answer: { hero: [WIDE ? SAFE.left : PILL[0], BUBBLE_TOP, WIDE ? SAFE.right : PILL[0] + PILL[2], FLOOR], top: BUBBLE_TOP, ground: [0, 0, W, H] },
  };
}

export default class ExampleVoice extends Scene {
  private P = this.ctx.params;
  private layer = new Layer2D();
  private words: VoiceWord[] = [];
  private size = 96;
  private send = 0;
  private from = 0;
  private answerAt = 0;
  /** The sent bubble's middle once it has landed, and its foot. */
  private bubble: [number, number] = [LIVE[0], 0];
  private bubbleFoot = 0;
  /** The transcript's middle and width while it is said. */
  private live: [number, number, number] = LIVE;
  /** The bubble's scale of the live transcript: the source's 0.72, less for a long question (at most 270 px tall). */
  private shrink = 0.72;
  private app = String(this.P.app ?? 'Assistant');
  /** The answer as it comes back (replyWords): its words, its key facts, its voice's spans; its block's middle and width, its size. */
  private reply: { words: VoiceWord[]; accent: boolean[]; spans: [number, number, number][]; at: [number, number, number]; size: number } | null = null;

  override async init() {
    const s = this.ctx.start, e = this.ctx.end;
    const at = this.said(this.P.word) ?? s, until = this.said(this.P.untilWord);
    // (an unsaid end would quietly take the first 4 s after the start as the question)
    if (typeof this.P.untilWord === 'string' && this.P.untilWord && until === undefined) throw new Error(`example-voice: untilWord ${JSON.stringify(this.P.untilWord.slice(0, 40))} is not said: set it to the last word of the question`);
    const ws = this.ctx.lyrics.words.filter((w) => w.start >= at - 1e-3 && w.start <= (until ?? at + 4));
    if (!ws.length) throw new Error('example-voice: no narration word between `word` and `untilWord`');
    this.words = ws.map((w) => ({ w: w.w, start: w.start, end: w.end }));
    this.send = Math.min(e - 0.5, this.said(this.P.sendWord) ?? this.words.at(-1)!.end + 0.35);
    this.from = Math.max(s, this.words[0]!.start - 0.5);
    this.answerAt = this.said(this.P.answerWord) ?? this.send + 0.9;
    // (the answer's words run until 1.4 s before the end: one that starts later never draws)
    if (this.P.answer && this.answerAt >= e - 1) console.warn(`example-voice: the answer starts at ${this.answerAt.toFixed(2)} s, within 1 s of the entry's end (${e.toFixed(2)} s): it never draws; end the question earlier or give the entry more room`);
    const c = this.layer.ctx, list = this.words.map((w) => w.w);
    // (as large as sets it in up to 6 lines no taller than 760 px: the said words fill the room down to the capsule)
    this.size = fitTranscript(c, list, LIVE[2], 6, 150 * K, 76 * K);
    while (this.size > 76 * K && transcriptLayout(c, list, this.size, LIVE[2]).h > ROOM) this.size -= 2;
    const L = transcriptLayout(c, list, this.size, LIVE[2]);
    // (the words stand on the capsule, so they and it read as one group)
    this.live = [LIVE[0], STAND - L.h / 2, LIVE[2]];
    // (the bubble at the top of the safe area, padded 44, at most 270 px tall so the answer keeps its room; on a wide
    // frame at the safe area's left, the answer beside it)
    this.shrink = Math.min(0.72, (270 * K) / (L.h + 88));
    const bw = (L.w + 128) * this.shrink, bh = (L.h + 88) * this.shrink;
    this.bubble = [WIDE ? SAFE.left + bw / 2 : LIVE[0], BUBBLE_TOP + bh / 2];
    this.bubbleFoot = BUBBLE_TOP + bh;
    if (this.P.answer) {
      // (its room: under the sent line, or beside the bubble, down to the capsule's label)
      const x0 = WIDE ? SAFE.left + bw + 90 * K : LIVE[0] - LIVE[2] / 2, x1 = WIDE ? SAFE.right : LIVE[0] + LIVE[2] / 2;
      const top = WIDE ? BUBBLE_TOP : this.bubbleFoot + 44 * K + 70 * K, bottom = LABEL_Y - 54 * K;
      const fit = fitReply(c, String(this.P.answer), x1 - x0, bottom - top, REPLY_MAX, REPLY_MIN);
      const r = replyWords(fit.text, this.answerAt, { until: e - 1.4 });
      const B = transcriptLayout(c, r.words.map((w) => w.w), fit.size, x1 - x0);
      // (a tall frame's answer centred under the bubble as the question stood; a wide one's set from its column's left)
      this.reply = { ...r, at: [WIDE ? x0 + B.w / 2 : LIVE[0], top + B.h / 2, x1 - x0], size: fit.size };
    }
  }

  override dispose() { this.layer.texture.dispose(); }

  override render(f: Frame, out: THREE.WebGLRenderTarget) {
    if (this.layer.stale(this.layer.at(f))) {
      const t = this.layer.at(f), c = this.layer.ctx, spans = this.words.map((w) => [w.start, w.end] as [number, number]), R = this.reply;
      this.layer.clear();
      const speaking = R && t >= this.answerAt ? talkAt(R.spans, t) : 0;
      voiceStage(c, t, { glow: [W / 2, PILL[1] + PILL[3] * 0.45], level: t >= this.send ? speaking : talkAt(spans, t), glowIn: Math.min(1, Math.max(0, (t - this.from) / 0.47)) });
      // the capsule: listening, at rest after the send, then speaking the answer
      const level = voicePill(c, PILL, t, { words: spans, from: this.from, send: this.send, reply: R ? { at: this.answerAt, words: R.spans } : undefined });
      listening(c, PILL[0] + 30, LABEL_Y, t, `${this.app} is listening`, { level, send: this.send, from: this.from, size: 40 * K });
      if (R) listening(c, PILL[0] + 30, LABEL_Y, t, `${this.app} is answering`, { level, from: this.answerAt - 6 / FPS, size: 40 * K });
      // (the narration's own words set on screen as they are said: the factory burns no caption over them)
      logEnter('said', 'type', this.words[0]!.start, this.send, { via: 'transcript' });
      const box = transcript(c, this.words, this.live, t, { size: this.size, send: this.send, bubble: this.bubble, shrink: this.shrink, hint: this.P.hint ? String(this.P.hint) : undefined });
      sentLine(c, this.bubble[0], Math.max(box[1] + box[3], this.bubbleFoot) + 44 * K, t, { send: this.send, app: this.app, secs: this.send - this.from, size: 40 * K });
      // the answer, transcribed as it comes back
      if (R && t >= this.answerAt - 0.1) {
        const last = R.words.at(-1)?.start ?? this.answerAt;
        logEnter('text', 'type', this.answerAt, last, { via: 'replyWords' });
        transcript(c, R.words, R.at, t, { size: R.size, accent: R.accent, caret: last + 0.8 });
      }
      this.layer.upload();
    }
    this.ctx.comp.draw(this.ctx.renderer, this.layer.texture, out);
    return { bloom: 0 };
  }
}
