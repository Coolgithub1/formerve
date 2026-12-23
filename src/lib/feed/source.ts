import type { AxisEstimate, Clip, PersonalityResult, Reaction } from "@/lib/types";
import type { ReelEvidence } from "@/lib/algorithm/evidence";
import type { StopProgress } from "@/lib/algorithm/stopping";

export type NextClipResult =
  | {
      done: false;
      clip: Clip;
      position: number;
      upcoming: Clip[];
      /** Estimate after all reactions so far; drives the live panel beside the feed. */
      estimate: AxisEstimate;
      /** How close the quiz is to stopping (each letter settled = sure enough, or precisely in the middle). */
      progress: StopProgress;
    }
  | { done: true };

/**
 * Where the feed gets its clips. Today the only implementation runs in the browser
 * (localSource); a server-backed one can be added later without touching the UI.
 */
export interface FeedSource {
  startSession(): Promise<string>;
  nextClip(sessionId: string): Promise<NextClipResult>;
  sendReaction(sessionId: string, reaction: Reaction): Promise<void>;
  /** null when the session doesn't exist or has no reactions. */
  getResult(sessionId: string): Promise<PersonalityResult | null>;
  /** What each reel did to the estimate, for the analysis on the results page. */
  getEvidence(sessionId: string): Promise<ReelEvidence[]>;
}
