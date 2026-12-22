"use client";

import { useEffect, useRef, useState } from "react";
import {
  BLINK_BEEP,
  BLINK_CUE_MS,
  END_MS,
  START_BEEP,
  TICK_BEEP,
  blinkCueTimes,
  gazeSteps,
} from "@/lib/eyes/schedule";

const COUNTDOWN_S = 5;

type Phase = "intro" | "countdown" | "running" | "done";

// Runs the filming schedule. The Web Audio clock drives both the beeps and the dot, so what
// the phone records lines up with src/lib/eyes/schedule.ts to within a few milliseconds.
export function RecordingGuide() {
  const [phase, setPhase] = useState<Phase>("intro");
  const dotRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLParagraphElement>(null);
  const audioRef = useRef<AudioContext | null>(null);

  useEffect(() => () => void audioRef.current?.close(), []);

  async function start() {
    const audio = new AudioContext();
    audioRef.current = audio;
    await audio.resume();
    document.documentElement.requestFullscreen?.().catch(() => {});

    const beep = (atS: number, { hz, ms }: { hz: number; ms: number }) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, atS);
      gain.gain.linearRampToValueAtTime(0.5, atS + 0.005);
      gain.gain.setValueAtTime(0.5, atS + ms / 1000 - 0.01);
      gain.gain.linearRampToValueAtTime(0, atS + ms / 1000);
      osc.connect(gain).connect(audio.destination);
      osc.start(atS);
      osc.stop(atS + ms / 1000 + 0.02);
    };

    const zero = audio.currentTime + COUNTDOWN_S; // time of the start beep, in audio-clock seconds
    const steps = gazeSteps();
    const cues = blinkCueTimes();
    beep(zero, START_BEEP);
    for (const s of steps) beep(zero + s.atMs / 1000, TICK_BEEP);
    for (const c of cues) beep(zero + c / 1000, BLINK_BEEP);
    beep(zero + END_MS / 1000, { hz: 520, ms: 150 });
    beep(zero + END_MS / 1000 + 0.25, { hz: 520, ms: 150 });

    setPhase("countdown");
    const frame = () => {
      const t = (audio.currentTime - zero) * 1000; // ms since the start beep (negative = counting down)
      const dot = dotRef.current;
      const label = labelRef.current;
      if (t < 0) {
        if (label) label.textContent = `Hold still · ${Math.ceil(-t / 1000)}`;
        if (dot) dot.style.opacity = "0";
      } else if (t < END_MS) {
        setPhase((p) => (p === "running" ? p : "running"));
        let x = 0.5;
        let y = 0.5;
        let red = false;
        const step = [...steps].reverse().find((s) => t >= s.atMs);
        if (step && t < cues[0] - 1500) {
          x = step.x;
          y = step.y;
        }
        if (cues.some((c) => t >= c && t < c + BLINK_CUE_MS)) red = true;
        if (dot) {
          dot.style.opacity = t < steps[0].atMs ? "0" : "1";
          dot.style.left = `${x * 100}%`;
          dot.style.top = `${y * 100}%`;
          dot.dataset.red = String(red);
        }
        if (label) label.textContent = t >= cues[0] - 1500 ? "Look at the dot · blink each time it turns red" : "";
      } else {
        setPhase("done");
        document.exitFullscreen?.().catch(() => {});
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  if (phase === "intro") {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-5 p-8 text-lg leading-snug">
        <h1 className="text-4xl leading-none">Film an eye for the eye wall</h1>
        <ol className="list-decimal space-y-2 pl-5 opacity-85">
          <li>Sit in front of this screen in even, bright light (face a window or lamp; no light behind you).</li>
          <li>Put your phone on a stand just below the screen, about 15–25 cm from one eye, filming that eye in landscape. Fill the frame with the eye and a little skin around it.</li>
          <li>Rest your chin on something so your head can&apos;t move. Only your eyes move.</li>
          <li>Start recording on the phone (with sound), then press Start below.</li>
          <li>Follow the white dot with your eyes. At the end, look at the middle dot and blink once each time it turns red.</li>
          <li>Stop recording after the double beep (about 70 seconds). See <code>data/EYES.md</code> for processing.</li>
        </ol>
        <button onClick={start} className="mt-2 w-fit cursor-pointer border-2 border-ink bg-ink px-6 py-3 text-xl text-sheet hover:bg-sheet hover:text-ink">
          Start
        </button>
      </main>
    );
  }

  return (
    <main className="fixed inset-0 cursor-none bg-black text-white">
      <div
        ref={dotRef}
        className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow-[0_0_0_6px_rgba(255,255,255,0.15)] data-[red=true]:bg-red-500"
      />
      <p ref={labelRef} className="absolute inset-x-0 bottom-8 text-center text-sm opacity-60" />
      {phase === "done" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black text-center">
          <p className="text-xl">Done. Stop recording.</p>
          <button onClick={() => setPhase("intro")} className="cursor-pointer border-2 border-white px-5 py-2 text-lg">
            Record another
          </button>
        </div>
      )}
    </main>
  );
}
