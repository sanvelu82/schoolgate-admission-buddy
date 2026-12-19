# Danube promo video

An 86-second 1080p promo with an original soundtrack. All the screens use a
made-up school ("Green Valley School") and made-up students. No real school
data appears.

| File | What |
| --- | --- |
| `danube-promo.mp4` | Full quality (≈136 MB), for YouTube, the website and presentations |
| `danube-promo-whatsapp.mp4` | Smaller copy (≈52 MB), for WhatsApp, email and Instagram |

## Scenes

| Time | Scene |
| --- | --- |
| 0:00 | Danube logo: "One flow for every school." |
| 0:06 | The problem: registers, Excel sheets, WhatsApp groups → one place |
| 0:11 | Admin portal dashboard |
| 0:18 | Admissions: step-by-step form, auto IDs, printable form |
| 0:25 | Fees: fee bill, old balance, PAID, OTP-protected changes, parent receipt |
| 0:32 | Live bus tracking: map, "stops away", alert before the stop, wrong-bus alert |
| 0:42 | Attendance: ID card scanned on the bus, parent told, present-today chart |
| 0:48 | Parent app: teacher posts homework, parent gets homework, marks, news, calendar |
| 0:55 | Five apps: parent, teacher, admin portal, driver, transport admin |
| 1:01 | Everything else: pickup, ID cards, stock, new year, routes, calendar, messages, reports |
| 1:06 | Your brand: your name and logo, your web address, a separate database |
| 1:13 | How it works: demo → setup → training → go live |
| 1:19 | Book a free demo · product.svvhitech.in |

## Change something and rebuild

The video is a web page (`index.html`, `promo.css`, `promo.js`) that is
recorded frame by frame.

- **Words:** edit `index.html`.
- **Timing:** edit `promo.js`. The scene start times are in `B` at the top.
- **Watch it live:** start the `promo` preview (port 8096). Add `?t=40` to the
  address to jump to 40 s.

Rebuild (about 1½ minutes; needs internet for the font):

```bash
node promo-video/render.cjs
python3 promo-video/music.py
swift promo-video/encode.swift promo-video/frames 30 promo-video/danube-promo.mp4 promo-video/music.wav
BITRATE_MBPS=5 swift promo-video/encode.swift promo-video/frames 30 promo-video/danube-promo-whatsapp.mp4 promo-video/music.wav
```

- `render.cjs` drives your installed Google Chrome through Playwright.
- `encode.swift` uses Apple's built-in video encoder, so no ffmpeg is needed.
- `music.py` synthesises the music, so there are no copyright issues. Scene
  changes fall on its beat (100 BPM).

The rendered frames, the MP4s and `music.wav` are not committed: they are large
and can be rebuilt. Icons are from Lucide (ISC license).
