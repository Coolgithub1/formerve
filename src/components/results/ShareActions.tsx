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
        className="cursor-pointer rounded-full bg-white px-5 py-2.5 font-semibold text-black transition hover:scale-105"
      >
        {shared ? "Link copied!" : "Share result"}
      </button>
      <InstagramShareButton result={result} />
      <Link href="/feed" className="rounded-full border border-white/40 px-5 py-2.5 font-semibold transition hover:bg-white/10">
        Take it again
      </Link>
    </div>
  );
}
