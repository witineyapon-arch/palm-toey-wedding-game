export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Confetti + fireworks for the winner. */
export function celebrate() {
  if (calm) return;
  const c = document.createElement("canvas"); c.className = "confetti"; document.body.append(c);
  const d = Math.min(devicePixelRatio, 2), W = (c.width = innerWidth * d), H = (c.height = innerHeight * d), x = c.getContext("2d")!;
  const col = ["#FEC726", "#BF1108", "#628535", "#085C24", "#FDF6E6", "#F2603C"], LEN = 9000;
  const fall = Array.from({ length: 150 }, (_, i) => ({ x: Math.random() * W, y: -Math.random() * H, s: (5 + Math.random() * 6) * d,
    vy: (1.8 + Math.random() * 2.4) * d, w: Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.14, c: col[i % 6], round: i % 2 }));
  type Spark = { x: number; y: number; vx: number; vy: number; life: number; c: string };
  let sparks: Spark[] = [];
  const bangs = [550, 1150, 1650, 2150, 2700, 3300, 4000]; // the first four match the explosions in win.mp3
  const burst = () => {
    const bx = W * (0.15 + Math.random() * 0.7), by = H * (0.12 + Math.random() * 0.35), k = col[(Math.random() * 6) | 0], n = 44, v = (3.4 + Math.random() * 2) * d;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, q = v * (0.55 + Math.random() * 0.5); sparks.push({ x: bx, y: by, vx: Math.cos(a) * q, vy: Math.sin(a) * q, life: 1, c: i % 4 ? k : "#FEC726" }); }
  };
  const t0 = performance.now();
  (function f(t: number) {
    const age = t - t0; x.clearRect(0, 0, W, H);
    while (bangs.length && age > bangs[0]) { bangs.shift(); burst(); burst(); }
    sparks = sparks.filter((s) => s.life > 0);
    for (const s of sparks) {
      const px = s.x, py = s.y; s.x += s.vx; s.y += s.vy; s.vx *= 0.965; s.vy = s.vy * 0.965 + 0.05 * d; s.life -= 0.016;
      x.globalAlpha = Math.max(0, s.life); x.strokeStyle = s.c; x.lineWidth = 2.6 * d; x.lineCap = "round"; x.beginPath(); x.moveTo(px - s.vx, py - s.vy); x.lineTo(s.x, s.y); x.stroke();
    }
    const fade = Math.max(0, Math.min(1, (LEN - age) / 1500));
    for (const p of fall) {
      p.y += p.vy; p.w += 0.04; p.r += p.vr; if (p.y > H + 20) p.y = -20;
      x.globalAlpha = fade; x.save(); x.translate(p.x + Math.sin(p.w) * 24 * d, p.y); x.rotate(p.r); x.scale(1, Math.abs(Math.cos(p.w * 1.3)) * 0.8 + 0.2); x.fillStyle = p.c;
      x.beginPath(); if (p.round) x.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, 7); else x.rect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.fill(); x.restore();
    }
    age < LEN ? requestAnimationFrame(f) : c.remove();
  })(t0);
}

