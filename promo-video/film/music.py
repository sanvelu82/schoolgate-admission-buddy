"""Soundtrack for the film: music, sound effects and the voice-over, mixed.

    python3 promo-video/film/music.py          # needs vo.wav (run vo.py first)

Music: uplifting piano and strings. Apple Loops from GarageBand's "Rise Up"
set (piano, plucked strings, strings and brass, bass, organ, beat), which Apple
licenses for use in your own music and videos, plus drums from the "Electro
House" kit. The Rise Up loops are 81 BPM in C major; stretch.swift re-times
them with Apple's audio engine to 64 BPM in A major, so they sit on the film's
128 BPM bar grid with one chord per bar: A, F#m, D, A, F#m, F#m, D, A.
Arranged as a soft piano opening, a build, a drop on the logo, lighter grooves
under the voice, a second lift for the five apps and a final swell on the logo.
The pad, risers and sound effects are synthesised here, in the same key. The
music ducks under the voice. Writes soundtrack.wav (48 kHz stereo).
"""
import os, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from audio_io import read, write

SR = 48000
BPM = 128
BEAT = 60 / BPM            # 0.46875 s
BAR = 4 * BEAT             # 1.875 s (one chord)
DUR = 48 * BAR             # 90 s
N = int(round(DUR * SR))
APPLE = "/Library/Audio/Apple Loops/Apple"
HIPHOP, HOUSE = f"{APPLE}/01 Hip Hop", f"{APPLE}/02 Electro House"
PHASE = 4 * BAR  # the 8-bar piano loops start here: the drop (bar 12) and the outro (bar 44) land on their first chord
rng = np.random.default_rng(3)

# Scene starts in bars (the film uses the same grid: film.js `BARS`).
SC = {"open": 0, "montage": 3, "flow": 7, "logo": 12, "hero": 14, "adm": 18, "fees": 22,
      "bus": 26, "att": 31, "parent": 34, "apps": 37, "brand": 41, "outro": 44, "end": 48}
def at(scene, offset=0.0): return SC[scene] * BAR + offset

def db(x): return 10 ** (x / 20)
def S(t): return int(round(t * SR))
def T(n): return np.arange(n) / SR

# ── loops ───────────────────────────────────────────────────────────────────
def _convert(src, tmp):
    if not os.path.exists(src):
        sys.exit(f"Missing Apple Loop: {src}\nInstall GarageBand's sound library, or edit the arrangement.")
    wav = os.path.join(tmp, "l.wav")
    subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEF32@48000", "-c", "2", "--src-complexity", "bats", "-r", "127", src, wav], check=True)
    return read(wav)[0]

def _level(x, rms_db):
    return x * db(rms_db) / np.sqrt((x.mean(1) ** 2).mean())

_cache = {}
def house(name, rms_db=-20.0):
    """An Electro House loop (128 BPM) at 48 kHz, trimmed to whole bars and levelled."""
    if name not in _cache:
        with tempfile.TemporaryDirectory() as tmp:
            x = _convert(os.path.join(HOUSE, name + ".caf"), tmp)
        n = S(max(1, int(round(len(x) / (BAR * SR)))) * BAR)
        _cache[name] = _level(np.vstack([x, np.zeros((max(0, n - len(x)), 2))])[:n], rms_db)
    return _cache[name]

def _stretch(src, dst, vr, tr):
    subprocess.run(["swift", os.path.join(HERE, "stretch.swift"), src, dst, f"{vr:.6f}", f"{tr:.6f}", "3"], check=True, capture_output=True)

_cal = {}
def _calibrate(n_src, beats, vr, tr, tmp):
    """Where the 2nd and 3rd copies start in the stretched output (measured with clicks)."""
    key = (n_src, beats, vr, tr)
    if key not in _cal:
        x = np.zeros((n_src, 2))
        for b in range(beats):
            i = int(round(b * n_src / beats))
            x[i:i + 48] = np.hanning(96)[48:, None] * 0.8
        write(os.path.join(tmp, "click.wav"), x)
        _stretch(os.path.join(tmp, "click.wav"), os.path.join(tmp, "click_st.wav"), vr, tr)
        env = np.convolve(np.abs(read(os.path.join(tmp, "click_st.wav"))[0].mean(1)), np.ones(24) / 24, "same")
        L = n_src / (vr * tr)
        def peak(n):
            a = max(0, int(n - 0.2 * SR))
            return a + int(np.argmax(env[a:int(n + 0.2 * SR)]))
        _cal[key] = (peak(L), peak(2 * L))
    return _cal[key]

