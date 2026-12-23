"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { assetUrl } from "@/lib/assetUrl";
import { sound } from "@/lib/sound";
import { MuteButton } from "@/components/sound/MuteButton";
import { FilmOverlay, gateWeave } from "./FilmOverlay";
import { Iris, type IrisHandle } from "./Iris";
import { Dossier } from "./Dossier";
import { LampGlow } from "./LampGlow";
import { DOSSIER, LAMP, TELESCOPE, roomRectStyle } from "./roomProps";
import { TelescopeView } from "./TelescopeView";
import { SpeechBubble, type Token } from "./SpeechBubble";
import { HER_PACE, mouthAt, typeOut, type TypedText } from "./typing";
import { ClaimSlip } from "./ClaimSlip";
import { ReplyCards } from "./ReplyCards";
import { TypePicker } from "./TypePicker";
import { clipText, COMEBACKS, pagesOf, REACTIONS, SCRIPT, type LineId, type Page, type ShotKind, type Who } from "./script";
import { setClaimedType } from "@/lib/claimedType";
import { DEPTH, ROOM } from "./towerScene";
import ladyRect from "./ladyRect.json";
import thumbRect from "./thumbRect.json";

// Inside the watchtower: the lantern room, seen through a fisheye, with the trench-coat thumb on
// the stool by the desk. The camera is handheld (it drifts and tilts a little) and focuses live
// on whatever the cursor points at: the depth map says how near each spot is, and a WebGL
// shader blurs every pixel by how far it is from the focused depth.
//
// Clicking the thumb starts his act: focus pulls off him and the camera shakes, then it zooms
// dramatically onto his face as focus pulls back onto him (the room behind melts away); he
// tips his hat, wiggles his mustache and says "Ello Der'!". Then he talks (script.ts): he sizes
// you up, asks whether you know your type (reply cards, a rack of type tags), says something
// cheeky about it, and throws his coat open: it is lined with thumbs. Every letter he says
// chirps, Animal Crossing style. A click skips ahead or turns the page; the last one goes to
// the quiz.
//
// Beside him, on the stair's handrail, perches the bad thumb: a lady in a fur coat. They bicker.
// She squeaks where he chirps, her mouth moves with each letter, she bats her lashes, and she has
// her own gags (the purse, the coat in the face, "Thumbs down.").
//
// The shader draws him itself, from full-size cutouts (the copy in room.jpg is far too small for
// a close-up), coat closed and coat open, with his mustache as a separate layer it can move. She
// is drawn the same way, her open mouth a layer that fades in and out.

/** Largest blur, as a fraction of the picture's width. */
const MAX_BLUR = 0.0055;
/** Largest blur in the close-up on his face: the room behind him melts away. */
const CLOSE_BLUR = 0.017;
/** Largest blur in the wider shot of him. */
const WIDE_BLUR = 0.012;
/** How strongly a difference in depth turns into blur (higher = shallower depth of field). */
const BLUR_PER_DEPTH = 2.0;
/** How fast the focus racks to a new depth (per second, exponential). Slow enough to see it pull. */
const FOCUS_RATE = 3.2;
/** The round frame: radius and soft edge, as fractions of the picture's width. The photo's own
 * fisheye circle runs off its left and right edges; this trims it to a true circle. */
const FRAME_RADIUS = 0.487;
const FRAME_SOFT = 0.012;
/** Largest canvas side in pixels (it is scaled up beyond that; the blur hides it). */
const MAX_CANVAS = 1100;
/** Seconds without the mouse before the camera settles back on the thumb. */
const IDLE_AFTER = 4;

/** Beat 1, in seconds from the first click. */
const SHAKE_END = 0.8; // focus pulls off him, the camera shakes
const ZOOM_START = 0.8;
const ZOOM_END = 2.6; // eased in and out
const HELLO_AT = 2.75; // "Ello Der'!"
/** How long the camera takes to move to a new line's shot. */
const SHOT_EASE = 0.9;
const WIDE_EASE = 1.4;
/** The coat flying open. */
const OPEN_TIME = 0.16;

/** Arriving: the camera starts on the telescope (he has just looked up from it), then pulls back
 * to the room and finds him. Seconds from when the room is ready. */
const ARRIVE_HOLD = 0.9;
const ARRIVE_END = 3.4;
/** Left alone, he whispers for attention (seconds after the room settles; then every so often). */
const WHISPER_AT = [6, 15, 25];
const HER_WHISPER = typeOut("He means you, sweetie.", { pace: HER_PACE });
const WHISPERS: { who: Who; tokens: Token[]; fontSize: number }[] = [
  { who: "good", tokens: [{ text: "Psst.", at: 0 }], fontSize: 24 },
  {
    who: "good",
    tokens: [
      { text: "Over", at: 0 },
      { text: " here!", at: 0.3 },
    ],
    fontSize: 24,
  },
  { who: "bad", tokens: HER_WHISPER.tokens, fontSize: HER_WHISPER.fontSize },
];
const WHISPER_FOR = 2.8;

/** What he says, a token per beat of his mustache (a leading space starts a word, "\n" a line). */
const HELLO: Token[] = [
  { text: "El", at: 0 },
  { text: "lo", at: 0.32 },
  { text: " Der'", at: 0.68 },
  { text: "!", at: 1.12 },
];
const HELLO_LINE = "Ello Der'!";
/** Everything said in here, soonest first. */
const EVERY_LINE = [...WHISPERS.map((w) => w.tokens.map((t) => t.text).join("").replaceAll("\n", " ")), HELLO_LINE, ...Object.values(SCRIPT).flatMap((l) => l.pages.map(clipText)), ...Object.values(REACTIONS), ...Object.values(COMEBACKS)];
const beats = (tokens: Token[]) => tokens.flatMap((t) => (t.at === undefined || t.text === "!" ? [] : [t.at]));

const uv = (p: { x: number; y: number }) => ({ x: p.x / ROOM.width, y: p.y / ROOM.height });
const LAYER_UV = { ...uv(thumbRect.layer), w: thumbRect.layer.width / ROOM.width, h: thumbRect.layer.height / ROOM.height };
const LADY_UV = { ...uv(ladyRect.layer), w: ladyRect.layer.width / ROOM.width, h: ladyRect.layer.height / ROOM.height };
const LIPS_UV = { x: LADY_UV.x + ladyRect.mouth.u * LADY_UV.w, y: LADY_UV.y + ladyRect.mouth.v * LADY_UV.h };
/** The tops of their heads. */
const HIS_TOP = { x: uv(thumbRect.face).x, y: LAYER_UV.y };
const HER_TOP = { x: LIPS_UV.x, y: LADY_UV.y };
const MUSTACHE_UV = { x: LAYER_UV.x + thumbRect.mustachePivot.u * LAYER_UV.w, y: LAYER_UV.y + thumbRect.mustachePivot.v * LAYER_UV.h };

