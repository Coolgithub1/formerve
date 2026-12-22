# Collecting ~1,000 reels

How to go from "we have permission from these creators" to a tagged ~1,000-reel catalog.
Only download from creators who gave permission, and keep each clip's `source` URL (the
tagger records it) as the record of where it came from.

## 1. How many of each

1,000 reels in total, covering **all 26 categories** in `data/TAGGING.md` (the original 25
plus FITNESS). These quotas are also in `data/categories.json`, and the tagger prints how far
along you are.

The split is deliberately uneven:

- **Every letter end gets roughly 80–130 reels** pulling toward it. The weaker a category's
  research weight, the more reels it takes to move a letter, so **DEBATE (T) gets the most**:
  T has the thinnest evidence and is the bottleneck today.
- **The 5 categories with no research weight get small shares** (75 reels, 7.5%). They don't
  move any letter, but a feed made only of "test" content wouldn't feel like a real feed, and
  they still help the model learn how much someone likes things in general.

| Category | Quota | Pulls toward | Turkish hashtags to start from |
|---|---|---|---|
| DEBATE | 110 | **T** | #tartışma #dürüstyorum #ürüninceleme #sokakröportajı |
| KIND | 55 | **F** | #iyilik #duygusal #yardım |
| CUTE | 45 | **F**, slight I | #kedi #köpek #sevimlihayvanlar |
| PUNCHLINE | 55 | **S** | #fıkra #temelfıkraları |
| ROUTINE | 55 | **S** | #sabahrutini #köyhayatı #yöreselyemek |
| IDEAS | 45 | **N** | #felsefe #belgesel #bilimkurgu #kitapönerisi |
| ART | 40 | **N** | #soyutsanat #sürrealizm #modernsanat |
| ABSURD | 40 | **N** | #absürtmizah #shitpost |
| MELLOW | 30 | **N**, I | #piyanocover #lofi #akustik |
| NOVEL | 30 | **N** | #yurtdışı #gezi #dünyamutfağı |
| MEDITATE | 25 | **N**, I | #meditasyon #farkındalık #nefesegzersizi |
| PARTY | 45 | **E**, P | #halay #düğün #konser #festival |
| SOCIAL | 35 | **E** | #arkadaşlarla #sokakröportajı #grup |
| REALITY | 30 | **E**, P | #kısmetseolur #magazin |
| COMEDY | 20 | **E** | #komedi #standup |
| CALM | 55 | **I** | #yalnızkamp #huzur #doğa |
| TECH | 40 | **I**, N | #bilim #teknoloji #satranç #yazılım |
| ORDER | 60 | **J** | #düzenleme #temizlikmotivasyonu #planlama #minimalizm |
| FITNESS | 30 | **J**, E | #spor #gym #fitness |
| THRILL | 40 | **P**, E | #yamaçparaşütü #drift #ekstremspor |
| CRUDE | 40 | **P**, slight T | #şakakamera #prank #roast |
| ROMANCE | 20 | (barely F) | #aşk #sevgili |
| HORROR | 15 | none | #korku #korkuhikayeleri |
| DARK | 15 | none | #karamizah |
| NEURO | 15 | none | #anksiyete #overthinking |
| UNKNOWN | 10 | none | #komplo #gizem |
| **Total** | **1,000** | | |

By letter end: T 110 · F 100 · S 110 · N 210 · E 130 · I 95 · J 90 · P 80 · no weight 75.
So about 80–130 reels pull toward each end; **N is higher only because six categories feed
it** (art, ideas, absurd humor, mellow music, travel, meditation), not because N matters more.
(Some categories pull two ways, e.g. CRUDE adds a little T, and the tagger often assigns a
second category, so the real coverage per letter is higher than these totals.)

- **Collect about 30% extra** (~1,300). The tagger skips some clips (ads, sensitive topics),
  and many clips land in a different category than the hashtag suggests. The quota report
  shows the real gaps after each round.
- Gender-signal content (beauty, cleaning, aesthetic inspo, gaming) comes in with the
  categories above; aim for both guy- and girl-leaning content to appear.
- `tiktok-links.md` already has 90 checked Turkish links for 9 categories.

## 2. Download with yt-dlp