def rise(name, rms_db=-20.0, src_bpm=81, beats=16, semis=-3, bpm=64):
    """A "Rise Up" loop re-timed from 81 BPM in C to 64 BPM in A (8 film bars, 15 s), seamless."""
    if name not in _cache:
        vr = 2 ** (semis / 12)
        tr = bpm / (src_bpm * vr)
        with tempfile.TemporaryDirectory() as tmp:
            x = _convert(os.path.join(HIPHOP, name + ".caf"), tmp)
            n_src = int(round(beats * 60 / src_bpm * SR))
            w = os.path.join(tmp, "in.wav")
            write(w, np.vstack([x, np.zeros((max(0, n_src - len(x)), 2))])[:n_src])
            a, b = _calibrate(n_src, beats, round(vr, 6), round(tr, 6), tmp)
            _stretch(w, os.path.join(tmp, "out.wav"), vr, tr)
            y = read(os.path.join(tmp, "out.wav"))[0]
        seg = y[a:b].copy()
        k = S(0.006)  # what follows the cut blends into its start, so the loop wraps without a click
        seg[:k] = seg[:k] * np.linspace(0, 1, k)[:, None] + y[b:b + k] * np.linspace(1, 0, k)[:, None]
        L = S(beats * 60 / bpm)
        Y = np.fft.rfft(seg, axis=0)  # exact length (the stretch runs ~0.2% fast)
        Z = np.zeros((L // 2 + 1, 2), complex)
        m = min(len(Z), len(Y))
        Z[:m] = Y[:m]
        _cache[name] = _level(np.fft.irfft(Z, L, axis=0), rms_db)
    return _cache[name]

music = np.zeros((N, 2))
padbus = np.zeros((N, 2))  # pad, pumped by the kick later
sfx = np.zeros((N, 2))
send = np.zeros((N, 2))    # reverb send for sfx
kick = np.zeros(N)         # 1 where a four-on-the-floor kick plays (for the pump)

def place(buf, x, t0, gain=0.0, t1=None, fade_in=0.004, fade_out=0.03):
    """Add x (repeated if t1 is later than its length) to buf from t0 to t1."""
    a = S(t0)
    if t1 is None: t1 = t0 + len(x) / SR
    n = min(S(t1) - a, N - a)
    if a < 0: x, n, a = x[-a:], n + a, 0
    if n <= 0: return
    reps = int(np.ceil(n / len(x)))
    y = np.tile(x, (reps, 1))[:n].copy() if x.ndim == 2 else np.tile(x, reps)[:n].copy()
    if y.ndim == 1: y = np.stack([y, y], 1)
    fi, fo = min(n, max(1, S(fade_in))), min(n, max(1, S(fade_out)))
    y[:fi] *= np.linspace(0, 1, fi)[:, None]
    y[-fo:] *= np.linspace(1, 0, fo)[:, None]
    buf[a:a + n] += y * db(gain)

def grid(x, b0, b1, gain=0.0, fx=None, fade_in=0.004, fade_out=0.012, buf=None, ramp=None):
    """Play loop x from bar b0 to bar b1, locked to the global grid (so chords line up).
    fx(y, t0) may filter the slice (t0 = its start in seconds); ramp=(dB_from, dB_to) fades it."""
    buf = music if buf is None else buf
    a, n = S(b0 * BAR), S(b1 * BAR) - S(b0 * BAR)
    off = (a - S(PHASE)) % len(x)
    y = np.tile(x, (int(np.ceil((off + n) / len(x))) + 1, 1))[off:off + n].copy()
    if fx: y = fx(y, b0 * BAR)
    if ramp: y *= db(np.linspace(ramp[0], ramp[1], n))[:, None]
    fi, fo = max(1, S(fade_in)), max(1, S(fade_out))
    y[:fi] *= np.linspace(0, 1, fi)[:, None]
    y[-fo:] *= np.linspace(1, 0, fo)[:, None]
    buf[a:a + n] += y * db(gain)

# ── filters ─────────────────────────────────────────────────────────────────
def stft_filter(x, mask_fn, n=2048, hop=512):
    """Time-varying filter. mask_fn(t, f) -> gain for frame time t (s) and frequencies f."""
    mono = x.ndim == 1
    if mono: x = x[:, None]
    w = np.hanning(n)
    pad = np.zeros((n, x.shape[1]))
    xp = np.vstack([pad, x, pad])
    out = np.zeros_like(xp)
    norm = np.zeros(len(xp))
    f = np.fft.rfftfreq(n, 1 / SR)
    for s in range(0, len(xp) - n, hop):
        t = (s + n / 2 - n) / SR
        g = mask_fn(t, f)
        for c in range(x.shape[1]):
            out[s:s + n, c] += np.fft.irfft(np.fft.rfft(xp[s:s + n, c] * w) * g, n) * w
        norm[s:s + n] += w * w
    out = out / np.maximum(norm, 1e-6)[:, None]
    out = out[n:n + len(x)]
    return out[:, 0] if mono else out

def lp(f, fc, order=4): return 1 / np.sqrt(1 + (f / max(fc, 20)) ** (2 * order))
def hp(f, fc, order=4): return 1 / np.sqrt(1 + (max(fc, 1) / np.maximum(f, 1)) ** (2 * order))
def bandpass(f, fc, q=1.2): return np.exp(-((np.log2(np.maximum(f, 1) / fc)) ** 2) * q * 2)

def sweep(kind, f_from, f_to, t_from, t_to, curve=1.0):
    """fx for grid(): a low-pass ('lp') or high-pass ('hp') moving from f_from to f_to between
    absolute times t_from and t_to (exponential in frequency)."""
    filt = lp if kind == "lp" else hp
    def fx(y, t0):
        def m(t, f):
            u = np.clip((t + t0 - t_from) / (t_to - t_from), 0, 1) ** curve
            return filt(f, f_from * (f_to / f_from) ** u)
        return stft_filter(y, m)
    return fx

def fixed(kind, fc):
    filt = lp if kind == "lp" else hp
    return lambda y, t0: stft_filter(y, lambda t, f: filt(f, fc))

def reverb(x, rt=2.4, wet=1.0, pre=0.02, seed=1):
    r = np.random.default_rng(seed)
    n = int(rt * SR)
    t = T(n)
    ir = np.stack([r.standard_normal(n), r.standard_normal(n)], 1) * np.exp(-6.9 * t / rt)[:, None]
    ir = stft_filter(ir, lambda tt, f: 1 / np.sqrt(1 + (f / (9000 * np.exp(-tt * 1.4) + 1200)) ** 4))
    ir[: int(pre * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum() / 2)
    L = 1 << int(np.ceil(np.log2(len(x) + n)))
    y = np.stack([np.fft.irfft(np.fft.rfft(x[:, c], L) * np.fft.rfft(ir[:, c], L), L)[: len(x)] for c in range(2)], 1)
    return y * wet

# ── synths (all in A major, the loops' key) ─────────────────────────────────
NAMES = {"C": 0, "C#": 1, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
def hz(note):
    name, octave = note[:-1], int(note[-1])
    return 440.0 * 2 ** ((NAMES[name] + 12 * (octave + 1) - 69) / 12)

# The loops' chords, one per bar, starting at PHASE.
PROGRESSION = ["A", "F#m", "D", "A", "F#m", "F#m", "D", "A"]
VOICING = {"A": ["A2", "E3", "A3", "C#4", "E4", "A4"],
           "F#m": ["F#2", "C#3", "F#3", "A3", "C#4", "E4"],
           "D": ["D2", "A2", "D3", "F#3", "A3", "E4"]}

def chord_at(t):
    return PROGRESSION[int(np.floor((t - PHASE) / BAR + 1e-9)) % len(PROGRESSION)]

def pad(t0, t1, gain=-16, bright=2600):
    """Warm, wide detuned pad following the loops' chords (crossfading at each bar)."""
    n = S(t1) - S(t0)
    t = T(n) + t0
    out = np.zeros((n, 2))
    idx = (np.floor((t - PHASE) / BAR + 1e-9).astype(int)) % len(PROGRESSION)
    k = S(0.25)
    for name, notes in VOICING.items():
        on = np.isin(idx, [i for i, c in enumerate(PROGRESSION) if c == name]).astype(float)
        if not on.any(): continue
        w = np.clip(np.convolve(on, np.ones(k) / k, "same"), 0, 1)
        live = w > 1e-4
        for i, nm in enumerate(notes):
            f0 = hz(nm)
            for ch, det in ((0, -0.006), (1, 0.006)):
                for d2 in (-0.0035, 0.0, 0.0035):
                    f = f0 * (1 + det + d2) * (1 + 0.002 * np.sin(2 * np.pi * 0.21 * t + i))
                    ph = 2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 6.28)
                    tone = sum(np.sin(h * ph) / h ** 1.6 for h in range(1, 7))
                    out[:, ch] += np.where(live, tone * w, 0) * (0.6 if i == 0 else 0.9 if i < 3 else 0.55)
    out = stft_filter(out, lambda tt, f: lp(f, bright))
    out /= np.abs(out).max() + 1e-9
    return out * db(gain)

def bell(f, dur=2.2, ratio=2.0, index=1.6, decay=0.7):
    t = T(S(dur))
    env = np.exp(-t / decay) * (1 - np.exp(-t / 0.002))
    y = np.sin(2 * np.pi * f * t + index * np.exp(-t / (decay * 0.5)) * np.sin(2 * np.pi * f * ratio * t))
    y += 0.25 * np.sin(2 * np.pi * f * 2.01 * t) * np.exp(-t / (decay * 0.4))
    return y * env

def noise(dur, seed=None):
    r = np.random.default_rng(seed)
    return np.stack([r.standard_normal(S(dur)), r.standard_normal(S(dur))], 1)

def pan_sweep(y, p_from, p_to):
    p = np.linspace(p_from, p_to, len(y))
    y[:, 0] *= np.sqrt((1 - p) / 2) * 1.41
    y[:, 1] *= np.sqrt((1 + p) / 2) * 1.41
    return y

def whoosh(t0, dur=0.9, gain=-20, up=True, pan=True, seed=0, lo=300, hi=4500):
    """Air rushing past; peaks at t0."""
    x = noise(dur, seed)
    a, b = (lo, hi) if up else (hi, lo)
    y = stft_filter(x, lambda tt, f: bandpass(f, a * (b / a) ** np.clip(tt / dur, 0, 1), 1.0), n=1024, hop=256)
    y *= (np.sin(np.pi * np.clip(T(len(y)) / dur, 0, 1)) ** 2.2)[:, None]
    if pan: y = pan_sweep(y, -0.7, 0.7) if up else pan_sweep(y, 0.7, -0.7)
    y /= np.abs(y).max() + 1e-9
    place(sfx, y, t0 - dur * 0.55, gain)
    place(send, y, t0 - dur * 0.55, gain - 6)

def swish(t0, gain=-18, left_to_right=True, seed=0):
    """A fast whip pan: short, bright, hard-panned across."""
    dur = 0.42
    x = noise(dur, seed)
    y = stft_filter(x, lambda tt, f: bandpass(f, 900 * (7000 / 900) ** np.sin(np.pi / 2 * np.clip(tt / dur, 0, 1)), 0.8), n=512, hop=128)
    t = T(len(y))
    y *= (np.exp(-((t - dur * 0.45) / (dur * 0.2)) ** 2))[:, None]
    y = pan_sweep(y, -0.95, 0.95) if left_to_right else pan_sweep(y, 0.95, -0.95)
    y /= np.abs(y).max() + 1e-9
    place(sfx, y, t0 - dur * 0.45, gain)
    place(send, y, t0 - dur * 0.45, gain - 8)

def shimmer(t0, gain=-22, notes=("E5", "A5", "B5", "E6", "A6")):
    """A glassy upward sparkle (for light sweeps)."""
    for i, nm in enumerate(notes):
        b = bell(hz(nm), 1.2, 3.0, 0.9, 0.35)
        place(sfx, b, t0 + i * 0.035, gain - i * 0.8)
        place(send, b, t0 + i * 0.035, gain - 2)

def crash(t0, gain=-14, decay=1.8):
    """Synth cymbal: bright filtered noise with a long tail."""
    x = noise(decay * 2.2, 11)
    t = T(len(x))
    y = stft_filter(x, lambda tt, f: hp(f, 3800, 2) * (0.6 + 0.4 * bandpass(f, 9000, 0.4)))
    y *= (np.exp(-t / decay) * (1 - np.exp(-t / 0.002)))[:, None]
    y /= np.abs(y).max() + 1e-9
    place(sfx, y, t0, gain)
    place(send, y, t0, gain - 6)

def reverse_cymbal(t_hit, dur=1.4, gain=-18):
    x = noise(dur, 12)
    y = stft_filter(x, lambda tt, f: hp(f, 3000, 2))
    y *= (np.linspace(0, 1, len(y)) ** 3)[:, None]
    y /= np.abs(y).max() + 1e-9
    place(sfx, y, t_hit - dur, gain, fade_out=0.004)

def impact(t0, gain=-6, big=True):
    """A deep cinematic hit (sub drop + body) with an A major chord blooming into the reverb."""
    t = T(S(2.5))
    f = 36 + 72 * np.exp(-t * 7)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (1.0 if big else 0.5)) * (1 - np.exp(-t / 0.004))
    nz = noise(0.6, 9)[:, 0]
    body = stft_filter(nz, lambda tt, ff: lp(ff, 900)) * np.exp(-T(len(nz)) / 0.09)
    click = stft_filter(nz[: S(0.02)], lambda tt, ff: (ff > 2500).astype(float)) * np.exp(-T(S(0.02)) / 0.004)
    y = sub * 1.0
    y[: len(body)] += body * 0.5
    y[: len(click)] += click * 0.3
    y /= np.abs(y).max()
    place(sfx, y, t0, gain)
    chord = sum(bell(hz(n), 3.0, 2.0, 1.2, 1.4) for n in ["A3", "E4", "A4", "B4", "C#5", "E5"]) / 6
    place(sfx, chord, t0, gain - (9 if big else 13))
    place(send, chord, t0, gain - 3)
    place(send, y, t0, gain - 10)

def riser(t0, t1, gain=-16, seed=4, base="A3"):
    dur = t1 - t0
    x = noise(dur, seed)
    y = stft_filter(x, lambda tt, f: bandpass(f, 250 * (9000 / 250) ** (np.clip(tt / dur, 0, 1) ** 1.6), 0.7), n=1024, hop=256)
    t = T(len(y))
    y *= (np.clip(t / dur, 0, 1) ** 2.4)[:, None]
    f = hz(base) * 2 ** (np.clip(t / dur, 0, 1) ** 2)  # glides up an octave
    y += (np.sin(2 * np.pi * np.cumsum(f) / SR) * (np.clip(t / dur, 0, 1) ** 2.5) * 0.25)[:, None]
    y[-S(0.01):] *= np.linspace(1, 0, S(0.01))[:, None]
    y /= np.abs(y).max() + 1e-9
    place(sfx, y, t0, gain)
    place(send, y, t0, gain - 4)

def reverse_swell(t_hit, dur=1.4, gain=-14, notes=("A3", "E4", "A4", "C#5")):
    x = sum(bell(hz(n), dur, 2.0, 1.4, 0.9) for n in notes) / len(notes)
    wet = reverb(np.vstack([np.stack([x, x], 1), np.zeros((S(1.0), 2))]), 2.0)
    y = wet[::-1][-S(dur):] if len(wet) > S(dur) else wet[::-1]
    y = y[: S(dur)]
    y *= (np.linspace(0, 1, len(y)) ** 2)[:, None]
    y /= np.abs(y).max() + 1e-9
    place(sfx, y, t_hit - len(y) / SR, gain, fade_out=0.005)

def chime(t0, notes=("E6", "A6"), gain=-20, gap=0.09):
    for i, nm in enumerate(notes):
        b = bell(hz(nm), 1.6, 2.0, 1.1, 0.45)
        place(sfx, b, t0 + i * gap, gain)
        place(send, b, t0 + i * gap, gain - 4)

def tick(t0, gain=-28, f=3200, seed=None):
    n = S(0.03)
    t = T(n)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.004) + 0.4 * np.random.default_rng(seed).standard_normal(n) * np.exp(-t / 0.002)
    place(sfx, y, t0, gain)

def blip(t0, nm, gain=-26):
    b = bell(hz(nm), 0.6, 1.0, 0.8, 0.12)
    place(sfx, b, t0, gain)
    place(send, b, t0, gain - 6)

def thud(t0, gain=-10):
    t = T(S(0.4))
    f = 50 + 70 * np.exp(-t * 25)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.09)
    nz = noise(0.4, 21)[:, 0]
    y += 0.35 * stft_filter(nz, lambda tt, ff: bandpass(ff, 1800, 0.8)) * np.exp(-t / 0.03)
    y /= np.abs(y).max()
    place(sfx, y, t0, gain)

