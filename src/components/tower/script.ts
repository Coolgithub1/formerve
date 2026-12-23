// What the two thumbs say in the tower, after his "Ello Der'!". He (the detective) is the good
// thumb; she (the lady in the fur coat) is the bad thumb. Each line is a run of pages, a speech
// bubble each, typed out letter by letter with a chirp (him) or a squeak (her) per letter. A click
// turns the page, or it turns by itself after `auto` seconds. Lines can ask a question (reply
// cards), ask for a type (the rack of tags), or set off a gag.

export type LineId =
  | "meet"
  | "look"
  | "scan"
  | "verdict"
  | "ask"
  | "which"
  | "react"
  | "whatstype"
  | "noworries"
  | "squabble"
  | "aside"
  | "guy"
  | "wonder"
  | "sendoff";

/** The good thumb (him, with the mustache) and the bad thumb (her, with the purse). */
export type Who = "good" | "bad";

/** Where the camera is: "closer" is nose to nose with him, "close" his face, "her" and "herCloser"
 * the same for her, "duo" the two of them, "wide" most of both. */
export type ShotKind = "closer" | "close" | "her" | "herCloser" | "duo" | "wide";

/** A gag as the page starts: he looks you up and down ("scan"), checks left and right ("glance"),
 * hops ("hop", whoever's talking), she swings her purse at him ("bonk"), bats her lashes ("bat"),
 * straightens up after his coat hits her ("ruffled"), or turns upside down ("down"). */
export type Move = "scan" | "glance" | "hop" | "bonk" | "bat" | "ruffled" | "down";

export type Page = {
  who: Who;
  text: string;
  /** What she says at the same time, when they talk over each other (`text` is his then). */
  over?: string;
  shot: ShotKind;
  move?: Move;
  whisper?: boolean;
  /** A note for the voice actors. */
  note: string;
};

/** What a page's recording is filed under. One clip holds both of them when they talk at once. */
export const clipText = ({ text, over }: Page) => (over ? `${text} / ${over}` : text);

export type Line = {
  pages: Page[];
  /** Reply cards after the last page. */
  choices?: { id: string; label: string; next: LineId }[];
  /** The rack of 16 type tags after the last page. */
  picker?: boolean;
  next?: LineId;
  /** Each page turns by itself this many seconds after it's typed (no click needed). */
  auto?: number;
  /** His coat flies open as the last page finishes. */
  openCoat?: boolean;
  /** The last line: a click goes to the quiz. */
  end?: boolean;
};

const page = (who: Who, usual: ShotKind) => (text: string, note: string, extra: Partial<Page> = {}): Page => ({ who, text, note, shot: usual, ...extra });
/** In close-up, and with both of them in the picture. */
const him = page("good", "close");
const her = page("bad", "her");
const himDuo = page("good", "duo");
const herDuo = page("bad", "duo");
const himWide = page("good", "wide");
const herWide = page("bad", "wide");
/** Both at once, talking over each other: his words, then hers. */
const both = (his: string, hers: string, note: string, extra: Partial<Page> = {}): Page => ({ who: "good", text: his, over: hers, shot: "duo", note, ...extra });

