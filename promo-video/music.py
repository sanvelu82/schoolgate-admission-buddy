"""Original background music for the Danube promo (86.4 s, 100 BPM, D major).

Everything is synthesised here, so there are no rights issues. Scene changes in
promo.js fall on this beat grid (every 1.2 s = 2 beats).

    python3 promo-video/music.py   ->  promo-video/music.wav
"""
import os
import wave

import numpy as np

SR = 48000
BPM = 100
BEAT = 60 / BPM          # 0.6 s
BAR = 4 * BEAT           # 2.4 s
DUR = 86.4
N = int(DUR * SR)
rng = np.random.default_rng(7)

# Section times (seconds) — match the video
DRUMS_IN, CLAP_IN, HATS_IN, BELLS_IN, OUTRO = 10.8, 18.0, 25.2, 42.0, 79.2


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


# Chords: (bass, [upper voices])
D = (50, [62, 66, 69, 74])
A = (45, [61, 64, 69, 73])
Bm = (47, [62, 66, 71, 74])
G = (43, [62, 67, 71, 74])
PROG = [D, A, Bm, G]
N_BARS = int(round(DUR / BAR))  # 36


def chord_for(bar):
    if bar == 33:
        return G
    if bar == 34:
        return A
    if bar >= 35:
        return D
    return PROG[bar % 4]


L = np.zeros(N)
R = np.zeros(N)
send_L = np.zeros(N)   # reverb send
send_R = np.zeros(N)


def add(buf, start_s, sig):
    i = int(round(start_s * SR))
    if i >= N:
        return
    j = min(N, i + len(sig))
    buf[i:j] += sig[: j - i]


def add_st(start_s, sig, pan=0.0, gain=1.0, rev=0.0):
    """Adds a mono signal with equal-power pan (-1..1) and a reverb send."""
    lg = np.cos((pan + 1) * np.pi / 4) * gain
    rg = np.sin((pan + 1) * np.pi / 4) * gain
    add(L, start_s, sig * lg)
    add(R, start_s, sig * rg)
    if rev:
        add(send_L, start_s, sig * lg * rev)
        add(send_R, start_s, sig * rg * rev)


def tt(sec):
    return np.arange(int(sec * SR)) / SR


# ── sidechain envelope (pad/arp duck under the kick) ─────────────────────────
duck = np.ones(N)
kick_times = [k * BEAT for k in range(int(DRUMS_IN / BEAT), int(OUTRO / BEAT))]
dk = tt(0.45)
duck_shape = 1 - 0.38 * np.exp(-dk / 0.11)
for kt in kick_times:
    i = int(kt * SR)
    j = min(N, i + len(dk))
    duck[i:j] = np.minimum(duck[i:j], duck_shape[: j - i])

# ── pad ──────────────────────────────────────────────────────────────────────
pad_L = np.zeros(N)
pad_R = np.zeros(N)
for bar in range(N_BARS):
    start = bar * BAR
    _, notes = chord_for(bar)
    last = bar == N_BARS - 1
    length = BAR + (2.6 if last else 0.9)
    t = tt(length)
    atk = 0.9 if bar < 2 else 0.35
    env = np.minimum(1, t / atk)
    rel_start = length - (2.6 if last else 0.9)
    env *= np.where(t > rel_start, np.exp(-(t - rel_start) / (0.9 if last else 0.3)), 1)
    harmonics = 3 if bar < 2 else 6
    for v, m in enumerate(notes):
        f = midi(m)
        for d, pan in ((-7, -0.6), (0, 0.0), (7, 0.6)):
            fd = f * 2 ** (d / 1200)
            ph = rng.uniform(0, 2 * np.pi)
            s = np.zeros_like(t)
            for k in range(1, harmonics + 1):
                s += np.sin(2 * np.pi * fd * k * t + ph * k) / k * np.exp(-k / 3.2)
            s *= env * 0.022
            lg, rg = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
            add(pad_L, start, s * lg)
            add(pad_R, start, s * rg)
