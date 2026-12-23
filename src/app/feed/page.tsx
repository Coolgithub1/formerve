"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useFeedSession } from "@/hooks/useFeedSession";
import { useScrollOn } from "@/hooks/useScrollOn";
import { useKeyboardControls } from "@/hooks/useKeyboardControls";
import { usePreloadClips } from "@/hooks/usePreloadClips";
import { ReelPlayer } from "@/components/feed/ReelPlayer";
import { DecisionButton } from "@/components/feed/DecisionButton";
import { ProgressBar } from "@/components/feed/ProgressBar";
import { LiveTypePanel } from "@/components/feed/LiveTypePanel";
import { ScrollBuddy } from "@/components/buddy/ScrollBuddy";
import { sound } from "@/lib/sound";
import type { Decision } from "@/lib/types";

// Layouts:
// - Desktop (landscape): 9:16 reel in the middle, dislike left, like right, live panel beside it.
// - Phone: the reel fills the screen. Scrolling up past it is a dislike; one button, like, sits on
//   top of it. No live panel.
// - Portrait screens from tablet size up (e.g. a gallery kiosk): bigger reel, live panel below.
export default function FeedPage() {
  const feed = useFeedSession();
  // one switch for everything: the reels and the watcher's babble (and the tower remembers it)
  const muted = useSyncExternalStore(sound.subscribe, () => sound.muted, () => false);
  const [showLive, setShowLive] = useState(true);
  const toggleMute = useCallback(() => {
    sound.unlock();
    sound.setMuted(!sound.muted);
  }, []);
  const { decide } = feed;
  const flick = useCallback(
    (decision: Decision) => {
      sound.unlock(); // browsers only allow sound from a click or key press
      decide(decision);
    },
    [decide],
  );

  useKeyboardControls({ enabled: feed.phase === "deciding", onDecide: flick, onToggleMute: toggleMute });
  usePreloadClips(feed.upcoming);

  const canDecide = feed.phase === "deciding";
  const scrollOn = useScrollOn({ enabled: canDecide, onScrollOn: () => flick("dislike") });
  const exiting = feed.phase === "submitting" ? feed.lastDecision : null;

  const livePanel = (className?: string) =>
    showLive ? (
      <LiveTypePanel live={feed.live} position={feed.position} onHide={() => setShowLive(false)} className={className} />
    ) : (
      <button
        type="button"
        onClick={() => setShowLive(true)}
        className="cursor-pointer border-2 border-ink bg-sheet px-4 py-1.5 text-lg leading-tight hover:bg-ink hover:text-sheet"
      >
        Show live type
      </button>
    );

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 p-6 max-sm:select-none">
      <div className="w-[min(45vh,420px)] max-sm:pointer-events-none max-sm:fixed max-sm:top-[max(0.75rem,env(safe-area-inset-top))] max-sm:right-[7.25rem] max-sm:left-3 max-sm:z-20 max-sm:w-auto max-sm:border-2 max-sm:border-ink max-sm:bg-sheet max-sm:px-2.5 max-sm:pt-2 max-sm:pb-1">
        <ProgressBar current={feed.position} progress={feed.progress} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-5">
        {/* on phones scrolling does this; the button stays for screen readers */}
        <DecisionButton decision="dislike" className="max-sm:sr-only" enabled={canDecide} chosen={exiting === "dislike"} onDecide={flick} />

        <div
          data-keep-clear="reel"
          {...scrollOn}
          className="relative aspect-[9/16] h-[min(78vh,750px)] overflow-hidden border-2 border-ink bg-sheet text-2xl max-sm:fixed max-sm:inset-0 max-sm:aspect-auto max-sm:h-auto max-sm:touch-none max-sm:border-0 max-sm:bg-ink max-sm:text-sheet md:portrait:h-[min(58vh,1100px)]"
        >
          {feed.clip && feed.phase !== "done" && (
            <div key={feed.clip.id + feed.position} className="reel-card absolute inset-0" data-exit={exiting ?? undefined}>
              <ReelPlayer clip={feed.clip} muted={muted} watchRef={feed.watchRef} />
            </div>
          )}

          {feed.phase === "loading" && <Centered>Loading…</Centered>}
          {feed.phase === "done" && <Centered>Working out your type…</Centered>}
          {feed.phase === "error" && (
            <Centered>
              <p>Something went wrong.</p>
              <button onClick={feed.retry} className="mt-3 cursor-pointer bg-ink px-5 py-2 text-sheet max-sm:bg-sheet max-sm:text-ink">
                Start over
              </button>
            </Centered>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="absolute right-3 bottom-3 max-sm:top-[max(0.75rem,env(safe-area-inset-top))] max-sm:bottom-auto max-sm:py-2 cursor-pointer border-2 border-ink bg-sheet px-2.5 py-1 text-base text-ink leading-tight hover:bg-ink hover:text-sheet"
          >
            {muted ? "Sound off" : "Sound on"} <kbd className="ml-1 max-sm:hidden">M</kbd>
          </button>
        </div>

        <DecisionButton decision="like" className="max-sm:fixed max-sm:bottom-[max(0.9rem,env(safe-area-inset-bottom))] max-sm:left-1/2 max-sm:z-20 max-sm:-translate-x-1/2" enabled={canDecide} chosen={exiting === "like"} onDecide={flick} />

        {/* phones have no dislike button, so a sign says how; the lady sits on it */}
        <p
          data-seat="dislike"
          className="pointer-events-none fixed bottom-[max(0.9rem,env(safe-area-inset-bottom))] left-3 z-20 border-2 border-ink bg-sheet px-2 pt-1 pb-0.5 text-center text-base leading-tight sm:hidden"
        >
          Not for you?
          <br />
          Scroll up
        </p>

        <div className="hidden lg:landscape:block">{livePanel()}</div>
      </div>

      <div className="hidden md:portrait:block">{livePanel("w-[min(90vw,40rem)]")}</div>

      <p className="text-xl leading-none max-sm:hidden">
        {canDecide ? "Like it or not?" : " "}
      </p>

      <ScrollBuddy scrolls={feed.reactions} ready={feed.clip !== null} quiet={muted} layout={showLive} />
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>;
}
