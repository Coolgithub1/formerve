// Captures formerve screens for the exhibition deck: desktop, phone, and a portrait kiosk.
// Usage: node capture.mjs [siteUrl]   (default: local dev server)
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const SITE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const OUT = path.resolve(import.meta.dirname, "../shots");
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, { recursive: true });

// A finished result to show on results screens (a quiet, artsy liker: INFP).
const RESULT = "/results/?t=INFP&s=24-81-68-63&r=12.37-70.90-55.80-50.75&n=17-40";

// Like/dislike pattern used to move the live panel during capture.
const PATTERN = ["like", "dislike", "like", "like", "dislike", "like", "dislike", "like"];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });

async function device(name, contextOptions) {
  const context = await browser.newContext({ colorScheme: "dark", ...contextOptions });
  const page = await context.newPage();
  const shot = async (file, opts = {}) => {
    await page.waitForTimeout(opts.settle ?? 350);
    fs.writeFileSync(path.join(OUT, `${name}-${file}.png`), await page.screenshot({ type: "png" }));
    console.log("✓", `${name}-${file}`);
  };
  return { page, shot, close: () => context.close() };
}

/** Plays `count` reels: waits out each 3-second lock, then clicks like or dislike. */
async function playReels(page, count) {
  for (let i = 0; i < count; i++) {
    const decision = PATTERN[i % PATTERN.length];
    const button = page.locator(`button[aria-label="${decision === "like" ? "Like" : "Dislike"}"]`);
    await button.waitFor({ state: "visible" });
    await page.waitForFunction(
      (label) => !document.querySelector(`button[aria-label="${label}"]`)?.disabled,
      decision === "like" ? "Like" : "Dislike",
      { timeout: 30_000 },
    );
    await button.click();
    // Wait for the next reel to arrive (its position label changes).
    await page.waitForFunction(
      (n) => document.body.innerText.includes(`Reel ${n} of 40`),
      i + 2,
      { timeout: 30_000 },
    );
  }
}

// ---------- Desktop (laptop screen, 16:10) ----------
{
  const { page, shot, close } = await device("desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`${SITE}/`);
  await page.evaluate(() => document.fonts.ready);
  await shot("landing");

  await page.goto(`${SITE}/feed/`);
  await playReels(page, 6);
  await shot("feed", { settle: 500 }); // change tags still bright, new reel counting down

  await page.goto(`${SITE}${RESULT}`);
  await shot("results", { settle: 1600 }); // let the card and markers animate in
  await close();
}

// ---------- Phone (iPhone-sized) ----------
{
  const { page, shot, close } = await device("phone", {
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  await page.goto(`${SITE}/`);
  await shot("landing");

  await page.goto(`${SITE}/feed/`);
  await playReels(page, 3);
  await page.waitForFunction(() => !document.querySelector('button[aria-label="Like"]')?.disabled, null, { timeout: 30_000 });
  await shot("feed"); // unlocked: "Like it or not?"

  await page.goto(`${SITE}${RESULT}`);
  await shot("results", { settle: 1600 });
  await page.evaluate(() => window.scrollTo(0, document.querySelector("section:nth-of-type(2)")?.getBoundingClientRect().top + window.scrollY - 24));
  await shot("results-letters", { settle: 1200 });
  await close();
}

// ---------- Kiosk (portrait touchscreen, 1080×1920) ----------
{
  const { page, shot, close } = await device("kiosk", { viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, hasTouch: true });
  await page.goto(`${SITE}/feed/`);
  await playReels(page, 7);
  await shot("feed", { settle: 500 });
  await close();
}

await browser.close();
console.log(`Saved to ${OUT}`);
