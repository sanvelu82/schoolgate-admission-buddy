import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, RotateCcw, Image as ImageIcon, FileCode2 } from "lucide-react";
import {
  DEFAULT_COLORS_BY_EFFECT,
  resolveFestivalThemeInfo,
  validateLottieJson,
  type FestivalEffectType,
  type FestivalItem,
} from "@/lib/festivalLogic";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  spin: number;
  phase: number;
  life: number;
  maxLife: number;
}

function createParticles(
  effectType: FestivalEffectType,
  colors: string[],
  width: number,
  height: number
): Particle[] {
  const palette = colors.length > 0 ? colors : DEFAULT_COLORS_BY_EFFECT[effectType];
  const count = effectType === "none" ? 0 : 32;
  const list: Particle[] = [];

  for (let i = 0; i < count; i++) {
    const color = palette[i % palette.length];
    const rand = (min: number, max: number) => min + Math.random() * (max - min);

    if (effectType === "balloons") {
      list.push({
        x: rand(16, Math.max(24, width - 16)),
        y: rand(height * 0.4, height + 30),
        vx: rand(-12, 12),
        vy: rand(-58, -28),
        size: rand(10, 15),
        color,
        rotation: 0,
        spin: rand(-1, 1),
        phase: rand(0, Math.PI * 2),
        life: rand(0, 3),
        maxLife: rand(3.2, 5),
      });
    } else if (effectType === "fireworks") {
      const originX = i < 16 ? width * 0.3 : width * 0.72;
      const originY = i < 16 ? height * 0.35 : height * 0.42;
      const angle = (i % 16) * ((Math.PI * 2) / 16) + rand(-0.15, 0.15);
      const speed = rand(45, 115);
      list.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: rand(3, 5.5),
        color,
        rotation: angle,
        spin: 0,
        phase: i < 16 ? 0 : 0.45,
        life: i < 16 ? 0 : -0.45,
        maxLife: rand(1.4, 2.2),
      });
    } else if (effectType === "stars") {
      list.push({
        x: rand(14, Math.max(24, width - 14)),
        y: rand(14, Math.max(24, height - 14)),
        vx: rand(-6, 6),
        vy: rand(-10, -2),
        size: rand(6, 11),
        color,
        rotation: rand(0, Math.PI),
        spin: rand(-1.2, 1.2),
        phase: rand(0, Math.PI * 2),
        life: rand(0, 2),
        maxLife: rand(2.2, 3.6),
      });
    } else {
      list.push({
        x: rand(8, Math.max(18, width - 8)),
        y: rand(-height * 0.4, height),
        vx: effectType === "snow" ? rand(-16, 16) : rand(-26, 26),
        vy: effectType === "snow" ? rand(26, 52) : rand(42, 92),
        size: effectType === "petals" ? rand(7, 11) : rand(5, 9),
        color,
        rotation: rand(0, Math.PI * 2),
        spin: rand(-3, 3),
        phase: rand(0, Math.PI * 2),
        life: 0,
        maxLife: 4,
      });
    }
  }
  return list;
}

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * rad;
    const py = Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export function FestivalCanvasPreview({ item }: { item: FestivalItem }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [replayNonce, setReplayNonce] = useState(0);

  const lottieMeta = useMemo(() => {
    if (!item.lottieJson.trim()) return null;
    const parsed = validateLottieJson(item.lottieJson);
    if (!parsed.ok) return null;
    try {
      const obj = JSON.parse(parsed.compact) as {
        w: number;
        h: number;
        fr: number;
        op: number;
        layers: unknown[];
      };
      return {
        dims: `${obj.w}×${obj.h}`,
        fps: `${obj.fr}fps`,
        layers: obj.layers.length,
        kb: (parsed.byteLength / 1024).toFixed(1),
      };
    } catch {
      return null;
    }
  }, [item.lottieJson]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 220;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let particles = createParticles(item.effectType, item.colors, width, height);
    let rafId = 0;
    let lastTime = performance.now();

    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      if (item.effectType === "none") return;

      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        pt.life += dt;
        if (pt.life < 0) continue;

        if (item.effectType === "fireworks") {
          if (pt.life > pt.maxLife) {
            pt.life = 0;
            const cx = Math.random() * width * 0.6 + width * 0.2;
            const cy = Math.random() * height * 0.45 + height * 0.15;
            pt.x = cx;
            pt.y = cy;
            const ang = Math.random() * Math.PI * 2;
            const spd = 45 + Math.random() * 85;
            pt.vx = Math.cos(ang) * spd;
            pt.vy = Math.sin(ang) * spd;
          }
          pt.vy += 40 * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * 0.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.effectType === "balloons") {
          pt.x += (pt.vx + Math.sin(pt.life * 2.4 + pt.phase) * 14) * dt;
          pt.y += pt.vy * dt;
          if (pt.y < -32) {
            pt.y = height + 24;
            pt.x = 18 + Math.random() * Math.max(20, width - 36);
          }
          ctx.globalAlpha = 0.88;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y, pt.size * 0.62, pt.size * 0.78, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(100,116,139,0.5)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y + pt.size * 0.78);
          ctx.lineTo(pt.x, pt.y + pt.size * 1.45);
          ctx.stroke();
        } else if (item.effectType === "stars") {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.rotation += pt.spin * dt;
          if (pt.y < -16) pt.y = height + 16;
          const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(pt.life * 2.6 + pt.phase));
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rotation);
          ctx.globalAlpha = twinkle;
          ctx.fillStyle = pt.color;
          drawStar(ctx, pt.size);
          ctx.restore();
        } else {
          pt.x += (pt.vx + Math.sin(pt.life * 3 + pt.phase) * 18) * dt;
          pt.y += pt.vy * dt;
          pt.rotation += pt.spin * dt;
          if (pt.y > height + 18) {
            pt.y = -14;
            pt.x = Math.random() * width;
          }
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rotation);
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = pt.color;
          if (item.effectType === "snow") {
            ctx.beginPath();
            ctx.arc(0, 0, pt.size * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else if (item.effectType === "petals") {
            ctx.beginPath();
            ctx.ellipse(0, 0, pt.size * 0.75, pt.size * 0.42, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-pt.size * 0.6, -pt.size * 0.35, pt.size * 1.2, pt.size * 0.7);
          }
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    };

    if (reducedMotion) {
      drawFrame(0.016);
      return;
    }

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      drawFrame(dt);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [item.effectType, item.colors, replayNonce]);

  const accent = item.accentColor || item.colors[0] || "#6E5DEF";
  const themeInfo = resolveFestivalThemeInfo(item);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 p-5 text-white shadow-sm">
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      />
      <div className="relative z-10 flex items-center justify-between gap-2 pb-4">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/90">
          <Sparkles className="h-3 w-3" style={{ color: accent }} />
          Live Mobile Preview
        </span>
        <button
          type="button"
          onClick={() => setReplayNonce((n) => n + 1)}
          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/85 transition-opacity hover:opacity-80"
        >
          <RotateCcw className="h-3 w-3" />
          Replay
        </button>
      </div>

      {/* Simulated Mobile Card */}
      <div className="relative z-10 mx-auto max-w-[300px] rounded-2xl border border-white/15 bg-white/95 p-4 text-slate-900 shadow-lg backdrop-blur-sm">
        <div className="flex items-start gap-3">
          {item.stickerUrl ? (
            <img
              src={item.stickerUrl}
              alt="Festival sticker preview"
              className="h-12 w-12 shrink-0 rounded-xl object-contain"
            />
          ) : (
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${accent}22`, color: accent }}
            >
              <Sparkles className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold text-slate-900">
              {item.title || "Festival Title"}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
              {item.message || "Greeting message displayed to parents & staff."}
            </p>
          </div>
        </div>

        {(lottieMeta || item.lottieUrl) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600">
            <FileCode2 className="h-3.5 w-3.5 text-indigo-600" />
            {lottieMeta ? (
              <span>
                Lottie ready ({lottieMeta.dims}, {lottieMeta.fps}, {lottieMeta.layers} layers, {lottieMeta.kb} KB)
              </span>
            ) : (
              <span className="truncate">Lottie URL attached</span>
            )}
          </div>
        )}
        {!lottieMeta && !item.lottieUrl && item.stickerUrl && (
          <div className="mt-3 flex items-center gap-1.5 border-t border-slate-200/80 pt-2.5 text-[11px] text-slate-600">
            <ImageIcon className="h-3.5 w-3.5 text-emerald-600" />
            <span>Custom sticker attached</span>
          </div>
        )}
      </div>

      <div className="relative z-10 mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] text-white/80">
        <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium">
          Mobile Scene: {themeInfo.label}
        </span>
        <span className="text-white/65">
          {themeInfo.hasBundledArt
            ? "Photorealistic header + 2.4s intro bundled"
            : "Animated glow theme (upload sticker/Lottie optional)"}
        </span>
      </div>
    </div>
  );
}
