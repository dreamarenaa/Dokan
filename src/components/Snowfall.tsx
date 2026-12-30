import React, { useEffect, useRef, useState } from 'react';
import {
  SnowShedParticle,
  emitSnowImpact,
  findCollidedSurface,
  getActiveSnowSurfaces,
  subscribeSnowShed,
} from '../lib/snowPhysics';

interface FallingFlake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
  opacity: number;
  strength: number;
}

const MAX_SHED_POOL = 64;

function createFlake(width: number, height: number, randomY: boolean): FallingFlake {
  const radius = 1.2 + Math.random() * 1.9;
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -8 - Math.random() * 24,
    radius,
    speedY: 22 + radius * 14 + Math.random() * 18,
    driftAmp: 8 + Math.random() * 16,
    driftSpeed: 0.45 + Math.random() * 0.65,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.36 + Math.random() * 0.42,
    strength: 0.75 + (radius / 3.1) * 0.55,
  };
}

export default function Snowfall({ enabled = true }: { enabled?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bottomClipPx, setBottomClipPx] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    const measureBottomNav = () => {
      const navs = Array.from(document.querySelectorAll('nav'));
      let maxClip = 0;
      const vh = window.innerHeight;
      for (const nav of navs) {
        const rect = nav.getBoundingClientRect();
        if (rect.height > 20 && rect.width > 120 && rect.top > vh * 0.5 && rect.bottom <= vh + 40) {
          const clip = Math.max(0, Math.round(vh - rect.top));
          if (clip > maxClip) maxClip = clip;
        }
      }
      setBottomClipPx((prev) => (prev === maxClip ? prev : maxClip));
    };

    measureBottomNav();
    const resizeObs = new ResizeObserver(measureBottomNav);
    resizeObs.observe(document.body);
    window.addEventListener('resize', measureBottomNav, { passive: true });

    return () => {
      resizeObs.disconnect();
      window.removeEventListener('resize', measureBottomNav);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = Math.max(120, window.innerHeight - bottomClipPx);
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let rafId = 0;
    let lastTime = 0;
    let isPaused = document.hidden;
    let elapsed = 0;

    const resizeCanvas = () => {
      width = window.innerWidth;
      height = Math.max(120, window.innerHeight - bottomClipPx);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();

    const targetFlakeCount = prefersReducedMotion
      ? 14
      : width < 640
      ? 34
      : 50;

    const flakes: FallingFlake[] = Array.from({ length: targetFlakeCount }, () =>
      createFlake(width, height, true)
    );
    const shedParticles: SnowShedParticle[] = [];

    const unsubscribeShed = subscribeSnowShed((incoming) => {
      for (let i = 0; i < incoming.length; i++) {
        if (shedParticles.length >= MAX_SHED_POOL) {
          shedParticles.shift();
        }
        shedParticles.push(incoming[i]);
      }
    });

    const onVisibilityChange = () => {
      isPaused = document.hidden;
      if (!isPaused) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(frame);
      }
    };

    const frame = (now: number) => {
      if (isPaused) return;
      if (!lastTime) lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);

      const surfaces = getActiveSnowSurfaces();
      ctx.fillStyle = '#ffffff';

      // Falling scroll-independent flakes that collide with top borders of visible elements
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        const prevY = f.y;
        f.y += f.speedY * dt;
        const drawX =
          f.x + Math.sin(elapsed * f.driftSpeed + f.phase) * f.driftAmp;

        const hit = findCollidedSurface(surfaces, drawX, prevY, f.y, height);
        if (hit) {
          const xNorm = Math.max(0, Math.min(1, (drawX - hit.left) / Math.max(1, hit.width)));
          emitSnowImpact({ el: hit.el, xNorm, strength: f.strength });
          flakes[i] = createFlake(width, height, false);
          continue;
        }

        if (f.y > height + 10) {
          flakes[i] = createFlake(width, height, false);
          continue;
        }

        ctx.globalAlpha = f.opacity;
        ctx.beginPath();
        ctx.arc(drawX, f.y, f.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Shed particles tumbling off rims after a subtle user tap
      for (let i = shedParticles.length - 1; i >= 0; i--) {
        const p = shedParticles[i];
        p.life += dt;
        if (p.life >= p.maxLife || p.y > height + 12) {
          shedParticles.splice(i, 1);
          continue;
        }
        p.vy += 120 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const fade = 1 - p.life / p.maxLife;
        ctx.globalAlpha = p.opacity * fade;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(frame);
    };

    window.addEventListener('resize', resizeCanvas, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      unsubscribeShed();
      window.removeEventListener('resize', resizeCanvas);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, bottomClipPx]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      className="fixed top-0 left-0 right-0 pointer-events-none z-[70]"
      style={{ bottom: `${bottomClipPx}px` }}
      aria-hidden="true"
    />
  );
}
