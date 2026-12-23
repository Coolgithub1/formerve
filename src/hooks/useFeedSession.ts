"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AxisEstimate, Clip, Decision, Reaction } from "@/lib/types";
import { feedSource } from "@/lib/feed";
import { resultsUrl } from "@/lib/shareLink";
import { saveEvidence } from "@/lib/ownEvidence";
import { markOwnResult } from "@/lib/claimedType";
import type { StopProgress } from "@/lib/algorithm/stopping";
import type { WatchStats } from "@/components/feed/ReelPlayer";

/**
 * Drives the feed:
 *   loading -> deciding -> submitting -> deciding (next reel) ... -> done
 * Like/dislike work as soon as a reel appears.
 */
export type FeedPhase = "loading" | "deciding" | "submitting" | "done" | "error";

/** Minimum time the exit animation gets before the next reel slides in. */
const EXIT_ANIMATION_MS = 280;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the live panel shows: the current estimate, the one before it, and the reaction that caused the change. */
export interface LiveEstimate {
  estimate: AxisEstimate;
  previous: AxisEstimate | null;
  lastReaction: { title: string; decision: Decision } | null;
}

export function useFeedSession() {
  const router = useRouter();
  const [phase, setPhaseState] = useState<FeedPhase>("loading");
  const [clip, setClip] = useState<Clip | null>(null);
  const [upcoming, setUpcoming] = useState<Clip[]>([]);
  const [position, setPosition] = useState(0);
  const [lastDecision, setLastDecision] = useState<Decision | null>(null);
  const [live, setLive] = useState<LiveEstimate | null>(null);
  const [progress, setProgress] = useState<StopProgress>({ fraction: 0, settled: 0 });

  /** Every reaction this session, for the watcher's running commentary. */
  const [reactions, setReactions] = useState<Reaction[]>([]);

  // Refs mirror state for handlers that must not act on stale values (key spam, double submits).
  const phaseRef = useRef<FeedPhase>("loading");
  const sessionIdRef = useRef<string | null>(null);
  const shownAtRef = useRef(0);
  const startedRef = useRef(false);
  const pendingReactionRef = useRef<LiveEstimate["lastReaction"]>(null);
  const watchRef = useRef<WatchStats>({ watchedSec: 0, durationSec: 0 });

  const setPhase = useCallback((next: FeedPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const loadNext = useCallback(async () => {
    const sessionId = sessionIdRef.current!;
    const result = await feedSource.nextClip(sessionId);
    if (result.done) {
      setPhase("done");
      const final = await feedSource.getResult(sessionId);
      if (final) {
        markOwnResult(final.type.code);
        saveEvidence(resultsUrl(final), await feedSource.getEvidence(sessionId));
      }
      router.push(final ? resultsUrl(final) : "/");
      return;
    }
    const lastReaction = pendingReactionRef.current;
    pendingReactionRef.current = null;
    setLive((prev) => ({ estimate: result.estimate, previous: prev?.estimate ?? null, lastReaction }));
    setProgress(result.progress);
    setClip(result.clip);
    setUpcoming(result.upcoming);
    setPosition(result.position);
    setLastDecision(null);
    shownAtRef.current = performance.now();
    setPhase("deciding");
  }, [router, setPhase]);

  const start = useCallback(async () => {
    setPhase("loading");
    setLive(null);
    setReactions([]);
    setProgress({ fraction: 0, settled: 0 });
    try {
      sessionIdRef.current = await feedSource.startSession();
      await loadNext();
    } catch (err) {
      console.error(err);
      setPhase("error");
    }
  }, [loadNext, setPhase]);

  useEffect(() => {
    // Guard against React StrictMode running effects twice in dev.
    if (startedRef.current) return;
    startedRef.current = true;
    start();
  }, [start]);

  const decide = useCallback(
    async (decision: Decision) => {
      if (phaseRef.current !== "deciding" || !clip) return;
      setPhase("submitting");
      setLastDecision(decision);
      pendingReactionRef.current = { title: clip.title, decision };
      const reaction: Reaction = {
        clipId: clip.id,
        decision,
        reactionMs: Math.round(performance.now() - shownAtRef.current),
        position,
        ...watchFractionOf(watchRef.current),
      };
      setReactions((all) => [...all, reaction]);
      try {
        await Promise.all([feedSource.sendReaction(sessionIdRef.current!, reaction), delay(EXIT_ANIMATION_MS)]);
        await loadNext();
      } catch (err) {
        console.error(err);
        setPhase("error");
      }
    },
    [clip, position, loadNext, setPhase],
  );

  return {
    phase,
    clip,
    upcoming,
    position,
    progress,
    watchRef,
    lastDecision,
    live,
    reactions,
    decide,
    retry: start,
  };
}

/** Plays watched (e.g. 1.5 = one and a half times), or nothing when the clip's length is unknown. */
function watchFractionOf({ watchedSec, durationSec }: WatchStats): { watchFraction?: number } {
  if (!(durationSec > 0)) return {};
  return { watchFraction: Math.round((watchedSec / durationSec) * 100) / 100 };
}