/** A camera shot: zoom, the room point it looks at, and where in the frame that point sits. */
type Shot = { zoom: number; at: { x: number; y: number }; to: { x: number; y: number } };
const ROOM_SHOT: Shot = { zoom: 1, at: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } };
const TELESCOPE_SHOT: Shot = { zoom: 2.3, at: { x: 462 / ROOM.width, y: 500 / ROOM.height }, to: { x: 0.5, y: 0.52 } };
const CLOSE_SHOT: Shot = { zoom: 5.5, at: uv(thumbRect.face), to: { x: 0.42, y: 0.6 } };
/** Both of them, his coat open. */
const WIDE_SHOT: Shot = { zoom: 2.5, at: { x: 622 / ROOM.width, y: 540 / ROOM.height }, to: { x: 0.5, y: 0.65 } };
/** Both of them, bickering. */
const DUO_SHOT: Shot = { zoom: 2.85, at: { x: 632 / ROOM.width, y: 500 / ROOM.height }, to: { x: 0.5, y: 0.69 } };
const HER_SHOT: Shot = { zoom: 5.2, at: uv(ladyRect.face), to: { x: 0.42, y: 0.58 } };
const HER_CLOSER_SHOT: Shot = { zoom: 6.8, at: uv(ladyRect.face), to: { x: 0.43, y: 0.6 } };
/** Nose to nose: for sizing you up, and for whispering. */
const CLOSER_SHOT: Shot = { zoom: 7, at: uv(thumbRect.face), to: { x: 0.43, y: 0.63 } };
const between = (a: Shot, b: Shot, e: number): Shot => ({
  zoom: Math.exp(mix(Math.log(a.zoom), Math.log(b.zoom), e)),
  at: { x: mix(a.at.x, b.at.x, e), y: mix(a.at.y, b.at.y, e) },
  to: { x: mix(a.to.x, b.to.x, e), y: mix(a.to.y, b.to.y, e) },
});
/** Where a room point lands in the frame in a shot. */
const inFrame = (s: Shot, p: { x: number; y: number }) => ({ x: s.to.x + (p.x - s.at.x) * s.zoom, y: s.to.y + (p.y - s.at.y) * s.zoom });
/** The speech bubbles' tails point just right of his mustache. */
const HELLO_TIP = { x: inFrame(CLOSE_SHOT, MUSTACHE_UV).x + 0.17, y: inFrame(CLOSE_SHOT, MUSTACHE_UV).y - 0.02 };
const HER_WHISPER_TIP = { x: inFrame(ROOM_SHOT, LIPS_UV).x + 0.045, y: inFrame(ROOM_SHOT, LIPS_UV).y - 0.015 };
const WHISPER_TIP = { x: inFrame(ROOM_SHOT, MUSTACHE_UV).x + 0.035, y: inFrame(ROOM_SHOT, MUSTACHE_UV).y - 0.01 };

const SHOTS: Record<ShotKind, Shot> = { closer: CLOSER_SHOT, close: CLOSE_SHOT, her: HER_SHOT, herCloser: HER_CLOSER_SHOT, duo: DUO_SHOT, wide: WIDE_SHOT };
const BLURS: Record<ShotKind, number> = { closer: CLOSE_BLUR, close: CLOSE_BLUR, her: CLOSE_BLUR, herCloser: CLOSE_BLUR, duo: WIDE_BLUR, wide: WIDE_BLUR };
/** The speech bubble in each close-up: its width (of the frame) and where its tail goes from the
 * speaker's mouth. */
const BUBBLE = {
  closer: { width: 0.38, dx: 0.15, dy: -0.04 },
  close: { width: 0.38, dx: 0.14, dy: -0.02 },
  her: { width: 0.38, dx: 0.12, dy: -0.02 },
  herCloser: { width: 0.38, dx: 0.15, dy: -0.03 },
};
/** With both of them in the picture it floats over their heads, its tail at whoever is talking. */
const OVERHEAD = { width: 0.45, dx: 0.05, dy: -0.015 };

/** One page of talk, laid out: how it's typed, and the bubble's size and place. */
type Said = TypedText & { width: number; tip: { x: number; y: number }; flip: boolean };
type Layout = Said & { over?: Said; /** The recording to play, and when (without one, they chirp). */ voice?: { line: string; at: number } };
/** Talking over each other: a smaller bubble each, side by side. */
const AT_ONCE = { width: 0.335, dx: 0.015, dy: -0.015 };
function layoutPage(page: Page): Layout {
  const { who, text, over, shot, move } = page;
  const line = clipText(page);
  const length = sound.voiceLength(line);
  const voiceAt = (at: number) => (length === undefined ? undefined : { line, at });
  if (over) {
    const bubble = (side: 1 | -1, words: string, pace: number): Said => {
      const head = inFrame(SHOTS[shot], side < 0 ? HIS_TOP : HER_TOP);
      return { ...typeOut(words, { pace, voice: length }), width: AT_ONCE.width, tip: { x: head.x + side * AT_ONCE.dx, y: head.y + AT_ONCE.dy }, flip: side < 0 };
    };
    const his = bubble(-1, text, 1);
    const hers = bubble(1, over, HER_PACE);
    // the page is over when the last one stops
    return { ...his, duration: Math.max(his.duration, hers.duration), over: hers, voice: voiceAt(0) };
  }
  // "OW!" comes after the purse, and "Thumbs down." as she swings over
  const delay = move === "bonk" ? 0.38 : move === "down" ? 0.3 : 0;
  const typed = { ...typeOut(text, { pace: who === "bad" ? HER_PACE : 1, delay, voice: length }), voice: voiceAt(delay) };
  if (shot === "duo" || shot === "wide") {
    const head = inFrame(SHOTS[shot], who === "good" ? HIS_TOP : HER_TOP);
    const side = who === "good" ? 1 : -1;
    return { ...typed, width: OVERHEAD.width, tip: { x: head.x + side * OVERHEAD.dx, y: head.y + OVERHEAD.dy }, flip: who === "bad" };
  }
  const b = BUBBLE[shot];
  const m = inFrame(SHOTS[shot], who === "good" ? MUSTACHE_UV : LIPS_UV);
  return { ...typed, width: b.width, tip: { x: m.x + b.dx, y: m.y + b.dy }, flip: false };
}

/** Where the talk is: the line and page, when they started, and where the camera was. */
type Talk = {
  line: LineId;
  page: number;
  pages: Page[];
  layout: Layout;
  start: number;
  /** When the camera last set off for a new shot, and from where. */
  shotStart: number;
  shotFrom: Shot;
  blurFrom: number;
  typedAt: number | null;
  voicedTo: number;
  /** Its recording has been started. */
  spoken: boolean;
};
/** What the page shows of the talk. */
type TalkView = { line: LineId; page: number; pages: Page[]; layout: Layout; instant: boolean; typed: boolean };

