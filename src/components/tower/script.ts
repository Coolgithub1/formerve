// What the watcher says, after his "Ello Der'!". Each line is one or more pages (a speech bubble
// each, typed out letter by letter with a chirp per letter); a click turns the page, or a line
// moves on by itself after `auto` seconds. Lines can ask a question (reply cards), ask for a type
// (the rack of tags), move the camera for a gag, or throw his coat open.

export type LineId =
  | "look"
  | "scan"
  | "verdict"
  | "ask"
  | "which"
  | "react"
  | "whatstype"
  | "noworries"
  | "aside"
  | "guy"
  | "wonder"
  | "sendoff";

/** How close the camera is: "closer" is nose to nose, "close" his face, "wide" most of him. */
export type ShotKind = "closer" | "close" | "wide";

export type Line = {
  pages: string[];
  shot: ShotKind;
  /** A camera gag during the line: "scan" looks him up and down, "glance" checks left and right. */
  move?: "scan" | "glance";
  /** Said under his breath: a smaller, breathier voice. */
  whisper?: boolean;
  /** Reply cards after the last page. */
  choices?: { id: string; label: string; next: LineId }[];
  /** The rack of 16 type tags after the last page. */
  picker?: boolean;
  next?: LineId;
  /** Moves on by itself this many seconds after the last page is typed (no click needed). */
  auto?: number;
  /** His coat flies open as the last page finishes. */
  openCoat?: boolean;
  /** The last line: a click goes to the quiz. */
  end?: boolean;
};

export const SCRIPT: Record<LineId, Line> = {
  look: { pages: ["Hold still.", "Lemme get a look at ya…"], shot: "closer", next: "scan", auto: 0.5 },
  scan: { pages: ["Mm-hm…", "Mm-HM."], shot: "closer", move: "scan", next: "verdict", auto: 0.45 },
  verdict: { pages: ["Hands of a pianist.", "Or a pickpocket."], shot: "close", next: "ask" },
  ask: {
    pages: ["Tell me, friend… do ya know your type?"],
    shot: "close",
    choices: [
      { id: "yes", label: "Yes, I know it", next: "which" },
      { id: "no", label: "No idea", next: "noworries" },
      { id: "what", label: "What's a type?", next: "whatstype" },
    ],
  },
  which: { pages: ["Which one, then?"], shot: "close", picker: true },
  // the first page is their type's reaction (REACTIONS)
  react: { pages: ["", "Well. Let's see if your thumb agrees."], shot: "close", next: "aside" },
  whatstype: { pages: ["Four little letters that tell me everything about ya.", "Like a fingerprint, but chattier."], shot: "close", next: "noworries" },
  noworries: { pages: ["No worries, no worries.", "We'll find out what your thumb says."], shot: "close", next: "aside" },
  aside: { pages: ["Now, between you and me…"], shot: "close", move: "glance", next: "guy", auto: 0.5 },
  guy: { pages: ["I got a guy."], shot: "closer", whisper: true, next: "wonder", auto: 0.9 },
  wonder: { pages: ["I wonder what thumb belongs on your little hand?"], shot: "wide", openCoat: true, next: "sendoff", auto: 1.6 },
  sendoff: { pages: ["Look at some pictures.", "Like what ya like.", "Your thumb'll tell me the rest."], shot: "wide", end: true },
};

/** What he says when you tell him your type. */
export const REACTIONS: Record<string, string> = {
  INTJ: "INTJ? Figured. You eyed my telescope like you wanted to buy it.",
  INTP: "INTP, eh? You've been wondering how my mustache stays on this whole time.",
  ENTJ: "ENTJ! You walked in like you own the tower. Do ya?",
  ENTP: "ENTP. You're already arguing with me in your head, aren'tcha.",
  INFJ: "INFJ… You knew I was gonna say that.",
  INFP: "INFP! Bless ya. You named the lamp already, didn't ya.",
  ENFJ: "ENFJ! Everybody's friend. Even mine, and I'm a thumb.",
  ENFP: "ENFP! Ha! You touched everything in the room, didn't ya.",
  ISTJ: "ISTJ. You read my papers top to bottom. In order. Respect.",
  ISFJ: "ISFJ. You'd fix my collar if I let ya. Don't.",
  ESTJ: "ESTJ! You'd run this tower better than me. Don't tell the boss.",
  ESFJ: "ESFJ! You brought snacks, right? You seem like you brought snacks.",
  ISTP: "ISTP. Quiet. Handy. You'd have this telescope apart in a minute.",
  ISFP: "ISFP. An artist! I can tell by the way you hover.",
  ESTP: "ESTP! You'd jump outta that window just to see what happens.",
  ESFP: "ESFP! Life of the party. If thumbs had parties.",
};
