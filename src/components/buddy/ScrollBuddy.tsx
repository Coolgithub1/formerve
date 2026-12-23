"use client";

import { useEffect, useRef, useState } from "react";
import { PHONE } from "@/hooks/useScrollOn";
import { typeOut } from "@/components/tower/typing";
import type { Who } from "@/components/tower/script";
import { sound } from "@/lib/sound";
import { commentator, GREETING, LINES, PHONE_LINES, type Scroll } from "./lines";
import { Sitter, type Turn } from "./Sitter";
import styles from "./buddy.module.css";

// The two thumbs from the tower, keeping you company while you scroll: Tom on the like button, the
// lady on dislike. Whichever you chose gets to comment on how you did it.

export function ScrollBuddy({
  scrolls,
  ready,
  quiet,
  layout,
}: {
  /** Every like and dislike so far; a new one sets one of them off. */
  scrolls: Scroll[];
  /** The first reel is up: they drop in. */
  ready: boolean;
  /** No babble (the sound is off). */
  quiet: boolean;
  /** Changes when things on the page move, so they aren't left sitting on air. */
  layout: unknown;
}) {
  const [turns, setTurns] = useState<Record<Who, Turn | null>>({ good: null, bad: null });
  const [talking, setTalking] = useState<Who | null>(null);
  const sayRef = useRef<ReturnType<typeof commentator> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const take = (who: Who, line: string | null) => {
    setTurns((t) => ({ ...t, [who]: { n: (t[who]?.n ?? 0) + 1, line } }));
    if (line !== null) setTalking(who);
  };

  useEffect(() => {
    sound.loadVoices([GREETING, LINES.good, LINES.bad, PHONE_LINES.good, PHONE_LINES.bad].flatMap((l) => Object.values(l).flat()));
  }, []);

  // he drops in with the first reel and she lands right after; he says hello, then she does
  const greetedRef = useRef(false);
  useEffect(() => {
    if (!ready || greetedRef.current) return;
    greetedRef.current = true;
    take("good", GREETING.good);
    timers.current = [setTimeout(() => take("bad", null), 300), setTimeout(() => take("bad", GREETING.bad), (typeOut(GREETING.good, { voice: sound.voiceLength(GREETING.good) }).duration + 1.7) * 1000)];
  }, [ready]);

  const heardRef = useRef(0);
  useEffect(() => {
    if (scrolls.length > heardRef.current) {
      timers.current.forEach(clearTimeout);
      const { who, line } = (sayRef.current ??= commentator())(scrolls, window.matchMedia(PHONE).matches);
      take(who, line);
      // in case you were quicker than her entrance
      const other = who === "good" ? "bad" : "good";
      setTurns((t) => (t[other] ? t : { ...t, [other]: { n: 1, line: null } }));
    }
    heardRef.current = scrolls.length;
  }, [scrolls]);

  return (
    <div className={styles.stage} aria-hidden>
      <Sitter who="bad" turn={turns.bad} hushed={talking === "good"} quiet={quiet} layout={layout} />
      <Sitter who="good" turn={turns.good} hushed={talking === "bad"} quiet={quiet} layout={layout} />
    </div>
  );
}