const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// The scene: the empty room, the thumb over it (coat closed, open, or between: uOpen), his
// mustache over him (moved by uStache: tilt, lift, stretch). Then depth of field as a gather:
// each pixel averages a disc of samples around it. A nearer sample spills its blur over this
// pixel when its own blur reaches this far; a farther one only counts inside both blurs, so a
// sharp foreground keeps clean edges against a soft background. Blur sizes are in screen terms,
// so the close-up can blur more than the room.
const FRAGMENT = `
precision mediump float;
uniform sampler2D uRoom;
uniform sampler2D uDepth;
uniform sampler2D uThumb;
uniform sampler2D uMustache;
uniform sampler2D uThumbOpen;
uniform sampler2D uDepthOpen;
uniform float uOpen;
uniform vec4 uThumbRect;
uniform vec2 uThumbAspect;
uniform vec2 uPivot;
uniform vec3 uStache;
uniform vec2 uHat;
uniform vec4 uPoke;
uniform vec2 uHim;
uniform sampler2D uLady;
uniform sampler2D uLadyMouth;
uniform vec4 uLadyRect;
uniform vec2 uLadyAspect;
uniform vec3 uLadyAt;
uniform vec2 uLashes;
uniform vec4 uLadyMove;
uniform vec4 uLadyFace;
uniform float uFigureDepth;
uniform float uZoom;
uniform vec2 uZoomAt;
uniform vec2 uZoomTo;
uniform float uFocus;
uniform float uMaxBlur;
uniform float uPerDepth;
uniform float uFrameRadius;
uniform float uFrameSoft;
varying vec2 vUv;
const int TAPS = 32;

// his hat: tilted (uHat.x) and lifted (uHat.y) around the middle of its band, bending smoothly
// into the thumb below the brim
const vec2 HAT_PIVOT = vec2(0.49, 0.12);
vec2 hatWarp(vec2 t) {
  float w = 1.0 - smoothstep(0.10, 0.155, t.y);
  if (w <= 0.0) return t;
  vec2 d = (t - HAT_PIVOT) * uThumbAspect;
  d.y += uHat.y * w;
  float a = uHat.x * w;
  d = vec2(cos(a) * d.x + sin(a) * d.y, -sin(a) * d.x + cos(a) * d.y);
  return HAT_PIVOT + d / uThumbAspect;
}

// her: uLadyMove is turned over (radians), hopped (up), leaning (her top, sideways) and facing
// (1, through 0 edge-on, to -1 mirrored); uLadyFace is mouth open, lashes down, hair swinging
// and shifted sideways. uLadyAt is the middle of her body and of her lips.
vec2 ladySpot(vec2 uv) {
  vec2 t = (uv - uLadyRect.xy) / uLadyRect.zw;
  t.y += uLadyMove.y;
  t.x -= uLadyMove.z * (1.0 - t.y) + uLadyFace.w;
  if (uLadyMove.x != 0.0) {
    vec2 mid = vec2(uLadyAt.x, 0.5);
    vec2 d = (t - mid) * uLadyAspect;
    float ca = cos(uLadyMove.x);
    float sa = sin(uLadyMove.x);
    t = mid + vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y) / uLadyAspect;
  }
  t.x = uLadyAt.x + (t.x - uLadyAt.x) / uLadyMove.w;
  return t;
}
vec3 lady(vec3 c, vec2 uv) {
  vec2 t = ladySpot(uv);
  if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) return c;
  // her curls swing, more toward their ends
  float curls = smoothstep(0.2, 0.36, abs(t.x - uLadyAt.x)) * smoothstep(0.12, 0.42, t.y) * (1.0 - smoothstep(0.44, 0.56, t.y));
  t.x += uLadyFace.z * curls;
  // her lashes come down over the nail
  vec2 l = (t - uLashes) * uLadyAspect;
  t.y -= uLadyFace.y * 0.042 * exp(-l.y * l.y / 0.0042) * (1.0 - smoothstep(0.085, 0.125, abs(l.x)));
  // her lips stretch as they open
  vec2 p = (t - uLadyAt.yz) * uLadyAspect;
  t.y -= p.y * 0.26 * uLadyFace.x * exp(-dot(p, p) / 0.006);
  vec4 body = texture2D(uLady, t);
  vec4 mouth = texture2D(uLadyMouth, t) * smoothstep(0.15, 0.6, uLadyFace.x);
  body = body * (1.0 - mouth.a) + mouth;
  return c * (1.0 - body.a) + body.rgb;
}

vec3 scene(vec2 uv) {
  vec3 c = texture2D(uRoom, uv).rgb;
  vec2 t = (uv - uThumbRect.xy) / uThumbRect.zw;
  t.x -= uHim.x * (1.0 - t.y);
  t.y += uHim.y;
  if (t.x >= 0.0 && t.x <= 1.0 && t.y >= 0.0 && t.y <= 1.0) {
    vec4 body = vec4(0.0);
    vec2 th = hatWarp(t);
    if (uOpen < 0.999) body = texture2D(uThumb, th) * (1.0 - uOpen);
    if (uOpen > 0.001) {
      // the thumbs hanging in his coat swing where the cursor brushes them (uPoke: where, how
      // hard, the time); each row sways on its hooks, so the sway grows down the lining
      vec2 dd = (t - uPoke.xy) * uThumbAspect;
      float push = exp(-dot(dd, dd) / 0.008) * uPoke.z * smoothstep(0.46, 0.53, t.y);
      vec2 tp = th;
      tp.x += push * 0.006 * sin(uPoke.w * 16.0 - t.y * 95.0);
      body += texture2D(uThumbOpen, tp) * uOpen;
    }
    c = c * (1.0 - body.a) + body.rgb;
    vec2 d = (t - uPivot) * uThumbAspect;
    d.y += uStache.y;
    float ca = cos(uStache.x);
    float sa = sin(uStache.x);
    d = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y);
    d.x /= uStache.z;
    vec2 m = uPivot + d / uThumbAspect;
    if (m.x >= 0.0 && m.x <= 1.0 && m.y >= 0.0 && m.y <= 1.0) {
      vec4 hair = texture2D(uMustache, m);
      c = c * (1.0 - hair.a) + hair.rgb;
    }
  }
  return lady(c, uv);
}

float nearness(vec2 uv) {
  float d = texture2D(uDepth, uv).r;
  // the two of them are equally near, wherever they've got to: his outline is in the map's blue
  // (one for each coat), hers in its green
  vec2 h = (uv - uThumbRect.xy) / uThumbRect.zw;
  h.x -= uHim.x * (1.0 - h.y);
  h.y += uHim.y;
  h = uThumbRect.xy + h * uThumbRect.zw;
  float his = texture2D(uDepth, h).b;
  if (uOpen > 0.001) his = mix(his, texture2D(uDepthOpen, h).b, uOpen);
  d = mix(d, uFigureDepth, his);
  vec2 t = ladySpot(uv);
  if (t.x > -0.1 && t.x < 1.1 && t.y > -0.1 && t.y < 1.1) d = mix(d, uFigureDepth, texture2D(uDepth, uLadyRect.xy + t * uLadyRect.zw).g);
  return d;
}

float blurAt(float n) {
  return clamp(abs(n - uFocus) * uPerDepth, 0.0, 1.0) * uMaxBlur;
}

void main() {
  vec2 uv0 = uZoomAt + (vUv - uZoomTo) / uZoom;
  float d0 = nearness(uv0);
  float r0 = blurAt(d0);
  vec3 sum = scene(uv0);
  float weight = 1.0;
  for (int i = 0; i < TAPS; i++) {
    float f = (float(i) + 0.5) / float(TAPS);
    float dist = sqrt(f) * uMaxBlur;
    float angle = float(i) * 2.39996;
    vec2 uv = uv0 + vec2(cos(angle), sin(angle)) * dist / uZoom;
    float ds = nearness(uv);
    float rs = blurAt(ds);
    float reach = ds > d0 ? rs : min(r0, rs);
    float w = smoothstep(dist - 0.002, dist + 0.001, reach);
    sum += scene(uv) * w;
    weight += w;
  }
  float edge = 1.0 - smoothstep(uFrameRadius - uFrameSoft, uFrameRadius, distance(vUv, vec2(0.5)));
  gl_FragColor = vec4(sum / weight * edge, 1.0);
}`;

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** A smooth hump from `from` to `to` (0 outside, 1 in the middle). */
const hump = (t: number, from: number, to: number) => (t <= from || t >= to ? 0 : Math.sin(Math.PI * ((t - from) / (to - from))));

