// An old-timey speech bubble: a hand-wobbled white blob with a thick ink outline, a hard offset
// shadow and a halftone wash, its tail pointing at whoever is talking. The words pop in a beat
// at a time (timed to the thumb's mustache) and keep bobbing, and the bubble floats.

import { fitFontSize } from "./fitText";

/** The bubble's own drawing space; its tail tip is at TIP. */
const VIEW = { w: 400, h: 300 };
const TIP = { x: 18, y: 292 };

/** The outline: a wobbly ellipse whose lower-left opens into the tail. */
function bubblePath() {
  const cx = 222;
  const cy = 108;
  const rx = 168;
  const ry = 92;
  const points: string[] = [];
  const tailFrom = 112; // degrees, measured clockwise from 3 o'clock (y points down)
  const tailTo = 142;
  for (let deg = 0; deg < 360; deg += 4) {
    if (deg > tailFrom && deg < tailTo) continue;
    const a = (deg * Math.PI) / 180;
    const wobble = 1 + 0.035 * Math.sin(5 * a + 0.6) + 0.02 * Math.sin(11 * a + 2);
    points.push(`${(cx + rx * wobble * Math.cos(a)).toFixed(1)},${(cy + ry * wobble * Math.sin(a)).toFixed(1)}`);
    if (deg === tailFrom - (tailFrom % 4)) points.push(`${TIP.x},${TIP.y}`);
  }
  return `M${points.join(" L")} Z`;
}
const PATH = bubblePath();

/** A piece of what is said and when it appears (seconds from the bubble). A leading space
 * starts a new word; "\n" (with no time) breaks the line. */
export type Token = { text: string; at?: number };

export function SpeechBubble({
  tokens,
  tip,
  width,
  fontSize,
  leaving = false,
  more = false,
  flip = false,
}: {
  tokens: Token[];
  /** Where the tail's tip goes, as fractions of the frame. */
  tip: { x: number; y: number };
  /** The bubble's width, as a fraction of the frame. */
  width: number;
  /** Letter size, as a percentage of the bubble's width; made smaller if the words wouldn't fit. */
  fontSize: number;
  /** Shrinks back into its tail. */
  leaving?: boolean;
  /** A little bouncing arrow: click for more. */
  more?: boolean;
  /** Sits to the speaker's left, its tail at its lower right. */
  flip?: boolean;
}) {
  const height = (width * VIEW.h) / VIEW.w;
  const tailX = flip ? 1 - TIP.x / VIEW.w : TIP.x / VIEW.w;
  const left = tip.x - tailX * width;
  const top = tip.y - (TIP.y / VIEW.h) * height;
  const lines = tokens.map((t) => t.text).join("").split("\n");
  const size = fitFontSize(lines, fontSize);
  let n = 0;

  return (
    <div
      className={`speech-bubble pointer-events-none absolute ${leaving ? "speech-bubble-out" : ""}`}
      style={{
        left: `${left * 100}%`,
        top: `${top * 100}%`,
        width: `${width * 100}%`,
        aspectRatio: `${VIEW.w} / ${VIEW.h}`,
        transformOrigin: `${tailX * 100}% ${(TIP.y / VIEW.h) * 100}%`,
      }}
      aria-live="polite"
    >
      <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} className="absolute inset-0 h-full w-full overflow-visible" style={flip ? { transform: "scaleX(-1)" } : undefined} aria-hidden>
        <defs>
          <pattern id="bubble-dots" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
            <circle cx="3.5" cy="3.5" r="1.1" fill="#000" />
          </pattern>
          <radialGradient id="bubble-paper" cx="0.4" cy="0.35" r="0.8">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#f0f0ec" />
          </radialGradient>
        </defs>
        <path d={PATH} transform="translate(9 10)" fill="#000" />
        <path d={PATH} fill="url(#bubble-paper)" />
        <path d={PATH} fill="url(#bubble-dots)" opacity="0.1" />
        <path d={PATH} fill="none" stroke="#050505" strokeWidth="6" strokeLinejoin="round" />
      </svg>
      <p className="speech-bubble-text absolute" style={{ fontSize: `${size}cqw`, ...(flip && { left: "4%", right: "14%" }) }}>
        <span className="block text-center">
          {tokens.map((token, ti) =>
            token.text === "\n" ? (
              <br key={ti} />
            ) : (
              [...token.text].map((ch, ci) => {
                const at = token.at ?? 0;
                const i = n++;
                return ch === " " ? (
                  <span key={`${ti}-${ci}`} className="speech-bubble-space" />
                ) : (
                  <span
                    key={`${ti}-${ci}`}
                    className="speech-bubble-letter"
                    style={{ animationDelay: `${at}s, ${at + 0.35 + i * 0.07}s`, ["--tilt" as string]: `${i % 2 ? -7 : 6}deg` }}
                  >
                    {ch}
                  </span>
                );
              })
            ),
          )}
        </span>
      </p>
      {more && (
        <span className="speech-bubble-more absolute" aria-hidden>
          ▼
        </span>
      )}
    </div>
  );
}
