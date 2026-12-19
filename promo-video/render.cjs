// Renders the promo frame by frame with your installed Google Chrome.
//   node promo-video/render.cjs                → all frames into promo-video/frames/
//   node promo-video/render.cjs --at 12,30.5   → single test frames into promo-video/samples/
// Then: swift promo-video/encode.swift … (see README.md)
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const FPS = 30;
const WORKERS = Number(process.env.WORKERS || 4);
const here = __dirname;
const url = "file://" + path.join(here, "index.html") + "?render";

async function openPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const ok = await page.evaluate(() => document.fonts.check('800 40px "Plus Jakarta Sans"'));
  if (!ok) throw new Error("Plus Jakarta Sans did not load (needs internet for Google Fonts).");
  return page;
}

async function main() {
  const args = process.argv.slice(2);
  const atIdx = args.indexOf("--at");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    if (atIdx >= 0) {
      const times = args[atIdx + 1].split(",").map(Number);
      const out = path.join(here, "samples");
      fs.mkdirSync(out, { recursive: true });
      const page = await openPage(browser);
      for (const t of times) {
        await page.evaluate((x) => window.PROMO.render(x), t);
        const file = path.join(out, `t${t.toFixed(2)}.jpg`);
        await page.screenshot({ path: file, type: "jpeg", quality: 90 });
        console.log(file);
      }
      return;
    }
    const duration = 86.4;
    const total = Math.round(duration * FPS);
    const out = path.join(here, "frames");
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    let next = 0, done = 0;
    const started = Date.now();
    await Promise.all(Array.from({ length: WORKERS }, async () => {
      const page = await openPage(browser);
      while (next < total) {
        const i = next++;
        await page.evaluate((x) => window.PROMO.render(x), i / FPS);
        await page.screenshot({ path: path.join(out, `f${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 94 });
        if (++done % 150 === 0) console.log(`${done}/${total} frames, ${((Date.now() - started) / 1000).toFixed(0)} s`);
      }
    }));
    console.log(`done: ${total} frames in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  } finally {
    await browser.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
