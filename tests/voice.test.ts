import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceLines } from "../tools/voice/lines";
import { GREETING, LINES, PHONE_LINES } from "@/components/buddy/lines";
import { typeOut } from "@/components/tower/typing";
import { fitText } from "@/components/tower/fitText";
import { clipText, COMEBACKS, REACTIONS, SCRIPT, type Who } from "@/components/tower/script";

describe("the voice booth's script", () => {
  const lines = voiceLines();
  const texts = lines.map((l) => l.text);
  const line = (text: string) => lines.find((l) => l.text === text)!;
  const everyPage = Object.values(SCRIPT).flatMap((l) => l.pages);
  const pages = everyPage.filter((p) => !p.over);
  const atOnce = everyPage.filter((p) => p.over);
  const scrolling = (who: Who) => [...Object.values(LINES[who]), ...Object.values(PHONE_LINES[who])].flat();
  const his = [...pages.filter((p) => p.who === "good").map((p) => p.text), ...Object.values(REACTIONS), GREETING.good, ...scrolling("good")];
  const hers = [...pages.filter((p) => p.who === "bad").map((p) => p.text), ...Object.values(COMEBACKS), "He means you, sweetie.", GREETING.bad, ...scrolling("bad")];

  it("has every line once, with a file name of its own and a note", () => {
    expect(new Set(texts).size).toBe(lines.length);
    expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
    for (const l of lines) {
      expect(l.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(l.note).not.toBe("");
    }
  });

  it("gives each thumb their own lines", () => {
    for (const t of his) expect(line(t)?.who, t).toBe("good");
    for (const t of hers) expect(line(t)?.who, t).toBe("bad");
    expect(lines.filter((l) => l.who === "bad")).toHaveLength(new Set(hers).size);
  });

  it("never has both thumbs say the same thing (clips are found by their text)", () => {
    expect(his.filter((t) => hers.includes(t))).toEqual([]);
  });

  it("has all of the good thumb's lines, then the bad thumb's, then the ones for both, under their own headings", () => {
    const heading = { good: "Good thumb: ", bad: "Bad thumb: ", both: "Both at once: " };
    for (const l of lines) expect(l.group.startsWith(heading[l.who])).toBe(true);
    expect(lines.map((l) => l.who).filter((w, i, all) => w !== all[i - 1])).toEqual(["good", "bad", "both"]);
  });

  it("ends with the lines they say over each other, with both halves", () => {
    expect(atOnce.length).toBeGreaterThanOrEqual(8);
    expect(lines.filter((l) => l.who === "both").map((l) => l.at)).toEqual(atOnce.map((p) => ({ good: p.text, bad: p.over })));
    for (const p of atOnce) {
      expect(line(clipText(p)).note).toBe(p.note);
      for (const half of [p.text, p.over!]) expect(fitText(half, 20).fontSize, half).toBeGreaterThan(9);
    }
    expect(line("Shhh! / SHHHHH!")).toMatchObject({ cue: "And me.", cueWho: "bad" });
  });

  it("keeps each one's part of the tower in the order it's said, with each page's own note", () => {
    for (const who of ["good", "bad"]) {
      const said = new Set(pages.filter((p) => p.who === who).map((p) => p.text));
      expect(texts.filter((t) => said.has(t))).toEqual([...said]);
    }
    for (const p of pages) expect(line(p.text)).toMatchObject({ note: p.note, whisper: !!p.whisper });
  });

  it("cues a line with what the other thumb says just before it", () => {
    for (const l of lines) {
      expect(!!l.cue).toBe(!!l.cueWho);
      if (l.who !== "both" && l.cue) expect(l.cueWho, l.text).toBe(l.who === "good" ? "bad" : "good");
    }
    for (const { pages } of Object.values(SCRIPT))
      pages.slice(1).forEach((p, i) => p.over || pages[i].over || expect(line(p.text).cue, p.text).toBe(pages[i].who === p.who ? undefined : pages[i].text));
    for (const type of Object.keys(REACTIONS)) {
      expect(line(COMEBACKS[type]).cue).toBe(REACTIONS[type]);
    }
    // from one line of the script to the next
    expect(line("Ugh. Who let this one in?").cue).toBe("Ello Der'!");
    expect(line("Hold still.").cue).toBe("Get out of our tower!"); // her half
    expect(line("I got a guy.").cue).toBe("SHHHHH!");
    expect(line("Make it snappy, Tom. My nail's drying.").cue).toBe("I trust 'em already!"); // his half
    expect(line("Well. Let's see if your thumb agrees.").cue).toBeUndefined(); // a different comeback for every type
  });

  it("has a file on the site for every recorded line, and types in time with it", () => {
    const voices: Record<string, string> = JSON.parse(readFileSync("public/voice/voices.json", "utf8"));
    for (const [text, file] of Object.entries(voices)) {
      expect(file).toBe(`${line(text).id}.mp3`);
      expect(existsSync(`public/voice/${file}`), text).toBe(true);
    }
    const { letters, beats, duration } = typeOut("Hands of a pianist!", { delay: 0.3, voice: 2 });
    expect(duration).toBeCloseTo(2.3);
    expect(letters[0].at).toBeGreaterThan(0.3);
    expect(beats[0]).toBe(letters[0].at);
    expect(letters.at(-1)!.at).toBeLessThan(2.1);
  });
});
