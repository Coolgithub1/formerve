"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from "react";
import styles from "./film.module.css";

// A silent-film iris: black closing in on a point ("iris out") or opening out from one ("iris
// in"). The hole is the shape a real iris diaphragm makes: a many-bladed polygon with bowed sides,
// a little out of round, its blades turning as it closes, and soft at the edge because the iris
// sat in front of the lens, out of focus. Drawn on one small canvas, only while it moves or is
// shut; fully open, it is hidden and costs nothing.
//
// Driven through a ref (React 19: `ref` is a plain prop):
//
//   const iris = useRef<IrisHandle>(null);
//   <Iris ref={iris} />                                   // inside the cam div, above the picture
//   await iris.current?.close({ at: { x: 0.42, y: 0.6 } }); // iris out onto his face
//   await iris.current?.close({ at, to: 0.12 });          // ...or stop on a small circle round it
//   await iris.current?.open();                           // iris in again, from where it stopped
//
// Positions and radii are fractions of the cam's width (the cam is square): { x: 0.5, y: 0.5 } is
// the centre, and the frame circle's radius is 0.487. The promises resolve true when the move
// finishes, false if another move (or set) cut it short. With reduced motion a move is a short
// fade instead.

export type IrisPoint = { x: number; y: number };
export type IrisMove = {
  /** The point it closes on, or opens out from. Default: where the last move was, else the centre. */
  at?: IrisPoint;
  /** Default 1400 ms closing, 1100 ms opening. */
  durationMs?: number;
  /** close() only: the radius to stop at (fraction of the width). 0 (default) is fully shut. */
  to?: number;
};
export type IrisHandle = {
  /** Iris out: the hole shrinks onto `at`. */
  close(move?: IrisMove): Promise<boolean>;
  /** Iris in: the hole grows from where it is (or from a point at `at`) until it clears the frame. */
  open(move?: IrisMove): Promise<boolean>;
  /** Jump straight to open or shut (cancels any move). */
  set(state: "open" | "closed", at?: IrisPoint): void;
  /** Where it is: 0 shut … 1 open (the hole's radius over the radius that clears the frame). */
  readonly progress: number;
};

/** The frame circle's radius, as a fraction of the cam's width. */
const FRAME_RADIUS = 0.487;
const MAX_CANVAS = 512;

const easeInOutSine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;