def tom(t0, nm, gain=-14):
    """Soft tuned 'thock' + glassy pluck for the montage cuts."""
    t = T(S(0.6))
    f = hz(nm) / 2 * (1 + 0.6 * np.exp(-t * 30))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)
    y += 0.6 * bell(hz(nm) * 2, 0.6, 3.0, 1.0, 0.25)
    y /= np.abs(y).max()
    place(sfx, y, t0, gain)
    place(send, y, t0, gain - 2)

def taiko(t0, gain=-12, pitch=1.0):
    """A big low drum hit for the builds."""
    t = T(S(0.9))
    f = (58 + 60 * np.exp(-t * 18)) * pitch
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.22)
    nz = noise(0.9, 23)[:, 0]
    y += 0.5 * stft_filter(nz, lambda tt, ff: lp(ff, 700) * hp(ff, 90)) * np.exp(-t / 0.05)
    y /= np.abs(y).max()
    place(music, y, t0, gain)
    place(send, y, t0, gain - 8)

# ══ arrangement (bars) ════════════════════════════════════════════════════════
piano, plucks, strings = rise("Rise Up Piano"), rise("Rise Up Plucks"), rise("Rise Up Strings and Brass")
bass, organ, hhbeat = rise("Rise Up Bass"), rise("Rise Up Organ"), rise("Rise Up Beat")
four, laid, prog = house("Four Four Beat"), house("Laid Back Beat"), house("Progressive Beat")
topper, roll = house("Tight House Topper"), house("Big Snare Roll Topper")

