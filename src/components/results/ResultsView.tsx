"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { decodeResult } from "@/lib/shareLink";
import { TraitChart } from "./TraitChart";
import { SelfReportCheck } from "./SelfReportCheck";
import { ThumbReceipt } from "./ThumbReceipt";
import { ShareActions } from "./ShareActions";

// Reads the result straight from the link, so a shared link shows the same page to anyone.
export function ResultsView() {
  const searchParams = useSearchParams();
  const result = useMemo(() => decodeResult(new URLSearchParams(searchParams.toString())), [searchParams]);
  const [shared, setShared] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    } catch {
      window.prompt("Copy this link:", window.location.href);
    }
  }

  if (!result) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-4xl leading-none">This result link doesn&apos;t work</h1>
        <p className="max-w-md text-lg leading-tight">It may be incomplete or have been changed. Take the quiz to get your own.</p>
        <Link href="/feed" className="mt-2 border-2 border-ink bg-ink px-6 py-3 text-xl text-sheet">
          Take the quiz
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-6xl items-start gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[29rem_1fr] lg:gap-14">
      {/* the watcher's last word: your thumb, printed on a receipt */}
      <ThumbReceipt result={result} onShare={copyLink} shared={shared} />
      {/* on wide screens this sits beside the receipt, so it waits for it rather than give it away */}
      <section className="after-receipt flex flex-col gap-6 lg:sticky lg:top-10">
        <ShareActions result={result} onShare={copyLink} shared={shared} />
        <div>
          <h2 className="text-4xl leading-none">Your four letters</h2>
          <p className="mt-2 text-lg leading-tight">
            Based on {result.total} reels ({result.liked} liked). The bracket is the likely range; narrower means
            we&apos;re more sure.
          </p>
        </div>
        <TraitChart result={result} />
        <SelfReportCheck ourCode={result.type.code} />
        <p className="text-base leading-tight">Just for fun. Not a psychological or clinical assessment.</p>
      </section>
    </main>
  );
}
