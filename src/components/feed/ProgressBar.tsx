import { CONFIDENCE_TARGET } from "@/lib/config";
import { ReceiptBar } from "@/components/receipt/StatRow";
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
      <ReceiptBar from={0} to={progress.fraction * 100} />
      <p className="mt-2 text-center text-lg leading-none max-sm:text-base max-sm:leading-none max-sm:whitespace-nowrap" title={`A letter counts once it's ${Math.round(CONFIDENCE_TARGET * 100)}% sure`}>
        Reel {current + 1} · {progress.settled} of 4 <span className="max-[359px]:hidden">letters</span> sure
      </p>
    </div>
  );
}