/** The mustache while he talks (a lift and stretch on each beat, a waggle throughout, a flick at
 * the end), then an occasional twitch: tilt, lift, stretch. */
function mustacheAt(t: number, at: number[]): [number, number, number] {
  if (t < 0 || !at.length) return [0, 0, 1];
  const last = at.length - 1;
  let syllables = 0;
  at.forEach((b, i) => (syllables += i === last ? 1.35 * hump(t, b, b + 0.4) : hump(t, b, b + 0.27)));
  const done = at[last] + 0.44;
  const flick = hump(t, done, done + 0.2);
  const talking = t < done + 0.22 ? 1 : 0;
  const after = t - done - 0.22;
  const twitch = after > 0 ? hump(after % 1.7, 0, 0.25) * (Math.floor(after / 1.7) % 2 ? -1 : 1) : 0;
  const tilt = talking * 0.075 * Math.sin(t * 26) * (syllables > 0.05 ? 1 : 0.3) + 0.12 * flick + 0.06 * twitch;
  const lift = 0.013 * syllables + 0.008 * flick + 0.004 * Math.abs(twitch);
  const stretch = 1 + 0.07 * syllables + 0.04 * flick;
  return [tilt, lift, stretch];
}

/** Her lashes: a blink every few seconds, sometimes two (0 open, 1 down). */
function blinkAt(t: number): number {
  const every = 3.3;
  const n = Math.floor(t / every);
  const into = t - n * every - 1.2 * (0.5 + 0.5 * Math.sin(n * 12.9));
  return Math.max(hump(into, 0, 0.24), n % 3 === 1 ? hump(into, 0.3, 0.54) : 0);
}
/** Two little hops. */
const hops = (t: number) => 0.045 * (hump(t, 0, 0.28) + 0.6 * hump(t, 0.3, 0.52));
/** Overshoots, then settles at 1. */
const easeOutBack = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;

type Phase = "arriving" | "here" | "leaving";
/** Where his act is: arriving, waiting, zooming in, "Ello Der'!", then talking. */
type Act = "arriving" | "idle" | "zooming" | "hello" | "talk";

