import type { ReelEvidence } from "@/lib/algorithm/evidence";

// The reel-by-reel evidence stays in this browser tab, for whoever took the quiz. It isn't in the
// results link: sharing a result shouldn't tell people which reels you liked.

const KEY = "scrollmi-evidence";

/** Called as the quiz ends. `url` is the results link the evidence belongs to. */
export function saveEvidence(url: string, reels: ReelEvidence[]): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ result: url.split("?")[1], reels }));
  } catch {
    // storage disabled or full: the results page shows its shorter analysis
  }
}

/** The evidence behind this result, or null when it's someone else's (or an older) link. */
export function loadEvidence(query: string): ReelEvidence[] | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null");
    if (!saved || !Array.isArray(saved.reels) || saved.reels.length === 0) return null;
    return new URLSearchParams(saved.result).toString() === new URLSearchParams(query).toString() ? saved.reels : null;
  } catch {
    return null;
  }
}
