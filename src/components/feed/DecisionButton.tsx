"use client";

import type { Decision } from "@/lib/types";

interface Props {
  decision: Decision;
  enabled: boolean;
  /** Briefly highlights the button after it was chosen (by click or key). */
  chosen: boolean;
  onDecide: (decision: Decision) => void;
  className?: string;
}

const VARIANTS: Record<Decision, { label: string; key: string; icon: string }> = {
  dislike: { label: "Dislike", key: "←", icon: "✕\uFE0E" },
  like: { label: "Like", key: "→", icon: "♥\uFE0E" },
};

// Sits beside the reel (dislike on the left, like on the right, matching the arrow keys).
// The chosen one is inked in while the next reel loads.
export function DecisionButton({ decision, enabled, chosen, onDecide, className = "" }: Props) {
  const v = VARIANTS[decision];
  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <button
        type="button"
        aria-label={v.label}
        disabled={!enabled}
        data-chosen={chosen}
        onClick={() => onDecide(decision)}
        data-perch="button"
        className="flex h-20 w-20 items-center justify-center border-2 border-ink bg-sheet text-4xl transition-all duration-150 enabled:cursor-pointer enabled:hover:bg-ink enabled:hover:text-sheet disabled:cursor-not-allowed data-[chosen=true]:scale-110 data-[chosen=true]:bg-ink data-[chosen=true]:text-sheet"
      >
        {v.icon}
      </button>
      <span className="text-lg leading-none max-sm:hidden">
        {v.label} <kbd className="ml-1 border border-ink px-1.5 text-base">{v.key}</kbd>
      </span>
      {/* phones have no dislike button to explain itself */}
      {decision === "like" && (
        <span className="border border-ink bg-sheet px-2 pt-0.5 text-base leading-tight whitespace-nowrap sm:hidden">Not for you? Scroll up</span>
      )}
    </div>
  );
}
