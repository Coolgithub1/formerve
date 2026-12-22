"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { assetUrl } from "@/lib/assetUrl";
import { sound } from "@/lib/sound";
import { MuteButton } from "@/components/sound/MuteButton";
import { BEAM_ORIGIN, DOOR, FRONT_WALLS, INNER, LANTERN, PHOTO, TOWER, TOWER_FRONT_Y, patrolPoint } from "./panopticonPhoto";

// Landing page: an archival photograph of a panopticon at night. The tower's lantern throws a
// searchlight that follows the cursor (and patrols the galleries when nobody moves); where it
// lands, a circle of the photo is lit up in warm light. The light passes behind the front walls,
// and behind the tower while it sweeps the galleries. Clicking the glowing tower door floods the
// screen with its light and takes you up into the tower (see components/tower).
//
// Every light is drawn in the photo's own pixel coordinates (see panopticonPhoto.ts), on layers
// the same size as the photo, so it stays on the architecture at any window size.

/** How fast the beam catches up with the cursor (higher = snappier). Low enough to feel heavy. */
const FOLLOW_RATE = 5;
/** Half-angle of the beam's cone, in radians. */
const SPREAD = 0.06;
/** Seconds without mouse movement before the beam goes back on patrol. */
const IDLE_AFTER = 3.5;
/** Radius of the lit circle where the beam lands, in photo pixels (it grows a little with distance). */
const POOL_RADIUS = 110;
/** Brightened and warmed (a 45% sepia at 1.7× brightness), for the photo inside the lit circle. */
const LAMPLIGHT = "1.236 0.588 0.145 0 0  0.267 1.46 0.129 0 0  0.207 0.408 1.035 0 0  0 0 0 1 0";

const { width: W, height: H } = PHOTO;
type Point = { x: number; y: number };
const DOOR_CENTER = { x: (DOOR.x0 + DOOR.x1) / 2, y: (DOOR.y0 + DOOR.y1) / 2 };
const DOOR_R = (DOOR.x1 - DOOR.x0) / 2;
/** The arched door outline: straight sides, a semicircle on top. */
const DOOR_PATH = `M${DOOR.x0} ${DOOR.y1} L${DOOR.x0} ${DOOR.y0 + DOOR_R} A${DOOR_R} ${DOOR_R} 0 0 1 ${DOOR.x1} ${DOOR.y0 + DOOR_R} L${DOOR.x1} ${DOOR.y1} Z`;

