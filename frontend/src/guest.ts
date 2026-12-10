import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/noto-serif-thai/thai-500.css";
import "@fontsource/ibm-plex-sans-thai/thai-400.css";
import "@fontsource/ibm-plex-sans-thai/latin-400.css";
import "@fontsource/ibm-plex-sans-thai/thai-500.css";
import "@fontsource/ibm-plex-sans-thai/latin-500.css";
import "./base.css";
import "./guest.css";
import { ApiError, post } from "./api";
import { confetti, scratch } from "./fx";

type Player = { code: string; first: string; last: string; phase: "registered" | "started" | "completed"; threshold: number;
  wedding_url: string; result: "bride" | "groom" | "normal" | null; image?: string };

const app = document.getElementById("app")!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ERR: Record<string, string> = {
  OFFLINE: "เชื่อมต่ออินเทอร์เน็ตไม่ได้ กรุณาลองอีกครั้ง", SERVER_ERROR: "ระบบขัดข้องชั่วคราว กรุณาลองอีกครั้ง",
  NOT_OPEN: "เกมยังไม่เปิด รอสักครู่นะคะ", CLOSED: "เกมปิดแล้ว ขอบคุณที่ร่วมสนุกค่ะ", FULL: "มีผู้เล่นครบแล้ว ขอบคุณที่ร่วมสนุกค่ะ",
  NAME_REQUIRED: "กรุณากรอกชื่อ", NAME_TOO_LONG: "ชื่อยาวเกินไป", SLOW_DOWN: "มีผู้ใช้งานจำนวนมาก กรุณารอสักครู่แล้วลองใหม่",
  NAME_TAKEN: "ชื่อนี้ลงทะเบียนแล้ว ถ้าชื่อซ้ำกับท่านอื่น กรุณาเติมนามสกุลหรือชื่อเล่น หากเป็นคุณเองที่เคยเล่นแล้ว กรุณาติดต่อเจ้าหน้าที่",
  NO_SESSION: "ไม่พบข้อมูลการเล่น กรุณาเริ่มใหม่",
};
const say = (e: unknown) => ERR[e instanceof ApiError ? e.code : ""] ?? ERR.SERVER_ERROR;

