// What the tagger asks Claude, and the JSON shape it must answer in.
// Claude only chooses categories; the weights come from data/categories.json in code.
import { z } from "zod";
import { CATEGORIES, CATEGORY_CODES } from "@/lib/algorithm/categories";

export const TagSchema = z.object({
  title: z.string().describe("Short English title for the clip, at most 60 characters, plain and descriptive (not clickbait)."),
  language: z.string().describe('ISO 639-1 code of the speech or on-screen text, e.g. "tr" or "en"; "none" if there is no language.'),
  tags: z.array(z.string()).describe("2-4 short lowercase topic tags, e.g. \"cats\", \"street food\"."),
  categories: z
    .array(
      z.object({
        code: z.enum(CATEGORY_CODES as [string, ...string[]]),
        fit: z.enum(["strong", "partial"]),
      }),
    )
    .describe("1-4 categories describing what the clip is about."),
  reason: z.string().describe("One sentence explaining the category choices, naming what in the clip led to each."),
  skip: z.boolean().describe("true if the clip should not go in the catalog (see the skip rules)."),
  skip_reason: z.string().describe('Why it should be skipped, or "" when skip is false.'),
});

export type TagResult = z.infer<typeof TagSchema>;

const categoryList = CATEGORIES.map((c) => `- ${c.code}: ${c.name}`).join("\n");

// Stable text: kept first and identical on every request so it can be cached.
export const SYSTEM_PROMPT = `You sort short vertical videos (TikToks and Reels) into content categories for a personality quiz. People like or dislike each video, and the quiz reads those reactions through the categories, so the categories must describe what a viewer is actually reacting to: the clip's subject, mood and style.

For each video you get four frames sampled across it, plus its caption, hashtags and creator when available. Captions may be in any language (often Turkish); read them in their own language.

Categories (use only these codes):
${categoryList}

How to choose:
- Pick 1 to 4 categories. Mark a category "strong" when the clip clearly and fully belongs to it (several can be strong), and "partial" when it only partly fits or is a minor element. If nothing fits well, use UNKNOWN.
- Categorize by what the clip is about, not by objects that happen to be in shot: a laptop on a desk is not TECH, skincare on a shelf is not BEAUTY.
- Judge "unfamiliar" (NOVEL) against the video's own audience: local street food for locals is ROUTINE, not NOVEL.
- PUNCHLINE is a joke with a setup and a payoff; ABSURD is humor that runs on nonsense; COMEDY is other comedy.
- DEBATE covers bluntness: arguing a point, hot takes, harsh honest reviews. KIND covers warmth: helping, hugs, rescues, sentimental moments. A clip about avoiding an argument or choosing peace is the opposite of DEBATE: use KIND.
- Any prank or hidden-camera bit on real people is CRUDE, even when it is also absurd or funny.
- Introvert-relatable posts (social battery running out, hiding from people, wanting to stay home) are CALM, not SOCIAL.
- Cleaning content (CLEAN) and money/budgeting tips (FINANCE) automatically count as ORDER too; you do not need to add ORDER for them.
- The gender-signal codes (BEAUTY, CLEAN, INSPO, GAMING) describe the kind of content, never the creator's gender: a man doing a makeup tutorial is still BEAUTY. Add them alongside the main categories when they apply. You do not need to add SENTIMENT; it comes with KIND and ROMANCE automatically.

Skip the video (skip: true) if any of these apply:
- It is mainly an advertisement or sponsored product pitch.
- Sexual content, nudity, graphic violence, gore, self-harm, or real tragedy or death.
- Religion or politics is the main topic.
- Minors in sexualized or dangerous situations.
- It is unwatchable: a static image with no real content, mostly black, or broken.
Otherwise set skip to false and skip_reason to "".`;

export function userText(meta: {
  caption?: string;
  hashtags?: string[];
  creator?: string;
  durationSec: number;
  frameTimes: number[];
}): string {
  const lines = [
    `The four images above are frames at ${meta.frameTimes.map((t) => `${t.toFixed(1)}s`).join(", ")} of a ${meta.durationSec.toFixed(0)}-second video.`,
    `Caption: ${meta.caption?.trim() || "(none)"}`,
    `Hashtags: ${meta.hashtags?.length ? meta.hashtags.map((h) => `#${h}`).join(" ") : "(none)"}`,
    `Creator: ${meta.creator || "(unknown)"}`,
  ];
  return lines.join("\n");
}