export function PanopticonLanding() {
  const router = useRouter();
  const printRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<SVGCircleElement>(null);
  const beamRef = useRef<SVGPolygonElement>(null);
  const coreRef = useRef<SVGPolygonElement>(null);
  const gradRef = useRef<SVGLinearGradientElement>(null);
  const glowRef = useRef<SVGCircleElement>(null);
  const enteringRef = useRef(false);
  const [entering, setEntering] = useState<{ at: Point; open: boolean } | null>(null);

  useEffect(() => {
    router.prefetch("/tower/");
  }, [router]);

  // ---------- sound: the night starts on the first gesture (browsers block audio before one) ----------
  useEffect(() => {
    if (sound.unlocked) {
      sound.startNight(); // back from the tower: already unlocked
      return;
    }
    const begin = () => {
      sound.unlock();
      sound.startNight();
      window.removeEventListener("pointerdown", begin);
      window.removeEventListener("keydown", begin);
    };
    window.addEventListener("pointerdown", begin);
    window.addEventListener("keydown", begin);
    return () => {
      window.removeEventListener("pointerdown", begin);
      window.removeEventListener("keydown", begin);
    };
  }, []);

  // ---------- the searchlight loop ----------
  useEffect(() => {
    const print = printRef.current;
    if (!print) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // the tower's silhouette in each mask; it hides the light only while the beam is behind it
    const towerOccluders = [...print.querySelectorAll<SVGPolygonElement>("[data-occluder=tower]")];
    let towerShown = -1;

    let pointer: Point | null = null;
    let lastMove = -Infinity;
    /** Window pixels → photo pixels, kept inside the photograph (never on the white border). */
    const toPhoto = (clientX: number, clientY: number): Point => {
      const r = print.getBoundingClientRect();
      const x = ((clientX - r.left) / r.width) * W;
      const y = ((clientY - r.top) / r.height) * H;
      return {
        x: Math.min(INNER.x1 - 10, Math.max(INNER.x0 + 10, x)),
        y: Math.min(INNER.y1 - 10, Math.max(INNER.y0 + 10, y)),
      };
    };
    const onMove = (e: PointerEvent) => {
      pointer = toPhoto(e.clientX, e.clientY);
      // touch has no hover: follow a tap briefly, then go back on patrol
      lastMove = e.pointerType === "touch" ? performance.now() - (IDLE_AFTER - 1.5) * 1000 : performance.now();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", onMove);

    let patrolT = 2; // start the patrol on the right-hand gallery, not on the tower itself
    let current: Point = patrolPoint(patrolT);
    let last = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      let target: Point;
      if (enteringRef.current) target = DOOR_CENTER;
      else if (pointer && (now - lastMove) / 1000 < IDLE_AFTER) target = pointer;
      else {
        if (!reduced) patrolT += dt;
        target = patrolPoint(patrolT);
      }
      const k = reduced ? 1 : 1 - Math.exp(-FOLLOW_RATE * dt);
      current = { x: current.x + (target.x - current.x) * k, y: current.y + (target.y - current.y) * k };

      // the cone, from the lantern to where the beam lands
      const o = BEAM_ORIGIN;
      const dx = current.x - o.x;
      const dy = current.y - o.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / len;
      const uy = dy / len;
      const half = Math.max(16, len * Math.tan(SPREAD));
      const cone = (w: number) =>
        `${o.x},${o.y} ${current.x - uy * w},${current.y + ux * w} ${current.x + uy * w},${current.y - ux * w}`;
      beamRef.current?.setAttribute("points", cone(half));
      coreRef.current?.setAttribute("points", cone(half * 0.3));
      const g = gradRef.current;
      if (g) {
        g.setAttribute("x1", String(o.x));
        g.setAttribute("y1", String(o.y));
        g.setAttribute("x2", String(current.x));
        g.setAttribute("y2", String(current.y));
      }

      // where it lands, a circle of the photo shows brightened, in warm light
      const pool = Math.max(POOL_RADIUS, half * 5);
      for (const el of [spotRef.current, glowRef.current]) {
        el?.setAttribute("cx", String(current.x));
        el?.setAttribute("cy", String(current.y));
        el?.setAttribute("r", String(pool));
      }
      // behind the tower while on the galleries; in front of it on the yard (eased over 30px)
      const behind = Math.round(Math.min(1, Math.max(0, (TOWER_FRONT_Y - current.y) / 30)) * 20) / 20;
      if (behind !== towerShown) {
        towerShown = behind;
        for (const el of towerOccluders) el.setAttribute("opacity", String(behind));
      }

      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
    };
  }, []);

  // ---------- entering through the door ----------
  const enter = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (enteringRef.current) return;
      sound.unlock();
      sound.doorCreak();
      const r = printRef.current?.getBoundingClientRect();
      const at = r
        ? { x: r.left + (DOOR_CENTER.x / W) * r.width, y: r.top + (DOOR_CENTER.y / H) * r.height }
        : { x: window.innerWidth / 2, y: window.innerHeight * 0.7 };
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        router.push("/tower/");
        return;
      }
      enteringRef.current = true; // the beam swings onto the door
      setEntering({ at, open: false });
      requestAnimationFrame(() => requestAnimationFrame(() => setEntering({ at, open: true })));
      setTimeout(() => router.push("/tower/"), 850);
    },
    [router],
  );

  const photo = assetUrl("/landing/panopticon.jpg");
  const innerClip = `inset(${(INNER.y0 / H) * 100}% ${100 - (INNER.x1 / W) * 100}% ${100 - (INNER.y1 / H) * 100}% ${(INNER.x0 / W) * 100}%)`;

  return (
    <main className="landing relative flex h-svh w-full flex-col items-center justify-center overflow-hidden select-none">
      {/* headline, stamped over the top edge of the print: the only text on the page */}
      <h1 className="landing-headline pano-headline pointer-events-none relative z-10">Do you want to know?</h1>

      <div ref={printRef} className="pano-print relative">
        {/* the photograph, graded down to night */}
        <img src={photo} alt="" className="pano-photo absolute inset-0 h-full w-full" draggable={false} />
        <div className="pano-night absolute inset-0" style={{ clipPath: innerClip }} aria-hidden />

        {/* the same photograph brightened and warm, seen only in the lit circle (minus whatever
            stands in front of the light) */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden
        >
          <defs>
            <filter id="pano-lamplight" colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={LAMPLIGHT} />
            </filter>
            <radialGradient id="pano-spot">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.55" stopColor="#fff" />
              <stop offset="0.8" stopColor="#fff" stopOpacity="0.5" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <mask id="pano-spot-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
              <circle ref={spotRef} r="0" fill="url(#pano-spot)" />
              <Occluders />
            </mask>
            <mask id="pano-occlude" maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
              <rect width={W} height={H} fill="#fff" />
              <Occluders />
            </mask>
          </defs>
          <image
            href={photo}
            x="0"
            y="0"
            width={W}
            height={H}
            preserveAspectRatio="none"
            filter="url(#pano-lamplight)"
            mask="url(#pano-spot-mask)"
            clipPath="url(#pano-inner)"
          />
        </svg>

        {/* the lantern, the beam and the door, as light added on top */}
        <svg
          className="pano-lights pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="An old photograph of a panopticon at night: galleries of cells around a central watchtower whose searchlight follows your cursor."
        >
          <defs>
            <linearGradient ref={gradRef} id="pano-beam" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#fff2cf" stopOpacity="0.55" />
              <stop offset="0.75" stopColor="#ffd58a" stopOpacity="0.16" />
              <stop offset="1" stopColor="#ffd58a" stopOpacity="0.08" />
            </linearGradient>
            <radialGradient id="pano-pool">
              <stop offset="0" stopColor="#ffd9a0" stopOpacity="0.35" />
              <stop offset="0.6" stopColor="#ffc070" stopOpacity="0.14" />
              <stop offset="1" stopColor="#ffc070" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="pano-halo">
              <stop offset="0" stopColor="#ffe3a8" stopOpacity="0.75" />
              <stop offset="0.35" stopColor="#ffc46e" stopOpacity="0.25" />
              <stop offset="1" stopColor="#ffc46e" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="pano-door" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffe9b8" />
              <stop offset="1" stopColor="#ffb04a" />
            </linearGradient>
            <filter id="pano-soft" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.5" />
            </filter>
            <filter id="pano-beam-blur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
            <clipPath id="pano-inner">
              <rect x={INNER.x0} y={INNER.y0} width={INNER.x1 - INNER.x0} height={INNER.y1 - INNER.y0} />
            </clipPath>
          </defs>

          <g clipPath="url(#pano-inner)">
            {/* lantern: lit glass and its halo */}
            <circle cx={BEAM_ORIGIN.x} cy={BEAM_ORIGIN.y} r="120" fill="url(#pano-halo)" />
            <rect
              x={LANTERN.x0 + 4}
              y={LANTERN.y0 + 4}
              width={LANTERN.x1 - LANTERN.x0 - 8}
              height={LANTERN.y1 - LANTERN.y0 - 8}
              rx="3"
              fill="#ffd98f"
              opacity="0.8"
              filter="url(#pano-soft)"
            />

            {/* searchlight, and a warm haze over the lit circle, both behind the tower and walls */}
            <g mask="url(#pano-occlude)">
              <polygon ref={beamRef} fill="url(#pano-beam)" filter="url(#pano-beam-blur)" />
              <polygon ref={coreRef} fill="url(#pano-beam)" opacity="0.7" />
              <circle ref={glowRef} r="0" fill="url(#pano-pool)" />
            </g>
          </g>

          {/* door: glowing, pulsing, brightest under the cursor; it is the way in */}
          <a href={assetUrl("/tower/")} className="door-link" aria-label="Enter the tower" onClick={enter}>
            <ellipse className="door-spill" cx={DOOR_CENTER.x} cy={DOOR.y1 + 7} rx="70" ry="12" fill="url(#pano-halo)" />
            <circle className="door-halo" cx={DOOR_CENTER.x} cy={DOOR_CENTER.y} r="70" fill="url(#pano-halo)" />
            <path className="door-shape" d={DOOR_PATH} fill="url(#pano-door)" opacity="0.9" />
            <path className="door-outline" d={DOOR_PATH} fill="none" stroke="#ffe9b8" strokeWidth="1" opacity="0.6" />
            {/* a hit area larger than the door itself */}
            <rect x={DOOR.x0 - 22} y={DOOR.y0 - 18} width={DOOR.x1 - DOOR.x0 + 44} height={DOOR.y1 - DOOR.y0 + 34} fill="#000" fillOpacity="0" style={{ pointerEvents: "all" }} />
          </a>
        </svg>
      </div>

      <div className="landing-vignette" aria-hidden />
      <div className="landing-grain" aria-hidden />

      <MuteButton />

      {/* the door's light filling the screen on the way in */}
      {entering && (
        <div
          className="landing-enter fixed inset-0 z-50"
          style={{
            clipPath: `circle(${entering.open ? "160vmax" : "0px"} at ${entering.at.x}px ${entering.at.y}px)`,
            background: `radial-gradient(circle at ${entering.at.x}px ${entering.at.y}px, #fff4d6 0%, #ffcf7a 10%, #8a5420 30%, #0b0806 65%)`,
          }}
          aria-hidden
        />
      )}

      {/* ink texture for the red letterpress headline */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <filter id="ink">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale="3" xChannelSelector="R" yChannelSelector="G" result="warped" />
          <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="1" seed="7" result="grain" />
          {/* mostly solid ink, with sparse worn spots where the noise peaks */}
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -9 0 0 0 6.2" result="holes" />
          <feComposite in="warped" in2="holes" operator="in" />
        </filter>
      </svg>
    </main>
  );
}

/** What stands between the light and the viewer, drawn black inside a mask to hide the light. */
function Occluders() {
  return (
    <>
      {FRONT_WALLS.map((points) => (
        // the stroke grows each shape by a couple of pixels, so no light shows along its edges
        <polygon key={points} points={points} fill="#000" stroke="#000" strokeWidth="5" strokeLinejoin="round" />
      ))}
      <polygon data-occluder="tower" points={TOWER} fill="#000" stroke="#000" strokeWidth="5" strokeLinejoin="round" opacity="0" />
    </>
  );
}
