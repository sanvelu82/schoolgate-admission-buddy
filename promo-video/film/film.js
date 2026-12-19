// Danube film: a time-driven animation. render(t) draws the exact frame for
// second t, so the page plays live in a browser and renders frame by frame
// for the MP4 (render.cjs). Open index.html?t=30 to jump to 30 s.
// Scenes sit on the music's bar grid (128 BPM: one bar = 1.875 s; music.py
// uses the same bars), and the moments inside them follow the voice-over
// (vo/script.json).
const FONTS = ['600 100px "Inter Tight"', '700 100px "Inter Tight"', '400 20px "Inter"', '500 20px "Inter"', '600 20px "Inter"', '700 20px "Inter"'];
Promise.all(FONTS.map((f) => document.fonts.load(f))).then(() => {
  "use strict";
  const BAR = 1.875;
  const BARS = { open: 0, montage: 3, flow: 7, logo: 12, hero: 14, adm: 18, fees: 22, bus: 26, att: 31, parent: 34, apps: 37, brand: 41, outro: 44, end: 48 };
  const NAMES = Object.keys(BARS).filter((k) => k !== "end");
  const S = {};
  NAMES.forEach((n, i) => { S[n] = [BARS[n] * BAR, BARS[NAMES[i + 1] || "end"] * BAR]; });
  const DURATION = BARS.end * BAR; // 90 s
  // when each scene may be drawn (its transitions overlap the neighbours)
  const WIN = {
    open: [0, 5.66], montage: [5.6, 13.5], flow: [13.0, 22.52], logo: [22.48, 26.3], hero: [25.95, 33.82],
    adm: [33.45, 41.65], fees: [40.85, 49.15], bus: [48.35, 58.7], att: [57.8, 64.15], parent: [63.35, 69.8],
    apps: [68.95, 77.3], brand: [76.45, 82.55], outro: [82.45, DURATION + 0.1],
  };

  // ── setup ────────────────────────────────────────────────────────────────
  document.querySelectorAll("[data-ui]").forEach((n) => {
    n.innerHTML = document.getElementById("ui-" + n.dataset.ui).innerHTML;
  });
  document.querySelectorAll("[data-icon]").forEach((n) => {
    const body = window.ICONS[n.dataset.icon];
    if (!body) throw new Error("Unknown icon " + n.dataset.icon);
    n.outerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  });
  const SQUIRCLE = "M0 50C0 9 9 0 50 0s50 9 50 50-9 50-50 50S0 91 0 50z";
  const WAVE = (y) => `M21 ${y}c6.5-7 13-7 19.5 0s13 7 19.5 0 13-7 19.5 0`;
  document.querySelectorAll("[data-mark]").forEach((n, i) => {
    n.innerHTML = `<svg viewBox="0 0 100 100"><defs>
      <linearGradient id="mf${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a5bff"/><stop offset=".52" stop-color="#1293ff"/><stop offset="1" stop-color="#19d6bd"/></linearGradient>
      <radialGradient id="ml${i}" cx=".22" cy=".12" r=".95"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="mg${i}" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <clipPath id="mc${i}"><path d="${SQUIRCLE}"/></clipPath></defs>
      <path d="${SQUIRCLE}" fill="url(#mf${i})"/><path d="${SQUIRCLE}" fill="url(#ml${i})"/>
      <g clip-path="url(#mc${i})"><rect class="gloss" x="-60" y="-20" width="40" height="140" fill="url(#mg${i})" transform="rotate(20 50 50)"/></g>
      <g fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round">
        <path class="wv" pathLength="1" stroke-dasharray="1 1.1" stroke-dashoffset="1.06" d="${WAVE(36)}"/>
        <path class="wv" pathLength="1" stroke-dasharray="1 1.1" stroke-dashoffset="1.06" d="${WAVE(50)}" stroke-opacity=".72"/>
        <path class="wv" pathLength="1" stroke-dasharray="1 1.1" stroke-dashoffset="1.06" d="${WAVE(64)}" stroke-opacity=".44"/>
      </g></svg>`;
  });

  // ── keyframe engine ──────────────────────────────────────────────────────
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const EASE = {
    lin: (t) => t,
    out: (t) => 1 - Math.pow(1 - t, 3),
    out5: (t) => 1 - Math.pow(1 - t, 5),
    in: (t) => t * t * t,
    in2: (t) => t * t,
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    io5: (t) => (t < 0.5 ? 16 * Math.pow(t, 5) : 1 - Math.pow(-2 * t + 2, 5) / 2),
    sine: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
    back: (t) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  };
  const io5Speed = (u) => (u < 0.5 ? 80 * Math.pow(u, 4) : 80 * Math.pow(1 - u, 4)) / 5; // 0…1, peak at u = .5
  const $ = (q, root = document) => {
    if (typeof q !== "string") return q;
    const e = root.querySelector(q);
    if (!e) throw new Error("Missing element " + q);
    return e;
  };
  const $$ = (q, root = document) => [...root.querySelectorAll(q)];
  const tracks = new Map();
  const fxs = [];
  const fx = (fn) => fxs.push(fn);
  // filters are collected per frame (blur keys, motion blur) and written once
  const filt = new Map();
  const filtered = new Set();
  const addFilter = (e, f) => { if (!filt.has(e)) filt.set(e, []); filt.get(e).push(f); filtered.add(e); };

  /** key(el, prop, [[time, value, ease?], …]); the ease shapes the segment that ends at that key. */
  function key(q, prop, keys) {
    const e = $(q);
    let m = tracks.get(e);
    if (!m) tracks.set(e, (m = {}));
    (m[prop] ||= []).push(...keys.map(([t, v, ease]) => ({ t, v, e: EASE[ease || "out"] })));
    m[prop].sort((a, b) => a.t - b.t);
    if (prop === "blur") filtered.add(e);
  }
  function valueAt(keys, t) {
    if (t <= keys[0].t) return keys[0].v;
    for (let i = 1; i < keys.length; i++) {
      const k = keys[i];
      if (t < k.t) {
        const p = keys[i - 1];
        return p.v + (k.v - p.v) * k.e((t - p.t) / (k.t - p.t));
      }
    }
    return keys[keys.length - 1].v;
  }
  const TF = ["x", "y", "z", "rx", "ry", "rotate", "scale", "sx", "sy"];
  function apply(t) {
    for (const [e, m] of tracks) {
      const s = {};
      for (const p in m) s[p] = valueAt(m[p], t);
      if ("opacity" in s) e.style.opacity = s.opacity.toFixed(4);
      if (TF.some((p) => p in s)) {
        const k = s.scale ?? 1;
        const three = "z" in s || "rx" in s || "ry" in s;
        const tr = three
          ? `translate3d(${(s.x || 0).toFixed(2)}px, ${(s.y || 0).toFixed(2)}px, ${(s.z || 0).toFixed(2)}px) rotateX(${(s.rx || 0).toFixed(3)}deg) rotateY(${(s.ry || 0).toFixed(3)}deg)`
          : `translate(${(s.x || 0).toFixed(2)}px, ${(s.y || 0).toFixed(2)}px)`;
        e.style.transform = `${e.dataset.tf || ""} ${tr} rotate(${(s.rotate || 0).toFixed(3)}deg) scale(${(k * (s.sx ?? 1)).toFixed(4)}, ${(k * (s.sy ?? 1)).toFixed(4)})`;
      }
      if ("blur" in s && s.blur > 0.05) addFilter(e, `blur(${s.blur.toFixed(2)}px)`);
      if ("dash" in s) e.style.strokeDashoffset = s.dash.toFixed(4);
      for (const p in s) if (p.startsWith("--")) e.style.setProperty(p, s[p].toFixed(4));
    }
  }

  // ── motion helpers ───────────────────────────────────────────────────────
  /** Apple-style entrance: up, unblur, fade. */
  const rise = (q, t, o = {}) => {
    const d = o.d ?? 0.9, y = o.y ?? 50;
    key(q, "opacity", [[t, 0], [t + d * 0.55, 1, "out"]]);
    key(q, "y", [[t, y], [t + d, 0, "out5"]]);
    if (o.blur !== 0) key(q, "blur", [[t, o.blur ?? 12], [t + d * 0.75, 0, "out"]]);
  };
  const pop = (q, t, o = {}) => {
    const d = o.d ?? 0.7;
    key(q, "opacity", [[t, 0], [t + d * 0.4, 1]]);
    key(q, "scale", [[t, o.from ?? 0.6], [t + d, o.to ?? 1, "back"]]);
    if (o.y) key(q, "y", [[t, o.y], [t + d, 0, "out5"]]);
  };
  const out = (q, t, o = {}) => {
    const d = o.d ?? 0.4;
    key(q, "opacity", [[t, 1], [t + d, 0, "io"]]);
    if (o.blur) key(q, "blur", [[t, 0], [t + d, o.blur, "in2"]]);
    if (o.y !== undefined) key(q, "y", [[t, 0], [t + d, o.y, "in2"]]);
  };
  const drift = (q, a, b, from = 1, to = 1.04) => key(q, "scale", [[a, from, "lin"], [b, to, "lin"]]);
  const glint = (q, t, d = 1.3) => key(q, "--glint", [[t, 1], [t + d, -0.15, "io"]]);
  const count = (q, t0, t1, to, fmt) => {
    const e = $(q);
    fx((t) => { e.textContent = fmt(to * EASE.out(clamp((t - t0) / (t1 - t0)))); });
  };
  const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const typeText = (q, t0, text, cps, box) => {
    const e = $(q), b = $(box);
    const end = t0 + text.length / cps;
    fx((t) => {
      const n = Math.floor(clamp((t - t0) * cps, 0, text.length));
      e.textContent = text.slice(0, n);
      const typing = t >= t0 - 0.15 && t < end + 0.35;
      e.classList.toggle("caret", typing && (t < end || Math.floor(t * 4) % 2 === 0));
      b.classList.toggle("focus", typing);
    });
  };
  /** Gentle float, using the separate CSS `translate` so it adds to keyed transforms; it eases in from `from`. */
  const float = (q, amp, speed, phase, from = -1e9) => {
    const e = $(q);
    fx((t) => {
      const a = amp * EASE.sine(clamp((t - from) / 0.9));
      e.style.translate = `${(Math.sin(t * speed * 0.7 + phase * 1.3) * a * 0.5).toFixed(2)}px ${(Math.sin(t * speed + phase) * a).toFixed(2)}px`;
    });
  };
  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  /** Position of e inside root, from layout (transforms ignored). */
  const posIn = (e, root) => { let x = 0, y = 0; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return [x, y]; };

  // ── transitions ──────────────────────────────────────────────────────────
  const NS = "http://www.w3.org/2000/svg";
  const defsSvg = document.createElementNS(NS, "svg");
  defsSvg.setAttribute("width", "0");
  defsSvg.setAttribute("height", "0");
  defsSvg.style.position = "absolute";
  const defs = document.createElementNS(NS, "defs");
  defsSvg.appendChild(defs);
  $("#stage").appendChild(defsSvg);
  let mbCount = 0;
  /** Directional motion blur on e between t0 and t1; sigma(t) returns [x, y] in px. */
  function motionBlur(q, t0, t1, sigma) {
    const e = $(q), id = "mb" + mbCount++;
    const f = document.createElementNS(NS, "filter");
    Object.entries({ id, x: "-15%", y: "-15%", width: "130%", height: "130%", "color-interpolation-filters": "sRGB" }).forEach(([k, v]) => f.setAttribute(k, v));
    const g = document.createElementNS(NS, "feGaussianBlur");
    f.appendChild(g);
    defs.appendChild(f);
    fx((t) => {
      if (t < t0 || t > t1) return;
      const [sx, sy] = sigma(t);
      if (sx + sy < 0.4) return;
      g.setAttribute("stdDeviation", `${sx.toFixed(1)} ${sy.toFixed(1)}`);
      addFilter(e, `url(#${id})`);
    });
  }
  /** Whip pan: the camera swings sideways from one scene to the next (dir 1 = content moves left). */
  function whip(from, to, t, dir = 1, d = 0.36) {
    const W = 1920;
    key(from, "x", [[t - d, 0], [t + d, -dir * W, "io5"]]);
    key(to, "x", [[t - d, dir * W], [t + d, 0, "io5"]]);
    const sig = (u) => [90 * io5Speed(clamp((u - (t - d)) / (2 * d))), 0];
    motionBlur(from, t - d, t + d, sig);
    motionBlur(to, t - d, t + d, sig);
  }
  /** Vertical push: the next scene slides up and pushes this one out. */
  function push(from, to, t, d = 0.36) {
    key(from, "y", [[t - d, 0], [t + d, -1080, "io5"]]);
    key(to, "y", [[t - d, 1080], [t + d, 0, "io5"]]);
    key(from, "scale", [[t - d, 1], [t + d, 0.92, "io"]]);
    const sig = (u) => [0, 70 * io5Speed(clamp((u - (t - d)) / (2 * d)))];
    motionBlur(from, t - d, t + d, sig);
    motionBlur(to, t - d, t + d, sig);
  }

  // scenes are drawn only inside their window
  for (const [name, [a, b]] of Object.entries(WIN)) {
    const e = $("#s-" + name);
    fx((t) => { e.style.visibility = t >= a && t < b ? "visible" : "hidden"; });
  }
  key("#black", "opacity", [[0, 1], [0.8, 0, "io"], [88.9, 0], [DURATION, 1, "io"]]);
  key("#flash", "opacity", [
    [5.6, 0], [5.645, 0.32, "lin"], [6.2, 0, "out"],
    [22.46, 0], [22.52, 1, "lin"], [23.6, 0, "out"],
    [76.85, 0], [76.9, 0.22, "lin"], [77.4, 0, "out"],
    [82.46, 0], [82.52, 0.75, "lin"], [83.6, 0, "out"],
  ]);
  // the aurora lights drift slowly
  $$(".glow").forEach((g, i) => {
    const num = (v, d) => parseFloat(g.style.getPropertyValue(v) || d);
    const x = num("--x", 50), y = num("--y", 50), x2 = num("--x2", 72), y2 = num("--y2", 78);
    fx((t) => {
      g.style.setProperty("--x", `${(x + 6 * Math.sin(t * 0.16 + i * 1.7)).toFixed(2)}%`);
      g.style.setProperty("--y", `${(y + 4 * Math.cos(t * 0.13 + i)).toFixed(2)}%`);
      g.style.setProperty("--x2", `${(x2 + 7 * Math.sin(t * 0.11 + i * 2.3 + 1)).toFixed(2)}%`);
      g.style.setProperty("--y2", `${(y2 + 5 * Math.cos(t * 0.17 + i * 0.7)).toFixed(2)}%`);
    });
  });
  {
    const grain = $("#grain");
    fx((t) => {
      const R = rng(1 + Math.floor(t * 30));
      grain.style.transform = `translate(${(R() * 60 - 30).toFixed(1)}px, ${(R() * 60 - 30).toFixed(1)}px)`;
    });
  }

  // ── 1 · open: "a thousand little moments", then the camera dives through ─
  {
    const box = $("#dots"), R = rng(11), dots = [];
    for (let i = 0; i < 190; i++) {
      const d = document.createElement("i");
      const z = 0.3 + R() * 0.7, size = 1.5 + z * 3.5;
      Object.assign(d.style, { width: size + "px", height: size + "px" });
      box.appendChild(d);
      dots.push({ d, x: R() * 2000 - 40, y: R() * 1120 - 20, z, ph: R() * 6.28, on: 0.1 + R() * 2.4 });
    }
    fx((t) => {
      if (t > S.open[1] + 0.1) return;
      const k = EASE.in(clamp((t - 4.9) / 0.74)); // warp: the dots stream past the camera
      for (const p of dots) {
        let x = p.x + Math.sin(t * 0.25 * p.z + p.ph) * 26 * p.z + t * 10 * p.z;
        let y = p.y + Math.cos(t * 0.2 * p.z + p.ph) * 16 * p.z - t * 4 * p.z;
        const dx = x - 960, dy = y - 540, f = 1 + k * 3.4 * p.z;
        x = 960 + dx * f; y = 540 + dy * f;
        const a = clamp((t - p.on) / 1.2) * (0.35 + 0.65 * p.z) * (0.6 + 0.4 * Math.sin(t * 1.7 + p.ph * 3)) * (1 + k);
        p.d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(3)}rad) scaleX(${(1 + k * 18 * p.z).toFixed(2)})`;
        p.d.style.opacity = clamp(a).toFixed(3);
      }
    });
    drift("#dots", 0, 4.9, 1, 1.12);
    rise("#open-a", 0.9, { y: 30, d: 1.1 });
    $$("#open-b span").forEach((s, i) => rise(s, 2.1 + i * 0.2, { y: 46, blur: 16, d: 1.1 }));
    key("#open-text", "scale", [[0.8, 1, "lin"], [4.95, 1.05, "lin"], [S.open[1] + 0.02, 6.5, "in"]]);
    key("#open-text", "opacity", [[5.2, 1], [5.6, 0, "in2"]]);
    key("#open-text", "blur", [[5.05, 0], [5.6, 22, "in2"]]);
    key("#s-open", "opacity", [[5.58, 1], [5.64, 0, "lin"]]);
  }

  // ── 2 · montage: one word per bar, hard cuts on the beat ────────────────
  {
    const M = S.montage[0];
    for (let i = 0; i < 4; i++) {
      const a = M + i * BAR, b = M + (i + 1) * BAR, last = i === 3;
      const q = "#m" + (i + 1), root = $(q);
      key(q, "opacity", last ? [[a - 0.001, 0], [a, 1, "lin"], [13.42, 1], [13.5, 0, "lin"]] : [[a - 0.001, 0], [a, 1, "lin"], [b - 0.001, 1], [b, 0, "lin"]]);
      key(q, "scale", last ? [[a, 1.08], [a + 0.5, 1, "out5"]] : [[a, 1.08], [a + 0.5, 1, "out5"], [b, 1.025, "lin"]]);
      key(q, "x", [[a, i % 2 ? -70 : 70], [a + 0.45, 0, "out5"]]);
      key(q, "blur", [[a, 10], [a + 0.22, 0]]);
      const tile = $(".tile", root), word = $(".mega", root);
      key(tile, "opacity", [[a, 0], [a + 0.15, 1]]);
      key(tile, "scale", [[a, 0.55], [a + 0.55, 1, "back"]]);
      key(tile, "rotate", [[a, i % 2 ? 10 : -10], [a + 0.6, 0, "out5"]]);
      key(word, "opacity", [[a + 0.05, 0], [a + 0.25, 1]]);
      key(word, "y", [[a + 0.05, 70], [a + 0.6, 0, "out5"]]);
      key(word, "blur", [[a + 0.05, 18], [a + 0.45, 0]]);
    }
    // montage → flow: the Homework tile flies into its chip
    const tile = $("#m4 .tile"), word = $("#m4 .mega"), chip = $$("#chips .chip")[3];
    const tx = tile.offsetLeft + tile.offsetWidth / 2, ty = tile.offsetTop + tile.offsetHeight / 2;
    const cx = chip.offsetLeft + 20 + 26, cy = chip.offsetTop + chip.offsetHeight / 2;
    key(word, "opacity", [[12.5, 1], [12.85, 0]]);
    key(word, "blur", [[12.5, 0], [12.85, 14, "in2"]]);
    key(word, "y", [[12.5, 0], [12.85, -40, "in2"]]);
    key(tile, "x", [[12.7, 0], [13.36, cx - tx, "io"]]);
    key(tile, "y", [[12.7, 0], [13.36, cy - ty, "io"]]);
    key(tile, "scale", [[12.7, 1], [13.36, 52 / 210, "io"]]);
    key(tile, "opacity", [[13.3, 1], [13.44, 0]]);
  }

  // ── 3 · flow: everything flows into one point ───────────────────────────
  {
    const F = S.flow[0];
    key("#s-flow", "opacity", [[13.0, 0], [13.3, 1], [22.44, 1], [22.5, 0, "lin"]]);
    const svg = $("#river");
    svg.innerHTML = `<defs>
      <linearGradient id="rgL" gradientUnits="userSpaceOnUse" x1="0" x2="960"><stop offset="0" stop-color="#6f8fff"/><stop offset=".6" stop-color="#2aa8ff"/><stop offset="1" stop-color="#7ff5e0"/></linearGradient>
      <linearGradient id="rgR" gradientUnits="userSpaceOnUse" x1="1920" x2="960"><stop offset="0" stop-color="#2ee6c3"/><stop offset=".6" stop-color="#2aa8ff"/><stop offset="1" stop-color="#b9e4ff"/></linearGradient></defs>`;
    const streams = [];
    const N = 7;
    for (const side of [0, 1]) {
      for (let i = 0; i < N; i++) {
        const mk = (w, op, dash) => {
          const p = document.createElementNS(NS, "path");
          Object.entries({ fill: "none", stroke: side ? "url(#rgR)" : "url(#rgL)", "stroke-width": w, "stroke-linecap": "round", "stroke-opacity": op, pathLength: "1", "stroke-dasharray": dash })
            .forEach(([k, v]) => p.setAttribute(k, v));
          svg.appendChild(p);
          return p;
        };
        const glow = mk(12, 0.1, "1 1"), base = mk(2.2, 0.5, "1 1"), pulse = mk(3.5, 0.95, "0.035 0.085");
        streams.push({ side, i, ys: 130 + i * (820 / (N - 1)), ph: i * 0.9 + side * 2.1, glow, base, pulse });
        const t0 = F + 1.5 + i * 0.07 + side * 0.12;
        key(glow, "dash", [[t0, 1], [t0 + 1.6, 0, "io"]]);
        key(base, "dash", [[t0, 1], [t0 + 1.6, 0, "io"]]);
        key(pulse, "opacity", [[t0 + 0.4, 0], [t0 + 1.4, 1]]);
      }
    }
    key(svg, "opacity", [[F, 1], [21.75, 1], [22.08, 0, "in2"]]);
    fx((t) => {
      if (t < S.flow[0] - 0.2 || t > S.flow[1] + 0.1) return;
      const calm = 1 - EASE.in2(clamp((t - (F + 6.0)) / 2.6)); // the streams straighten into the core
      for (const s of streams) {
        let d = "";
        for (let k = 0; k <= 42; k++) {
          const u = k / 42;
          const x = -80 + u * 1040;
          const w = Math.pow(1 - u, 1.35);
          const y = 540 + (s.ys - 540) * w * (0.35 + 0.65 * calm)
            + 46 * Math.sin(x * 0.0062 + t * 1.5 + s.ph) * Math.pow(1 - u, 0.8) * (0.4 + 0.6 * calm);
          d += (k ? "L" : "M") + (s.side ? 1920 - x : x).toFixed(1) + " " + y.toFixed(1);
        }
        s.glow.setAttribute("d", d); s.base.setAttribute("d", d); s.pulse.setAttribute("d", d);
        s.pulse.style.strokeDashoffset = (-t * (0.32 + (1 - calm) * 0.5) - s.i * 0.03).toFixed(4);
      }
    });
    let j = 0;
    $$("#chips .chip").forEach((c, i) => {
      const t0 = i === 3 ? 13.3 : F + 0.12 + j++ * 0.055;
      if (i === 3) { // arrives with the Homework tile
        key(c, "opacity", [[13.3, 0], [13.42, 1]]);
        key(c, "scale", [[13.3, 1.12], [13.75, 1, "out5"]]);
      } else {
        key(c, "opacity", [[t0, 0], [t0 + 0.35, 1]]);
        key(c, "scale", [[t0, 0.7], [t0 + 0.6, 1, "back"]]);
      }
      float(c, 9, 0.9 + (i % 4) * 0.12, i * 1.7, t0 + 0.3);
      const cx = c.offsetLeft + c.offsetWidth / 2, cy = c.offsetTop + c.offsetHeight / 2;
      const tp = F + 3.9 + ((i * 5) % 12) * 0.2; // pulled into the flow
      key(c, "x", [[tp, 0], [tp + 1.5, 960 - cx, "in"]]);
      key(c, "y", [[tp, 0], [tp + 1.5, 540 - cy, "io"]]);
      key(c, "scale", [[tp, 1], [tp + 1.5, 0.12, "in2"]]);
      key(c, "opacity", [[tp + 0.9, 1], [tp + 1.5, 0, "in2"]]);
    });
    rise("#flow-q", F + 1.15, { y: 40, blur: 16, d: 1.1 });
    out("#flow-q", F + 4.6, { d: 0.6, blur: 16 });
    key("#flow-q", "scale", [[F + 1.15, 0.96, "lin"], [F + 5.2, 1.04, "lin"]]);
    // the core gathers light, then implodes into a point in the beat of silence before the drop
    key("#core", "opacity", [[F + 3.3, 0], [F + 5.4, 0.45, "sine"], [21.9, 1, "in2"]]);
    key("#core", "scale", [[F + 3.3, 0.15], [21.5, 0.75, "sine"], [22.03, 1.3, "in"], [22.42, 0.035, "in"]]);
  }

  // ── 4 · logo: the drop ───────────────────────────────────────────────────
  /** Mark pops in (or is already there, `morph`), waves draw, then it slides aside as the wordmark is revealed. */
  function logoReveal(prefix, t0, tShift, o = {}) {
    const mark = $(`#${prefix}-mark`), word = $(`#${prefix}-word`), lock = $(`#${prefix}-lock`);
    const gap = 46, wordW = word.offsetWidth;
    const shift = (wordW + gap) / 2;
    const mx = [[t0, shift], [tShift, shift], [tShift + 0.9, 0, "io"]];
    const wx = [[tShift, shift - gap - wordW - 20], [tShift + 1.0, 0, "out5"]];
    if (o.morph) {
      key(mark, "opacity", [[t0 - 0.01, 0], [t0, 1, "lin"]]);
      key(mark, "scale", [[t0, 1.07], [t0 + 0.6, 1, "out5"]]);
      $$(".wv", mark).forEach((p) => key(p, "dash", [[t0, 0]]));
    } else {
      key(mark, "opacity", [[t0, 0], [t0 + 0.15, 1]]);
      key(mark, "scale", [[t0, 0.3], [t0 + 0.9, 1, "back"]]);
      key(mark, "rotate", [[t0, -28], [t0 + 1.0, 0, "out5"]]);
      $$(".wv", mark).forEach((p, i) => key(p, "dash", [[t0 + 0.25 + i * 0.12, 1.06], [t0 + 0.9 + i * 0.12, 0, "io"]]));
    }
    key(mark, "x", mx);
    key(word, "x", wx);
    key($(".gloss", mark), "x", [[tShift + 0.6, 0], [tShift + 1.5, 150, "io"]]);
    // the word slides out from behind the mark: hide whatever is left of the mark's right edge
    const k = (keys) => keys.map(([t, v, e]) => ({ t, v, e: EASE[e || "out"] }));
    const mk = k(mx), wk = k(wx);
    fx((t) => {
      const clipL = Math.max(0, valueAt(mk, t) - gap - valueAt(wk, t));
      word.style.clipPath = `inset(-20% -5% -20% ${clipL.toFixed(1)}px)`;
    });
    return { lock, mark, shift };
  }
  {
    const L = S.logo[0];
    key("#s-logo", "opacity", [[L - 0.01, 0], [L, 1, "lin"], [26.0, 1], [26.25, 0, "lin"]]);
    const { lock, mark } = logoReveal("logo", L, L + 0.72);
    lock.dataset.tf = "translate(-50%, -50%)";
    drift(lock, L, S.logo[1], 1, 1.05);
    key("#logo-ring", "opacity", [[L, 0.9], [L + 1.3, 0, "out"]]);
    key("#logo-ring", "scale", [[L, 0.4], [L + 1.3, 2.8, "out"]]);
    // logo → hero: fly through the mark (aim between its first two waves)
    const lockW = mark.offsetWidth + 46 + $("#logo-word").offsetWidth;
    const ox = 960 + (-lockW / 2 + mark.offsetWidth / 2) * 1.05, oy = 540 - 0.07 * mark.offsetWidth * 1.05;
    $("#s-logo").style.transformOrigin = `${ox.toFixed(1)}px ${oy.toFixed(1)}px`;
    key("#s-logo", "scale", [[25.6, 1], [26.25, 9, "in"]]);
  }

  // ── 5 · hero: the whole school ──────────────────────────────────────────
  {
    const H = S.hero[0];
    key("#s-hero", "opacity", [[26.0, 0], [26.3, 1], [33.58, 1], [33.8, 0, "lin"]]);
    key("#s-hero", "scale", [[26.0, 1.3], [27.4, 1, "out5"]]);
    key("#s-hero", "blur", [[26.0, 12], [26.6, 0]]);
    rise("#hero-a", H + 0.3);
    rise("#hero-b", H + 0.95);
    const lap = $("#hero-laptop");
    lap.style.transformOrigin = "50% 0";
    key(lap, "opacity", [[H, 0], [H + 0.5, 1]]);
    key(lap, "y", [[H, 380], [H + 1.4, 0, "out5"]]);
    key(lap, "rx", [[H + 0.15, 42], [H + 1.95, 7, "out5"], [33.1, 3, "lin"]]);
    key(lap, "scale", [[H + 0.15, 0.76], [H + 1.95, 0.82, "out5"], [33.1, 0.84, "lin"]]);
    glint("#hero-laptop .screen", H + 1.5, 1.5);
    [["#hero-ph1", -1], ["#hero-ph2", 1]].forEach(([q, side], i) => {
      const t0 = H + 1.25 + i * 0.2;
      key(q, "opacity", [[t0, 0], [t0 + 0.4, 1]]);
      key(q, "x", [[t0, side * 320], [t0 + 1.2, 0, "out5"]]);
      key(q, "ry", [[t0, -side * 40], [t0 + 1.4, -side * 14, "out5"], [33.1, -side * 8, "lin"]]);
      key(q, "scale", [[t0, 0.8], [t0 + 1.2, 0.82]]);
      key(q, "z", [[t0, 0], [33.1, 40, "lin"]]);
      glint(`${q} .screen`, t0 + 0.9);
    });
    $$("#hero-laptop .d-bars i").forEach((b, i) => key(b, "sy", [[H + 1.35 + i * 0.07, 0], [H + 2.15 + i * 0.07, 1, "out5"]]));
    // hero → admissions: push into the laptop's screen
    const dev = $("#hero-dev");
    dev.style.transformOrigin = "960px 668px";
    key(dev, "scale", [[33.05, 1], [33.75, 2.8, "in"]]);
    key("#hero-t", "y", [[32.9, 0], [33.4, -160, "in2"]]);
    key("#hero-t", "opacity", [[32.95, 1], [33.35, 0]]);
    key("#hero-t", "blur", [[32.9, 0], [33.4, 14, "in2"]]);
  }

  // ── 6 · admissions ───────────────────────────────────────────────────────
  {
    const A = S.adm[0], E = S.adm[1];
    key("#s-adm", "opacity", [[33.5, 0], [33.78, 1]]);
    key("#s-adm", "scale", [[33.5, 1.14], [34.7, 1, "out5"]]);
    key("#s-adm", "blur", [[33.5, 16], [34.05, 0]]);
    rise("#adm-t .eyebrow", A + 0.2, { y: 30 });
    rise("#adm-t .h2", A + 0.4);
    rise("#adm-t .sub", A + 3.0, { y: 30 });
    key("#adm-form", "opacity", [[A + 0.15, 0], [A + 0.6, 1]]);
    key("#adm-form", "x", [[A + 0.15, 360], [A + 1.45, 0, "out5"], [A + 5.2, 0], [A + 6.2, -170, "out5"]]);
    key("#adm-form", "ry", [[A + 0.15, -42], [A + 1.55, -17, "out5"], [A + 5.2, -12, "lin"], [A + 6.2, -22, "out5"], [E, -20, "lin"]]);
    key("#adm-form", "rx", [[A + 0.15, 8], [E, 4, "lin"]]);
    key("#adm-form", "z", [[A + 5.2, 0], [A + 6.2, -260, "out5"]]);
    typeText("#adm-f1", A + 1.2, "Aarav Kumar", 17, "#adm-f1b");
    typeText("#adm-f2", A + 2.05, "Grade 1 · A", 18, "#adm-f2b");
    typeText("#adm-f3", A + 2.8, "14 Mar 2020", 18, "#adm-f3b");
    typeText("#adm-f4", A + 3.5, "Rakesh Kumar", 18, "#adm-f4b");
    typeText("#adm-f5", A + 4.25, "98765 43210", 18, "#adm-f5b");
    const steps = $$("#adm-steps i");
    fx((t) => { const n = 3 + Math.floor(clamp((t - (A + 1.0)) / 4.2) * 9); steps.forEach((s, i) => s.classList.toggle("on", i < n)); });
    key("#adm-save", "scale", [[A + 5.05, 1], [A + 5.15, 0.94, "out"], [A + 5.35, 1, "out"]]);
    key("#adm-print", "opacity", [[A + 5.2, 0], [A + 5.5, 1]]);
    key("#adm-print", "x", [[A + 5.2, 520], [A + 6.2, 0, "out5"]]);
    key("#adm-print", "y", [[A + 5.2, 60], [A + 6.2, 0, "out5"]]);
    key("#adm-print", "ry", [[A + 5.2, -40], [A + 6.3, -12, "out5"], [E, -9, "lin"]]);
    key("#adm-print", "rotate", [[A + 5.2, 10], [A + 6.2, 3, "out5"]]);
    key("#adm-print", "z", [[A + 5.2, 60]]);
    pop("#adm-id", A + 3.75, { from: 0.4, y: 30, d: 0.8 });
    key("#adm-id", "z", [[A + 3.75, 120]]);
    float("#adm-id", 6, 1.3, 0.5);
  }

  // ── 7 · fees ─────────────────────────────────────────────────────────────
  {
    const Fe = S.fees[0], E = S.fees[1];
    whip("#s-adm", "#s-fees", Fe, 1); // admissions → fees
    rise("#fee-t .eyebrow", Fe + 0.3, { y: 30 });
    rise("#fee-t .h2", Fe + 0.5);
    rise("#fee-t .sub", Fe + 1.3, { y: 30 });
    // the phone is already there as the camera whips in, and settles
    key("#fee-phone", "y", [[Fe - 0.4, 150], [Fe + 1.0, 0, "out5"]]);
    key("#fee-phone", "ry", [[Fe - 0.4, 30], [Fe + 1.3, 15, "out5"], [E, 8, "lin"]]);
    key("#fee-phone", "rx", [[Fe - 0.4, 8], [Fe + 1.3, 4, "out5"]]);
    glint("#fee-phone .screen", Fe + 1.2);
    count("#fee-amt", Fe + 0.8, Fe + 1.9, 26500, inr);
    $$("#fee-phone .list .li").forEach((li, i) => rise(li, Fe + 2.0 + i * 0.16, { y: 16, blur: 0, d: 0.5 }));
    key("#fee-rcpt", "opacity", [[Fe + 2.85, 0], [Fe + 3.25, 1]]);
    key("#fee-rcpt", "x", [[Fe + 2.85, 140], [Fe + 3.85, 0, "out5"]]);
    key("#fee-rcpt", "ry", [[Fe + 2.85, -30], [Fe + 3.95, -10, "out5"], [E, -6, "lin"]]);
    key("#fee-rcpt", "z", [[Fe + 2.85, 80]]);
    float("#fee-rcpt", 7, 1.1, 2.0);
    key("#fee-note", "opacity", [[Fe + 3.3, 0], [Fe + 3.55, 1]]);
    key("#fee-note", "y", [[Fe + 3.3, -110], [Fe + 3.85, 0, "out5"]]);
    const stamp = $("#fee-stamp");
    stamp.dataset.tf = "translate(-50%, -50%) rotate(-14deg)";
    key(stamp, "opacity", [[Fe + 4.4, 0], [Fe + 4.46, 1, "lin"]]);
    key(stamp, "scale", [[Fe + 4.4, 2.4], [Fe + 4.62, 1, "out"]]);
    key("#fee-due", "opacity", [[Fe + 4.35, 1], [Fe + 4.5, 0]]);
    const ph = $("#fee-phone");
    fx((t) => { const k = t - (Fe + 4.62); ph.style.translate = k > 0 && k < 0.35 ? `${(Math.sin(k * 90) * 7 * (1 - k / 0.35)).toFixed(2)}px 0` : "0 0"; });
  }

  // ── fees → bus: a diagonal streak of light wipes the map in ─────────────
  {
    const t0 = S.bus[0] - 0.35, t1 = S.bus[0] + 0.35;
    const bus = $("#s-bus"), streak = $("#streak");
    key("#s-fees", "scale", [[t0, 1], [t1, 0.94, "io"]]);
    key("#s-fees", "opacity", [[t0 + 0.2, 1], [t1, 0, "in2"]]);
    fx((t) => {
      if (t < WIN.bus[0] || t > t1 + 0.05) { streak.style.opacity = "0"; if (t > t1) bus.style.clipPath = "none"; return; }
      const u = EASE.io(clamp((t - t0) / (t1 - t0)));
      const X = -140 + u * (1920 + 384 + 280); // the edge's top end; it leans 384 px over the height
      bus.style.clipPath = `polygon(0 0, ${X.toFixed(1)}px 0, ${(X - 384).toFixed(1)}px 1080px, 0 1080px)`;
      streak.style.opacity = (clamp(u * 9) * clamp((1 - u) * 9)).toFixed(3);
      streak.style.transform = `translateX(${(X - 192 - 110).toFixed(1)}px) rotate(19.6deg)`;
    });
  }

  // ── 8 · live bus ─────────────────────────────────────────────────────────
  {
    const B = S.bus[0], E = S.bus[1];
    const svg = $("#map");
    const R = rng(5);
    let g = `<rect width="2400" height="1400" fill="#05080f"/>`;
    // river (the Danube, naturally)
    g += `<path d="M-50 1180 C 400 1080, 600 1300, 1000 1220 S 1600 980, 2450 1060" fill="none" stroke="#0a2140" stroke-width="120"/>`;
    g += `<path d="M-50 1180 C 400 1080, 600 1300, 1000 1220 S 1600 980, 2450 1060" fill="none" stroke="#0e2d55" stroke-width="70"/>`;
    [[180, 180, 300, 200], [1380, 700, 260, 180], [1950, 560, 320, 240], [560, 980, 220, 120]].forEach(([x, y, w, h]) => {
      g += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="26" fill="#0a1c15"/>`;
    });
    for (let x = 60; x < 2400; x += 140 + Math.floor(R() * 60)) g += `<path d="M${x} -20 L${x + 40} 1420" stroke="#141c2e" stroke-width="${R() < 0.25 ? 14 : 6}"/>`;
    for (let y = 40; y < 1400; y += 120 + Math.floor(R() * 50)) g += `<path d="M-20 ${y} L2420 ${y - 30}" stroke="#141c2e" stroke-width="${R() < 0.25 ? 14 : 6}"/>`;
    const route = "M590 1200 L700 990 L930 960 L950 875 L1160 850 L1176 760 L1360 740 L1372 622 L1560 600 L1572 384";
    g += `<path id="r-glow" d="${route}" fill="none" stroke="#ffb020" stroke-opacity=".28" stroke-width="30" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1"/>`;
    g += `<path id="r-core" d="${route}" fill="none" stroke="#ffc552" stroke-width="10" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1"/>`;
    const stops = [[700, 990, "Lake Road"], [950, 875, "Temple Street"], [1176, 760, "Market Junction"], [1372, 622, "Park View"]];
    stops.forEach(([x, y, n], i) => {
      const mine = i === 3;
      g += `<g class="stop" id="stop${i}" style="transform-origin:${x}px ${y}px">`;
      if (mine) g += `<circle class="mine-ring" cx="${x}" cy="${y}" r="34" fill="none" stroke="#ffc552" stroke-width="4"/>`;
      g += `<circle cx="${x}" cy="${y}" r="${mine ? 18 : 13}" fill="${mine ? "#ffc552" : "#0b1220"}" stroke="#ffc552" stroke-width="5"/>`;
      g += `<text x="${i ? x - 34 : x + 34}" y="${y + 12}" text-anchor="${i ? "end" : "start"}" fill="${mine ? "#fff" : "#a8b3c7"}" font-family="Inter" font-weight="${mine ? 700 : 500}" font-size="${mine ? 36 : 30}">${n}${mine ? " · Your stop" : ""}</text></g>`;
    });
    g += `<g id="school" style="transform-origin:1572px 384px"><circle cx="1572" cy="384" r="34" fill="#22c55e"/><path d="M1556 386 l12 12 l22 -24" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="1526" y="396" text-anchor="end" fill="#fff" font-family="Inter" font-weight="700" font-size="34">SVV HI-TECH</text></g>`;
    g += `<g id="busm"><circle r="60" fill="#ffb020" opacity=".18"/><circle r="38" fill="#ffb020" stroke="#fff" stroke-width="5"/><g transform="translate(-18 -18) scale(1.5)" stroke="#fff" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${window.ICONS.bus}</g></g>`;
    svg.innerHTML = g;
    key("#map", "rx", [[B - 0.4, 48], [E, 40, "lin"]]);
    key("#map", "x", [[B - 0.4, 80], [E, -70, "lin"]]);
    key("#map", "y", [[B - 0.4, 40], [E, -20, "lin"]]);
    key("#map", "scale", [[B - 0.4, 1.0], [E, 1.1, "lin"]]);
    key("#r-glow", "dash", [[B + 0.3, 1], [B + 2.2, 0, "io"]]);
    key("#r-core", "dash", [[B + 0.3, 1], [B + 2.2, 0, "io"]]);
    stops.forEach((s, i) => pop("#stop" + i, B + 0.6 + i * 0.25, { from: 0.3, d: 0.6 }));
    pop("#school", B + 1.6, { from: 0.3, d: 0.6 });
    const ring = $("#stop3 .mine-ring");
    fx((t) => { const k = ((((t - (B + 0.8)) % 1.4) + 1.4) % 1.4) / 1.4; ring.setAttribute("r", (24 + k * 40).toFixed(1)); ring.setAttribute("stroke-opacity", (1 - k).toFixed(3)); });
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", route);
    const L = path.getTotalLength();
    const fracAt = (x, y) => { let best = 0, bd = 1e9; for (let s = 0; s <= 400; s++) { const p = path.getPointAtLength((L * s) / 400); const dd = (p.x - x) ** 2 + (p.y - y) ** 2; if (dd < bd) { bd = dd; best = s / 400; } } return best; };
    const fPark = fracAt(1372, 622), fMarket = fracAt(1176, 760);
    const bus = $("#busm");
    const prog = (t) => fPark * EASE.sine(clamp((t - (B + 1.4)) / 7.0));
    fx((t) => {
      const p = path.getPointAtLength(L * prog(t));
      bus.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    });
    key(bus, "opacity", [[B + 1.2, 0], [B + 1.6, 1]]);
    rise("#bus-t .eyebrow", B + 0.3, { y: 30 });
    rise("#bus-t .h2", B + 0.5);
    key("#bus-phone", "opacity", [[B + 1.4, 0], [B + 1.8, 1]]);
    key("#bus-phone", "x", [[B + 1.4, 320], [B + 2.6, 0, "out5"]]);
    key("#bus-phone", "ry", [[B + 1.4, -38], [B + 2.8, -14, "out5"], [E, -8, "lin"]]);
    glint("#bus-phone .screen", B + 2.4);
    const eta = $("#bus-eta"), bar = $("#bus-bar"), sp3 = $("#bus-sp3"), sp4 = $("#bus-sp4");
    fx((t) => {
      const u = prog(t) / fPark;
      eta.textContent = String(Math.max(1, Math.round(9 - u * 8)));
      bar.style.transform = `scaleX(${(0.15 + 0.85 * u).toFixed(4)})`;
      sp3.classList.toggle("on", prog(t) >= fMarket - 0.01);
      sp4.classList.toggle("on", u > 0.985);
    });
    key("#bus-n1", "opacity", [[B + 3.25, 0], [B + 3.5, 1], [B + 6.6, 1], [B + 6.9, 0]]);
    key("#bus-n1", "y", [[B + 3.25, -110], [B + 3.75, 0, "out5"], [B + 6.6, 0], [B + 7.0, -40, "in2"]]);
    key("#bus-n2", "opacity", [[B + 7.0, 0], [B + 7.25, 1]]);
    key("#bus-n2", "y", [[B + 7.0, -110], [B + 7.5, 0, "out5"]]);
  }

  // ── bus → attendance: an iris opens from the bus ────────────────────────
  {
    const t0 = S.att[0] - 0.28, t1 = S.att[0] + 0.5;
    const att = $("#s-att"), busScene = $("#s-bus"), marker = $("#busm"), iris = $("#iris"), stage = $("#stage");
    key(busScene, "scale", [[t0, 1], [t1, 1.35, "in2"]]);
    key(busScene, "opacity", [[t0 + 0.4, 1], [t1, 0, "lin"]]);
    fx((t) => {
      if (t < WIN.att[0] || t > t1 + 0.05) { iris.style.opacity = "0"; if (t > t1) att.style.clipPath = "none"; return; }
      // where the bus marker is on screen with the scene unscaled (it is the zoom's fixed point)
      const keep = busScene.style.transform;
      busScene.style.transform = "none";
      const st = stage.getBoundingClientRect(), r = marker.getBoundingClientRect(), k = 1920 / st.width;
      busScene.style.transform = keep;
      const cx = (r.left + r.width / 2 - st.left) * k, cy = (r.top + r.height / 2 - st.top) * k;
      busScene.style.transformOrigin = `${cx.toFixed(1)}px ${cy.toFixed(1)}px`;
      const u = EASE.in2(clamp((t - t0) / (t1 - t0)));
      const Rr = u * 2400;
      att.style.clipPath = `circle(${Rr.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`;
      Object.assign(iris.style, { left: `${(cx - Rr).toFixed(1)}px`, top: `${(cy - Rr).toFixed(1)}px`, width: `${(2 * Rr).toFixed(1)}px`, height: `${(2 * Rr).toFixed(1)}px` });
      iris.style.opacity = (t > t0 ? clamp(1 - u * 1.15) : 0).toFixed(3);
    });
  }

  // ── 9 · attendance ───────────────────────────────────────────────────────
  {
    const At = S.att[0], E = S.att[1];
    rise("#att-t .eyebrow", At + 0.3, { y: 30 });
    rise("#att-t .h2", At + 0.5);
    key("#att-phone", "opacity", [[At - 0.3, 0], [At + 0.1, 1]]);
    key("#att-phone", "y", [[At - 0.3, 200], [At + 0.9, 0, "out5"]]);
    key("#att-phone", "ry", [[At - 0.3, 30], [At + 1.0, 14, "out5"], [E, 8, "lin"]]);
    const line = $("#att-line");
    fx((t) => { line.style.transform = `translateY(${(105 + Math.sin(t * 3.2) * 95).toFixed(1)}px)`; });
    const tap = At + 1.65;
    key("#att-card", "opacity", [[At + 0.5, 0], [At + 0.8, 1]]);
    key("#att-card", "x", [[At + 0.5, 420], [At + 1.15, 0, "out5"], [At + 1.2, 0], [tap, -470, "in2"], [tap + 0.7, -140, "out5"]]);
    key("#att-card", "y", [[At + 0.5, 60], [At + 1.15, 0, "out5"], [At + 1.2, 0], [tap, -20, "in2"], [tap + 0.7, -60, "out5"]]);
    key("#att-card", "rotate", [[At + 0.5, 14], [At + 1.15, 6, "out5"], [tap, -4, "in2"], [tap + 0.7, 5, "out5"]]);
    key("#att-card", "scale", [[At + 1.2, 1], [tap, 0.86, "in2"], [tap + 0.7, 0.92, "out5"]]);
    key("#att-pulse", "opacity", [[tap, 0.9], [tap + 0.9, 0, "out"]]);
    key("#att-pulse", "scale", [[tap, 0.3], [tap + 0.9, 1.7, "out"]]);
    key("#att-frame", "opacity", [[tap, 1], [tap + 0.15, 0]]);
    key("#att-ok", "opacity", [[tap + 0.05, 0], [tap + 0.2, 1]]);
    key("#att-ok", "scale", [[tap + 0.05, 0.6], [tap + 0.6, 1, "back"]]);
    const cnt = $("#att-count");
    fx((t) => { cnt.textContent = t >= tap + 0.1 ? "24" : "23"; });
    key("#att-note", "opacity", [[At + 2.6, 0], [At + 2.95, 1]]);
    key("#att-note", "x", [[At + 2.6, 120], [At + 3.4, 0, "out5"]]);
    key("#att-note", "scale", [[At + 2.6, 0.9], [At + 3.4, 1, "out5"]]);
  }

  // ── 10 · parent app ──────────────────────────────────────────────────────
  {
    const P = S.parent[0], E = S.parent[1];
    push("#s-att", "#s-parent", P); // attendance → parent
    rise("#par-t .h2:first-child", P + 0.3);
    rise("#par-t .h2:last-child", P + 2.3);
    key("#par-phone", "y", [[P - 0.2, 160], [P + 0.9, 0, "out5"]]);
    key("#par-phone", "rx", [[P - 0.2, 20], [P + 1.0, 4, "out5"], [E, 0, "lin"]]);
    glint("#par-phone .screen", P + 0.9);
    const cards = [["#pc1", P + 0.45, -1], ["#pc2", P + 1.25, 1], ["#pc3", P + 1.85, -1], ["#pc4", P + 2.4, 1]];
    cards.forEach(([q, t0, side], i) => {
      key(q, "opacity", [[t0, 0], [t0 + 0.35, 1]]);
      key(q, "z", [[t0, -500], [t0 + 1.0, 60 + (i % 2) * 40, "out5"]]);
      key(q, "x", [[t0, -side * 220], [t0 + 1.0, 0, "out5"]]);
      key(q, "ry", [[t0, side * -30], [t0 + 1.0, side * -12, "out5"]]);
      key(q, "blur", [[t0, 14], [t0 + 0.7, 0]]);
      float(q, 8, 1.0 + i * 0.13, i * 2.1);
    });
    drift("#s-parent .par-stage", P, E, 1, 1.04);
  }

  // ── 11 · five apps ───────────────────────────────────────────────────────
  {
    const Ap = S.apps[0], E = S.apps[1];
    whip("#s-parent", "#s-apps", Ap, -1); // parent → apps
    const h = $("#apps-t .h2");
    h.innerHTML = `<span id="apps-a">Five apps.</span> <span class="grad" id="apps-b">One flow.</span>`;
    rise("#apps-a", Ap - 0.15); // there as the camera whips in
    rise("#apps-b", Ap + 5.1);
    const pos = [[-830, -280, 30], [-490, -100, 18], [0, 0, 0], [490, -100, -18], [830, -280, -30]];
    const when = [Ap + 1.75, Ap + 2.36, Ap + 3.85, Ap + 3.08, Ap + 3.47]; // parents, teachers, office, drivers, transport (as the voice names them)
    $$(".carousel .slot").forEach((s, i) => {
      s.dataset.tf = "translateX(-50%)";
      s.style.zIndex = String(3 - Math.abs(i - 2));
      const [x, z, ry] = pos[i], t0 = when[i];
      key(s, "x", [[t0, x]]);
      key(s, "z", [[t0, z - 300], [t0 + 1.0, z, "out5"]]);
      key(s, "ry", [[t0, ry * 1.6], [t0 + 1.2, ry, "out5"]]);
      key(s, "y", [[t0, 140], [t0 + 1.0, 0, "out5"]]);
      key(s, "opacity", [[t0, 0], [t0 + 0.4, 1]]);
      rise($(".lbl", s), t0 + 0.35, { y: 20, d: 0.7 });
    });
    key("#apps-car", "x", [[Ap + 1.5, 40, "lin"], [E, -40, "lin"]]);
    // "One flow.": a river of light runs behind all five devices
    const fl = $("#apps-flow");
    const d = "M-60 700 C 260 600, 560 780, 960 690 S 1640 600, 1980 700";
    fl.innerHTML = `<defs><linearGradient id="afg" x1="0" x2="1"><stop offset="0" stop-color="#6f8fff"/><stop offset=".5" stop-color="#2aa8ff"/><stop offset="1" stop-color="#2ee6c3"/></linearGradient>
      <filter id="afb" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation="14"/></filter></defs>
      <path id="af-glow" d="${d}" fill="none" stroke="url(#afg)" stroke-width="34" stroke-opacity=".55" filter="url(#afb)" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
      <path id="af-core" d="${d}" fill="none" stroke="url(#afg)" stroke-width="5" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
      <path id="af-pulse" d="${d}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" pathLength="1" stroke-dasharray=".05 .3" opacity="0"/>`;
    key("#af-glow", "dash", [[Ap + 5.0, 1], [Ap + 6.1, 0, "io"]]);
    key("#af-core", "dash", [[Ap + 5.0, 1], [Ap + 6.1, 0, "io"]]);
    key("#af-pulse", "opacity", [[Ap + 5.6, 0], [Ap + 6.2, 0.9]]);
    const pulse = $("#af-pulse");
    fx((t) => { pulse.style.strokeDashoffset = (-t * 0.45).toFixed(4); });
  }

  // ── 12 · your brand ──────────────────────────────────────────────────────
  {
    const Br = S.brand[0];
    whip("#s-apps", "#s-brand", Br, 1); // apps → brand
    key("#apps-car", "ry", [[Br - 0.36, 0], [Br + 0.2, -30, "in2"]]);
    const sw = [Br - 0.4, Br + 1.5, Br + 2.6, Br + 3.6]; // the first icon is there as the camera whips in
    const icons = $$("#b-icon .si"), names = $$("#b-name span");
    sw.forEach((t0, i) => {
      const end = sw[i + 1];
      const ko = [[t0, 0], [t0 + 0.25, 1]], ks = [[t0, i ? 0.85 : 0.6], [t0 + 0.6, 1, "back"]];
      if (end) { ko.push([end, 1], [end + 0.25, 0]); ks.push([end, 1], [end + 0.25, 1.06]); }
      key(icons[i], "opacity", ko);
      key(icons[i], "scale", ks);
      key(names[i], "opacity", ko.map(([a, b, c]) => [a + 0.05, b, c]));
      key(names[i], "y", [[t0, 18], [t0 + 0.5, 0, "out5"]]);
    });
    const urls = ["svvhitech.in", "portal.sunrisepublic.in", "portal.lotusschool.in", "svvhitech.in"];
    const ut = $("#b-url-t");
    fx((t) => { let k = 0; sw.forEach((s, i) => { if (t >= s) k = i; }); ut.textContent = urls[k]; });
    rise("#b-url", Br + 0.6, { y: 24 });
    rise("#b-w1", Br + 0.4);
    rise("#b-w2", Br + 1.55);
    rise("#b-w3", Br + 2.7);
    rise("#b-sub", Br + 3.4, { y: 24 });
    drift("#s-brand .brand-right", Br, 81.55, 1, 1.03);
  }

  // ── 13 · outro, and brand → outro: the school's icon becomes the Danube mark
  {
    const O = S.outro[0];
    key("#s-outro", "opacity", [[O - 0.01, 0], [O, 1, "lin"]]);
    const { shift } = logoReveal("out", O, O + 0.62, { morph: true });
    const om = $("#out-mark"), icon = $("#b-icon");
    const [mx, my] = posIn(om, $("#s-outro"));
    const [ix, iy] = posIn(icon, $("#s-brand"));
    key(icon, "x", [[81.85, 0], [82.45, mx + shift + om.offsetWidth / 2 - (ix + icon.offsetWidth / 2), "io"]]);
    key(icon, "y", [[81.85, 0], [82.45, my + om.offsetHeight / 2 - (iy + icon.offsetHeight / 2), "io"]]);
    key(icon, "scale", [[81.85, 1], [82.45, om.offsetWidth / icon.offsetWidth, "io"]]);
    key("#b-mark", "opacity", [[81.95, 0], [82.3, 1]]);
    $$("#b-mark .wv").forEach((p, i) => key(p, "dash", [[81.95 + i * 0.05, 1.06], [82.35 + i * 0.05, 0, "io"]]));
    key("#s-brand .brand-right", "opacity", [[81.55, 1], [82.0, 0]]);
    key("#s-brand .brand-right", "blur", [[81.55, 0], [82.0, 14, "in2"]]);
    key("#s-brand .brand-right", "x", [[81.55, 0], [82.05, 60, "in2"]]);
    key("#b-name", "opacity", [[81.6, 1], [81.95, 0]]);
    key("#b-url", "opacity", [[81.6, 1], [81.95, 0]]);
    key("#s-brand", "opacity", [[82.47, 1], [82.52, 0, "lin"]]);
    key("#out-ring", "opacity", [[O, 0.8], [O + 1.25, 0, "out"]]);
    key("#out-ring", "scale", [[O, 0.4], [O + 1.25, 2.6, "out"]]);
    rise("#out-tag", O + 1.85, { y: 36 });
    pop("#out-cta", O + 4.0, { from: 0.85, y: 24, d: 0.8 });
    rise("#out-url", O + 4.4, { y: 20 });
    drift("#s-outro .center", O, DURATION, 1, 1.035);
  }

  // ── render / playback ────────────────────────────────────────────────────
  function render(t) {
    apply(t);
    for (const f of fxs) f(t);
    for (const e of filtered) {
      const a = filt.get(e);
      e.style.filter = a && a.length ? a.join(" ") : "none";
    }
    filt.clear();
  }
  window.PROMO = { duration: DURATION, render };

  const params = new URLSearchParams(location.search);
  const stage = $("#stage");
  if (params.has("render")) {
    document.body.classList.add("render");
    render(0);
    return;
  }
  const fit = () => {
    const s = Math.min(innerWidth / 1920, (innerHeight - 44) / 1080);
    Object.assign(stage.style, {
      position: "absolute", transformOrigin: "0 0", transform: `scale(${s})`,
      left: `${(innerWidth - 1920 * s) / 2}px`, top: `${(innerHeight - 44 - 1080 * s) / 2}px`,
    });
  };
  addEventListener("resize", fit);
  fit();
  const scrub = $("#scrub"), label = $("#tlabel"), btn = $("#play");
  let playing = !params.has("pause");
  let cur = Number(params.get("t") || 0);
  let last = performance.now();
  const audio = params.has("sound") ? new Audio("soundtrack.wav") : null;
  const show = () => { render(cur); scrub.value = String(cur); label.textContent = cur.toFixed(2) + "s"; };
  const sync = () => { if (!audio) return; audio.currentTime = cur; playing ? audio.play() : audio.pause(); };
  btn.textContent = playing ? "Pause" : "Play";
  btn.onclick = () => { playing = !playing; btn.textContent = playing ? "Pause" : "Play"; last = performance.now(); sync(); };
  scrub.oninput = () => { cur = Number(scrub.value); show(); sync(); };
  window.PROMO.seek = (t) => { cur = t; playing = false; btn.textContent = "Play"; show(); sync(); };
  const loop = (now) => {
    if (playing) { cur += (now - last) / 1000; if (cur > DURATION) { cur = 0; sync(); } show(); }
    last = now;
    requestAnimationFrame(loop);
  };
  show();
  requestAnimationFrame(loop);
});
