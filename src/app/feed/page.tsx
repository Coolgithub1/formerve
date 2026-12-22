"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useFeedSession } from "@/hooks/useFeedSession";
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
// - Phone: reel on top, the two buttons in a row underneath, no live panel.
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
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 p-6">
      <div className="w-[min(45vh,420px)]">
        <ProgressBar current={feed.position} progress={feed.progress} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-12 gap-y-5">
        <DecisionButton decision="dislike" enabled={canDecide} chosen={exiting === "dislike"} onDecide={flick} />

        <div data-keep-clear className="relative aspect-[9/16] h-[min(78vh,750px)] overflow-hidden border-2 border-ink bg-sheet text-2xl max-sm:order-first max-sm:h-[62svh] md:portrait:h-[min(58vh,1100px)]">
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
              <button onClick={feed.retry} className="mt-3 cursor-pointer bg-ink px-5 py-2 text-sheet">
                Start over
              </button>
            </Centered>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="absolute right-3 bottom-3 max-sm:top-3 max-sm:bottom-auto cursor-pointer border-2 border-ink bg-sheet px-2.5 py-1 text-base leading-tight hover:bg-ink hover:text-sheet"
          >
            {muted ? "Sound off" : "Sound on"} <kbd className="ml-1">M</kbd>
          </button>
        </div>

        <DecisionButton decision="like" enabled={canDecide} chosen={exiting === "like"} onDecide={flick} />

        <div className="hidden lg:landscape:block">{livePanel()}</div>
      </div>

      <div className="hidden md:portrait:block">{livePanel("w-[min(90vw,40rem)]")}</div>

      <p className="text-xl leading-none">
        {canDecide ? "Like it or not?" : " "}
      </p>

      <ScrollBuddy scrolls={feed.reactions} ready={feed.clip !== null} quiet={muted} layout={showLive} />
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>;
}