def beat(x, b0, b1, gain):
    grid(x, b0, b1, gain)
    kick[S(b0 * BAR):S(b1 * BAR)] = 1

# 1 · open (bars 0–3): the piano alone, far away, slowly coming closer
grid(piano, 0, 7, -3, fx=sweep("lp", 750, 6500, 0.3, 7 * BAR, 1.5), fade_in=2.2)
place(padbus, pad(0, 7 * BAR, -15, bright=1600), 0, 0, 7 * BAR, fade_in=3.5, fade_out=0.02)
# 2 · montage (bars 3–7): plucked strings and the bass join, a soft hit on every cut
grid(plucks, 3, 7, -8, fx=sweep("lp", 1800, 9000, 3 * BAR, 7 * BAR), fade_in=0.3)
grid(bass, 5, 7, -9, fx=sweep("lp", 180, 1400, 5 * BAR, 7 * BAR), fade_in=0.5)
# 3 · flow (bars 7–11.75): strings rise, drums gather, then one beat of air before the drop
grid(piano, 7, 11.75, -5)
grid(plucks, 7, 11.75, -8)
grid(bass, 7, 11.75, -7)
grid(strings, 7, 11.75, -5, ramp=(-16, 0), fx=sweep("lp", 900, 9000, 7 * BAR, 11.5 * BAR, 1.3))
place(padbus, pad(7 * BAR, 11.75 * BAR, -16, bright=2400), 7 * BAR, 0, 11.75 * BAR, fade_out=0.02)
grid(topper, 8, 11.75, -12, fx=sweep("hp", 1200, 300, 8 * BAR, 11.5 * BAR))
grid(roll, 10, 11.75, -7, ramp=(-16, 0), fx=sweep("hp", 160, 1400, 10 * BAR, 11.75 * BAR))
for i in range(int(4.75 * 4)):  # drums gathering: every beat from bar 7, then every half beat
    tb = 7 * BAR + i * BEAT
    taiko(tb, -24 + i * 0.55, 1.0)
