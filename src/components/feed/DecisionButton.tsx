"use client";

import type { Decision } from "@/lib/types";

interface Props {
  decision: Decision;
  enabled: boolean;
  /** Briefly highlights the button after it was chosen (by click or key). */
  chosen: boolean;
  onDecide: (decision: Decision) => void;
}

const VARIANTS: Record<Decision, { label: string; key: string; icon: string }> = {
  dislike: { label: "Dislike", key: "←", icon: "✕\uFE0E" },
  like: { label: "Like", key: "→", icon: "♥\uFE0E" },
};

// Sits beside the reel (dislike on the left, like on the right, matching the arrow keys).
// The chosen one is inked in while the next reel loads.
export function DecisionButton({ decision, enabled, chosen, onDecide }: Props) {
  const v = VARIANTS[decision];
  return (
    <div className="flex flex-col items-center gap-2">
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
      <span className="text-lg leading-none">
        {v.label} <kbd className="ml-1 border border-ink px-1.5 text-base">{v.key}</kbd>
      </span>
    </div>
  );
}
