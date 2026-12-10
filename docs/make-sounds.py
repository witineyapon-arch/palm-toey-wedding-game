"""Synthesises the two sound effects from scratch (no third-party audio). Needs numpy, scipy, ffmpeg."""
import numpy as np, subprocess, sys
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
SR = 44100; rng = np.random.default_rng(12)
out = sys.argv[1] if len(sys.argv) > 1 else "../frontend/public"
T = lambda s: np.arange(int(SR * s)) / SR
def filt(x, f, kind): return sosfilt(butter(2, f, kind, fs=SR, output="sos"), x)
def put(buf, x, at, g=1.0):
    a = int(at * SR); n = min(len(x), len(buf) - a); buf[a:a + n] += x[:n] * g
def whistle(d):
    t = T(d); f = 700 + 1900 * (t / d) ** 1.4 + 25 * np.sin(2 * np.pi * 19 * t)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.minimum(1, t / .05) * np.minimum(1, (d - t) / .06) * (.4 + .6 * t / d)
def boom():
    t = T(1.1)
    low = np.sin(2 * np.pi * np.cumsum(50 + 95 * np.exp(-t * 14)) / SR) * np.exp(-t * 5.5)
    air = filt(rng.standard_normal(len(t)), 1600, "low") * np.exp(-t * 7)
    crack = filt(rng.standard_normal(len(t)), 900, "high") * np.exp(-t * 45)
    sp = np.zeros(len(t))
    for _ in range(80):
        a = rng.uniform(.12, .95); n = int(SR * .012)
        put(sp, filt(rng.standard_normal(n), 2500, "high") * np.exp(-np.arange(n) / SR * 350), a, rng.uniform(.1, .5) * (1 - a * .7))
    return low * 1.0 + air * .9 + crack * .7 + sp
def bell(f, d):
    t = T(d); return (np.sin(2*np.pi*f*t) + .45*np.sin(4*np.pi*f*t) + .2*np.sin(6*np.pi*f*t)) * np.exp(-t * 4.2) * np.minimum(1, t / .004)
def finish(x, name, peak):
    x = np.tanh(x / np.max(np.abs(x)) * 1.5); x = x / np.max(np.abs(x)) * peak
    x[-int(.15*SR):] *= np.linspace(1, 0, int(.15*SR))
    wavfile.write("/tmp/s.wav", SR, (x * 32767).astype(np.int16))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/s.wav", "-ac", "1", "-b:a", "80k", f"{out}/{name}.mp3"], check=True)

# ── winner: rockets, bursts, fanfare, crowd (3.8 s). Bursts at 0.55, 1.15, 1.65, 2.15 s – same as the animation.
w = np.zeros(int(SR * 3.8))
put(w, whistle(.55), 0, .30)
for a, d in ((.80, .35), (1.35, .30), (1.85, .30)): put(w, whistle(d), a, .14)
for a, g in ((.55, 1.0), (1.15, .75), (1.65, .8), (2.15, .95)): put(w, boom(), a, g)
for k, f in enumerate((523.25, 659.25, 783.99, 1046.5)): put(w, bell(f, 1.4), .62 + k * .13, .34)
for f in (523.25, 659.25, 783.99, 1046.5, 1318.5): put(w, bell(f, 1.9), 1.3, .24)
t = T(3.2); crowd = np.zeros(len(t))
for _ in range(16):
    f0 = rng.uniform(260, 620); v = f0 * (1 + .06 * np.sin(2*np.pi*rng.uniform(3, 6)*t + rng.uniform(0, 6)))
    ph = 2*np.pi*np.cumsum(v)/SR; crowd += (np.sin(ph) + .5*np.sin(2*ph) + .3*np.sin(3*ph)) * rng.uniform(.4, 1)
crowd = crowd / 16 * .6 + filt(rng.standard_normal(len(t)), [700, 3000], "band") * .6
put(w, crowd * np.minimum(1, t / .35) * np.clip((3.2 - t) / 1.3, 0, 1), .6, .26)
finish(w, "win", .85)

# ── fail: game-show "wah wah wah waaah" + soft boing (1.9 s)
l = np.zeros(int(SR * 1.95))
def wah(f, d, drop=0.0):
    t = T(d); fr = f * 2 ** (-drop * (t / d) ** 2 / 12) * (1 + .018 * np.sin(2*np.pi*6.5*t) * np.clip(t / .15, 0, 1))
    ph = np.cumsum(fr) / SR; saw = sum(np.sin(2*np.pi*k*ph) / k for k in range(1, 12))
    op = .35 + .65 * np.clip(np.sin(np.pi * np.clip(t / min(d, .32), 0, 1)), 0, 1)
    return (filt(saw, 650, "low") * (1 - op) + filt(saw, 1900, "low") * op) * np.minimum(1, t / .02) * np.minimum(1, (d - t) / .07)
for f, a, d, dr in ((293.7, 0, .27, 0), (277.2, .30, .27, 0), (261.6, .60, .27, 0), (246.9, .90, .95, 3.5)): put(l, wah(f, d, dr), a, .8)
t = T(.35); put(l, np.sin(2*np.pi*np.cumsum(180 + 160*np.sin(2*np.pi*11*t)*np.exp(-t*5))/SR) * np.exp(-t*8), 1.5, .35)
finish(l, "fail", .55)
