"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { assetUrl } from "@/lib/assetUrl";
import { gazeFrameIndex, type EyeManifest } from "@/lib/eyes/schedule";

// Landing page: a wall of filmed eyes, all watching the cursor. Each eye shows the frame of its
// footage that looks toward the cursor (see tools/eyes/build.ts), reacts a beat after its
// neighbours, and blinks on its own schedule. Clicking anywhere shuts every eye, then enters
// the quiz.

/** Approximate width of one eye on screen, in px. */
const TARGET_CELL_W = 250;
/** Gap between eyes (the black grid lines). */
const GAP = 6;
/** One blink frame, in ms (the footage is ~30 fps). */
const BLINK_FRAME_MS = 33;
/** How far from an eye the cursor must be (as a share of the screen) to reach the extreme gaze. */
const GAZE_REACH = 0.42;
const IDLE_AFTER_S = 4;

interface EyeSet {
  manifest: EyeManifest;
  sheet: string;
  sheetRows: number;
}

interface CellState {
  el: HTMLDivElement;
  eye: EyeSet;
  mirror: boolean;
  /** Each eye reacts a little late, by its own amount. */
  delayMs: number;
  shown: number;
  pending: number;
  pendingAt: number;
  nextBlinkAt: number;
  blinkStartedAt: number | null;
  center: { x: number; y: number };
  lastFrame: number;
}

/** Deterministic pseudo-random number in [0, 1) for cell i, so layouts are stable. */
const noise = (i: number, salt = 0) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function framePosition(eye: EyeSet, frame: number): string {
  const { sheetCols } = eye.manifest;
  const col = frame % sheetCols;
  const row = Math.floor(frame / sheetCols);
  const x = sheetCols > 1 ? (col / (sheetCols - 1)) * 100 : 0;
  const y = eye.sheetRows > 1 ? (row / (eye.sheetRows - 1)) * 100 : 0;
  return `${x}% ${y}%`;
}

