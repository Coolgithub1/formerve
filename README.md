# ScrollMi

**Try it live: <https://coolgithub1.github.io/formerve/>**

Like or dislike reels (currently 27 curated TikToks) until the algorithm is 89% sure of each letter, then get your
four-letter personality type at the end, plus a separate guy/girl lean, with the bars updating live as you go.
See [PLAN.md](PLAN.md) for the design and decisions.

It's a plain static site: everything runs in the visitor's browser, nothing is
stored, and results are shared by putting the result in the link.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Publish it

```bash
npm run build
```

This writes the whole site to `out/`. Upload that folder to any static host
(Vercel, Netlify, GitHub Pages, Cloudflare Pages). No server or database needed.

## Adding real clips

**Many clips (the ~1,000-reel plan):** download them with yt-dlp and let the auto-tagger
sort them into categories and weight them from the research caps. Full guide, with
per-category quotas: [data/COLLECTING.md](data/COLLECTING.md).

```bash
npm run autotag -- --in downloads --limit 20
```

**A few clips by hand:**

1. Put vertical (9:16) videos in `public/clips/`.
2. In `data/clips.json`, set each clip's `src` (e.g. `"/clips/skydive.mp4"`), `poster`, tags, its four axis
   values, and its `gender` value (−1 guy-leaning to +1 girl-leaning; see `data/TAGGING.md` section 3b).
   Add `"fit": "contain"` for clips that aren't 9:16 so their text isn't cropped.

Clips with `"src": null` show as colored placeholder cards.

## Checks

- `npm test`: unit tests
- `npm run simulate`: fake users with hidden types, to check how often the algorithm gets their letters right

## Where things live

- `src/lib/algorithm/`: user model, recommender, scoring, the 16 types (plain functions, no framework code)
- `src/lib/feed/`: runs a quiz session in the browser
- `src/lib/shareLink.ts`: puts a result into a link and reads it back
- `src/app/feed/`: the reel feed; `src/app/results/`: the results page
- `tools/autotag/`: the auto-tagger (frames + caption → categories via Claude → weights) and the merge step
- `data/categories.json`: category codes with their research caps and quotas (mirrors `data/TAGGING.md`)
- `tests/`: unit tests + `algorithm/simulate.ts`