export const SCRIPT: Record<LineId, Line> = {
  meet: {
    pages: [
      herDuo("Ugh. Who let this one in?", "Unimpressed, looking them over"),
      himDuo("Me! I gave 'em the thumbs up.", "Proud of himself", { move: "hop" }),
      herDuo("You ARE a thumb, Tom.", "Tired of him already"),
      himDuo("I'm the good thumb. She's the bad thumb.", "Introducing them both, cheerful"),
      her("Well, thumbody has to be.", "Purring, batting her lashes", { move: "bat" }),
      both("Welcome to our tower!", "Get out of our tower!", "Him: warm and proud. Her: shooing them away"),
    ],
    auto: 1.15,
    next: "look",
  },
  look: { pages: [him("Hold still.", "Leaning in, squinting at them", { shot: "closer" }), him("Lemme get a look at ya…", "Leaning in, squinting at them", { shot: "closer" })], next: "scan", auto: 0.5 },
  scan: {
    pages: [him("Mm-hm… Mm-HM.", "Looking them up and down, impressed", { shot: "closer", move: "scan" }), her("Mm-mm. Nuh-uh.", "Looking them up and down, NOT impressed", { shot: "herCloser" })],
    next: "verdict",
    auto: 0.6,
  },
  verdict: {
    pages: [
      him("Hands of a pianist!", "Charmed"),
      her("Hands of a pickpocket.", "Clutching her purse"),
      himDuo("She means that nicely.", "Embarrassed, covering for her"),
      herDuo("I do not.", "Flat"),
      both("I trust 'em already!", "Hide the silverware!", "Him: delighted. Her: panicking"),
    ],
    next: "ask",
    auto: 1,
  },
  ask: {
    pages: [her("Make it snappy, Tom. My nail's drying.", "Bored, blowing on her nail"), him("Tell me, friend… do ya know your type?", "Friendly, a bit nosy")],
    auto: 0.9,
    choices: [
      { id: "yes", label: "Yes, I know it", next: "which" },
      { id: "no", label: "No idea", next: "noworries" },
      { id: "what", label: "What's a type?", next: "whatstype" },
    ],
  },
  which: { pages: [him("Ooh! Which one, then?", "Curious", { move: "hop" }), her("Spill it, cutie-cle.", "Leaning in for the gossip"), both("Take your time!", "HURRY UP!", "Him: soothing. Her: shrieking over him")], auto: 0.8, picker: true },
  // the first two pages are their reactions to the type (REACTIONS, COMEBACKS)
  react: { pages: [him("Well. Let's see if your thumb agrees.", "Not convinced")], next: "squabble" },
  whatstype: {
    pages: [
      him("Four little letters that tell me everything about ya.", "Letting them in on a secret"),
      her("Like a horoscope, but with homework.", "Yawning"),
      him("Like a fingerprint, but chattier!", "Undeterred"),
      both("It's SCIENCE!", "It's GOSSIP!", "Both completely sure they're right"),
    ],
    auto: 1.2,
    next: "noworries",
  },
  noworries: {
    pages: [him("No worries, no worries.", "Warm, reassuring"), her("I have several worries.", "Counting them"), him("We'll find out what your thumb says.", "Warm, reassuring")],
    auto: 1.1,
    next: "squabble",
  },
  squabble: {
    pages: [
      herDuo("Let me question 'em. I'll nail it.", "Rubbing her hands together"),
      himDuo("No! Last time you were too hands-on.", "Alarmed"),
      herDuo("I never lifted a finger!", "Outraged, innocent"),
      himDuo("You ARE a finger!", "Got her there"),
      herDuo("I am a THUMB, and I'm wearing FUR!", "Furious, very squeaky", { move: "hop" }),
      both("Don't you wag that nail at me!", "Don't you twirl that lip at me!", "A proper row. Louder and louder, neither one stops"),
      both("Stop copying me!", "Stop copying ME!", "Same words, same time. Glaring at each other"),
      both("I said it FIRST!", "I said it FIRST!", "Same words again. Even more annoyed"),
      himDuo("OW! My good side!", "She's just hit him with her purse", { move: "bonk" }),
      herDuo("Rule of thumb: never cross a lady.", "Satisfied, fixing her hair", { move: "bat" }),
    ],
    auto: 1.15,
    next: "aside",
  },
  aside: { pages: [him("Anyway. Just between you and me…", "Checks nobody's listening", { move: "glance" }), her("And me.", "Popping in, uninvited", { shot: "herCloser" })], next: "guy", auto: 0.7 },
  guy: { pages: [both("Shhh!", "SHHHHH!", "Shushing each other, hers much longer"), him("I got a guy.", "Whispered, very shady", { shot: "closer", whisper: true }), her("I AM the guy.", "Whispered, even shadier", { shot: "herCloser", whisper: true })], next: "wonder", auto: 0.9 },
  wonder: { pages: [himWide("I wonder what thumb belongs on your little hand?", "Throws his coat wide open, like a salesman")], openCoat: true, next: "sendoff", auto: 1.7 },
  sendoff: {
    pages: [
      both("Ta-daaaa!", "My HAIIIIR!", "Him: a big showman. Her: his coat just hit her in the face", { shot: "wide", move: "ruffled" }),
      herWide("Watch it, you big digit!", "Still spitting out coat"),
      himWide("Look at some pictures. Like what ya like.", "Sending them off to the reels, kindly"),
      herWide("And I'll judge you for every one.", "Sweetly menacing", { move: "bat" }),
      both("You'll do great!", "You'll do terribly!", "Both waving, both smiling", { shot: "wide" }),
      himWide("Good luck! Thumbs up!", "Beaming", { move: "hop" }),
      herWide("Thumbs down.", "Deadpan, hanging upside down", { move: "down" }),
    ],
    end: true,
  },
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

/** What she says right after him. */
export const COMEBACKS: Record<string, string> = {
  INTJ: "He means you're bossy, darling. I approve.",
  INTP: "It's glue. Next question.",
  ENTJ: "Get in line, sweetie. I own the tower.",
  ENTP: "Try arguing with me. My nail is longer.",
  INFJ: "And I knew you knew. Spooky little thing.",
  INFP: "The lamp is called Kevin. Moving on.",
  ENFJ: "I'm nobody's friend. I'm in fur.",
  ENFP: "Touch my purse and you're toast.",
  ISTJ: "Finally, someone who reads the fine fingerprint.",
  ISFJ: "Fix it. He looks like a laundry pile.",
  ESTJ: "I AM the boss, Tom.",
  ESFJ: "No snacks, no mercy.",
  ISTP: "Take Tom apart next. I'll hold your coat.",
  ISFP: "Paint me. My good side is all of them.",
  ESTP: "I'll open the window.",
  ESFP: "Thumbs have parties, Tom. You're just not invited.",
};

/** A line's pages, with the reactions to the visitor's type filled in. */
export function pagesOf(id: LineId, type: string | null): Page[] {
  if (id !== "react" || !type || !REACTIONS[type]) return SCRIPT[id].pages;
  return [him(REACTIONS[type], "Say the letters one by one"), her(COMEBACKS[type], "Cutting in"), ...SCRIPT.react.pages];
}
