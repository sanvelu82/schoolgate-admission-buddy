"""Records the voice-over for the film from vo/script.json.

    python3 promo-video/film/vo.py                       # Kokoro neural voice (script.json "engine")
    python3 promo-video/film/vo.py --engine say          # a macOS voice instead (best installed female voice)
    python3 promo-video/film/vo.py --engine say --voice "Zoe (Premium)"
    python3 promo-video/film/vo.py --voice af_bella      # another Kokoro voice (or a blend: "af_heart:70,af_bella:30")
    python3 promo-video/film/vo.py --recordings my-voice/    # your own takes: v1.wav … v17.wav

Each line starts at its "at" time (the film is cut to those times). A line
that is too long for its gap is re-spoken a little faster. Writes vo.wav
(48 kHz mono) and vo/timing.json.
"""
import argparse, json, os, re, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from audio_io import read, write

SR = 48000
KOKORO_PY = os.path.join(HERE, "tts", "venv", "bin", "python")


def installed_voices():
    out = subprocess.run(["say", "-v", "?"], capture_output=True, text=True, check=True).stdout
    return [m.group(1).strip() for m in (re.match(r"^(.+?)\s{2,}[a-z]{2}[_-][A-Za-z]{2,}", ln) for ln in out.splitlines()) if m]


def pick_voice(script):
    """First voice in the script's female_preference list that is installed (Premium voices first)."""
    have = set(installed_voices())
    for v in script.get("female_preference", []):
        if v in have:
            return v
    sys.exit("None of the voices in vo/script.json female_preference are installed")


def tts(text, voice, rate, tmp):
    aiff, wav = os.path.join(tmp, "l.aiff"), os.path.join(tmp, "l.wav")
    subprocess.run(["say", "-v", voice, "-r", str(int(rate)), "-o", aiff, text], check=True)
    subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEF32@48000", "--src-complexity", "bats", "-r", "127", aiff, wav], check=True)
    x, _ = read(wav)
    return x.mean(1)


def kokoro(items, script, tmp):
    """items: [(key, text, voice, speed)] -> {key: mono 48 kHz}. Runs tts_kokoro.py in tts/venv."""
    if not os.path.exists(KOKORO_PY):
        sys.exit("Kokoro is not set up: see the top of tts_kokoro.py (or use --engine say)")
    req = {"phoneme_fixes": script.get("kokoro", {}).get("phoneme_fixes", {}), "items": []}
    for key, text, voice, speed in items:
        req["items"].append({"text": text, "voice": voice, "speed": round(speed, 3), "out": os.path.join(tmp, f"k_{key}.wav")})
    rq = os.path.join(tmp, "req.json")
    json.dump(req, open(rq, "w"))
    subprocess.run([KOKORO_PY, os.path.join(HERE, "tts_kokoro.py"), rq], check=True)
    out = {}
    for (key, *_), it in zip(items, req["items"]):
        out[key] = load_take(it["out"], tmp)
    return out


def load_take(path, tmp):
    wav = os.path.join(tmp, "take.wav")
    subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEF32@48000", "--src-complexity", "bats", "-r", "127", path, wav], check=True)
    x, _ = read(wav)
    return x.mean(1)


def trim(x, floor_db=-42):
    env = np.sqrt(np.convolve(x * x, np.ones(480) / 480, "same"))
    on = np.where(env > np.abs(x).max() * 10 ** (floor_db / 20))[0]
    if len(on) == 0:
        return x
    a, b = max(0, on[0] - int(0.02 * SR)), min(len(x), on[-1] + int(0.08 * SR))
    y = x[a:b].copy()
    fade = int(0.01 * SR)
    y[:fade] *= np.linspace(0, 1, fade)
    y[-fade:] *= np.linspace(1, 0, fade)
    return y


def polish(x):
    """Gentle broadcast chain: EQ (warmth + presence), compression, level."""
    n = 1 << int(np.ceil(np.log2(len(x) + SR)))
    X = np.fft.rfft(x, n)
    f = np.fft.rfftfreq(n, 1 / SR)
    db = (
        -24 * np.clip((70 - f) / 70, 0, 1)             # high-pass below 70 Hz
        + 2.5 / (1 + (f / 220) ** 2)                    # warmth
        - 1.5 * np.exp(-((np.log2(f + 1) - np.log2(500)) ** 2) / 0.3)   # less boxy
        + 2.0 * np.exp(-((np.log2(f + 1) - np.log2(3200)) ** 2) / 0.5)  # presence
    )
    x = np.fft.irfft(X * 10 ** (db / 20), n)[: len(x)]
    # RMS compressor, 3:1 above -22 dB, 8 ms attack / 120 ms release
    lvl = np.abs(x)
    env = np.zeros_like(x)
    a_att, a_rel = np.exp(-1 / (0.008 * SR)), np.exp(-1 / (0.12 * SR))
    e = 0.0
    for i, v in enumerate(lvl):
        e = a_att * e + (1 - a_att) * v if v > e else a_rel * e + (1 - a_rel) * v
        env[i] = e
    env_db = 20 * np.log10(env + 1e-9)
    gain_db = np.where(env_db > -22, (env_db + 22) * (1 / 3 - 1), 0)
    x = x * 10 ** (gain_db / 20)
    voiced = x[np.abs(x) > np.abs(x).max() * 0.05]
    return x * (10 ** (-17 / 20) / np.sqrt((voiced ** 2).mean()))


