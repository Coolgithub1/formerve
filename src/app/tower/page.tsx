import { Rye, Special_Elite } from "next/font/google";
import { TowerRoom } from "@/components/tower/TowerRoom";

// An old-timey woodtype face for the thumb's speech bubble.
const rye = Rye({ weight: "400", subsets: ["latin"], variable: "--font-rye" });
// A typewriter face for the watcher's dossier on the desk.
const typewriter = Special_Elite({ weight: "400", subsets: ["latin"], variable: "--font-typewriter" });

export const metadata = { title: "ScrollMi · The tower" };

export default function TowerPage() {
  return (
    <div className={`${rye.variable} ${typewriter.variable}`}>
      <TowerRoom />
    </div>
  );
}
