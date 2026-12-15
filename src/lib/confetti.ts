interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  shape: 'ribbon' | 'circle' | 'diamond';
  tiltAngle: number;
  tiltSpeed: number;
  wobbleAngle: number;
  wobbleSpeed: number;
  rotation: number;
  rotationSpeed: number;
  gravity: number;
  drag: number;
  alpha: number;
  life: number;
  maxLife: number;
}

const CONFETTI_COLORS = [
  '#84CC16', // Lime 500
  '#A3E635', // Lime 400
  '#166534', // Forest Green
  '#22C55E', // Emerald 500
  '#FACC15', // Gold
  '#38BDF8', // Sky Blue
  '#FB7185', // Coral Rose
  '#F97316', // Amber Orange
];

let activeCleanup: (() => void) | null = null;

function createBurstParticles(
  originX: number,
  originY: number,
  angleDeg: number,
  spreadDeg: number,
  count: number,
  speedMin: number,
  speedMax: number,
): ConfettiParticle[] {
  const particles: ConfettiParticle[] = [];
  const baseRad = (angleDeg * Math.PI) / 180;
  const spreadRad = (spreadDeg * Math.PI) / 180;

  for (let i = 0; i < count; i++) {
    const theta = baseRad + (Math.random() - 0.5) * spreadRad;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const shapeRoll = Math.random();
    const shape: ConfettiParticle['shape'] =
      shapeRoll < 0.68 ? 'ribbon' : shapeRoll < 0.86 ? 'circle' : 'diamond';

    particles.push({
      x: originX + (Math.random() - 0.5) * 24,
      y: originY + (Math.random() - 0.5) * 16,
      vx: Math.cos(theta) * speed,
      vy: Math.sin(theta) * speed,
      width: 6 + Math.random() * 6,
      height: 10 + Math.random() * 8,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      shape,
      tiltAngle: Math.random() * Math.PI * 2,
      tiltSpeed: 0.08 + Math.random() * 0.14,
      wobbleAngle: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.06 + Math.random() * 0.09,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.18,
      gravity: 0.34 + Math.random() * 0.14,
      drag: 0.968 + Math.random() * 0.012,
      alpha: 1,
      life: 0,
      maxLife: 115 + Math.floor(Math.random() * 45),
    });
  }
  return particles;
}

/**
 * Fires a high-DPI, 60fps multi-angle celebratory confetti burst across the viewport
 * whenever a document export, conversion, or compression download succeeds.
 */
export function launchSuccessConfetti(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '99999';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  let width = window.innerWidth;
  let height = window.innerHeight;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const isMobile = width < 640;
  const sideCount = isMobile ? 28 : 48;
  const centerCount = isMobile ? 22 : 36;
  const minSpeed = isMobile ? 12 : 16;
  const maxSpeed = isMobile ? 24 : 32;

  const particles: ConfettiParticle[] = [
    // Left cannon shooting up-right
    ...createBurstParticles(width * 0.12, height * 0.92, -62, 42, sideCount, minSpeed, maxSpeed),
    // Right cannon shooting up-left
    ...createBurstParticles(width * 0.88, height * 0.92, -118, 42, sideCount, minSpeed, maxSpeed),
    // Upper celebratory cascade
    ...createBurstParticles(width * 0.5, height * 0.18, 90, 130, centerCount, 3, 11),
  ];

  let rafId = 0;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    canvas.remove();
    if (activeCleanup === cleanup) {
      activeCleanup = null;
    }
  };
  activeCleanup = cleanup;

  const tick = () => {
    ctx.clearRect(0, 0, width, height);

    let alive = 0;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.life += 1;
      if (p.life >= p.maxLife || p.y > height + 60) continue;
      alive += 1;

      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.wobbleAngle += p.wobbleSpeed;
      p.tiltAngle += p.tiltSpeed;
      p.rotation += p.rotationSpeed;

      p.x += p.vx + Math.sin(p.wobbleAngle) * 1.1;
      p.y += p.vy;

      const fadeStart = p.maxLife * 0.68;
      if (p.life > fadeStart) {
        p.alpha = Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart));
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.scale(1, Math.max(0.22, Math.abs(Math.cos(p.tiltAngle))));
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.width * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        const hw = p.width * 0.55;
        const hh = p.height * 0.55;
        ctx.beginPath();
        ctx.moveTo(0, -hh);
        ctx.lineTo(hw, 0);
        ctx.lineTo(0, hh);
        ctx.lineTo(-hw, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-p.width * 0.5, -p.height * 0.5, p.width, p.height);
      }
      ctx.restore();
    }

    if (alive > 0) {
      rafId = requestAnimationFrame(tick);
    } else {
      cleanup();
    }
  };

  rafId = requestAnimationFrame(tick);
}