type ScratchOpts = { canvas: HTMLCanvasElement; threshold: number; onFirst(): void; onProgress(pct: number): void; onDone(): void };
/** Drawn cover that is rubbed off with finger or mouse. */
export function scratch({ canvas, threshold, onFirst, onProgress, onDone }: ScratchOpts) {
  const x = canvas.getContext("2d")!, d = Math.min(devicePixelRatio, 2);
  const W = canvas.clientWidth, H = canvas.clientHeight; canvas.width = W * d; canvas.height = H * d; x.scale(d, d);
  // cover: yellow sunburst, magnifying glass with a heart, question marks
  const cx = W / 2, cy = H * 0.49, F = (px: number) => `700 ${px}px "Fredoka",sans-serif`;
  x.fillStyle = "#FEC726"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#FFD95E";
  for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, H, t, t + Math.PI / 16); x.fill(); }
  x.lineCap = x.lineJoin = "round"; x.textAlign = "center";
  const mark = (t: string, px: number, py: number, size: number, rot: number, fill: string) => {
    x.save(); x.translate(px, py); x.rotate(rot); x.font = F(size); x.lineWidth = size * 0.16; x.strokeStyle = "#FDF6E6"; x.strokeText(t, 0, size * 0.35); x.fillStyle = fill; x.fillText(t, 0, size * 0.35); x.restore();
  };
  mark("WHO WILL", cx, H * 0.1, W * 0.125, -0.05, "#BF1108");
  mark("YOU FIND?", cx, H * 0.2, W * 0.125, -0.05, "#BF1108");
  mark("?", W * 0.13, H * 0.43, W * 0.23, -0.25, "#085C24");
  mark("?", W * 0.88, H * 0.36, W * 0.2, 0.22, "#628535");
  mark("?", W * 0.15, H * 0.74, W * 0.16, 0.18, "#BF1108");
  const r = W * 0.215;
  x.strokeStyle = "#FDF6E6"; x.lineWidth = W * 0.125; x.beginPath(); x.moveTo(cx + r * 0.8, cy + r * 0.8); x.lineTo(cx + r * 1.62, cy + r * 1.62); x.stroke();
  x.fillStyle = "#FDF6E6"; x.beginPath(); x.arc(cx, cy, r + W * 0.06, 0, 7); x.fill();
  x.strokeStyle = "#085C24"; x.lineWidth = W * 0.085; x.beginPath(); x.moveTo(cx + r * 0.85, cy + r * 0.85); x.lineTo(cx + r * 1.6, cy + r * 1.6); x.stroke();
  x.lineWidth = W * 0.048; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke();
  x.save(); x.translate(cx, cy + r * 0.08); x.scale(r / 32, r / 32); x.fillStyle = "#BF1108"; x.beginPath(); x.moveTo(0, 18); x.bezierCurveTo(-26, 0, -20, -20, -9, -17); x.bezierCurveTo(-4, -16, -1, -12, 0, -8); x.bezierCurveTo(1, -12, 4, -16, 9, -17); x.bezierCurveTo(20, -20, 26, 0, 0, 18); x.fill(); x.restore();
  const pw = W * 0.66, ph = Math.max(40, W * 0.135), py = H * 0.885;
  const pill = (dy: number, c: string) => { x.fillStyle = c; x.beginPath(); x.arc(cx - pw / 2 + ph / 2, py + dy, ph / 2, Math.PI / 2, Math.PI * 1.5); x.arc(cx + pw / 2 - ph / 2, py + dy, ph / 2, -Math.PI / 2, Math.PI / 2); x.fill(); };
  pill(5, "#E29A00"); pill(0, "#085C24");
  x.fillStyle = "#FFFDF6"; x.font = `700 ${Math.max(17, W * 0.062)}px "Mali",sans-serif`; x.fillText("ใช้นิ้วขูดตรงนี้", cx, py + W * 0.022);

  const C = 24, R = 30, hit = new Uint8Array(C * R); let n = 0, last: [number, number] | null = null, first = true, done = false;
  const brush = W * 0.085; // radius
  function dab(px: number, py: number) {
    const cw = W / C, ch = H / R;
    for (let r = Math.max(0, ((py - brush) / ch) | 0); r <= Math.min(R - 1, ((py + brush) / ch) | 0); r++)
      for (let c = Math.max(0, ((px - brush) / cw) | 0); c <= Math.min(C - 1, ((px + brush) / cw) | 0); c++)
        if (!hit[r * C + c] && Math.hypot((c + 0.5) * cw - px, (r + 0.5) * ch - py) < brush) { hit[r * C + c] = 1; n++; }
  }
  function to(px: number, py: number) {
    const [a, b] = last ?? [px, py], len = Math.hypot(px - a, py - b), steps = Math.max(1, Math.ceil(len / (brush / 2)));
    x.globalCompositeOperation = "destination-out"; x.strokeStyle = "#000"; x.lineCap = x.lineJoin = "round"; x.lineWidth = brush * 2;
    x.beginPath(); x.moveTo(a, b); x.lineTo(px + 0.01, py); x.stroke();
    for (let i = 1; i <= steps; i++) dab(a + ((px - a) * i) / steps, b + ((py - b) * i) / steps);
    last = [px, py];
    if (!calm && Math.random() < 0.5) dust(px, py);
    const pct = Math.round((n / hit.length) * 100); onProgress(pct);
    if (pct >= threshold && !done) { done = true; navigator.vibrate?.(30); onDone(); }
  }
  function dust(px: number, py: number) {
    const s = document.createElement("i"), z = 3 + Math.random() * 5;
    s.style.cssText = `position:absolute;left:${px}px;top:${py}px;width:${z}px;height:${z}px;border-radius:40%;background:#F2A900;pointer-events:none`;
    canvas.parentElement!.append(s);
    s.animate([{ opacity: 1 }, { transform: `translate(${(Math.random() - 0.5) * 60}px,${40 + Math.random() * 60}px) rotate(200deg)`, opacity: 0 }], 700).onfinish = () => s.remove();
  }
  const at = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
  canvas.onpointerdown = (e) => { canvas.setPointerCapture?.(e.pointerId); if (first) { first = false; onFirst(); } last = null; to(...at(e)); };
  canvas.onpointermove = (e) => { if (last) for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) to(...at(ev)); };
  canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
}
