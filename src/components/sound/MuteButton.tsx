"use client";

import { useSyncExternalStore } from "react";
import { sound } from "@/lib/sound";

/**
 * A small square speaker button, fixed bottom-left, that mutes/unmutes all of ScrollMi's sound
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
      className={`fixed bottom-4 left-4 z-40 flex h-9 w-9 items-center justify-center border-2 border-ink bg-sheet text-ink transition-colors duration-150 hover:bg-ink hover:text-sheet ${className}`}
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
