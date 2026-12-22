"use client";

import { useState } from "react";
import { TYPE_CODES } from "@/lib/algorithm/personalityTypes";

// "Already know your type?" A letter-by-letter comparison with our result.
// Nothing is stored; once there's a backend, saving these answers is how we'd measure accuracy.
export function SelfReportCheck({ ourCode }: { ourCode: string }) {
  const [choice, setChoice] = useState("");
  const [compared, setCompared] = useState<string | null>(null);

  if (compared) {
    const matches = [...compared].filter((letter, i) => letter === ourCode[i]).length;
    return (
      <div className="border-2 border-ink p-5">
        <p className="text-2xl leading-none">{matches === 4 ? "Perfect match!" : `We matched ${matches} of 4 letters.`}</p>
        <div className="mt-3 flex gap-2 text-3xl">
          {[...compared].map((letter, i) => (
            <span
              key={i}
              className={`flex h-11 w-11 items-center justify-center border-2 border-ink ${
                letter === ourCode[i] ? "bg-ink text-sheet" : "bg-sheet line-through"
              }`}
            >
              {letter}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCompared(null)}
          className="mt-3 cursor-pointer text-base underline hover:no-underline"
        >
          Try another type
        </button>
      </div>
    );
  }

  return (
    <div className="border-2 border-ink p-5">
      <p className="text-2xl leading-none">Already know your type?</p>
      <p className="mt-1 text-lg leading-tight">See how close your reels got.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <select
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          aria-label="Your type"
          className="border-2 border-ink bg-sheet px-4 py-1.5 text-xl uppercase"
        >
          <option value="">Pick…</option>
          {TYPE_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!choice}
          onClick={() => setCompared(choice)}
          className="cursor-pointer border-2 border-ink bg-ink px-5 py-1.5 text-xl text-sheet disabled:cursor-not-allowed disabled:opacity-30"
        >
          Compare
        </button>
      </div>
    </div>
  );
}