// ── session: a 256-bit key made on this phone; the server stores only its hash ──
const KEY = "pt_key", okKey = (k?: string | null) => (k && /^[0-9a-f]{64}$/.test(k) ? k : null);
const readKey = () => {
  let k: string | null = null;
  try { k = localStorage.getItem(KEY); } catch {}
  return okKey(k) ?? okKey(document.cookie.match(/(?:^|; )pt_key=([0-9a-f]{64})/)?.[1]);
};
const saveKey = (k: string) => {
  try { localStorage.setItem(KEY, k); } catch {}
  document.cookie = `${KEY}=${k}; Max-Age=2592000; Path=/; SameSite=Strict${location.protocol === "https:" ? "; Secure" : ""}`;
  key = k;
};
const dropKey = () => { try { localStorage.removeItem(KEY); } catch {} document.cookie = `${KEY}=; Max-Age=0; Path=/`; key = null; };
const newKey = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
let key = readKey();
const rec = okKey(location.hash.match(/^#r=([0-9a-f]{64})$/)?.[1]);
if (rec) { saveKey(rec); history.replaceState(null, "", location.pathname); }
const guest = (route: string, body?: unknown) => post(route, { body, headers: { "x-player-token": key! }, tries: 4 }) as Promise<any>;

let player: Player | null = null, poll = 0;
function show(html: string, quiet = false) {
  clearTimeout(poll);
  app.classList.toggle("quiet", quiet);
  app.querySelector(".screen")?.remove();
  app.insertAdjacentHTML("beforeend", html);
  scrollTo(0, 0);
}
const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!;
app.innerHTML = `<img class="flora t" src="/flora-top.webp" alt=""><img class="flora b" src="/flora-bottom.webp" alt="">`;

// ── 1. welcome ──
function welcome() {
  show(`<main class="screen welcome"><div class="in">
    <p class="date">12 DECEMBER 2026</p>
    <h1 class="names">PALM<br><i>&amp;</i>TOEY</h1>
    <h2>Find the Real Bride &amp; Groom</h2>
    <p class="q">คุณจะเป็นคนที่ตามหาเจ้าบ่าวเจ้าสาวตัวจริงเจอหรือไม่?</p>
    <div class="cta"><button class="btn en" id="go" disabled>START GAME</button><p class="note" id="note" role="status"></p></div>
  </div></main>`);
  const go = $<HTMLButtonElement>("#go"), note = $("#note");
  if (player) { go.disabled = false; go.textContent = player.phase === "completed" ? "MY RESULT" : "START GAME"; go.onclick = () => (player!.phase === "completed" ? result() : play()); return; }
  go.onclick = register;
  const check = async (): Promise<void> => {
    if (document.hidden) { poll = window.setTimeout(check, 4000); return; }
    let state = "";
    try { state = (await post("status", { tries: 2 })).state; } catch { state = "offline"; }
    if (!go.isConnected) return;
    go.disabled = state !== "open";
    note.textContent = ({ waiting: "เกมยังไม่เปิด รอสักครู่นะคะ หน้านี้จะเปิดให้เล่นเอง", closed: ERR.CLOSED, full: ERR.FULL, offline: "กำลังเชื่อมต่อ…" } as Record<string, string>)[state] ?? "";
    if (state !== "open") poll = window.setTimeout(check, 12000 + Math.random() * 8000);
  };
  check();
}

// ── 2. register ──
function register() {
  show(`<main class="screen mid"><form novalidate>
    <h2>ลงทะเบียนร่วมสนุก</h2><p class="lead">เล่นได้คนละ 1 ครั้ง</p>
    <label class="field"><span>ชื่อ</span><input name="first" maxlength="40" autocomplete="given-name" required></label>
    <label class="field"><span>นามสกุล <small>(ไม่บังคับ)</small></span><input name="last" maxlength="40" autocomplete="family-name"></label>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <p class="err" role="alert" hidden></p>
    <div class="cta"><button class="btn wide">CONFIRM &amp; PLAY</button><button type="button" class="link" id="back">กลับ</button></div>
  </form></main>`, true);
  const form = $<HTMLFormElement>("form"), err = $(".err"), btn = $<HTMLButtonElement>(".btn");
  $("#back").onclick = welcome;
  form.oninput = () => { err.hidden = true; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form), first = String(f.get("first")).trim();
    err.hidden = true;
    const fail = (t: string) => { err.textContent = t; err.hidden = false; };
    if (!first) { fail(ERR.NAME_REQUIRED); form.querySelector("input")!.focus(); return; }
    btn.disabled = true; btn.textContent = "กำลังลงทะเบียน…";
    if (!key) saveKey(newKey()); // saved first, so a dropped connection never costs the guest their slot
    try { player = await guest("register", { first, last: f.get("last"), website: f.get("website") }); play(); }
    catch (x) { fail(say(x)); btn.disabled = false; btn.textContent = "CONFIRM & PLAY"; }
  };
}

// ── 3. scratch ──
async function play() {
  const p = player!;
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
  show(`<main class="screen play">
    <div><h2>ขูดเพื่อตามหาตัวจริง</h2><p class="note">คุณ${esc(p.first)} มีสิทธิ์ 1 ครั้ง</p></div>
    <div class="card"><div class="wait"><span>กำลังเตรียมภาพ…</span></div><img alt="ภาพที่คุณได้รับ" draggable="false"><canvas aria-label="แผ่นทองสำหรับขูด"></canvas></div>
    <div class="bar"><div><i></i></div><b>0%</b></div>
    <p class="err" role="alert" hidden></p>
    <button class="link" id="skip">ขูดไม่ได้? แตะเพื่อเปิดภาพ</button>
  </main>`, true);
  const img = $<HTMLImageElement>(".card img"), card = $(".card"), err = $(".err"), bar = $(".bar i"), pct = $(".bar b");
  let photo: Promise<void> | null = null;
  // The photo is requested only once the guest starts to scratch.
  const load = () => (photo ??= (async () => {
    for (let wait = 800; ; wait = Math.min(wait * 1.6, 6000)) {
      try {
        const { image } = await guest("begin");
        img.src = image; await img.decode(); img.classList.add("on"); $(".wait")?.remove(); err.hidden = true; return;
      } catch (e) {
        if (!card.isConnected) return;
        err.textContent = say(e); err.hidden = false;
        if (e instanceof ApiError && ["CLOSED", "NO_SESSION"].includes(e.code)) { if (e.code === "NO_SESSION") { dropKey(); player = null; welcome(); } await new Promise(() => {}); }
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  })());
  const s = scratch({
    canvas: $<HTMLCanvasElement>("canvas"), threshold: p.threshold, onFirst: load,
    onProgress(v) { if (!card.classList.contains("open")) { bar.style.width = pct.textContent = `${v}%`; } },
    async onDone() {
      await load();
      card.classList.add("open"); bar.style.width = pct.textContent = "100%"; $("#skip").hidden = true;
      const shown = new Promise((r) => setTimeout(r, 1900));
      for (;;) {
        try { player = await guest("complete"); break; }
        catch (e) { err.textContent = say(e); err.hidden = false; await new Promise((r) => setTimeout(r, 2500)); }
      }
      await shown; result(img.src);
    },
  });
  $("#skip").onclick = () => s.finish();
  if (p.phase === "started") load();
}

// ── 4. result ──
const COPY = {
  bride: ["YOU FOUND THE REAL BRIDE!", "ยินดีด้วย คุณพบเจ้าสาวตัวจริงแล้ว"],
  groom: ["YOU FOUND THE REAL GROOM!", "ยินดีด้วย คุณพบเจ้าบ่าวตัวจริงแล้ว"],
  normal: ["SO CLOSE!", "ขอบคุณที่ร่วมสนุกในวันสำคัญของเรา"],
};
function result(src = player!.image!) {
  const p = player!, win = p.result !== "normal", [en, th] = COPY[p.result!], name = `${p.first} ${p.last}`.trim();
  show(`<main class="screen result ${win ? "win" : ""}">
    <h2>${en}</h2>
    <div class="card"><img class="on" crossorigin="anonymous" alt="${win ? th : "ภาพที่คุณได้รับ"}"></div>
    <div><p>${th}</p><p class="who">คุณ${esc(name)}</p><p class="note">${p.code}</p></div>
    ${win ? `<p class="prize">แสดงหน้านี้ให้เจ้าหน้าที่เพื่อรับรางวัล</p>` : ""}
    <div class="acts">${win ? `<button class="btn wide" id="share">Share Result</button>` : ""}
      ${p.wedding_url ? `<a class="btn wide ${win ? "line" : ""}" rel="noopener" href="${esc(p.wedding_url)}">เว็บไซต์งานแต่งงาน</a>` : `<button class="btn wide line" id="home">กลับหน้าแรก</button>`}</div>
  </main>`, true);
  const img = $<HTMLImageElement>(".card img");
  let again = true;
  img.onerror = async () => { if (!again) return; again = false; try { player = await guest("me"); img.src = player!.image!; } catch {} };
  img.src = src;
  $("#home")?.addEventListener("click", welcome);
  if (win) { confetti(); $("#share").onclick = () => share(img, en, name); }
}

async function share(photo: HTMLImageElement, title: string, name: string) {
  await Promise.all(['500 36px "Cormorant Garamond"', '600 76px "Cormorant Garamond"'].map((f) => document.fonts.load(f)).concat(document.fonts.load('500 40px "IBM Plex Sans Thai"', "กขAB"))).catch(() => {});
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350; const x = c.getContext("2d")!;
  x.fillStyle = "#FBF6EF"; x.fillRect(0, 0, 1080, 1350);
  const flora = app.querySelectorAll<HTMLImageElement>(".flora");
  const [w, h] = [720, 800], k = Math.max(w / photo.naturalWidth, h / photo.naturalHeight), sw = w / k, sh = h / k;
  x.fillStyle = "#E5D2A8"; x.fillRect(168, 318, w + 24, h + 24);
  x.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) / 2, sw, sh, 180, 330, w, h);
  x.drawImage(flora[0], 640, 0, 440, 361); x.drawImage(flora[1], 0, 990, 400, 360);
  x.fillStyle = "#8E5560"; x.font = '600 76px "Cormorant Garamond"'; x.fillText("PALM & TOEY", 70, 130);
  x.fillStyle = "#8A6A32"; x.font = '500 36px "Cormorant Garamond"'; x.fillText("12 December 2026", 72, 185);
  x.textAlign = "right"; x.fillStyle = "#8A6A32"; x.font = '600 46px "Cormorant Garamond"'; x.fillText(title, 1030, 1225);
  x.fillStyle = "#463036"; x.font = '500 40px "IBM Plex Sans Thai"'; x.fillText(`คุณ${name}`, 1030, 1290, 560);
  const blob = await new Promise<Blob | null>((r) => { try { c.toBlob(r, "image/jpeg", 0.9); } catch { r(null); } });
  if (!blob) return;
  const file = new File([blob], "palm-toey.jpg", { type: "image/jpeg" });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
  const u = URL.createObjectURL(blob), dlg = document.createElement("dialog");
  dlg.innerHTML = `<p>กดค้างที่ภาพเพื่อบันทึก</p><img src="${u}" alt="${title}"><div class="acts"><a class="btn wide" download="palm-toey.jpg" href="${u}">บันทึกภาพ</a><button class="link">ปิด</button></div>`;
  dlg.querySelector("button")!.onclick = () => dlg.close();
  dlg.onclose = () => { dlg.remove(); URL.revokeObjectURL(u); };
  document.body.append(dlg); dlg.showModal();
}

// ── start / resume ──
async function start() {
  if (!key) return welcome();
  try {
    player = await guest("me");
    player!.phase === "completed" ? result() : play();
  } catch (e) {
    if (e instanceof ApiError && e.code === "NO_SESSION") { dropKey(); return welcome(); }
    show(`<main class="screen mid"><h2>กำลังเชื่อมต่อใหม่</h2><p class="lead">${say(e)}<br>สิทธิ์ของคุณยังอยู่ครบ</p><div class="cta"><button class="btn" id="re">ลองใหม่</button></div></main>`);
    $("#re").onclick = start; poll = window.setTimeout(start, 6000);
    addEventListener("online", start, { once: true });
  }
}
start();
