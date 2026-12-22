"use client";

import { useSyncExternalStore } from "react";
import { sound } from "@/lib/sound";

/**
 * A small round speaker button, fixed bottom-left, that mutes/unmutes all of ScrollMi's sound
 * (the choice is remembered). Icon only. Clicking it also unlocks audio, since it's a user gesture.
 */
export function MuteButton({ className = "" }: { className?: string }) {
  const muted = useSyncExternalStore(sound.subscribe, () => sound.muted, () => false);
  return (
    <button
      type="button"
      onClick={() => {
        sound.unlock();
        sound.setMuted(!muted);
      }}
      aria-label={muted ? "Unmute sound" : "Mute sound"}
      aria-pressed={muted}
      title={muted ? "Unmute sound" : "Mute sound"}
      className={`fixed bottom-4 left-4 z-40 flex h-9 w-9 items-center justify-center rounded-full border border-[#d8c08f]/35 bg-[#1b130b]/55 text-[#e9d6ad]/75 shadow-[0_1px_6px_rgba(0,0,0,0.45)] backdrop-blur-[2px] transition-colors duration-200 hover:border-[#d8c08f]/70 hover:text-[#f6e6c2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e9d6ad]/80 ${className}`}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fillOpacity="0.25" />
        {muted ? (
          <path d="M16 9.5l5 5M21 9.5l-5 5" />
        ) : (
          <>
            <path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
            <path d="M18.2 6.6a7.6 7.6 0 0 1 0 10.8" />
          </>
        )}
      </svg>
    </button>
  );
}