# Intro swell, a lift during the features, and a calmer outro
pad_gain = np.interp(np.arange(N) / SR, [0, 4.0, 10.8, 42, 79.2, 80, DUR], [0.0, 0.85, 1.0, 1.0, 1.1, 1.25, 1.25])
pad_L *= pad_gain
pad_R *= pad_gain
L += pad_L * duck
R += pad_R * duck
send_L += pad_L * 0.35
send_R += pad_R * 0.35

# ── arpeggio (soft pluck, ping-pong delay) ───────────────────────────────────
arp_L = np.zeros(N)
arp_R = np.zeros(N)
PATTERN = [0, 1, 2, 3, 2, 1, 3, 2]
pt = tt(0.9)
for step in range(int(4.8 / (BEAT / 2)), int(84.0 / (BEAT / 2))):
    st = step * BEAT / 2
    bar = int(st // BAR)
    _, notes = chord_for(bar)
    m = notes[PATTERN[step % 8]] + 12
    f = midi(m)
    env = np.minimum(1, pt / 0.004) * np.exp(-pt / 0.2)
    s = (np.sin(2 * np.pi * f * pt) + 0.35 * np.sin(4 * np.pi * f * pt) * np.exp(-pt / 0.06)
         + 0.12 * np.sin(6 * np.pi * f * pt) * np.exp(-pt / 0.04)) * env
    lvl = 0.06 if st < 10.8 else 0.08
    if st >= OUTRO:
        lvl *= max(0.0, 1 - (st - OUTRO) / 4.8)
    pan = -0.35 if step % 2 == 0 else 0.35
    lg, rg = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    add(arp_L, st, s * lvl * lg)
    add(arp_R, st, s * lvl * rg)
# dotted-eighth ping-pong delay
dly = int(0.45 * SR)
for _ in range(1):
    dl = np.zeros(N)
    dr = np.zeros(N)
    srcl, srcr = arp_L.copy(), arp_R.copy()
    fb = 0.38
    for n in range(1, 6):
        g = fb ** n
        shift = dly * n
        if n % 2:
            dl[shift:] += srcr[: N - shift] * g
            dr[shift:] += srcl[: N - shift] * g
        else:
            dl[shift:] += srcl[: N - shift] * g
            dr[shift:] += srcr[: N - shift] * g
arp_L += dl * 0.55
arp_R += dr * 0.55
L += arp_L * duck
R += arp_R * duck
send_L += arp_L * 0.3
send_R += arp_R * 0.3

# ── bass ─────────────────────────────────────────────────────────────────────
bt = tt(0.55)
for k in range(int(DRUMS_IN / BEAT), int(OUTRO / BEAT)):
    st = k * BEAT + BEAT / 2          # off-beat bass, between kicks
    bar = int(st // BAR)
    root, _ = chord_for(bar)
    f = midi(root - 12 if root > 47 else root)
    env = np.minimum(1, bt / 0.008) * np.exp(-bt / 0.16)
    s = (np.sin(2 * np.pi * f * bt) + 0.3 * np.sin(4 * np.pi * f * bt)) * env
    add_st(st, s, 0, 0.13)

# ── drums ────────────────────────────────────────────────────────────────────
kt_ = tt(0.5)
kick_phase = 2 * np.pi * np.cumsum(48 + 110 * np.exp(-kt_ / 0.028)) / SR
kick = np.sin(kick_phase) * np.exp(-kt_ / 0.22)
kick[: int(0.003 * SR)] += rng.normal(0, 0.3, int(0.003 * SR))
for t0 in kick_times:
    add_st(t0, kick, 0, 0.33)

noise = rng.normal(0, 1, int(0.4 * SR))
ct = tt(0.4)
clap_src = np.diff(noise, prepend=0)                        # brighter noise
clap = clap_src * (np.exp(-ct / 0.09) * 0.8 + 0.4 * np.exp(-np.maximum(ct - 0.012, 0) / 0.05) * (ct > 0.012))
for k in range(int(CLAP_IN / BEAT), int(OUTRO / BEAT)):
    if k % 2 == 1:
        add_st(k * BEAT, clap, 0.1, 0.035, rev=0.9)

hat_src = np.diff(np.diff(rng.normal(0, 1, int(0.08 * SR)), prepend=0), prepend=0)
ht = tt(0.08)
hat = hat_src * np.exp(-ht / 0.018)
for k in range(int(HATS_IN / (BEAT / 2)), int(OUTRO / (BEAT / 2))):
    if k % 2 == 1:
        add_st(k * BEAT / 2, hat, -0.25 if (k // 2) % 2 else 0.25, 0.012)

# ── bells (FM) ───────────────────────────────────────────────────────────────
def bell(f, length=2.2):
    t = tt(length)
    index = 2.2 * np.exp(-t / 0.35)
    s = np.sin(2 * np.pi * f * t + index * np.sin(2 * np.pi * 3.5 * f * t))
    return s * np.minimum(1, t / 0.003) * np.exp(-t / 0.75)

MOTIFS = {  # per chord: (beat offset, midi)
    0: [(0, 81), (1.5, 78), (3, 74)],
    1: [(0, 76), (1.5, 81), (3, 85)],
    2: [(0, 83), (1.5, 78), (3, 74)],
    3: [(0, 79), (1.5, 83), (3, 86)],
}
for bar in range(int(BELLS_IN / BAR), 33):
    if bar % 2:
        continue
    for off, m in MOTIFS[bar % 4]:
        add_st(bar * BAR + off * BEAT, bell(midi(m)), 0.3 if m % 2 else -0.3, 0.05, rev=1.2)
# Outro: a gentle rising line as the logo and the call to action appear
for off, m in [(0.4, 74), (1.0, 78), (1.6, 81), (2.1, 86), (4.8, 81), (5.4, 86)]:
    add_st(OUTRO + off, bell(midi(m), 3.0), 0.0, 0.06, rev=1.4)

# ── risers and soft impacts at the big scene changes ─────────────────────────
def riser(length):
    n = int(length * SR)
    x = rng.normal(0, 1, n)
    y = np.zeros(n)
    acc = 0.0
    for i in range(n):
        a = 0.02 + 0.5 * (i / n) ** 2      # one-pole lowpass opening up
        acc += a * (x[i] - acc)
        y[i] = acc
    return y * (np.linspace(0, 1, n) ** 2.2)

for at, ln, g in [(6.0, 1.6, 0.05), (10.8, 2.0, 0.07), (55.2, 1.6, 0.045), (79.2, 2.2, 0.06)]:
    r = riser(ln)
    add_st(at - ln, r, -0.2, g, rev=0.6)
    add_st(at - ln, r, 0.2, g, rev=0.6)

it = tt(2.5)
impact = np.sin(2 * np.pi * np.cumsum(38 + 40 * np.exp(-it / 0.06)) / SR) * np.exp(-it / 0.7)
burst = rng.normal(0, 1, len(it)) * np.exp(-it / 0.25)
for at in (10.8, 79.2):
    add_st(at, impact, 0, 0.28)
    add_st(at, burst, 0, 0.035, rev=1.5)

# ── reverb (convolution with a decaying-noise impulse) ───────────────────────
def reverb(x, seed):
    r = np.random.default_rng(seed)
    t = tt(2.6)
    ir = r.normal(0, 1, len(t)) * np.exp(-t / 0.55)
    ir = np.convolve(ir, np.ones(24) / 24, mode="same")      # darker tail
    ir[: int(0.012 * SR)] = 0                               # pre-delay
    ir /= np.sqrt(np.sum(ir ** 2))
    n = len(x) + len(ir)
    size = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)
    return y[: len(x)]

L += reverb(send_L, 11) * 0.45
R += reverb(send_R, 12) * 0.45

# ── master ───────────────────────────────────────────────────────────────────
time = np.arange(N) / SR
fade = np.minimum(1, time / 0.4) * np.clip((DUR - time) / 2.4, 0, 1) ** 1.5
L *= fade
R *= fade
mix = np.stack([L, R], axis=1)
mix = np.tanh(mix * 1.6) / 1.6                              # gentle saturation
mix *= 0.89 / np.max(np.abs(mix))                           # peak at -1 dBFS
pcm = (mix * 32767).astype("<i2")

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "music.wav")
with wave.open(out, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print(out, f"{DUR:.1f} s")