export function Iris({
  ref,
  initial = "open",
  softness = 0.016,
  blades = 11,
  color = "#000",
  onDone,
  className,
}: {
  ref?: Ref<IrisHandle>;
  initial?: "open" | "closed";
  /** Width of the soft edge, as a fraction of the cam's width. */
  softness?: number;
  /** Number of blades in the diaphragm (the hole's sides). */
  blades?: number;
  /** The iris's black. Pure black matches the shader's outside-the-frame black. */
  color?: string;
  /** Called after every completed move, with the state it ended in. */
  onDone?: (state: "open" | "closed") => void;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // the hole: centre and radius (fractions of the width); r >= rOpen(at) means open
  const state = useRef({ at: { x: 0.5, y: 0.5 } as IrisPoint, r: initial === "open" ? Infinity : 0 });
  const anim = useRef<{ raf: number; resolve: (done: boolean) => void } | null>(null);
  const opts = useRef({ softness, blades, color, onDone });
  opts.current = { softness, blades, color, onDone };

  /** The radius that clears the whole frame circle from a hole centred on `at`. */
  const rOpen = (at: IrisPoint) => Math.hypot(at.x - 0.5, at.y - 0.5) + FRAME_RADIUS + opts.current.softness * 2.5 + 0.03;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { at, r } = state.current;
    const open = r >= rOpen(at);
    canvas.style.background = "";
    canvas.classList.toggle(styles.irisHidden, open);
    if (open) return;
    const S = Math.max(64, Math.min(MAX_CANVAS, Math.round(canvas.clientWidth * 0.6)));
    if (canvas.width !== S) canvas.width = canvas.height = S;
    const ctx = canvas.getContext("2d")!;
    const { softness: soft, blades: n, color: black } = opts.current;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, S, S);
    if (r <= 0) return;

    // the hole, drawn far off the canvas so only its blurred shadow lands: that is the soft edge
    // (canvas `filter` would do it too, but not in every browser)
    const cx = at.x * S;
    const cy = at.y * S;
    const R = r * S;
    const blur = soft * S;
    // the blades turn a little as it closes; the hole's own unevenness stays put
    const turn = 0.9 * (1 - Math.min(1, r / FRAME_RADIUS));
    const off = S * 4;
    ctx.globalCompositeOperation = "destination-out";
    ctx.shadowColor = "#000";
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = off;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      // each blade's edge bows outward a touch between the corners
      const side = (a + turn) * (n / (Math.PI * 2));
      const blade = Math.cos(Math.PI * (side - Math.floor(side) - 0.5));
      const bow = 1 - 0.022 * (1 - blade);
      // out of round, as a worn hand-cranked iris is
      const wobble = 1 + 0.011 * Math.sin(3 * a + 1.1) + 0.008 * Math.sin(5 * a + 2.3) + 0.006 * Math.sin(2 * a + 0.4);
      const rr = Math.max(0, R * bow * wobble - blur * 0.35);
      const x = cx + rr * Math.cos(a) - off;
      const y = cy + rr * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
  }, []);

  const cancel = useCallback(() => {
    const a = anim.current;
    if (!a) return;
    anim.current = null;
    cancelAnimationFrame(a.raf);
    a.resolve(false);
  }, []);

  const move = useCallback(
    (to: "open" | "closed", m: IrisMove = {}) => {
      cancel();
      const canvas = canvasRef.current;
      const s = state.current;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const at = m.at ?? s.at;
      // from where it is: re-centring an open or shut iris is free; a part-open one keeps its size
      let r0 = Math.min(s.r, rOpen(s.at));
      if (to === "open" && m.at && s.r <= 0.001) r0 = 0;
      const r1 = to === "open" ? rOpen(at) : Math.max(0, m.to ?? 0);
      s.at = at;
      const duration = reduced ? 220 : (m.durationMs ?? (to === "open" ? 1100 : 1400));

      return new Promise<boolean>((resolve) => {
        if (!canvas) return resolve(false);
        const t0 = performance.now();
        const finish = () => {
          anim.current = null;
          canvas.style.opacity = "";
          s.r = to === "open" ? Infinity : r1;
          draw();
          resolve(true);
          opts.current.onDone?.(to);
        };
        const tick = (now: number) => {
          const p = Math.min(1, (now - t0) / duration);
          if (reduced) {
            // a fade instead: closing fades in the end state; opening fades out what is there
            if (to === "closed") {
              s.r = r1;
              draw();
            }
            canvas.style.opacity = String(to === "closed" ? p : 1 - p);
          } else {
            s.r = r0 + (r1 - r0) * easeInOutSine(p);
            draw();
          }
          if (p >= 1) finish();
          else if (anim.current) anim.current.raf = requestAnimationFrame(tick);
        };
        anim.current = { raf: requestAnimationFrame(tick), resolve };
      });
    },
    [cancel, draw],
  );

  useImperativeHandle(
    ref,
    () => ({
      close: (m) => move("closed", m),
      open: (m) => move("open", m),
      set: (to, at) => {
        cancel();
        if (at) state.current.at = at;
        state.current.r = to === "open" ? Infinity : 0;
        draw();
      },
      get progress() {
        const { at, r } = state.current;
        return Math.min(1, r / rOpen(at));
      },
    }),
    [move, cancel, draw],
  );

  // first paint, and repaint on resize (the canvas follows the cam's size)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    draw();
    const observer = new ResizeObserver(() => draw());
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancel();
    };
  }, [draw, cancel]);

  // starting shut: black from the first paint, before the canvas is drawn
  return (
    <canvas
      ref={canvasRef}
      className={`${styles.iris} ${className ?? ""}`}
      style={initial === "closed" ? { background: color } : undefined}
      aria-hidden
    />
  );
}
