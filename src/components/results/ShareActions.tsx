import Link from "next/link";
import type { PersonalityResult } from "@/lib/types";
import { InstagramShareButton } from "./InstagramShareButton";

// What to do with the result: copy its link, make a story of the receipt, or go again.
export function ShareActions({ result, onShare, shared }: { result: PersonalityResult; onShare: () => void; shared: boolean }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <button
        type="button"
        onClick={onShare}
        className="cursor-pointer border-2 border-ink px-5 py-2 text-xl leading-tight transition-colors bg-ink text-sheet hover:bg-sheet hover:text-ink"
      >
        {shared ? "Link copied!" : "Share result"}
      </button>
      <InstagramShareButton result={result} />
      <Link href="/feed" className="cursor-pointer border-2 border-ink px-5 py-2 text-xl leading-tight transition-colors bg-sheet hover:bg-ink hover:text-sheet">
        Take it again
      </Link>
    </div>
  );
}