def limit(x, crest_db=11.0):
    """Look-ahead peak limiter: peaks at most crest_db above the voice's level (polish sets -17 dB),
    so the brief, sharp peaks some voices have don't make the final mix limiter pump."""
    ceil = 10 ** ((-17 + crest_db) / 20)
    blk = int(0.0005 * SR)
    nb = len(x) // blk + 1
    pk = np.zeros(nb)
    np.maximum.at(pk, np.arange(len(x)) // blk, np.abs(x))
    need = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    look = 6  # 3 ms
    need = np.min(np.stack([np.roll(need, -k) for k in range(look + 1)]), 0)
    g = np.ones(nb)
    cur, rel = 1.0, 1 - np.exp(-1 / 120)  # 60 ms release
    for i in range(nb):
        cur = need[i] if need[i] < cur else cur + (need[i] - cur) * rel
        g[i] = cur
    g = np.convolve(g, np.ones(look) / look, "same")  # smooth the gain steps
    y = x * np.interp(np.arange(len(x)) / blk, np.arange(nb), g)
    return np.clip(y, -ceil, ceil)


def room(x):
    """A small, soft room so the voice sits with the music."""
    rng = np.random.default_rng(7)
    t = np.arange(int(0.7 * SR)) / SR
    ir = rng.standard_normal(len(t)) * np.exp(-t / 0.16)
    ir = np.convolve(ir, np.ones(12) / 12, "same")  # darker tail
    ir[: int(0.012 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum())
    n = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    wet = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[: len(x)]
    return x + 0.12 * wet


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=["kokoro", "say"])
    ap.add_argument("--voice")
    ap.add_argument("--rate", type=float)
    ap.add_argument("--recordings", help="folder with your own takes named v1.wav, v2.wav, …")
    a = ap.parse_args()
    script = json.load(open(os.path.join(HERE, "vo", "script.json")))
    engine = a.engine or script.get("engine", "say")
    if engine == "kokoro":
        kcfg = script["kokoro"]
        voice = a.voice or kcfg["voice"]
    else:
        voice = a.voice or (pick_voice(script) if script["voice"] == "auto" else script["voice"])
    if not a.recordings:
        print("voice:", engine, voice)
    rate = a.rate or script["rate"]
    lines = script["lines"]
    DURATION = script["duration"]
    out = np.zeros(int(DURATION * SR))
    timing = []
    gaps = [(lines[i + 1]["at"] if i + 1 < len(lines) else DURATION - 1.5) - ln["at"] - 0.15 for i, ln in enumerate(lines)]
    with tempfile.TemporaryDirectory() as tmp:
        takes = {}
        if a.recordings:
            for ln in lines:
                for ext in ("wav", "m4a", "aiff", "mp3", "caf"):
                    p = os.path.join(a.recordings, f"{ln['id']}.{ext}")
                    if os.path.exists(p):
                        takes[ln["id"]] = trim(load_take(p, tmp))
                        break
        todo = [ln for ln in lines if ln["id"] not in takes]
        if engine == "kokoro" and todo:
            speed = {ln["id"]: kcfg["speed"] * ln.get("rate", script["rate"]) / script["rate"] * rate / script["rate"] for ln in todo}
            got = kokoro([(ln["id"], ln["text"], voice, speed[ln["id"]]) for ln in todo], script, tmp)
            takes.update({k: trim(v) for k, v in got.items()})
            for _ in range(4):  # a line too long for its gap is re-spoken a little faster
                long = [(ln, g) for ln, g in zip(lines, gaps) if ln in todo and len(takes[ln["id"]]) / SR > g and speed[ln["id"]] < 1.6]
                if not long:
                    break
                for ln, g in long:
                    speed[ln["id"]] = min(1.6, speed[ln["id"]] * (len(takes[ln["id"]]) / SR) / g * 1.03)
                got = kokoro([(ln["id"], ln["text"], voice, speed[ln["id"]]) for ln, _ in long], script, tmp)
                takes.update({k: trim(v) for k, v in got.items()})
        elif todo:
            for ln, gap in zip(lines, gaps):
                if ln not in todo:
                    continue
                r = ln.get("rate", rate) * rate / script["rate"]
                take = trim(tts(ln["text"], voice, r, tmp))
                while len(take) / SR > gap and r < 240:
                    r = min(240, r * (len(take) / SR) / gap * 1.03)
                    take = trim(tts(ln["text"], voice, r, tmp))
                takes[ln["id"]] = take
        for ln, gap in zip(lines, gaps):
            take = takes[ln["id"]]
            if len(take) / SR > gap:
                print(f"warning: {ln['id']} is {len(take) / SR:.2f}s, gap is {gap:.2f}s")
            take = limit(polish(take))
            s = int(ln["at"] * SR)
            out[s : s + len(take)] += take[: len(out) - s]
            timing.append({"id": ln["id"], "start": ln["at"], "end": round(ln["at"] + len(take) / SR, 3), "text": ln["text"]})
            print(f"{ln['id']:4s} {ln['at']:5.1f}–{ln['at'] + len(take) / SR:5.2f}s  {ln['text']}")
    out = room(out)
    out *= 10 ** (-1 / 20) / np.abs(out).max()
    write(os.path.join(HERE, "vo.wav"), out)
    used = "recordings" if a.recordings else f"{engine}:{voice}"
    json.dump({"voice": used, "lines": timing}, open(os.path.join(HERE, "vo", "timing.json"), "w"), indent=1)
    print("wrote vo.wav")


if __name__ == "__main__":
    main()