export function TowerRoom() {
  const router = useRouter();
  const camRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const helloRef = useRef<number | null>(null); // when beat 1 started (performance.now)
  const talkRef = useRef<Talk | null>(null);
  const coatOpenRef = useRef<number | null>(null); // when his coat flew open
  const shotRef = useRef<{ shot: Shot; blur: number }>({ shot: ROOM_SHOT, blur: MAX_BLUR });
  const claimRef = useRef<string | null>(null);
  const leavingRef = useRef(false);
  const irisRef = useRef<IrisHandle>(null);
  const [phase, setPhase] = useState<Phase>("arriving");
  const [failed, setFailed] = useState(false);
  const [act, setAct] = useState<Act>("arriving");
  const [whisper, setWhisper] = useState<number | null>(null);
  // things in the room to poke at while he waits: the telescope, his papers, the lamp
  const [looking, setLooking] = useState<"telescope" | "dossier" | null>(null);
  const [lampFlicker, setLampFlicker] = useState(0);
  const [talk, setTalk] = useState<TalkView | null>(null);
  const [panel, setPanel] = useState<"choices" | "picker" | null>(null);
  const [claimed, setClaimed] = useState<string | null>(null);
  const [coatOpen, setCoatOpen] = useState(false);

  // his lettering must be loaded before his first word, so his bubbles can be measured for it

  useEffect(() => {
    router.prefetch("/feed/");
    const t = setTimeout(() => setPhase("here"), 60);
    return () => clearTimeout(t);
  }, [router]);

  const leave = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    sound.stopAll(900);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push("/feed/");
      return;
    }
    // an old-film iris closes onto him (onto the thumbs in his coat, if it's open), then the quiz
    const iris = irisRef.current;
    if (!iris) {
      setPhase("leaving");
      setTimeout(() => router.push("/feed/"), 900);
      return;
    }
    const at = coatOpenRef.current !== null ? inFrame(WIDE_SHOT, { x: MUSTACHE_UV.x, y: MUSTACHE_UV.y + LAYER_UV.h * 0.3 }) : { x: 0.5, y: 0.5 };
    iris.close({ at, durationMs: 1300 }).then(() => router.push("/feed/"));
  }, [router]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const cam = camRef.current;
    if (!canvas || !cam) return;
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!gl) {
      setFailed(true);
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) setAct("idle");
    const startSound = () => {
      sound.unlock();
      sound.startTower();
    };
    if (sound.unlocked) sound.startTower();
    sound.loadVoices(EVERY_LINE);
    window.addEventListener("pointerdown", startSound, { once: true });
    window.addEventListener("keydown", startSound, { once: true });

    // ---------- WebGL setup ----------
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    gl.useProgram(program);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const uFocus = u("uFocus");
    const uMaxBlur = u("uMaxBlur");
    const uZoom = u("uZoom");
    const uZoomAt = u("uZoomAt");
    const uZoomTo = u("uZoomTo");
    const uStache = u("uStache");
    const uOpen = u("uOpen");
    const uHat = u("uHat");
    const uPoke = u("uPoke");
    const uHim = u("uHim");
    const uLadyMove = u("uLadyMove");
    const uLadyFace = u("uLadyFace");
    gl.uniform4f(u("uLadyRect"), LADY_UV.x, LADY_UV.y, LADY_UV.w, LADY_UV.h);
    gl.uniform2f(u("uLadyAspect"), ladyRect.layer.width / ladyRect.layer.height, 1);
    gl.uniform3f(u("uLadyAt"), ladyRect.middle, ladyRect.mouth.u, ladyRect.mouth.v);
    gl.uniform1f(u("uFigureDepth"), DEPTH.thumb);
    gl.uniform2f(u("uLashes"), ladyRect.lashes.u, ladyRect.lashes.v);
    gl.uniform1f(u("uPerDepth"), BLUR_PER_DEPTH);
    gl.uniform1f(u("uFrameRadius"), FRAME_RADIUS);
    gl.uniform1f(u("uFrameSoft"), FRAME_SOFT);
    gl.uniform4f(u("uThumbRect"), LAYER_UV.x, LAYER_UV.y, LAYER_UV.w, LAYER_UV.h);
    gl.uniform2f(u("uThumbAspect"), thumbRect.layer.width / thumbRect.layer.height, 1);
    gl.uniform2f(u("uPivot"), thumbRect.mustachePivot.u, thumbRect.mustachePivot.v);
    const UNITS = ["uRoom", "uDepth", "uThumb", "uMustache", "uThumbOpen", "uDepthOpen", "uLady", "uLadyMouth"];
    UNITS.forEach((name, unit) => gl.uniform1i(u(name), unit));

    const texture = (unit: number, img: HTMLImageElement, premultiply: boolean) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    const load = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });

    // the depth map is also read on the CPU, to know what the cursor is pointing at
    let depthAt = (_u: number, _v: number) => DEPTH.thumb;
    let ready = false;
    let readyAt = 0;
    let cancelled = false;
    const FILES = ["room-empty.jpg", "depth.png", "thumb.png", "mustache.png", "thumb-open.png", "depth-open.png", "lady.png", "lady-mouth.png"];
    Promise.all(FILES.map((f) => load(assetUrl(`/tower/${f}`))))
      .then((imgs) => {
        if (cancelled) return;
        imgs.forEach((img, unit) => texture(unit, img, FILES[unit].endsWith(".png") && !FILES[unit].startsWith("depth")));
        const depth = imgs[1];
        const c = document.createElement("canvas");
        c.width = depth.width;
        c.height = depth.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(depth, 0, 0);
        const px = ctx.getImageData(0, 0, c.width, c.height).data;
        depthAt = (x, y) => {
          const i = Math.min(c.width - 1, Math.max(0, Math.floor(x * c.width)));
          const j = Math.min(c.height - 1, Math.max(0, Math.floor(y * c.height)));
          const at = (j * c.width + i) * 4;
          return mix(px[at] / 255, DEPTH.thumb, Math.max(px[at + 1], px[at + 2]) / 255);
        };
        ready = true;
        readyAt = performance.now();
      })
      .catch(() => setFailed(true));

    // ---------- size ----------
    let dirty = true;
    const resize = () => {
      // capped: every pixel takes ~200 texture reads, which a laptop's graphics chip feels
      const size = canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1);
      canvas.width = canvas.height = Math.round(Math.min(MAX_CANVAS, size));
      gl.viewport(0, 0, canvas.width, canvas.height);
      dirty = true;
    };
    resize();
    window.addEventListener("resize", resize);

    // ---------- focus follows the cursor ----------
    let target = DEPTH.thumb;
    let focus = DEPTH.thumb;
    let rendered = -1;
    let lastMove = -Infinity;
    let lastPointer: { x: number; y: number } | null = null;
    let hatLean = 0;
    // where the cursor is on him (layer coordinates), for brushing the thumbs in his coat
    const poke = { x: -9, y: -9, strength: 0 };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      if (helloRef.current !== null) {
        const shotNow = shotRef.current.shot;
        const px = shotNow.at.x + (x - shotNow.to.x) / shotNow.zoom;
        const py = shotNow.at.y + (y - shotNow.to.y) / shotNow.zoom;
        const lx = (px - LAYER_UV.x) / LAYER_UV.w;
        const ly = (py - LAYER_UV.y) / LAYER_UV.h;
        const moved = Math.hypot(lx - poke.x, ly - poke.y);
        poke.x = lx;
        poke.y = ly;
        poke.strength = Math.min(1, poke.strength + moved * 12);
        return;
      }
      if (arriving) return;
      target = depthAt(x, y);
      lastMove = performance.now();
      lastPointer = { x, y };
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onMove);

    let last = performance.now();
    let frame = 0;
    const t0 = last;
    let shown: Act = "arriving";
    let arriving = !reduced;
    let idleSince = -1;
    let whispered = -1;
    let ladyMoved = false; // she was mid-blink (or more) in the last frame drawn
    // the whisper's voice: a babble blip as each beat passes
    const voiced = new Map<string, number>();
    const voice = (line: string, tokens: Token[], t: number) => {
      const prev = voiced.get(line) ?? -1;
      voiced.set(line, t);
      const at = beats(tokens);
      at.forEach((b, i) => {
        if (prev < b && t >= b && t - b < 0.25) sound.babble(i === at.length - 1 ? 0.8 : 0.25 * Math.random());
      });
    };
    /** Says a line that isn't part of the talk, if it was recorded. */
    const spoken = new Set<string>();
    const speak = (line: string) => {
      if (sound.voiceLength(line) === undefined) return false;
      sound.speak(line);
      spoken.add(line);
      return true;
    };
    const once = new Set<string>();
    const cue = (name: string, when: boolean, play: () => void) => {
      if (when && !once.has(name)) {
        once.add(name);
        play();
      }
    };
    const show = (a: Act) => {
      if (shown === a) return;
      shown = a;
      setAct(a);
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g1 = helloRef.current === null ? -1 : (now - helloRef.current) / 1000;
      const tk = talkRef.current;

      // camera: shot, blur strength, focus, extra shake and the coat, by the act's timeline
      let shot = ROOM_SHOT;
      let maxBlur = MAX_BLUR;
      let shake = 0;
      let rate = FOCUS_RATE;
      let open = 0;
      let stache: [number, number, number] = [0, 0, 1];
      let hat: [number, number] = [0, 0];
      const him = { lean: 0, hop: 0 };
      const lady = { over: 0, hop: 0, lean: 0, facing: 1, mouth: 0, blink: reduced ? 0 : blinkAt((now - t0) / 1000), sway: 0, shift: 0 };
      if (g1 < 0 && arriving) {
        // the camera starts on the telescope, then pulls back and finds him
        const a = ready ? (now - readyAt) / 1000 : 0;
        const e = easeInOutCubic(clamp01((a - ARRIVE_HOLD) / (ARRIVE_END - ARRIVE_HOLD)));
        shot = between(TELESCOPE_SHOT, ROOM_SHOT, e);
        target = a < ARRIVE_HOLD + 0.8 ? DEPTH.desk : DEPTH.thumb;
        rate = 2.4;
        if (a > ARRIVE_END) {
          arriving = false;
          lastMove = -Infinity;
        }
      } else if (g1 < 0) {
        show("idle");
        if (idleSince < 0) idleSince = now;
        if ((now - lastMove) / 1000 > IDLE_AFTER) target = DEPTH.thumb;
        // left alone, he whispers for attention, twitching his mustache and nodding his hat
        const idle = (now - idleSince) / 1000;
        const due = WHISPER_AT.findLastIndex((w) => idle > w);
        if (due > whispered) {
          whispered = due;
          setWhisper(due);
          if (!speak(EVERY_LINE[due]) && due === 0) sound.psst();
          setTimeout(() => setWhisper((w) => (w === due ? null : w)), WHISPER_FOR * 1000);
        }
        if (whispered >= 0) {
          const since = idle - WHISPER_AT[whispered];
          const w = WHISPERS[whispered];
          if (w.who === "bad") {
            const prev = voiced.get("hers") ?? -1;
            voiced.set("hers", since);
            if (!spoken.has(EVERY_LINE[whispered])) for (const l of HER_WHISPER.letters) if (l.at > prev && l.at <= since && since - l.at < 0.15) sound.blip(l.ch, { squeaky: true, whisper: true });
            lady.mouth = mouthAt(since, HER_WHISPER.letters);
          } else {
            if (whispered > 0 && !spoken.has(EVERY_LINE[whispered])) voice(`whisper${whispered}`, w.tokens, since);
          }
          if (w.who === "good" && since < WHISPER_FOR) {
            stache = mustacheAt(since, beats(w.tokens));
            hat = [0.05 * hump(since, 0, 0.6), 0];
          }
        }
        // his hat leans a little toward the cursor
        hat[0] += hatLean;
      } else if (!tk) {
        // beat 1: blur and shake, then the zoom onto his face, then "Ello Der'!"
        const e = easeInOutCubic(clamp01((g1 - ZOOM_START) / (ZOOM_END - ZOOM_START)));
        shot = between(ROOM_SHOT, CLOSE_SHOT, e);
        maxBlur = mix(MAX_BLUR, CLOSE_BLUR, e);
        target = g1 < ZOOM_START + 0.35 ? DEPTH.outside : DEPTH.thumb;
        rate = g1 < ZOOM_START + 0.35 ? 5 : 3.5;
        shake = g1 < SHAKE_END ? Math.sin(Math.PI * (g1 / SHAKE_END)) : Math.max(0, 1 - (g1 - SHAKE_END) / 0.6) * 0.3;
        stache = mustacheAt(g1 - HELLO_AT, beats(HELLO));
        cue("creak", true, sound.stoolCreak);
        cue("whoosh", g1 > ZOOM_START - 0.2, () => sound.whoosh(ZOOM_END - ZOOM_START + 0.2));
        cue("hello", g1 > HELLO_AT - 0.1 && g1 < HELLO_AT + 0.3, () => speak(HELLO_LINE));
        if (!spoken.has(HELLO_LINE)) voice("hello", HELLO, g1 - HELLO_AT);
        // he tips his hat as he says it
        hat = [-0.1 * hump(g1 - HELLO_AT, 0, 1.2), 0.028 * hump(g1 - HELLO_AT, 0, 1.2)];
        show(g1 > HELLO_AT - 0.05 ? "hello" : "zooming");
      } else {
        // his talk: the camera moves to the line's shot (with its gag), he types out the page
        // with a chirp per letter, his mustache moving on each word
        show("talk");
        const line = SCRIPT[tk.line];
        const said = tk.pages[tk.page];
        const hers = said.who === "bad";
        const move = reduced ? undefined : said.move;
        const shotT = (now - tk.shotStart) / 1000;
        const pageT = (now - tk.start) / 1000;
        const gag = `${tk.line}-${tk.page}`;
        let goal = SHOTS[said.shot];
        if (move === "scan") {
          // he looks you up and down
          goal = { ...goal, at: { x: goal.at.x, y: goal.at.y + 0.03 * hump(pageT, 0.15, 1.6) } };
          hat = [0.03 * Math.sin(pageT * 5) * hump(pageT, 0.15, 1.6), 0];
        }
        if (move === "glance") {
          // a look left, a look right: nobody listening?
          const left = hump(pageT, 0.15, 0.6);
          const right = hump(pageT, 0.75, 1.2);
          goal = { ...goal, at: { x: goal.at.x + 0.014 * (left - right), y: goal.at.y } };
          shake = 0.12 * (left + right);
          hat = [0.07 * (right - left), 0];
        }
        const e = reduced ? 1 : easeInOutCubic(clamp01(shotT / (said.shot === "wide" ? WIDE_EASE : SHOT_EASE)));
        shot = between(tk.shotFrom, goal, e);
        maxBlur = mix(tk.blurFrom, BLURS[said.shot], e);
        target = DEPTH.thumb;
        // the letters: a chirp each (or a squeak) as it's typed
        const recorded = tk.layout.voice;
        if (recorded && !tk.spoken && pageT >= recorded.at) {
          tk.spoken = true;
          sound.speak(recorded.line);
        }
        if (!recorded) for (const l of tk.layout.letters) {
          if (l.at > tk.voicedTo && l.at <= pageT && pageT - l.at < 0.15) sound.blip(l.ch, { whisper: said.whisper, question: l.question, squeaky: hers });
        }
        const over = tk.layout.over;
        if (over && !recorded) for (const l of over.letters) if (l.at > tk.voicedTo && l.at <= pageT && pageT - l.at < 0.15) sound.blip(l.ch, { question: l.question, squeaky: true });
        tk.voicedTo = pageT;
        const talking = pageT < tk.layout.duration ? 1 : 0;
        if (hers || over) {
          lady.mouth = mouthAt(pageT, (over ?? tk.layout).letters);
          if (!reduced) {
            lady.lean = 0.012 * Math.sin(pageT * 9) * talking;
            lady.sway = 0.012 * Math.sin(pageT * 11) * talking;
          }
        }
        if (!hers) {
          stache = mustacheAt(pageT, tk.layout.beats);
          if (over && !reduced) {
            // squaring up to each other
            him.lean = 0.035 * hump(pageT, 0, tk.layout.duration + 0.4) + 0.012 * Math.sin(pageT * 11) * talking;
            lady.lean -= 0.06 * hump(pageT, 0, tk.layout.duration + 0.4);
          }
          // a little nod as each page starts (unless there's a gag)
          if (!move) hat = [0.035 * hump(pageT, 0, 0.45), 0];
        }
        if (move === "hop") {
          if (hers) {
            lady.hop = hops(pageT);
            lady.sway += 0.03 * Math.sin(pageT * 14) * hump(pageT, 0, 0.9);
            shake = 0.25 * hump(pageT, 0.2, 0.7);
          } else {
            him.hop = hops(pageT);
            hat = [-0.08 * hump(pageT, 0, 0.7), 0.024 * hump(pageT, 0.05, 0.6)];
          }
        }
        if (move === "bat") {
          lady.blink = Math.max(lady.blink, Math.abs(Math.sin((Math.PI * pageT) / 0.2)) * hump(pageT, 0, 1));
          lady.lean += 0.04 * hump(pageT, 0, 1.2);
        }
        if (move === "bonk") {
          // she whirls round, so her purse is on his side, and lets him have it
          lady.facing = Math.cos(Math.PI * (easeInOutCubic(clamp01(pageT / 0.24)) - easeInOutCubic(clamp01((pageT - 0.62) / 0.26))));
          lady.shift = -0.42 * hump(pageT, 0.05, 0.66);
          lady.lean = -0.22 * hump(pageT, 0.08, 0.6);
          lady.hop = 0.1 * hump(pageT, 0.02, 0.5);
          lady.sway = 0.05 * Math.sin(pageT * 12) * hump(pageT, 0, 1.2);
          const hurt = pageT - 0.3;
          him.lean = -0.16 * hump(hurt, 0, 0.6) + 0.03 * hump(hurt, 0.6, 0.95);
          him.hop = 0.03 * hump(hurt, 0, 0.3);
          hat = [-0.24 * hump(hurt, 0, 0.7), 0.03 * hump(hurt, 0, 0.55)];
          shake = 0.8 * hump(hurt, -0.03, 0.4);
          cue(`${gag}-swing`, true, () => sound.whoosh(0.3));
          cue(`${gag}-bonk`, hurt > -0.03, sound.bonk);
        }
        if (move === "ruffled") {
          lady.lean += 0.07 * Math.sin(pageT * 34) * Math.exp(-pageT * 4);
          lady.sway += 0.05 * Math.sin(pageT * 21) * Math.exp(-pageT * 2.5);
        }
        if (move === "down") {
          // a thumb, pointing down
          lady.over = Math.PI * easeOutBack(clamp01((pageT - 0.08) / 0.5)) + 0.07 * Math.sin(pageT * 6) * Math.exp(-pageT * 1.2) * clamp01((pageT - 0.5) * 4);
          lady.hop = 0.12 * hump(pageT, 0, 0.6);
          cue(`${gag}-boing`, true, sound.boing);
        }
        if (tk.typedAt === null && pageT >= tk.layout.duration) {
          tk.typedAt = now;
          onTyped.current();
        }
        if (tk.typedAt !== null && line.auto !== undefined && (now - tk.typedAt) / 1000 > line.auto) advanceRef.current();
        // the coat: flies open with a jolt, a punch-in and a fanfare
        if (coatOpenRef.current !== null) {
          const sinceOpen = (now - coatOpenRef.current) / 1000;
          open = clamp01(sinceOpen / OPEN_TIME);
          shake = Math.max(shake, 0.75 * Math.max(0, 1 - sinceOpen / 0.55));
          shot = { ...shot, zoom: shot.zoom * (1 + 0.06 * hump(sinceOpen, 0, 0.5)) };
          hat = [hat[0] - 0.08 * hump(sinceOpen, 0, 0.7), hat[1] + 0.02 * hump(sinceOpen, 0, 0.7)];
          // and catches her in the face
          if (!reduced) {
            lady.lean += 0.34 * hump(sinceOpen, 0.04, 0.75);
            lady.shift += 0.06 * hump(sinceOpen, 0.04, 0.75);
            lady.sway += 0.06 * Math.sin(sinceOpen * 16) * Math.exp(-sinceOpen * 2.5);
            lady.blink = Math.max(lady.blink, hump(sinceOpen, 0.04, 0.9));
            lady.mouth = Math.max(lady.mouth, hump(sinceOpen, 0.04, 0.6));
          }
          cue("coat-smack", sinceOpen > 0.1, sound.squeak);
        }
      }
      focus += (target - focus) * (reduced ? 1 : 1 - Math.exp(-rate * dt));
      shotRef.current = { shot, blur: maxBlur };
      poke.strength *= Math.exp(-1.6 * dt);
      // the hat's lean follows the cursor across the room, gently
      const leanTo = g1 < 0 && !arriving && lastPointer ? clamp01(Math.abs(lastPointer.x - 0.56) * 3) * Math.sign(lastPointer.x - 0.56) * -0.05 : 0;
      hatLean += (leanTo - hatLean) * (1 - Math.exp(-2 * dt));

      const ladyMoves = lady.blink > 0 || lady.mouth > 0;
      if (ready && (ladyMoves || ladyMoved || g1 >= 0 || arriving || whispered >= 0 || Math.abs(hatLean) > 0.001 || dirty || Math.abs(focus - rendered) > 0.0015)) {
        gl.uniform1f(uFocus, focus);
        gl.uniform1f(uMaxBlur, maxBlur);
        gl.uniform1f(uZoom, shot.zoom);
        gl.uniform2f(uZoomAt, shot.at.x, shot.at.y);
        gl.uniform2f(uZoomTo, shot.to.x, shot.to.y);
        gl.uniform3f(uStache, stache[0], stache[1], stache[2]);
        gl.uniform1f(uOpen, open);
        gl.uniform2f(uHat, hat[0], hat[1]);
        gl.uniform2f(uHim, him.lean, him.hop);
        gl.uniform4f(uLadyMove, lady.over, lady.hop, lady.lean, Math.sign(lady.facing || 1) * Math.max(0.06, Math.abs(lady.facing)));
        gl.uniform4f(uLadyFace, lady.mouth, lady.blink, lady.sway, lady.shift);
        ladyMoved = ladyMoves;
        gl.uniform4f(uPoke, poke.x, poke.y, poke.strength, (now - t0) / 1000);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        rendered = focus;
        dirty = false;
      }

      // handheld: a slow drift and tilt from a few unrelated sine waves, plus a quicker jolt
      // at the big moments
      if (!reduced) {
        const t = (now - t0) / 1000;
        const s = cam.clientWidth / 100;
        let x = (0.55 * Math.sin(t * 0.83) + 0.3 * Math.sin(t * 1.97 + 1.3) + 0.1 * Math.sin(t * 4.3 + 0.4)) * s;
        let y = (0.45 * Math.sin(t * 0.71 + 2.1) + 0.25 * Math.sin(t * 2.31 + 0.2) + 0.1 * Math.sin(t * 5.1 + 1.7)) * s;
        let rot = 0.35 * Math.sin(t * 0.59 + 0.7) + 0.15 * Math.sin(t * 1.63 + 2.4);
        const w = gateWeave(t);
        x += w.x * s;
        y += w.y * s;
        if (shake > 0) {
          x += shake * (0.9 * Math.sin(t * 61) + 0.5 * Math.sin(t * 89 + 1)) * s;
          y += shake * (0.8 * Math.sin(t * 73 + 2) + 0.5 * Math.sin(t * 97 + 0.5)) * s;
          rot += shake * 0.9 * Math.sin(t * 67 + 1.2);
        }
        cam.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rot.toFixed(3)}deg) scale(1.015)`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      window.removeEventListener("pointerdown", startSound);
      window.removeEventListener("keydown", startSound);
    };
  }, []);

  /** Each click moves his act on a beat (with reduced motion, straight to each beat's end). */
  const reducedSkip = (s: number) => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? s * 1000 : 0);
  const greet = useCallback(() => {
    if (failed) return leave();
    if (helloRef.current === null) helloRef.current = performance.now() - reducedSkip(HELLO_AT);
    setWhisper(null);
  }, [failed, leave]);

  // ---------- their talk ----------
  const showPage = (tk: Talk, instant = false) =>
    setTalk({ line: tk.line, page: tk.page, pages: tk.pages, layout: tk.layout, instant, typed: instant || tk.typedAt !== null });
  const turnTo = (line: LineId, pages: Page[], page: number) => {
    const now = performance.now();
    const before = talkRef.current;
    const shotBefore = before ? before.pages[before.page].shot : "close";
    const { shot } = pages[page];
    const stay = before && shot === shotBefore;
    const tk: Talk = {
      line,
      page,
      pages,
      layout: layoutPage(pages[page]),
      start: now,
      // in the same shot, the camera carries on wherever it was heading
      shotStart: stay ? before.shotStart : now,
      shotFrom: stay ? before.shotFrom : shotRef.current.shot,
      blurFrom: stay ? before.blurFrom : shotRef.current.blur,
      typedAt: null,
      voicedTo: -1,
      spoken: false,
    };
    talkRef.current = tk;
    sound.hush();
    setPanel(null);
    showPage(tk);
    if (shot !== shotBefore) sound.whoosh(shot === "wide" ? WIDE_EASE : SHOT_EASE);
  };
  const goLine = (id: LineId) => turnTo(id, pagesOf(id, claimRef.current), 0);
  /** A click while he talks: finish typing the page at once, or turn the page, or move on. */
  const advance = () => {
    const tk = talkRef.current;
    if (!tk) return;
    const line = SCRIPT[tk.line];
    const now = performance.now();
    if (tk.typedAt === null) {
      tk.start = now - tk.layout.duration * 1000;
      tk.voicedTo = Infinity;
      return; // the tick notices it's typed, and shows the rest
    }
    if (tk.page < tk.pages.length - 1) return turnTo(tk.line, tk.pages, tk.page + 1);
    if (line.choices || line.picker) return; // waiting for an answer
    if (line.end) return leave();
    if (line.next) goLine(line.next);
  };
  const advanceRef = useRef(advance);
  advanceRef.current = advance;
  /** The page has been typed out: offer replies, open the coat, show "more". */
  const onTyped = useRef(() => {});
  onTyped.current = () => {
    const tk = talkRef.current;
    if (!tk) return;
    const line = SCRIPT[tk.line];
    const last = tk.page === tk.pages.length - 1;
    showPage(tk, tk.voicedTo === Infinity);
    if (!last) return;
    if (line.choices) setPanel("choices");
    if (line.picker) setPanel("picker");
    if (line.openCoat && coatOpenRef.current === null) {
      coatOpenRef.current = performance.now();
      setCoatOpen(true);
      sound.sting();
      sound.rattle();
    }
  };
  const startTalk = useCallback(() => {
    if (talkRef.current === null) goLine("meet");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const choose = (id: string) => {
    const tk = talkRef.current;
    const pick = tk && SCRIPT[tk.line].choices?.find((c) => c.id === id);
    if (!pick) return;
    if (id !== "yes") {
      claimRef.current = null;
      setClaimed(null);
      setClaimedType(null);
    }
    goLine(pick.next);
  };
  const pickType = (type: string) => {
    claimRef.current = type;
    setClaimed(type);
    setClaimedType(type);
    goLine("react");
  };
  const cancelPick = () => {
    claimRef.current = null;
    setClaimedType(null);
    goLine("noworries");
  };

  const pct = (n: number, of: number) => `${(n / of) * 100}%`;

  return (
    <main className="tower relative flex h-svh w-full items-center justify-center overflow-hidden bg-black select-none">
      <div ref={camRef} className="tower-cam relative">
        {failed ? (
          // no WebGL: the photo, without the live focus
          <img
            src={assetUrl("/tower/room.jpg")}
            alt=""
            className="h-full w-full"
            style={{ clipPath: `circle(${FRAME_RADIUS * 100}%)` }}
            draggable={false}
          />
        ) : (
          <canvas
            ref={canvasRef}
            className="h-full w-full"
            role="img"
            aria-label={
              coatOpen
                ? "The thumb in the trench coat holds his coat wide open: its lining is hung with rows of thumbs, some wearing rings, some with price tags. The lady thumb beside him is not amused."
                : "Inside the watchtower's lantern room: a desk with a telescope, a thumb in a trench coat and hat sitting on a stool, and beside him, perched on the handrail, a glamorous lady thumb in a fur coat with a purse."
            }
          />
        )}
        {act === "idle" && <LampGlow flicker={lampFlicker} />}
        {/* old film: flicker, scratches, specks, dust in the light, a burnt edge */}
        <FilmOverlay />
        {act === "idle" && (
          <button
            type="button"
            onClick={greet}
            className="tower-thumb absolute cursor-pointer"
            style={{
              left: pct(thumbRect.x, ROOM.width),
              top: pct(thumbRect.y, ROOM.height),
              width: pct(thumbRect.width, ROOM.width),
              height: pct(thumbRect.height, ROOM.height),
            }}
            aria-label="Say hello to the watcher"
          />
        )}
        {act === "idle" && (
          <button
            type="button"
            onClick={greet}
            className="tower-thumb absolute cursor-pointer"
            style={roomRectStyle(ladyRect.layer)}
            aria-label="Say hello to the lady thumb"
          />
        )}
        {act === "idle" && (
          <>
            <button
              type="button"
              className="tower-thumb absolute cursor-pointer"
              style={roomRectStyle(TELESCOPE)}
              onClick={() => {
                sound.click();
                setLooking("telescope");
              }}
              aria-label="Look through the telescope"
            />
            <button
              type="button"
              className="tower-thumb absolute cursor-pointer"
              style={roomRectStyle(DOSSIER)}
              onClick={() => {
                sound.click();
                setLooking("dossier");
              }}
              aria-label="Read the papers on the desk"
            />
            <button
              type="button"
              className="tower-thumb absolute cursor-pointer"
              style={roomRectStyle(LAMP)}
              onClick={() => {
                sound.lampFlicker();
                setLampFlicker((n) => n + 1);
              }}
              aria-label="Tap the lamp"
            />
          </>
        )}
        {act === "idle" && whisper !== null && (
          <SpeechBubble key={whisper} tokens={WHISPERS[whisper].tokens} tip={WHISPERS[whisper].who === "bad" ? HER_WHISPER_TIP : WHISPER_TIP} width={0.17} fontSize={WHISPERS[whisper].fontSize} />
        )}
        {act === "hello" && <SpeechBubble tokens={HELLO} tip={HELLO_TIP} width={0.36} fontSize={20} more />}
        {act === "talk" && talk && (
          <SpeechBubble
            key={`${talk.line}-${talk.page}`}
            tokens={talk.instant ? talk.layout.tokens.map((t) => (t.at === undefined ? t : { ...t, at: 0 })) : talk.layout.tokens}
            tip={talk.layout.tip}
            width={talk.layout.width}
            fontSize={talk.layout.fontSize}
            flip={talk.layout.flip}
            more={talk.typed && panel === null && SCRIPT[talk.line].auto === undefined}
          />
        )}
        {act === "talk" && talk?.layout.over && (
          <SpeechBubble
            key={`${talk.line}-${talk.page}-over`}
            tokens={talk.instant ? talk.layout.over.tokens.map((t) => (t.at === undefined ? t : { ...t, at: 0 })) : talk.layout.over.tokens}
            tip={talk.layout.over.tip}
            width={talk.layout.over.width}
            fontSize={talk.layout.over.fontSize}
          />
        )}
        <Iris ref={irisRef} />
      </div>

      {/* once he has spoken, a click moves him on: skips ahead, turns the page, next line */}
      {act === "hello" && (
        <button type="button" onClick={startTalk} className="absolute inset-0 z-40 cursor-pointer" aria-label="Listen to the watcher" autoFocus />
      )}
      {act === "talk" && panel === null && (
        <button
          type="button"
          onClick={() => advanceRef.current()}
          className="absolute inset-0 z-40 cursor-pointer"
          aria-label={talk && SCRIPT[talk.line].end && talk.typed && talk.page === talk.pages.length - 1 ? "Start the quiz" : "Keep listening"}
          autoFocus
        />
      )}
      {act === "talk" && panel === "choices" && talk && (
        <ReplyCards options={(SCRIPT[talk.line].choices ?? []).map(({ id, label }) => ({ id, label }))} onPick={choose} onHover={sound.click} />
      )}
      {act === "talk" && panel === "picker" && <TypePicker onPick={pickType} onCancel={cancelPick} onHover={sound.click} />}
      <ClaimSlip type={act === "talk" ? claimed : null} onType={(ch) => ch !== " " && sound.clack()} onStamp={sound.click} />
      {/* his words, for screen readers */}
      <p className="sr-only" aria-live="polite">
        {act === "talk" && talk ? `${talk.pages[talk.page].who === "good" ? "Good" : "Bad"} thumb: ${talk.pages[talk.page].text}${talk.layout.over ? ` Bad thumb, at the same time: ${talk.pages[talk.page].over}` : ""}` : ""}
      </p>

      <TelescopeView open={looking === "telescope"} onClose={() => setLooking(null)} onEyeNotice={() => sound.whoosh(0.7)} />
      <Dossier
        open={looking === "dossier"}
        onClose={() => setLooking(null)}
        onType={(ch) => ch !== " " && sound.clack()}
        onCarriageReturn={sound.click}
      />
      <MuteButton />
      <div className="landing-grain" aria-hidden />
      {/* arriving: the door's light fades into the room; leaving: the room fades to black */}
      <div className={`tower-veil tower-veil-${phase} pointer-events-none fixed inset-0 z-50`} aria-hidden />
    </main>
  );
}
