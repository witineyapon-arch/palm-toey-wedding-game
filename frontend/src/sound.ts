// Winner / fail sounds. Browsers only allow audio after a tap, so the first tap anywhere unlocks it.
type Name = "win" | "fail";
let ctx: AudioContext | null = null, out: GainNode | null = null, current: AudioBufferSourceNode | null = null;
let on = true;
try { on = localStorage.getItem("pt_sound") !== "off"; } catch {}
const files: Partial<Record<Name, Promise<ArrayBuffer>>> = {}, ready: Partial<Record<Name, AudioBuffer>> = {};

const get = (n: Name) => (files[n] ??= fetch(`/${n}.mp3`).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).catch((e) => { delete files[n]; throw e; }));
export function prime() { get("win").catch(() => {}); get("fail").catch(() => {}); }

function unlock() {
  try {
    if (!ctx) {
      const nav = navigator as any; // iPhone: play even when the ring switch is on silent
      if (nav.audioSession) nav.audioSession.type = "playback";
      ctx = new (window.AudioContext ?? (window as any).webkitAudioContext)();
      out = ctx.createGain(); out.gain.value = on ? 0.8 : 0; out.connect(ctx.destination);
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  } catch {}
}
for (const e of ["pointerup", "touchend", "click", "keydown"]) addEventListener(e, unlock, { passive: true });

/** Resolves when the sound has started (or could not), so the animation can begin with it. */
export async function play(n: Name) {
  if (!on) return;
  const run = async () => {
    unlock(); if (!ctx || !out) return;
    ready[n] ??= await new Promise<AudioBuffer>(async (ok, no) => { try { ctx!.decodeAudioData((await get(n)).slice(0), ok, no); } catch (e) { no(e); } });
    if (ctx.state !== "running") await ctx.resume();
    current = ctx.createBufferSource(); current.buffer = ready[n]!; current.connect(out); current.start();
    document.documentElement.dataset.sound = n;
  };
  await Promise.race([run().catch(() => {}), new Promise((r) => setTimeout(r, 900))]);
}

const ICON = (v: boolean) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor"/>${v ? `<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>` : `<path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`}</svg>`;
export function soundButton() {
  const b = document.createElement("button"); b.className = "sound"; b.type = "button";
  const draw = () => { b.innerHTML = ICON(on); b.setAttribute("aria-label", on ? "ปิดเสียง" : "เปิดเสียง"); b.title = on ? "Sound ON" : "Sound OFF"; };
  b.onclick = () => { on = !on; try { localStorage.setItem("pt_sound", on ? "on" : "off"); } catch {} unlock(); if (out) out.gain.value = on ? 0.8 : 0; draw(); };
  draw(); return b;
}
