export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function confetti() {
  if (calm) return;
  const c = document.createElement("canvas"); c.className = "confetti"; document.body.append(c);
  const d = Math.min(devicePixelRatio, 2), W = (c.width = innerWidth * d), H = (c.height = innerHeight * d), x = c.getContext("2d")!;
  const col = ["#E9CBC9", "#B57A80", "#D9BF8C", "#B8965A", "#FFF3E4", "#8E5560"];
  const ps = Array.from({ length: 170 }, (_, i) => ({ x: Math.random() * W, y: -Math.random() * H * 0.9, s: (5 + Math.random() * 7) * d,
    vy: (1.6 + Math.random() * 2.4) * d, w: Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.14, c: col[i % 6], petal: i % 2 }));
  const t0 = performance.now();
  (function f(t: number) {
    x.clearRect(0, 0, W, H); const age = t - t0; x.globalAlpha = Math.max(0, Math.min(1, (7500 - age) / 1500));
    for (const p of ps) {
      p.y += p.vy; p.w += 0.04; p.r += p.vr; if (p.y > H + 20) p.y = -20;
      x.save(); x.translate(p.x + Math.sin(p.w) * 24 * d, p.y); x.rotate(p.r); x.scale(1, Math.abs(Math.cos(p.w * 1.3)) * 0.8 + 0.2); x.fillStyle = p.c;
      x.beginPath(); if (p.petal) x.ellipse(0, 0, p.s, p.s * 0.62, 0, 0, 7); else x.rect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.fill(); x.restore();
    }
    age < 7500 ? requestAnimationFrame(f) : c.remove();
  })(t0);
}

type ScratchOpts = { canvas: HTMLCanvasElement; threshold: number; onFirst(): void; onProgress(pct: number): void; onDone(): void };
/** Champagne-gold foil that is rubbed off with finger or mouse. */
export function scratch({ canvas, threshold, onFirst, onProgress, onDone }: ScratchOpts) {
  const x = canvas.getContext("2d")!, d = Math.min(devicePixelRatio, 2);
  const W = canvas.clientWidth, H = canvas.clientHeight; canvas.width = W * d; canvas.height = H * d; x.scale(d, d);
  const g = x.createLinearGradient(0, 0, W, H);
  ([[0, "#C9A96B"], [0.22, "#EFDDB4"], [0.42, "#CFAF73"], [0.6, "#F3E5C3"], [0.8, "#C6A566"], [1, "#E3CB97"]] as [number, string][]).forEach(([p, c]) => g.addColorStop(p, c));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (let i = 0; i < W * H * 0.035; i++) { x.fillStyle = `rgba(${Math.random() > 0.5 ? "255,250,235" : "120,90,40"},${Math.random() * 0.16})`; x.fillRect(Math.random() * W, Math.random() * H, 1.3, 1.3); }
  x.strokeStyle = "rgba(255,252,240,.65)"; x.lineWidth = 1; x.strokeRect(14.5, 14.5, W - 29, H - 29);
  x.textAlign = "center"; x.fillStyle = "#6B4F1E";
  x.font = `500 ${W * 0.17}px "Cormorant Garamond",serif`; x.fillText("P & T", W / 2, H * 0.47);
  x.font = `500 ${Math.max(15, W * 0.052)}px "IBM Plex Sans Thai",sans-serif`; x.fillText("ใช้นิ้วขูดตรงนี้", W / 2, H * 0.58);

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
    s.style.cssText = `position:absolute;left:${px}px;top:${py}px;width:${z}px;height:${z}px;border-radius:40%;background:#D9BF8C;pointer-events:none`;
    canvas.parentElement!.append(s);
    s.animate([{ opacity: 1 }, { transform: `translate(${(Math.random() - 0.5) * 60}px,${40 + Math.random() * 60}px) rotate(200deg)`, opacity: 0 }], 700).onfinish = () => s.remove();
  }
  const at = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
  canvas.onpointerdown = (e) => { canvas.setPointerCapture?.(e.pointerId); if (first) { first = false; onFirst(); } last = null; to(...at(e)); };
  canvas.onpointermove = (e) => { if (last) for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) to(...at(ev)); };
  canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
  return { finish() { if (done) return; done = true; if (first) { first = false; onFirst(); } onProgress(100); onDone(); } };
}
