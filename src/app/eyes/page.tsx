import { EyeWall } from "@/components/landing/EyeWall";

// The wall of filmed eyes (all watching the cursor), kept at its own address while the
// panopticon is the home page. Eyes come from public/eyes/; see data/EYES.md.
export const metadata = { title: "ScrollMi · Eyes" };

export default function EyesPage() {
  return <EyeWall />;
}
