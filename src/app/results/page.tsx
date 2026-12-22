import { Suspense } from "react";
import { Rye } from "next/font/google";
import { ResultsView } from "@/components/results/ResultsView";

// The same old-timey woodtype face as the tower, for the watcher's last word (CoatThumbReveal).
const rye = Rye({ weight: "400", subsets: ["latin"], variable: "--font-rye" });

// Share page: /results/?t=INFP&s=...  The result is in the link itself (see lib/shareLink.ts).
// Suspense is required around useSearchParams in a statically exported page.
export default function ResultsPage() {
  return (
    <div className={rye.variable}>
      <Suspense>
        <ResultsView />
      </Suspense>
    </div>
  );
}
