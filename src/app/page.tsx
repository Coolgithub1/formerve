import { Anton } from "next/font/google";
import { PanopticonLanding } from "@/components/landing/PanopticonLanding";

// A heavy condensed face for the stamped red headline, the page's only text.
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton" });

export default function Home() {
  return (
    <div className={anton.variable}>
      <PanopticonLanding />
    </div>
  );
}