export function EyeWall() {
  const router = useRouter();
  const [eyes, setEyes] = useState<EyeSet[] | null>(null);
  const [grid, setGrid] = useState({ cols: 0, rows: 0 });
  const [closing, setClosing] = useState(false);
  const cellRefs = useRef<(HTMLDivElement | null)[]>([]);
  const closingAtRef = useRef<number | null>(null);

  useEffect(() => {
    router.prefetch("/feed/");
  }, [router]);

  // load every filmed eye listed in public/eyes/index.json
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const names: string[] = await fetch(assetUrl("/eyes/index.json")).then((r) => (r.ok ? r.json() : []));
        const sets = await Promise.all(
          names.map(async (name) => {
            const manifest: EyeManifest = await fetch(assetUrl(`/eyes/${name}/eye.json`)).then((r) => r.json());
            const sheet = assetUrl(`/eyes/${name}/sheet.jpg`);
            await new Promise((resolve) => {
              const img = new Image();
              img.onload = img.onerror = resolve;
              img.src = sheet;
            });
            const frames = manifest.blinkStart + manifest.blinkCount;
            return { manifest, sheet, sheetRows: Math.ceil(frames / manifest.sheetCols) };
          }),
        );
        if (!cancelled) setEyes(sets);
      } catch {
        if (!cancelled) setEyes([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // grid size follows the window
  useEffect(() => {
    const layout = () => {
      const cols = Math.max(3, Math.round(window.innerWidth / TARGET_CELL_W));
      const cellW = (window.innerWidth - GAP * (cols + 1)) / cols;
      const rows = Math.ceil((window.innerHeight - GAP) / (cellW * 0.75 + GAP));
      setGrid({ cols, rows });
    };
    layout();
    window.addEventListener("resize", layout);
    return () => window.removeEventListener("resize", layout);
  }, []);

  // the watching loop
  useEffect(() => {
    if (!eyes?.length || !grid.cols) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now0 = performance.now();
    const cells: CellState[] = cellRefs.current
      .slice(0, grid.cols * grid.rows)
      .map((el, i): CellState | null => {
        if (!el) return null;
        const eye = eyes[(i * 7 + Math.floor(i / grid.cols)) % eyes.length];
        const center = gazeFrameIndex((eye.manifest.gazeCols - 1) / 2, (eye.manifest.gazeRows - 1) / 2);
        return {
          el,
          eye,
          mirror: eyes.length < 4 ? noise(i, 1) > 0.5 : false,
          delayMs: 40 + noise(i, 2) * 260,
          shown: center,
          pending: center,
          pendingAt: now0,
          nextBlinkAt: now0 + 800 + noise(i, 3) * 6000,
          blinkStartedAt: null,
          center: { x: 0, y: 0 },
          lastFrame: -1,
        };
      })
      .filter((c): c is CellState => c !== null);

    const measure = () => {
      for (const c of cells) {
        const r = c.el.getBoundingClientRect();
        c.center = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    };
    measure();
    window.addEventListener("resize", measure);

    let pointer: { x: number; y: number } | null = null;
    let lastMove = -Infinity;
    const onMove = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      lastMove = e.pointerType === "touch" ? performance.now() - (IDLE_AFTER_S - 2) * 1000 : performance.now();
    };
    const onLeave = () => (lastMove = -Infinity);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);

    let frameId = 0;
    const tick = (now: number) => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      const idle = !pointer || (now - lastMove) / 1000 > IDLE_AFTER_S;
      // with nobody there, the eyes follow a slow wandering point instead
      const target = idle
        ? { x: W * (0.5 + 0.38 * Math.sin(now / 2300)), y: H * (0.5 + 0.3 * Math.sin(now / 3100 + 1)) }
        : pointer!;
      const closingAt = closingAtRef.current;

      for (const c of cells) {
        const m = c.eye.manifest;
        let frame: number;

        if (closingAt !== null) {
          // shut: play the blink up to fully closed, then hold it
          const step = Math.floor((now - closingAt - c.delayMs * 0.5) / BLINK_FRAME_MS);
          frame = step < 0 ? c.shown : m.blinkStart + Math.min(step, m.blinkClosed);
        } else if (c.blinkStartedAt !== null) {
          const step = Math.floor((now - c.blinkStartedAt) / BLINK_FRAME_MS);
          if (step >= m.blinkCount) {
            c.blinkStartedAt = null;
            c.nextBlinkAt = now + 2000 + Math.random() * 6000;
            frame = c.shown;
          } else frame = m.blinkStart + step;
        } else {
          const c0 = (m.gazeCols - 1) / 2;
          const r0 = (m.gazeRows - 1) / 2;
          const dx = (target.x - c.center.x) * (c.mirror ? -1 : 1);
          const dy = target.y - c.center.y;
          const col = Math.max(0, Math.min(m.gazeCols - 1, Math.round(c0 + (dx / (W * GAZE_REACH)) * c0)));
          const row = Math.max(0, Math.min(m.gazeRows - 1, Math.round(r0 + (dy / (H * GAZE_REACH)) * r0)));
          const want = gazeFrameIndex(col, row);
          if (want !== c.pending) {
            c.pending = want;
            c.pendingAt = now;
          }
          // eyes move in quick jumps (like real ones), each a beat after the last
          if (c.pending !== c.shown && (reduced || now - c.pendingAt >= c.delayMs)) c.shown = c.pending;
          frame = c.shown;
          if (!reduced && now >= c.nextBlinkAt) c.blinkStartedAt = now;
        }

        if (frame !== c.lastFrame) {
          c.el.style.backgroundPosition = framePosition(c.eye, frame);
          c.lastFrame = frame;
        }
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", measure);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [eyes, grid]);

  const enter = useCallback(() => {
    if (closingAtRef.current !== null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push("/feed/");
      return;
    }
    closingAtRef.current = performance.now();
    setClosing(true);
    setTimeout(() => router.push("/feed/"), 1100);
  }, [router]);

  const count = grid.cols * grid.rows;
  const hasEyes = !!eyes?.length;

  return (
    <main className="eye-wall relative h-svh w-full overflow-hidden select-none">
      <div
        className="absolute inset-0 grid"
        style={{ gridTemplateColumns: `repeat(${grid.cols}, 1fr)`, gap: GAP, padding: GAP, gridAutoRows: "auto" }}
        aria-hidden
      >
        {Array.from({ length: count }, (_, i) => {
          const eye = hasEyes ? eyes![(i * 7 + Math.floor(i / grid.cols)) % eyes!.length] : null;
          const mirror = hasEyes && eyes!.length < 4 && noise(i, 1) > 0.5;
          return (
            <div
              key={i}
              ref={(el) => {
                cellRefs.current[i] = el;
              }}
              className="eye-cell"
              style={
                eye
                  ? {
                      backgroundImage: `url(${eye.sheet})`,
                      backgroundSize: `${eye.manifest.sheetCols * 100}% ${eye.sheetRows * 100}%`,
                      backgroundPosition: framePosition(eye, gazeFrameIndex((eye.manifest.gazeCols - 1) / 2, (eye.manifest.gazeRows - 1) / 2)),
                      transform: mirror ? "scaleX(-1)" : undefined,
                    }
                  : undefined
              }
            />
          );
        })}
      </div>

      <div className="landing-vignette" aria-hidden />
      <div className="landing-grain" aria-hidden />

      <header className="pointer-events-none absolute inset-x-0 top-[7svh] flex justify-center px-6 text-center sm:top-[6svh]">
        <h1 className="landing-headline eye-wall-headline">Do you want to know?</h1>
      </header>

      {/* the whole wall is the way in */}
      <button type="button" onClick={enter} className="eye-wall-enter absolute inset-0 cursor-pointer" aria-label="Enter the quiz" />

      <div className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-500 ${closing ? "opacity-100 delay-500" : "opacity-0"}`} aria-hidden />
    </main>
  );
}