for i in range(8):
    taiko(10 * BAR + i * BEAT / 2 + BEAT * 3, -16 + i * 0.6, 1.08)  # (bars 10.75–11.75)

# 4 · logo + 5 · hero (bars 12–18): the drop, everything together
beat(four, 12, 17.75, -3)
grid(topper, 12, 18, -10)
grid(piano, 12, 18, -3)
grid(strings, 12, 14, -2)
grid(strings, 14, 18, -5)
grid(plucks, 12, 18, -7)
grid(bass, 12, 18, -4)
place(padbus, pad(12 * BAR, 18 * BAR, -17), 12 * BAR, 0, 18 * BAR)

# 6 · admissions + 7 · fees (bars 18–26): lighter, half-time groove under the voice
grid(hhbeat, 18, 26, -6)
grid(topper, 22, 26, -14)
grid(piano, 18, 26, -5)
grid(plucks, 18, 26, -9)
grid(bass, 18, 26, -6)
grid(organ, 22, 26, -14)
place(padbus, pad(18 * BAR, 26 * BAR, -19), 18 * BAR, 0, 26 * BAR)

# 8 · bus (bars 26–31): moving again
beat(prog, 26, 30.75, -5)
grid(topper, 26, 31, -11)
grid(piano, 26, 31, -4)
grid(strings, 26, 31, -7, fade_in=0.4)
grid(plucks, 26, 31, -8)
grid(bass, 26, 31, -5)
place(padbus, pad(26 * BAR, 31 * BAR, -19), 26 * BAR, 0, 31 * BAR)

