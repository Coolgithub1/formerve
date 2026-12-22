# Filming eyes for the eye wall

The landing page is a wall of real, filmed eyes that look toward the visitor's cursor and
blink. Each eye comes from a ~70-second phone video of one person's eye following a dot on a
screen. A script turns the video into one image with every gaze direction and a blink.

## What you need

- A laptop (to show the dot) and a phone (to film)
- A phone stand or a stack of books, and something to rest your chin on so your head stays still
- Even, bright light on the face: face a window or a lamp; no bright light behind you
- **Everyone filmed should agree** to their eye being shown at the exhibition and online

## How many eyes

At least **3 different eyes**; **5–8** looks much better (people, or the left and right eye of
the same person filmed separately). With fewer than 4, the wall mirrors some eyes to hide the
repetition.

## Filming one eye

1. Run the site (`npm run dev`) and open **http://localhost:3000/record-eyes** on the laptop.
2. Put the phone just below the laptop screen, **15–25 cm from one eye**, in **landscape**.
   The eye should fill most of the frame, with a little skin around it.
   - Tap the eye on the phone screen and hold to **lock focus and exposure** (AE/AF lock).
   - Glasses off, no beauty filters, 30 or 60 fps.
3. Rest your chin so only your eyes move. Look at the screen, not the phone.
4. **Start recording on the phone (sound on)**, then press **Start** on the laptop.
5. After a 5-second countdown there's a high beep. Then **follow the white dot with your eyes**
   as it jumps through 35 positions (about a minute, with a tick at each jump).
6. Finally the dot stays in the middle: **blink once each time it turns red** (4 times).
7. Stop recording after the double beep.

The beep matters: it's how the script finds the start. Keep the laptop volume up and the room quiet.

## Processing

Copy the video to the computer and run (one per eye; give each a short name):

```bash
npm run eyes:build -- --video path/to/clip.mp4 --name ada
```

It finds the start beep, takes one frame per dot position plus the cleanest blink, crops to
a 4:3 black-and-white close-up, and writes `public/eyes/ada/sheet.jpg` and `eye.json`, then
adds `ada` to `public/eyes/index.json` (the list the landing page loads).

**Check the result:** open `public/eyes/ada/sheet.jpg`. The first 35 frames should show the
eye looking in a smooth sweep, row by row from top-left, followed by a blink.

If something's off:

| Problem | Fix |
|---|---|
| "Couldn't find the start beep" | Find the high beep in the video and pass its time: `--start 6.4` |
| The eye isn't centered or is cut off | Crop by hand: `--crop w:h:x:y` in video pixels, e.g. `--crop 1200:900:400:150` (keep it 4:3) |
| Eyes on the wall look away from the cursor | The automatic left/right check got it wrong: add `--flip` (or `--no-flip`) |
| "The pupil barely moves" warning | The eye was too small in frame or the person moved their head; refilm closer |
| No usable blink | Refilm, blinking clearly when the dot turns red |

## Before publishing

`public/eyes/test-synthetic/` is a drawn test eye used to check the pipeline. Delete that
folder and remove `"test-synthetic"` from `public/eyes/index.json` once real eyes are in.

Real eyes add roughly 100–200 KB each to the site.