yt-dlp and ffmpeg are already installed on this machine. Put one URL per line in a text file
per category (video links, or a creator's profile link to take their recent videos):

```
lists/DEBATE.txt
lists/KIND.txt
...
```

Then download everything into `downloads/` (ignored by git). Run from the project folder:

```bash
yt-dlp -a lists/DEBATE.txt -o "downloads/%(id)s.%(ext)s" --write-info-json --download-archive downloads/archive.txt --match-filter "duration < 120" -f "mp4/best" --sleep-requests 1 --min-sleep-interval 2 --max-sleep-interval 5
```

- `--write-info-json` saves the caption and hashtags next to each video; the tagger reads them.
- `--download-archive` remembers what's done, so re-running a list only fetches new videos.
- `--match-filter "duration < 120"` skips long videos (they make a slow feed).
- The sleep options keep the pace polite so TikTok doesn't block you.

For a creator who gave permission, take their latest videos straight from the profile:

```bash
yt-dlp "https://www.tiktok.com/@CREATOR" --playlist-end 40 -o "downloads/%(id)s.%(ext)s" --write-info-json --download-archive downloads/archive.txt --match-filter "duration < 120" -f "mp4/best" --sleep-requests 1 --min-sleep-interval 2 --max-sleep-interval 5
```

If TikTok starts refusing downloads, add `--cookies-from-browser chrome` (uses your own
signed-in browser session).

## 3. Tag

By default the tagger runs **Claude Code in headless mode with Claude Haiku 5.5**, so it uses
your Claude subscription's usage limits instead of paying for API credit. It needs the
`claude` command installed and signed in (it already is on this machine). Start small, check
the results, then run everything:

```bash
npm run autotag -- --in downloads --limit 20
```

```bash
npm run autotag -- --in downloads
```

For each video it makes a 720p copy and a poster in `public/clips/`, asks Claude which
categories fit (from 4 frames + caption + hashtags), and sets the weights from the research
caps. It writes:

- `data/clips.candidates.json`: everything it tagged
- `data/autotag-review.md`: one row per clip with a link, categories, weights and reasoning
- a quota report in the terminal

Runs resume where they stopped (`.autotag-cache/`). Useful options: `--concurrency 2`,
`--model <id>`, `--no-transcode`, `--dry-run` (no Claude calls, no files),
`--backend api` (use the Anthropic API instead, with `ANTHROPIC_API_KEY`; `--effort` applies there).

**Cost:** with the default (Claude Code + Haiku 5.5) there's **no extra charge**: each clip
uses about $0.001 worth of your subscription's usage, so ~1,300 clips is roughly $1.50 worth,
spread over your normal limits. It runs about 2 clips at a time, a few seconds each. If you'd
rather not touch your limits, `--backend api` with Haiku 5.5 costs about $1–2 in API credit.
`--model claude-opus-5-5` gives stronger judgment on subtle calls at roughly 30× the usage.

**How well it agrees with the hand tags** (all 27 hand-tagged clips, Haiku 5.5, on the hand
tags with weight ≥ 0.3): S/N 11–13 of 13 · gender 14/16 · E/I 11/15 · J/P 9/14 · T/F 3/4, with
3 calls pointing the wrong way in total. So **spot-check J/P and T/F most**: it sometimes misses
ORDER on routine clips, and it tends to call pranks ABSURD instead of CRUDE. To re-run this
check after changing the prompt: `npm run autotag -- --in public/clips --no-transcode
--media-dir <temp folder> --out <temp file>`, then compare with `data/TAGGING.md` section 4.

## 4. Review and merge

1. Open `data/autotag-review.md` and spot-check about 1 in 10 rows. Fix a wrong clip by
   editing its `categories` in `data/clips.candidates.json` (weights are recomputed), or set
   `"skip": "reason"` to leave it out.
2. Merge, then check:

```bash
npm run autotag:merge
```

```bash
npm test
```

```bash
npm run simulate
```

`npm test` checks every auto-tagged clip's weights against its categories. The simulation
shows how many reels the quiz now needs before it's confident.

## 5. Hosting

GitHub Pages limits a site to about 1 GB. At 720p, 1,000 clips come to roughly 1–1.5 GB, so
they won't all fit next to the site. Put the videos on a video/file host (for example
Cloudflare R2, which has free downloads) and tag with its address, e.g.
`--media-dir media --media-base https://clips.example.com`, then upload the `media` folder
there. The app already plays videos from full URLs.