# 9 · attendance (bars 31–34): breakdown, no drums
grid(piano, 31, 34, -6, fx=fixed("lp", 2600))
grid(strings, 31, 34, -11, fx=fixed("lp", 2000))
grid(bass, 31, 34, -9, fx=fixed("lp", 400))
grid(roll, 33, 34, -9, ramp=(-16, 0), fx=sweep("hp", 200, 1200, 33 * BAR, 34 * BAR))
place(padbus, pad(31 * BAR, 34 * BAR, -14), 31 * BAR, 0, 34 * BAR, fade_in=0.3)

# 10 · parent app (bars 34–37)
beat(four, 34, 37, -5)
grid(topper, 34, 37, -12)
grid(piano, 34, 37, -4)
grid(plucks, 34, 37, -8)
grid(bass, 34, 37, -5)
grid(organ, 34, 37, -14)
place(padbus, pad(34 * BAR, 37 * BAR, -19), 34 * BAR, 0, 37 * BAR)

# 11 · five apps (bars 37–41): the second lift
beat(four, 37, 40.75, -3)
grid(topper, 37, 40.75, -10)
grid(piano, 37, 40.75, -3)
grid(strings, 37, 40.75, -3)
grid(plucks, 37, 40.75, -7)
grid(bass, 37, 40.75, -4)
grid(roll, 40, 40.75, -7, ramp=(-14, 0), fx=sweep("hp", 160, 1400, 40 * BAR, 40.75 * BAR))
place(padbus, pad(37 * BAR, 40.75 * BAR, -18), 37 * BAR, 0, 40.75 * BAR)

# 12 · your brand (bars 41–44): half-time and warm, then a last build
grid(hhbeat, 41, 43.75, -6)
grid(piano, 41, 43.75, -4)
grid(strings, 41, 43.75, -7)
grid(bass, 41, 43.75, -5)
grid(roll, 43, 43.75, -8, ramp=(-16, 0), fx=sweep("hp", 160, 1400, 43 * BAR, 43.75 * BAR))
place(padbus, pad(41 * BAR, 43.75 * BAR, -18), 41 * BAR, 0, 43.75 * BAR)
for i in range(6):
    taiko(43 * BAR + i * BEAT / 2, -18 + i * 0.8, 1.08)

# 13 · outro (bars 44–48): one last full bar, then piano and strings ring out to the home chord
beat(four, 44, 46, -5)
grid(piano, 44, 48, -3, fx=sweep("lp", 12000, 1800, 46 * BAR, 48 * BAR), fade_out=0.8)
grid(strings, 44, 48, -3, fx=sweep("lp", 12000, 1500, 46.5 * BAR, 48 * BAR), fade_out=0.8)
grid(plucks, 44, 46, -7, fade_out=0.4)
grid(bass, 44, 47, -5, fade_out=0.6)
outro_pad = pad(44 * BAR, 48 * BAR, -13)
outro_pad *= np.concatenate([np.ones(S(4.5)), np.linspace(1, 0, len(outro_pad) - S(4.5)) ** 1.4])[:, None]
place(padbus, outro_pad, 44 * BAR, 0, fade_in=0.05)

