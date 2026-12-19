// Danube promo: a time-driven animation. render(t) draws the exact frame for
// second t, so the same page plays live in a browser and renders frame by
// frame for the MP4 (see render.cjs). Open index.html?t=30 to jump to 30 s.
(() => {
  "use strict";
  const DURATION = 86.4;
  // Scene boundaries (seconds), on the music's beat grid (100 BPM, 1.2 s = 2 beats).
  const B = [0, 6.0, 10.8, 18.0, 25.2, 32.4, 42.0, 48.0, 55.2, 61.2, 66.0, 73.2, 79.2, DURATION];
  const SCENES = ["s-intro", "s-problem", "s-portal", "s-adm", "s-fees", "s-bus", "s-att", "s-parent", "s-apps", "s-more", "s-brand", "s-how", "s-outro"];

  // ── setup: icons and logos ───────────────────────────────────────────────
  document.querySelectorAll("[data-icon]").forEach((n) => {
    const body = window.ICONS[n.dataset.icon];
    if (!body) throw new Error("Unknown icon " + n.dataset.icon);
    n.outerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  });
  document.querySelectorAll("[data-logo]").forEach((n, i) => {
    n.innerHTML = `<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><linearGradient id="lg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0a6cbc"/><stop offset="1" stop-color="#0fb5a6"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#lg${i})"/><path class="w1" pathLength="1" stroke-dasharray="1 1" d="M10 26c7-6 13 6 22 0s15 6 22 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path class="w2" pathLength="1" stroke-dasharray="1 1" d="M10 40c7-6 13 6 22 0s15 6 22 0" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="5" stroke-linecap="round"/></svg>`;
  });

  // ── tiny keyframe engine ─────────────────────────────────────────────────
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const EASE = {
    lin: (t) => t,
    out: (t) => 1 - Math.pow(1 - t, 3),
    out5: (t) => 1 - Math.pow(1 - t, 5),
    in: (t) => t * t * t,
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    back: (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  };
  const $ = (q, root = document) => {
    if (typeof q !== "string") return q;
    const e = root.querySelector(q);
    if (!e) throw new Error("Missing element " + q);
    return e;
  };
  const $$ = (q, root = document) => [...root.querySelectorAll(q)];
  const tracks = new Map();
  const fxs = [];

  /** key(el, prop, [[time, value, ease?], …]) — ease applies to the segment ending at that key. */
  function key(q, prop, keys) {
    const e = $(q);
    let m = tracks.get(e);
    if (!m) tracks.set(e, (m = {}));
    (m[prop] ||= []).push(...keys.map(([t, v, ease]) => ({ t, v, e: EASE[ease || "out"] })));
    m[prop].sort((a, b) => a.t - b.t);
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
  const fx = (fn) => fxs.push(fn);

  function apply(t) {
    for (const [e, m] of tracks) {
      const s = {};
      for (const p in m) s[p] = valueAt(m[p], t);
      if ("opacity" in s) e.style.opacity = s.opacity.toFixed(4);
      if ("x" in s || "y" in s || "scale" in s || "rotate" in s || "sx" in s || "sy" in s) {
        const k = s.scale ?? 1;
        e.style.transform = `${e.dataset.tf || ""} translate(${(s.x || 0).toFixed(2)}px, ${(s.y || 0).toFixed(2)}px) rotate(${(s.rotate || 0).toFixed(3)}deg) scale(${(k * (s.sx ?? 1)).toFixed(4)}, ${(k * (s.sy ?? 1)).toFixed(4)})`;
      }
      if ("blur" in s) e.style.filter = s.blur > 0.05 ? `blur(${s.blur.toFixed(2)}px)` : "none";
      if ("dash" in s) e.style.strokeDashoffset = s.dash.toFixed(4);
      for (const p in s) if (p.startsWith("--")) e.style.setProperty(p, s[p].toFixed(4));
    }
  }

  // ── motion helpers ───────────────────────────────────────────────────────
  const rise = (q, t, o = {}) => {
    const d = o.d ?? 0.8, y = o.y ?? 40;
    key(q, "opacity", [[t, 0], [t + d * 0.6, 1, "out"]]);
    key(q, "y", [[t, y], [t + d, 0, o.ease || "out5"]]);
    if (o.blur) key(q, "blur", [[t, o.blur], [t + d * 0.8, 0]]);
  };
  const pop = (q, t, o = {}) => {
    const d = o.d ?? 0.6;
    key(q, "opacity", [[t, 0], [t + d * 0.45, 1]]);
    key(q, "scale", [[t, o.from ?? 0.7], [t + d, 1, "back"]]);
    if (o.y) key(q, "y", [[t, o.y], [t + d, 0, "out5"]]);
  };
  const slideX = (q, t, dx, o = {}) => {
    const d = o.d ?? 0.9;
    key(q, "opacity", [[t, 0], [t + d * 0.5, 1]]);
    key(q, "x", [[t, dx], [t + d, 0, "out5"]]);
  };
  const hide = (q, t, o = {}) => {
    const d = o.d ?? 0.45;
    key(q, "opacity", [[t, 1], [t + d, 0, "io"]]);
    if (o.y !== undefined) key(q, "y", [[t, 0], [t + d, o.y, "io"]]);
  };
  const drift = (q, a, b, from = 1, to = 1.035) => key(q, "scale", [[a, from, "lin"], [b, to, "lin"]]);
  const count = (q, t0, t1, to, fmt) => {
    const e = $(q);
    fx((t) => { e.textContent = fmt(to * EASE.out(clamp((t - t0) / (t1 - t0)))); });
  };
  const inr = (n) => Math.round(n).toLocaleString("en-IN");
  /** Types `text` into an element from t0; shows a caret and focus ring while typing. */
  const typeText = (q, t0, text, cps = 18, focusEl = null) => {
    const e = $(q);
    const box = focusEl ? $(focusEl) : e;
    const end = t0 + text.length / cps;
    fx((t) => {
      const n = Math.floor(clamp((t - t0) * cps, 0, text.length));
      e.textContent = text.slice(0, n);
      const typing = t >= t0 - 0.2 && t < end + 0.5;
      e.classList.toggle("caret", typing && (t < end || Math.floor(t * 3) % 2 === 0));
      box.classList.toggle("focus", typing);
    });
  };
  /** Eyebrow, title and bullets of a feature scene. */
  const caption = (scene, t) => {
    const root = $(scene);
    rise($(".eyebrow", root), t, { y: 24 });
    rise($(".title", root), t + 0.15, { y: 46, blur: 8, d: 0.95 });
    $$(".bullets li", root).forEach((li, i) => slideX(li, t + 0.6 + i * 0.16, -30, { d: 0.7 }));
  };
  /** Position of `el` inside `container` (layout coordinates, ignores transforms). */
  const posIn = (el, container) => {
    let x = 0, y = 0, n = el;
    while (n && n !== container) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  };

  // ── backgrounds: flowing "streams" that join into one ────────────────────
  const NS = "http://www.w3.org/2000/svg";
  function makeWaves(svgId, n, stroke, baseY, opac, width) {
    const svg = $(svgId);
    if (stroke.startsWith("url")) {
      svg.innerHTML = `<defs><linearGradient id="wg" x1="0" x2="1"><stop offset="0" stop-color="#0a6cbc"/><stop offset="1" stop-color="#0fb5a6"/></linearGradient></defs>`;
    }
    const paths = [];
    for (let i = 0; i < n; i++) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("stroke", stroke);
      p.setAttribute("stroke-width", width);
      p.setAttribute("stroke-opacity", opac[i % opac.length]);
      p.setAttribute("pathLength", "1");
      p.setAttribute("stroke-dasharray", "1 1");
      p.setAttribute("stroke-dashoffset", "0");
      svg.appendChild(p);
      paths.push(p);
    }
    return { paths, baseY, n };
  }
  const darkWaves = makeWaves("#waves-dark", 7, "#bfe6ff", 800, [0.32, 0.18, 0.26, 0.14, 0.3, 0.2, 0.12], 2.5);
  const lightWaves = makeWaves("#waves-light", 5, "url(#wg)", 975, [0.22, 0.14, 0.18, 0.1, 0.16], 2.5);
  function drawWaves(w, t, amp) {
    const mid = (w.n - 1) / 2;
    w.paths.forEach((p, i) => {
      let d = "";
      for (let x = -40; x <= 1960; x += 32) {
        const u = x / 1920;
        const spread = 78 * (1 - u) + 10 * u; // streams converge toward the right
        const y = w.baseY + (i - mid) * spread
          + amp * Math.sin(x * 0.0042 + t * 0.9 + i * 0.55)
          + amp * 0.45 * Math.sin(x * 0.011 - t * 1.3 + i * 1.7);
        d += (x === -40 ? "M" : "L") + x + " " + y.toFixed(1) + " ";
      }
      p.setAttribute("d", d);
    });
  }
  fx((t) => { drawWaves(darkWaves, t, 26); drawWaves(lightWaves, t, 16); });
  darkWaves.paths.forEach((p, i) => key(p, "dash", [[0.2 + i * 0.09, 1], [2.1 + i * 0.09, 0, "io"]]));
  key("#bg-dark", "opacity", [[0, 1], [5.7, 1], [6.25, 0, "io"], [78.95, 0], [79.5, 1, "io"]]);
  key("#black", "opacity", [[0, 1], [0.8, 0, "io"], [85.6, 0], [86.4, 1, "io"]]);

  // ── scene in/out (fade through the shared background) ────────────────────
  SCENES.forEach((id, i) => {
    const a = B[i], b = B[i + 1], q = "#" + id;
    const keys = i === 0 ? [[0, 1]] : [[a - 0.05, 0], [a + 0.45, 1, "io"]];
    if (i < SCENES.length - 1) keys.push([b - 0.45, 1], [b + 0.05, 0, "io"]);
    key(q, "opacity", keys);
    const ys = i === 0 ? [[0, 0]] : [[a - 0.05, 26], [a + 0.6, 0, "out5"]];
    if (i < SCENES.length - 1) ys.push([b - 0.45, 0], [b + 0.05, -18, "in"]);
    key(q, "y", ys);
    const e = $(q);
    fx((t) => { e.style.visibility = t >= a - 0.1 && t <= b + 0.1 ? "visible" : "hidden"; });
  });

  // ── 1 · intro ────────────────────────────────────────────────────────────
  pop("#intro-logo", 0.9, { from: 0.35, d: 1.0 });
  key("#intro-logo", "rotate", [[0.9, -14], [1.9, 0, "out5"]]);
  $$("#intro-logo path").forEach((p, i) => key(p, "dash", [[1.25 + i * 0.15, 1], [2.0 + i * 0.15, 0, "io"]]));
  $$("#intro-word span").forEach((s, i) => rise(s, 1.55 + i * 0.07, { y: 60, blur: 10, d: 0.9 }));
  rise("#intro-tag", 2.6, { y: 30, blur: 8 });
  rise("#intro-sub", 3.25, { y: 20 });
  drift("#s-intro .hero", 0, 6.2, 1, 1.05);

  // ── 2 · problem ──────────────────────────────────────────────────────────
  const chaos = [
    ["#ch-reg", 6.3, -9, 620, 265],
    ["#ch-xls", 6.5, 7, -620, 300],
    ["#ch-chat", 6.7, -5, -600, -250],
    ["#ch-note", 6.9, 6, 580, -260],
  ];
  chaos.forEach(([q, t, r, dx, dy]) => {
    key(q, "opacity", [[t, 0], [t + 0.3, 1], [8.95, 1], [9.55, 0, "in"]]);
    key(q, "scale", [[t, 0.6], [t + 0.6, 1, "back"], [8.95, 1], [9.6, 0.12, "in"]]);
    key(q, "rotate", [[t, r * 2], [t + 0.6, r, "out"], [8.95, r * 0.6, "lin"], [9.6, 0, "in"]]);
    key(q, "x", [[8.95, 0], [9.6, dx, "in"]]);
    key(q, "y", [[8.95, 0], [9.6, dy - 70, "in"]]);
  });
  ["#pw1", "#pw2", "#pw3"].forEach((q, i) => {
    rise(q, 6.45 + i * 0.36, { y: 50, blur: 8, d: 0.8 });
    key(q, "--strike", [[8.15 + i * 0.14, 0], [8.5 + i * 0.14, 1, "out"]]);
  });
  rise("#psub", 7.6, { y: 20 });
  hide("#pw", 9.0, { y: -30 });
  hide("#psub", 9.0, { y: -20 });
  pop("#ans-logo", 9.45, { from: 0.3, d: 0.8 });
  $$("#ans-logo path").forEach((p, i) => key(p, "dash", [[9.6 + i * 0.12, 1], [10.2 + i * 0.12, 0, "io"]]));
  rise("#answer .title", 9.65, { y: 40, blur: 8 });

  // ── 3 · admin portal ─────────────────────────────────────────────────────
  caption("#s-portal", 11.0);
  rise("#portal", 11.0, { y: 90, d: 1.1 });
  key("#portal", "scale", [[11.0, 0.94], [12.1, 1, "out5"]]);
  drift("#portal-mock", 11.0, 18.3, 1, 1.035);
  $$("#portal .p-item").forEach((n, i) => slideX(n, 11.5 + i * 0.05, -16, { d: 0.5 }));
  $$("#portal .p-stat").forEach((n, i) => pop(n, 11.8 + i * 0.1, { from: 0.85, y: 16 }));
  count("#c-students", 12.0, 13.8, 1248, inr);
  count("#c-fees", 12.1, 13.9, 38.4, (v) => `₹${v.toFixed(1)} L`);
  count("#c-pending", 12.2, 14.0, 4.2, (v) => `₹${v.toFixed(1)} L`);
  count("#c-present", 12.3, 14.1, 96, (v) => `${Math.round(v)}%`);
  $$("#bars i").forEach((n, i) => key(n, "sy", [[12.4 + i * 0.08, 0], [13.3 + i * 0.08, 1, "out5"]]));
  $$("#portal .qa > div").forEach((n, i) => pop(n, 13.0 + i * 0.08, { from: 0.85 }));
  {
    const portal = $("#portal"), target = $("#qa-live"), cur = $("#cursor"), rip = $("#ripple");
    fx((t) => {
      const r = posIn(target, portal);
      const px = r.x + r.w * 0.42, py = r.y + r.h * 0.55;
      const u = EASE.io(clamp((t - 14.6) / 1.1));
      const x = 640 + (px - 640) * u, y = 600 + (py - 600) * u;
      const press = t > 15.8 && t < 16.05 ? 0.82 : 1;
      cur.style.transform = `translate(${x}px, ${y}px) scale(${press})`;
      cur.style.opacity = String(clamp((t - 14.5) / 0.3));
      const k = clamp((t - 15.85) / 0.6);
      rip.style.left = px + "px";
      rip.style.top = py + "px";
      rip.style.opacity = t > 15.85 ? String(0.9 * (1 - k)) : "0";
      rip.style.transform = `scale(${0.3 + 1.4 * EASE.out(k)})`;
      target.style.background = t > 15.85 ? "#e8f2fc" : "";
      target.style.borderColor = t > 15.85 ? "#8cc4ef" : "";
    });
  }

  // ── 4 · admissions ───────────────────────────────────────────────────────
  caption("#s-adm", 18.2);
  rise("#adm", 18.3, { y: 70, d: 1.0 });
  drift("#adm-mock", 18.2, 25.5, 1, 1.03);
  {
    const segs = $$("#adm-steps i"), label = $("#adm-step");
    fx((t) => {
      const p = EASE.io(clamp((t - 18.9) / 3.4));
      segs.forEach((s, i) => s.style.setProperty("--f", clamp(p * 12 - i).toFixed(3)));
      label.textContent = `Step ${Math.min(12, 1 + Math.floor(p * 12))} of 12`;
    });
  }
  typeText("#f-name", 19.1, "Aarav Kumar", 16);
  typeText("#f-class", 19.95, "Grade 1 · A", 18);
  typeText("#f-dob", 20.7, "14 Mar 2021", 18);
  typeText("#f-phone", 21.4, "98765 43210", 18);
  pop("#adm-saved", 22.35, { from: 0.6 });
  pop("#chip-sid", 22.65, { from: 0.6, y: 20 });
  pop("#chip-pid", 22.9, { from: 0.6, y: 20 });
  key("#paper", "opacity", [[23.1, 0], [23.4, 1]]);
  key("#paper", "x", [[23.1, -330], [24.1, 0, "out5"]]);
  key("#paper", "rotate", [[23.1, -2], [24.1, 5, "out5"]]);

  // ── 5 · fees ─────────────────────────────────────────────────────────────
  caption("#s-fees", 25.4);
  rise("#bill", 25.5, { y: 70, d: 1.0 });
  drift("#fees-mock", 25.4, 32.7, 1, 1.03);
  ["#bl1", "#bl2", "#bl3", "#bl4"].forEach((q, i) => slideX(q, 26.1 + i * 0.2, 24, { d: 0.6 }));
  rise("#bl5", 27.0, { y: 14 });
  count("#c-total", 27.0, 27.9, 29500, (v) => "₹" + inr(v));
  key("#stamp", "opacity", [[28.0, 0], [28.12, 1]]);
  key("#stamp", "scale", [[28.0, 2.4], [28.35, 1, "out5"]]);
  key("#stamp", "rotate", [[28.0, -18], [28.35, -12, "out"]]);
  rise("#fee-notif", 28.5, { y: -36, d: 0.7 });
  slideX("#otp", 29.1, 90, { d: 0.9 });
  {
    const boxes = $$("#otp-boxes i"), digits = "482916";
    fx((t) => boxes.forEach((b, i) => {
      const at = 29.8 + i * 0.15;
      b.textContent = t >= at ? digits[i] : "";
      b.style.borderColor = t >= at ? "#8cc4ef" : "";
      b.style.background = t >= 30.85 ? "#ecfdf3" : "";
    }));
  }
  rise("#otp-ok", 30.85, { y: 12, d: 0.6 });

  // ── 6 · live bus ─────────────────────────────────────────────────────────
  caption("#s-bus", 32.6);
  rise("#mapcard", 32.6, { y: 60, d: 1.0 });
  key("#busphone", "opacity", [[33.3, 0], [33.8, 1]]);
  key("#busphone", "x", [[33.3, 110], [34.3, 0, "out5"]]);
  key("#busphone", "y", [[33.3, 30], [34.3, 0, "out5"]]);
  drift("#bus-mock", 32.6, 42.3, 1, 1.03);
  key("#route-line", "dash", [[33.2, 1], [34.6, 0, "io"]]);
  {
    const route = $("#route"), g = $("#stops");
    const STOPS = [
      { L: 0, name: "Depot", dx: 0, dy: 34, anchor: "start" },
      { L: 245, name: "Lake View", dx: 18, dy: 6, anchor: "start" },
      { L: 440, name: "Market Road", dx: 0, dy: 34, anchor: "middle" },
      { L: 640, name: "Temple Street", dx: 18, dy: 6, anchor: "start" },
      { L: 810, name: "Gandhi Nagar", dx: 0, dy: -30, anchor: "middle", me: true },
      { L: 920, name: "School", dx: 0, dy: 38, anchor: "end", school: true },
    ];
    const dots = STOPS.map((s, i) => {
      const pt = route.getPointAtLength(s.L);
      const grp = document.createElementNS(NS, "g");
      const color = s.me ? "#0fb5a6" : "#0a6cbc";
      grp.innerHTML = `${s.me ? `<circle cx="${pt.x}" cy="${pt.y}" r="22" fill="#0fb5a6" fill-opacity=".18"/>` : ""}
        <circle class="dot" cx="${pt.x}" cy="${pt.y}" r="${s.me || s.school ? 12 : 9}" fill="#fff" stroke="${color}" stroke-width="5"/>
        <text x="${pt.x + s.dx}" y="${pt.y + s.dy}" text-anchor="${s.anchor}" font-size="${s.me ? 17 : 15}" font-weight="800" fill="${s.me ? "#0b8f84" : "#3b4d61"}" stroke="#edf2f7" stroke-width="5" paint-order="stroke">${s.name}${s.me ? " · your stop" : ""}</text>`;
      g.appendChild(grp);
      pop(grp, 34.0 + i * 0.12, { from: 0.4, d: 0.5 });
      grp.style.transformBox = "fill-box";
      grp.style.transformOrigin = "center";
      return { ...s, dot: grp.querySelector(".dot") };
    });
    const bus = $("#busdot"), halo = $("#halo");
    const big = $("#trip-big"), eta = $("#trip-eta"), list = $$("#stoplist i");
    const STATES = [["4 stops away", "about 12 min"], ["3 stops away", "about 9 min"], ["2 stops away", "about 6 min"], ["Next stop!", "about 2 min"]];
    pop(bus, 34.3, { from: 0.3 });
    fx((t) => {
      const u = clamp((t - 34.4) / 6.0);
      const L = 760 * (0.2 * EASE.io(u) + 0.8 * u);
      const pt = route.getPointAtLength(L);
      bus.style.left = pt.x + "px";
      bus.style.top = pt.y + "px";
      const ph = (t * 0.9) % 1;
      halo.style.left = pt.x + "px";
      halo.style.top = pt.y + "px";
      halo.style.transform = `scale(${1 + ph * 1.6})`;
      halo.style.opacity = t > 34.5 ? (0.9 * (1 - ph)).toFixed(3) : "0";
      let passed = 0;
      dots.forEach((s) => {
        const done = s.L > 0 && !s.school && !s.me && L >= s.L;
        if (done) passed++;
        s.dot.setAttribute("fill", L >= s.L && !s.me && !s.school && t > 34.5 ? "#0a6cbc" : "#fff");
      });
      big.textContent = STATES[passed][0];
      eta.textContent = `At Gandhi Nagar in ${STATES[passed][1]}`;
      list.forEach((d, i) => {
        d.style.background = i < passed ? "#15803d" : "";
        d.style.borderColor = i < passed ? "#15803d" : "";
      });
    });
  }
  rise("#bus-notif", 39.5, { y: -40, d: 0.7 });
  slideX("#wrongbus", 40.3, -50, { d: 0.8 });

  // ── 7 · attendance ───────────────────────────────────────────────────────
  caption("#s-att", 42.2);
  rise("#scanphone", 42.2, { y: 60, d: 1.0 });
  drift("#att-mock", 42.2, 48.3, 1, 1.03);
  key("#idcard", "opacity", [[42.8, 0], [43.1, 1]]);
  key("#idcard", "y", [[42.8, 420], [43.6, 0, "out5"]]);
  key("#idcard", "rotate", [[42.8, 10], [43.6, 0, "out5"]]);
  key("#scanline", "opacity", [[43.55, 0], [43.65, 1], [44.3, 1], [44.4, 0]]);
  key("#scanline", "y", [[43.6, 0], [44.3, 300, "io"]]);
  key("#flash", "opacity", [[44.35, 0], [44.42, 1], [44.95, 0, "out"]]);
  rise("#scan-ok", 44.45, { y: 40, d: 0.6 });
  slideX("#att-notif", 44.9, 70, { d: 0.8 });
  rise("#donut-card", 45.3, { y: 40, d: 0.8 });
  key("#donut-arc", "dash", [[45.6, 1], [47.0, 0.04, "out"]]);
  count("#c-att", 45.6, 47.0, 96, (v) => `${Math.round(v)}%`);

  // ── 8 · parent app ───────────────────────────────────────────────────────
  caption("#s-parent", 48.2);
  rise("#teacher", 48.3, { y: 50, d: 0.9 });
  rise("#parentphone", 48.5, { y: 90, d: 1.0 });
  drift("#parent-mock", 48.2, 55.5, 1, 1.025);
  typeText("#hw-text", 48.95, "Maths: Page 24, sums 1 to 10", 24, "#hw-text");
  key("#hw-send", "scale", [[50.3, 1], [50.4, 0.93], [50.6, 1]]);
  {
    const plane = $("#plane"), send = $("#hw-send"), mock = $("#parent-mock"), phone = $("#parentphone");
    fx((t) => {
      const s = posIn(send, mock);
      const from = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
      const to = { x: phone.offsetLeft + 190, y: phone.offsetTop + 110 };
      const u = clamp((t - 50.45) / 0.75);
      const e = EASE.io(u);
      const cx = (from.x + to.x) / 2, cy = Math.min(from.y, to.y) - 160;
      const x = (1 - e) * (1 - e) * from.x + 2 * (1 - e) * e * cx + e * e * to.x;
      const y = (1 - e) * (1 - e) * from.y + 2 * (1 - e) * e * cy + e * e * to.y;
      plane.style.left = x + "px";
      plane.style.top = y + "px";
      plane.style.opacity = u > 0 && u < 1 ? String(Math.min(1, u * 6, (1 - u) * 6)) : "0";
      plane.style.transform = `scale(${1 - 0.4 * e})`;
    });
  }
  {
    const arrivals = [51.2, 52.0, 52.8, 53.6];
    const STEP = 92, TOP = 62;
    arrivals.forEach((ta, k) => {
      const q = "#pn" + (k + 1);
      const ys = [[ta, TOP - 50], [ta + 0.55, TOP, "out5"]];
      let pos = TOP;
      arrivals.slice(k + 1).forEach((tb) => { ys.push([tb, pos], [tb + 0.45, pos + STEP, "out5"]); pos += STEP; });
      key(q, "y", ys);
      key(q, "opacity", [[ta, 0], [ta + 0.3, 1]]);
      key(q, "scale", [[ta, 0.92], [ta + 0.5, 1, "out5"]]);
    });
  }

  // ── 9 · five apps ────────────────────────────────────────────────────────
  rise("#apps-title .eyebrow", 55.4, { y: 24 });
  rise("#apps-title .title", 55.55, { y: 40, blur: 8 });
  [["#dev3", 55.8], ["#dev2", 56.1], ["#dev4", 56.1], ["#dev1", 56.35], ["#dev5", 56.35]].forEach(([q, t]) => pop(q, t, { from: 0.8, y: 50, d: 0.8 }));
  key("#flowpaths", "opacity", [[56.3, 0], [56.9, 1]]);
  { const fp = $("#flowpaths"); fx((t) => { fp.style.strokeDashoffset = String(-t * 36); }); }
  drift("#s-apps .apps-row", 55.4, 61.5, 1, 1.03);

  // ── 10 · more features ───────────────────────────────────────────────────
  rise("#more-title .eyebrow", 61.35, { y: 24 });
  rise("#more-title .title", 61.5, { y: 40, blur: 8 });
  $$("#grid8 .fcard").forEach((c, i) => pop(c, 61.85 + i * 0.1, { from: 0.85, y: 36, d: 0.7 }));
  drift("#grid8", 61.4, 66.3, 1, 1.025);

  // ── 11 · your brand ──────────────────────────────────────────────────────
  caption("#s-brand", 66.2);
  rise("#brandphone", 66.3, { y: 90, d: 1.0 });
  drift("#brand-mock", 66.2, 73.5, 1, 1.03);
  // Each school's splash slides in over the last; at the end both slide away to Green Valley.
  key("#sp2", "x", [[67.8, 360], [68.45, 0, "io"], [70.8, 0], [71.45, -360, "io"]]);
  key("#sp3", "x", [[69.3, 360], [69.95, 0, "io"], [70.8, 0], [71.45, -360, "io"]]);
  pop("#sp1 .avatar", 66.7, { from: 0.5, d: 0.7 });
  pop("#sp2 .avatar", 67.9, { from: 0.5, d: 0.7 });
  pop("#sp3 .avatar", 69.4, { from: 0.5, d: 0.7 });
  slideX("#urlcard", 66.8, 70, { d: 0.9 });
  typeText("#url-typed", 67.4, "portal.yourschool.in", 16);
  rise("#dbcard", 68.6, { y: 50, d: 0.9 });
  ["#db1", "#db2", "#db3"].forEach((q, i) => pop(q, 69.0 + i * 0.2, { from: 0.6, y: 20 }));
  $$("#dbcard .lockb").forEach((n, i) => pop(n, 69.7 + i * 0.2, { from: 0.3 }));

  // ── 12 · how it works ────────────────────────────────────────────────────
  rise("#how-title .eyebrow", 73.4, { y: 24 });
  rise("#how-title .title", 73.55, { y: 40, blur: 8 });
  key("#how-line", "sx", [[74.1, 0], [76.4, 1, "io"]]);
  {
    const times = [74.0, 74.7, 75.4, 76.1];
    times.forEach((t, i) => pop("#st" + (i + 1), t, { from: 0.7, y: 40, d: 0.7 }));
    const sts = $$(".st");
    fx((t) => sts.forEach((s, i) => s.classList.toggle("on", t >= times[i] + 0.35)));
  }
  drift("#s-how .steps4", 73.4, 79.5, 1, 1.03);

  // ── 13 · outro ───────────────────────────────────────────────────────────
  pop("#out-logo", 79.6, { from: 0.35, d: 1.0 });
  key("#out-logo", "rotate", [[79.6, -14], [80.6, 0, "out5"]]);
  $$("#out-logo path").forEach((p, i) => key(p, "dash", [[79.9 + i * 0.15, 1], [80.6 + i * 0.15, 0, "io"]]));
  $$("#out-word span").forEach((s, i) => rise(s, 80.05 + i * 0.06, { y: 50, blur: 10, d: 0.85 }));
  rise("#out-tag", 80.65, { y: 30, blur: 8 });
  pop("#out-cta", 81.3, { from: 0.8, y: 20, d: 0.7 });
  rise("#out-url", 81.8, { y: 20 });
  rise("#out-proof", 82.3, { y: 16 });
  drift("#s-outro .hero", 79.4, 86.4, 1, 1.04);

  // ── render / playback ────────────────────────────────────────────────────
  // Paths must start hidden before their dash animations; set the logo's paths
  // through tracks above. Everything else is driven by render(t).
  function render(t) {
    apply(t);
    for (const f of fxs) f(t);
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
  const show = () => { render(cur); scrub.value = String(cur); label.textContent = cur.toFixed(2) + "s"; };
  btn.textContent = playing ? "Pause" : "Play";
  btn.onclick = () => { playing = !playing; btn.textContent = playing ? "Pause" : "Play"; last = performance.now(); };
  scrub.oninput = () => { cur = Number(scrub.value); show(); };
  window.PROMO.seek = (t) => { cur = t; playing = false; btn.textContent = "Play"; show(); };
  const loop = (now) => {
    if (playing) { cur += (now - last) / 1000; if (cur > DURATION) cur = 0; show(); }
    last = now;
    requestAnimationFrame(loop);
  };
  show();
  requestAnimationFrame(loop);
})();
