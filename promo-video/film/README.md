# Danube — the film

A 90-second Apple-style brand film: dark backgrounds with soft colour light,
white app screens, big type, devices in 3D, a natural female voice-over, an
uplifting piano-and-strings soundtrack that swells on the logo, sound design,
and a different transition at every scene change.
The school on every screen is SVV HI-TECH; the students and numbers are made up.

| File | What |
| --- | --- |
| `danube-film.mp4` | Master, 1080p at 60 fps, for YouTube, the website and presentations |
| `danube-film-whatsapp.mp4` | Smaller copy, 1080p at 30 fps, for WhatsApp, email and Instagram |
| `brand/danube-mark.svg` | The Danube mark (three waves in a soft-cornered tile) |

## Story

The film is cut to the music: 128 BPM, one bar = 1.875 s.

| Time | Scene | Voice-over | Into the next scene |
| --- | --- | --- | --- |
| 0:00 | Particles of light | "Every school day is made of a thousand little moments." | The camera dives through the words |
| 0:05 | Admissions. Fees. The bus. Homework. (one bar each) | "A new admission. A fee, paid. A bus, turning the corner. Homework, waiting at home." | The Homework tile flies into its chip |
| 0:13 | Everything flows into one point | "What if every one of them, just flowed?" | It all implodes, one beat of silence, the drop |
| 0:22 | Danube logo | "This is Danube." | Fly through the mark |
| 0:26 | Laptop and phones | "One beautifully simple platform, for your entire school." | Push into the laptop's screen |
| 0:33 | Admissions | "Admissions take minutes, not days. Every form, every I.D., ready to print." | Whip pan |
| 0:41 | Fees | "Fees, handled. Every bill. Every receipt. Every rupee, accounted for." | A streak of light wipes the map in |
| 0:48 | Live bus map | "Parents see the school bus, live. And get a gentle heads-up, before their stop." | An iris opens from the bus |
| 0:58 | ID card scan | "One tap of an I.D. card, and they know their child is safely on board." | Vertical push |
| 1:03 | Parent app | "Homework, marks and news, right in every parent's pocket." | Whip pan |
| 1:09 | Five apps | "Five apps. For parents, teachers, drivers, and the office. One flow." | Whip pan |
| 1:16 | Your brand | "Your name. Your logo. Your data, kept private." | The school's icon becomes the Danube mark |
| 1:22 | Logo, book a demo | "Danube. One flow, for every school. Book your free demo, today." | Fade to black |

## The voice

The voice-over is **Kokoro** (`af_heart`), an open-source neural voice
(Apache 2.0, fine for commercial use) that runs on this Mac. Its text and
timing are in `vo/script.json`; `"kokoro"` there sets the voice, the speed and
pronunciation fixes (Kokoro says "Danube" as "DAN-oob"; the fix makes it "DAN-yoob").

Kokoro lives in `tts/` (not committed, about 200 MB). To set it up again, see
the top of `tts_kokoro.py`. Other choices:

- Another Kokoro voice: `python3 promo-video/film/vo.py --voice af_bella` (or a blend: `--voice "af_heart:70,af_bella:30"`; British: `bf_emma`).
- A macOS voice: `python3 promo-video/film/vo.py --engine say` picks the best installed female voice (Premium voices first: download them in System Settings → Accessibility → Spoken Content → System voice → Manage Voices).
- A real voice: record one file per line, named `v1.wav`, `v2.wav`, … as the ids in `vo/script.json`, then `python3 promo-video/film/vo.py --recordings my-voice/`.

Each line starts at its time in the script, so the film stays in sync. After a
new voice, run `music.py` again (the music ducks under the voice) and encode.
If a voice speaks the five apps' names at different moments, move them in
`film.js` (`const when` in the apps scene).

## Change something and rebuild

The film is a web page (`index.html`, `film.css`, `film.js`) recorded frame
by frame. Start the `promo` preview (port 8096) and open `/film/?sound` to
watch it with sound; add `&t=40` to jump to 40 s.

- **Words on screen:** `index.html`. **Look:** `film.css`. **Timing and transitions:** `film.js` (scenes in `BARS` at the top).
- **Voice-over text and timing:** `vo/script.json`.
- **Music and sound effects:** `music.py` (it uses the same bars as `film.js`).

Rebuild (a few minutes; needs internet for the Inter font and Kokoro set up in `tts/`):

```bash
python3 promo-video/film/vo.py
python3 promo-video/film/music.py
node promo-video/film/render.cjs
BITRATE_MBPS=20 swift promo-video/encode.swift promo-video/film/frames 60 promo-video/film/danube-film.mp4 promo-video/film/soundtrack.wav
FRAME_STEP=2 BITRATE_MBPS=6 swift promo-video/encode.swift promo-video/film/frames 30 promo-video/film/danube-film-whatsapp.mp4 promo-video/film/soundtrack.wav
```

## Music and licences

- Music: Apple Loops from GarageBand's "Rise Up" set (Rise Up Piano, Plucks,
  Strings and Brass, Bass, Organ and Beat), with the Four Four, Progressive,
  Tight House and Big Snare Roll loops from the "Electro House" kit. The Rise Up
  loops are 81 BPM in C major; `stretch.swift` re-times them with Apple's audio
  engine (varispeed down 3 semitones, then a 6% time-stretch) to 64 BPM in
  A major, so each chord lasts exactly one bar of the film's 128 BPM grid.
  GarageBand's licence lets you use the loops royalty-free in your own music and
  videos and distribute the result; the loops themselves may not be shared on
  their own. `music.py` reads them from `/Library/Audio/Apple Loops/Apple`.
- Pad, risers, impacts, sound effects and mixing: synthesised in `music.py`.
- Font: Inter and Inter Tight (SIL Open Font License). Icons: Lucide (ISC).

The frames, samples, WAVs and MP4s are not committed; they can be rebuilt.