# sidechain pump: the pad breathes with the kick
ph = (T(N) % BEAT) / BEAT
pump = 1 - 0.5 * kick * np.exp(-ph * BEAT / 0.12) * (1 - np.exp(-ph * BEAT / 0.004))
music += padbus * pump[:, None]

# ══ sound design ══════════════════════════════════════════════════════════════
# 1 · open: distant sparkles
for t0, nm in [(0.9, "E5"), (1.7, "A5"), (2.6, "C#6"), (3.3, "B5"), (3.9, "E6"), (4.6, "A6")]:
    blip(t0, nm, -34)
# open → montage: zoom through the light
reverse_swell(at("montage"), 1.4, -17)
whoosh(at("montage"), 1.0, -22, seed=2)
# 2 · montage: a tuned hit on every cut (one bar each)
for i, nm in enumerate(["A3", "C#4", "F#4", "A4"]):
    t0 = at("montage", i * BAR)
    tom(t0, nm, -15)
    thud(t0, -17)
    if i: swish(t0, -26, i % 2 == 1, seed=10 + i)
# montage → flow: the last tile turns into its chip
whoosh(at("flow"), 0.8, -24, seed=31)
chime(at("flow", 0.05), ("A5", "E6"), -27, 0.08)
# 3 · flow: chips pop in, streams draw, everything is pulled into one point
for i in range(12):
    blip(at("flow", 0.1 + i * 0.06), ["A4", "C#5", "E5", "A5", "B5", "E5"][i % 6], -31)
whoosh(at("flow", 1.5), 0.9, -25, seed=33, lo=200, hi=3000)
for i in range(12):
    whoosh(at("flow", 3.9 + ((i * 5) % 12) * 0.2 + 1.2), 0.8, -32, up=False, seed=40 + i)
riser(at("flow", 3.75), 11.75 * BAR, -15)
reverse_cymbal(at("logo"), 1.6, -20)
reverse_swell(at("logo"), 1.6, -15)
# 4 · logo: the drop
impact(at("logo"), -7, big=True)
crash(at("logo"), -17)
reverse_swell(at("logo", 0.75), 0.7, -26, ("E5", "A5"))
chime(at("logo", 0.75), ("A5", "E6"), -27, 0.12)
# logo → hero: fly through the mark
whoosh(at("hero", 0.05), 1.1, -20, seed=51, lo=150, hi=6000)
# 5 · hero: the devices arrive
whoosh(at("hero", 0.45), 0.8, -29, seed=52)
for i, side in enumerate([True, False]):
    swish(at("hero", 1.25 + i * 0.2), -30, side, seed=53 + i)
# hero → admissions: push into the laptop screen
reverse_cymbal(at("adm"), 0.9, -24)
whoosh(at("adm"), 0.9, -22, seed=60, lo=200, hi=5000)
# 6 · admissions: typing, the admission number, printing
A = at("adm")
for start, text, cps in [(A + 1.2, "Aarav Kumar", 17), (A + 2.05, "Grade 1 · A", 18), (A + 2.8, "14 Mar 2020", 18), (A + 3.5, "Rakesh Kumar", 18), (A + 4.25, "98765 43210", 18)]:
    for k in range(len(text)):
        tick(start + k / cps, -36, 2600 + (k % 3) * 300, seed=k)
chime(A + 3.75, ("A5", "C#6", "E6"), -22, 0.07)
tick(A + 5.05, -24, 1800)
whoosh(A + 5.5, 0.8, -25, seed=77)
# admissions → fees: whip pan
swish(at("fees"), -19, True, seed=78)
# 7 · fees
F = at("fees")
for i in range(4):
    tick(F + 2.0 + i * 0.16, -32, 2200, seed=90 + i)
whoosh(F + 3.05, 0.6, -28, seed=79)
chime(F + 3.3, ("E5", "A5"), -21)
thud(F + 4.4, -11)
# fees → bus: a streak of light
whoosh(at("bus"), 0.9, -24, seed=81, lo=600, hi=9000)
shimmer(at("bus", -0.1), -27)
# 8 · bus
B = at("bus")
for i in range(5):
    blip(B + 0.6 + i * 0.25, ["A4", "C#5", "E5", "F#5", "A5"][i], -32)
chime(B + 3.25, ("C#6", "F#6"), -21)
chime(B + 7.0, ("E5", "A5"), -21)
# bus → attendance: the iris closes on the bus
whoosh(at("att"), 0.8, -23, up=False, seed=84)
thud(at("att"), -16)
# 9 · attendance: tap and success
TAP = at("att", 1.65)
tick(TAP, -18, 1500)
chime(TAP + 0.08, ("A5", "E6"), -18, 0.08)
chime(at("att", 2.6), ("E5", "A5"), -22)
# attendance → parent: vertical push
whoosh(at("parent"), 0.8, -23, seed=86, lo=250, hi=5000)
# 10 · parent cards
for t0 in [0.45, 1.25, 1.85, 2.4]:
    whoosh(at("parent", t0 + 0.3), 0.55, -30, seed=int(t0 * 30))
    blip(at("parent", t0 + 0.3), "E5", -32)
