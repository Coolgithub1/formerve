import { CONFIDENCE_TARGET } from "@/lib/config";
import type { StopProgress } from "@/lib/algorithm/stopping";

interface Props {
  /** 0-based index of the reel on screen (= number already decided). */
  current: number;
  progress: StopProgress;
}

// The number of reels isn't fixed: the quiz ends once every letter is settled (at least
// CONFIDENCE_TARGET sure, or precisely in the middle). The bar fills as letters get there.
export function ProgressBar({ current, progress }: Props) {
  return (
    <div className="w-full">
      <div className="h-1 w-full overflow-hidden rounded bg-white/10">
        <div
          className="h-full rounded bg-white transition-[width] duration-300"
          style={{ width: `${progress.fraction * 100}%` }}
        />
      </div>
      <p className="mt-2 text-center text-sm opacity-60" title={`A letter counts once it's ${Math.round(CONFIDENCE_TARGET * 100)}% sure`}>
        Reel {current + 1} · {progress.settled} of 4 letters sure
      </p>
    </div>
  );
}
