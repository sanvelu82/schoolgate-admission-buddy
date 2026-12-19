"""Speaks lines with Kokoro (open-source neural voice, Apache 2.0). vo.py runs this
inside tts/venv; you don't call it yourself.

    tts/venv/bin/python tts_kokoro.py request.json

request.json: {"items": [{"text": ..., "voice": "af_heart", "speed": 1.0, "out": "/tmp/x.wav"}, ...]}
A voice can be a blend, e.g. "af_heart:70,af_bella:30".

Setup (once, about 200 MB):
    python3 -m venv promo-video/film/tts/venv
    promo-video/film/tts/venv/bin/pip install kokoro-onnx soundfile
    curl -L -o promo-video/film/tts/models/kokoro-v1.0.fp16.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.fp16.onnx
    curl -L -o promo-video/film/tts/models/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
"""
import json, os, re, sys
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, "tts", "models")


def style(k, spec):
    if ":" not in spec:
        return spec
    parts = [p.split(":") for p in spec.split(",")]
    total = sum(float(w) for _, w in parts)
    return sum(k.get_voice_style(v) * (float(w) / total) for v, w in parts)


def speak(k, text, it, fixes):
    lang = it.get("lang", "en-us")
    ph = k.tokenizer.phonemize(text, lang)
    for a, b in fixes.items():  # pronunciation fixes, e.g. Danube: "DAN-oob" -> "DAN-yoob"
        ph = ph.replace(a, b)
    samples, sr = k.create(ph, voice=style(k, it["voice"]), speed=float(it.get("speed", 1.0)), lang=lang, is_phonemes=True)
    return np.asarray(samples, dtype=np.float32), sr


def main():
    req = json.load(open(sys.argv[1]))
    fixes = req.get("phoneme_fixes", {})
    k = Kokoro(os.path.join(MODELS, "kokoro-v1.0.fp16.onnx"), os.path.join(MODELS, "voices-v1.0.bin"))
    for it in req["items"]:
        # "[[slnc 160]]" (macOS say syntax) = a 160 ms pause: speak the parts and join them
        parts = re.split(r"\[\[slnc (\d+)\]\]", it["text"])
        out, sr = [], 24000
        for i, p in enumerate(parts):
            if i % 2:
                out.append(np.zeros(int(sr * int(p) / 1000), np.float32))
            elif p.strip():
                s, sr = speak(k, p.strip(), it, fixes)
                out.append(s)
        sf.write(it["out"], np.concatenate(out), sr, subtype="FLOAT")


if __name__ == "__main__":
    main()