# parent → apps: whip
swish(at("apps"), -19, False, seed=88)
# 11 · five apps (film.js: the devices arrive as the voice names them)
for t0 in [1.75, 2.36, 3.08, 3.47, 3.85]:
    whoosh(at("apps", t0 + 0.35), 0.5, -31, seed=int(t0 * 50))
riser(at("apps", 5.6), 40.75 * BAR, -20, seed=6)
# apps → brand: the carousel whips away
reverse_swell(at("brand"), 0.9, -22)
swish(at("brand"), -18, True, seed=89)
impact(at("brand"), -12, big=False)
# 12 · brand: the school icon changes
for t0, nm in [(1.5, "C#6"), (2.6, "E6"), (3.6, "A6")]:
    blip(at("brand", t0 + 0.05), nm, -28)
# brand → outro: last build, the icon becomes the Danube mark
riser(at("brand", 4.2), 43.75 * BAR, -17, seed=8)
reverse_cymbal(at("outro"), 1.2, -20)
reverse_swell(at("outro"), 1.2, -16)
# 13 · outro
impact(at("outro"), -8, big=True)
crash(at("outro"), -18, decay=2.4)
chime(at("outro", 0.65), ("A5", "E6"), -28, 0.12)
blip(at("outro", 4.0), "E6", -28)
chime(at("outro", 5.65), ("A5", "C#6", "E6", "A6"), -30, 0.14)

# ══ mix ═══════════════════════════════════════════════════════════════════════
vo_path = os.path.join(HERE, "vo.wav")
if not os.path.exists(vo_path):
    sys.exit("vo.wav is missing: run vo.py first")
vo, _ = read(vo_path)
vo = vo[:, 0][:N] if vo.shape[1] else vo[:N]
vo = np.pad(vo, (0, N - len(vo)))

# duck the music under the voice (block RMS → attack/release → gain)
blk = S(0.01)
rms = np.sqrt(np.add.reduceat(vo ** 2, np.arange(0, N, blk)) / blk)
active = np.clip((20 * np.log10(rms + 1e-9) + 45) / 15, 0, 1)
env = np.zeros_like(active)
e = 0.0
for i, v in enumerate(active):
    e = e + (v - e) * (0.35 if v > e else 0.03)
    env[i] = e
envs = np.interp(np.arange(N) / blk, np.arange(len(env)), env)
duck = db(-12 * envs)

music *= db(-4)
# while the voice speaks, also carve its frequencies (1–5 kHz) out of the music
carved = stft_filter(music, lambda t, f: 1 - 0.6 * bandpass(f, 2400, 0.5))
music = music * (1 - envs)[:, None] + carved * envs[:, None]
wet = reverb(send, 2.6, 1.0)
vo2 = np.stack([vo, vo], 1) * db(1.5)
mix = music * duck[:, None] + sfx + wet * db(-4) + vo2

# level: voice at about -16.5 dBFS RMS while speaking (≈ -15 LUFS overall)
vb = np.sqrt(np.add.reduceat(vo2[:, 0] ** 2, np.arange(0, N, blk)) / blk)
speech = vb[vb > db(-40)]
peak = 10 ** ((-16.5 - 20 * np.log10(np.sqrt((speech ** 2).mean()))) / 20)  # gain to apply
mix *= peak

# look-ahead peak limiter, ceiling -1 dBFS (5 ms look-ahead, 120 ms release)
ceil = db(-1)
b = S(0.001)
nb = N // b + 1
pk = np.zeros(nb)
np.maximum.at(pk, np.arange(N) // b, np.abs(mix).max(1))
need = np.minimum(1, ceil / np.maximum(pk, 1e-9))
look = 5
need = np.min(np.stack([np.roll(need, -k) for k in range(look + 1)]), 0)
g = np.ones(nb)
cur = 1.0
rel = 1 - np.exp(-1 / 120)
for i in range(nb):
    cur = need[i] if need[i] < cur else cur + (need[i] - cur) * rel
    g[i] = cur
mix *= np.interp(np.arange(N) / b, np.arange(nb), g)[:, None]
mix = np.clip(mix, -ceil, ceil)
fade = S(0.8)
mix[-fade:] *= np.linspace(1, 0, fade)[:, None]

write(os.path.join(HERE, "soundtrack.wav"), mix)
if os.environ.get("STEMS"):  # for checking the balance: music, effects, voice (before the limiter)
    np.save(os.environ["STEMS"], np.stack([(music * duck[:, None])[:, 0] * peak, (sfx + wet * db(-4))[:, 0] * peak, vo2[:, 0] * peak]))
rms_all = 20 * np.log10(np.sqrt((mix ** 2).mean()))
print(f"wrote soundtrack.wav  {DUR}s  peak {20 * np.log10(np.abs(mix).max()):.1f} dBFS  rms {rms_all:.1f} dBFS  limiter max {20 * np.log10(g.min()):.1f} dB")
