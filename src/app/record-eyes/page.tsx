import { RecordingGuide } from "@/components/eyes/RecordingGuide";

// Filming guide for the eye wall (not linked from the site). Open it on a laptop, film one eye
// with a phone, and follow the dot. See data/EYES.md.
export const metadata = { title: "Record eyes · ScrollMi", robots: { index: false } };

export default function RecordEyesPage() {
  return <RecordingGuide />;
}
