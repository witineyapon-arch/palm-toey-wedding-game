import "@fontsource/fredoka/latin-600.css";
import "@fontsource/fredoka/latin-700.css";
import "@fontsource/mali/thai-600.css";
import "@fontsource/mali/thai-700.css";
import "@fontsource/mali/latin-600.css";
import "@fontsource/ibm-plex-sans-thai/thai-500.css";
import "@fontsource/ibm-plex-sans-thai/latin-500.css";
import "@fontsource/ibm-plex-sans-thai/thai-600.css";
import "@fontsource/ibm-plex-sans-thai/latin-600.css";
import "./base.css";
import "./guest.css";
import { ApiError, post } from "./api";
import { calm, celebrate, scratch } from "./fx";
import { play as sound, prime, soundButton } from "./sound";

type Player = { code: string; first: string; last: string; phase: "registered" | "started" | "completed"; threshold: number;
  wedding_url: string; result: "bride" | "groom" | "normal" | null; image?: string };

const app = document.getElementById("app")!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ERR: Record<string, string> = {
  OFFLINE: "เชื่อมต่ออินเทอร์เน็ตไม่ได้ กรุณาลองอีกครั้ง", SERVER_ERROR: "ระบบขัดข้องชั่วคราว กรุณาลองอีกครั้ง",
  NOT_OPEN: "เกมยังไม่เปิด รอสักครู่นะคะ", CLOSED: "เกมปิดแล้ว ขอบคุณที่ร่วมสนุกค่ะ", FULL: "มีผู้เล่นครบแล้ว ขอบคุณที่ร่วมสนุกค่ะ",
  NAME_REQUIRED: "กรุณากรอกชื่อเล่น", TEAM_REQUIRED: "กรุณาเลือกฝ่าย", NAME_TOO_LONG: "ชื่อยาวเกินไป", SLOW_DOWN: "มีผู้ใช้งานจำนวนมาก กรุณารอสักครู่แล้วลองใหม่",
  NAME_TAKEN: "มีคนใช้ชื่อเล่นนี้แล้ว ลองเติมตัวเลขหรือชื่อย่อ เช่น มุก 2",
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
function show(html: string) {
  clearTimeout(poll);
  app.querySelector(".screen")?.remove();
  app.insertAdjacentHTML("beforeend", html);
  scrollTo(0, 0);
}
const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!;
app.innerHTML = "";
document.body.append(soundButton());

// ── poster doodles ──
const STAR = `<path d="M0-30C4-8 8-4 30 0 8 4 4 8 0 30-4 8-8 4-30 0-8-4-4-8 0-30z"/>`;
const HEART = `<path d="M0 24C-30 4-30-22-13-24-5-25 0-18 0-14c0-4 5-11 13-10C30-22 30 4 0 24z" fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round"/>`;
const RAYS = `<g stroke="currentColor" stroke-width="8" stroke-linecap="round"><path d="M-26-18L-8-6M-4-30L2-10M-30 10l20 0"/></g>`;
const dood = (shape: string, cls: string) => `<svg class="dood ${cls}" viewBox="-36 -36 72 72" fill="currentColor" aria-hidden="true">${shape}</svg>`;

/** After an Admin reset the old slot is gone: send the guest back to the start so they can play again. */
async function stillValid() {
  if (!key || !player) return true;
  try { await guest("me"); return true; }
  catch (e) { if (e instanceof ApiError && e.code === "NO_SESSION") { dropKey(); player = null; welcome(); return false; } return true; }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) stillValid(); });

// ── 1. cover: the couple's poster, whole and unaltered; its painted button is the real button ──
function welcome() {
  show(`<main class="screen cover"><div class="poster">
      <img src="/poster.webp" width="1024" height="1536" fetchpriority="high" alt="PALM &amp; TOEY – Find the real bride &amp; groom มาเริ่มร่วมสนุกในวันพิเศษของเรา ขอให้คุณเป็นผู้ที่โชคดีที่สุดในงาน">
      <button id="go" aria-label="START GAME" disabled><img src="/start.webp" alt=""></button>
    </div><p class="pill" id="note" role="status"></p></main>`);
  prime();
  const go = $<HTMLButtonElement>("#go"), note = $("#note");
  if (player) {
    go.disabled = false; note.textContent = player.phase === "completed" ? "กด START GAME เพื่อดูผลของคุณ" : "";
    go.onclick = async () => { if (await stillValid()) player!.phase === "completed" ? result() : play(); };
    stillValid(); return;
  }
  go.onclick = register;
  const check = async (): Promise<void> => {
    if (document.hidden) { poll = window.setTimeout(check, 4000); return; }
    let state = "";
    try { state = (await post("status", { tries: 2 })).state; } catch { state = "offline"; }
    if (!go.isConnected) return;
    go.disabled = state !== "open";
    note.textContent = ({ waiting: "เกมยังไม่เปิด รอสักครู่นะคะ", closed: ERR.CLOSED, full: ERR.FULL, offline: "กำลังเชื่อมต่อ…" } as Record<string, string>)[state] ?? "";
    if (state !== "open") poll = window.setTimeout(check, 12000 + Math.random() * 8000);
  };
  check();
}

// ── 2. nickname + team ──
function register() {
  show(`<main class="screen stripes reg"><div class="scallop"><form class="panel" novalidate>
    ${dood(RAYS, "d1")}${dood(HEART, "d2")}
    <button type="button" class="back" aria-label="กลับ">←</button>
    <div class="title"><h2 class="en">LET'S PLAY!</h2><p>มาเริ่มร่วมสนุกในวันพิเศษของเรา</p></div>
    <label class="lab" for="nick">ชื่อเล่น</label>
    <input id="nick" name="first" maxlength="40" autocomplete="nickname" placeholder="กรอกชื่อเล่นของคุณ" enterkeyhint="done">
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <fieldset><legend class="lab">เลือกทีม</legend><div class="teams">
      <label class="team groom"><input type="radio" name="team" value="groom"><span class="ico" aria-hidden="true">🤵</span><b class="en">TEAM GROOM</b><span>ทีมเจ้าบ่าว</span><em aria-hidden="true">✓</em></label>
      <label class="team bride"><input type="radio" name="team" value="bride"><span class="ico" aria-hidden="true">👰</span><b class="en">TEAM BRIDE</b><span>ทีมเจ้าสาว</span><em aria-hidden="true">✓</em></label>
    </div></fieldset>
    <p class="err" role="alert" hidden></p>
    <button class="btn en wide" disabled>LET'S GO!</button>
  </form></div></main>`);
  const form = $<HTMLFormElement>("form"), err = $(".err"), btn = $<HTMLButtonElement>(".btn");
  const val = () => { const f = new FormData(form); return { first: String(f.get("first")).trim(), team: f.get("team") as string | null, website: String(f.get("website")) }; };
  $(".back").onclick = welcome;
  form.oninput = () => { err.hidden = true; const v = val(); btn.disabled = !v.first || !v.team;
    form.querySelector(".teams")!.classList.toggle("picked", !!v.team);
    form.querySelectorAll(".team").forEach((t) => t.classList.toggle("on", t.classList.contains(v.team ?? "-"))); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = val(); if (!v.first || !v.team || btn.disabled) return;
    err.hidden = true; btn.disabled = true; btn.textContent = "…";
    if (!key) saveKey(newKey()); // saved first, so a dropped connection never costs the guest their slot
    try { player = await guest("register", { ...v, last: "" }); play(); }
    catch (x) { err.textContent = say(x); err.hidden = false; btn.disabled = false; btn.textContent = "LET'S GO!"; }
  };
}

// ── 3. scratch ──
async function play() {
  const p = player!;
  const fonts = Promise.all([document.fonts.load('700 20px "Fredoka"'), document.fonts.load('700 20px "Mali"', "กข")]).catch(() => {});
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]);
  prime();
  show(`<main class="screen stripes play">
    <div class="banner">${dood(STAR, "d1")}<h2 class="en">FIND THE REAL<br>BRIDE &amp; GROOM!</h2><p>มาลุ้นกันว่าคุณจะเจอใคร?</p></div>
    <div class="scallop tight"><div class="card"><div class="wait"><span>กำลังเตรียมภาพ…</span></div><img class="bg" alt="" draggable="false"><img class="main" alt="ภาพที่คุณได้รับ" draggable="false"><canvas aria-label="แผ่นสำหรับขูด"></canvas></div></div>
    <div class="sheet"><p>ขูดภาพเพื่อค้นหาเจ้าบ่าวและเจ้าสาวตัวจริง</p><div class="bar"><div><i></i></div><b class="en">0%</b></div><p class="err" role="alert" hidden></p></div>
  </main>`);
  const img = $<HTMLImageElement>(".card .main"), card = $(".card"), err = $(".err"), bar = $(".bar i"), pct = $(".bar b");
  let photo: Promise<void> | null = null;
  // The photo is requested only once the guest starts to scratch.
  const load = () => (photo ??= (async () => {
    for (let wait = 800; ; wait = Math.min(wait * 1.6, 6000)) {
      try {
        const { image } = await guest("begin");
        img.src = image; await img.decode(); fit(img); $<HTMLImageElement>(".card .bg").src = image; card.classList.add("loaded"); $(".wait")?.remove(); err.hidden = true; return;
      } catch (e) {
        if (!card.isConnected) return;
        err.textContent = say(e); err.hidden = false;
        if (e instanceof ApiError && ["CLOSED", "NO_SESSION"].includes(e.code)) { if (e.code === "NO_SESSION") { dropKey(); player = null; welcome(); } await new Promise(() => {}); }
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  })());
  scratch({
    canvas: $<HTMLCanvasElement>("canvas"), threshold: p.threshold, onFirst: load,
    onProgress(v) { if (!card.classList.contains("open")) { bar.style.width = pct.textContent = `${v}%`; } },
    async onDone() {
      await load();
      card.classList.add("open"); bar.style.width = pct.textContent = "100%";
      const shown = new Promise((r) => setTimeout(r, 1700)); // time to look at the whole photo
      for (;;) { // the verdict comes from the server only
        try { player = await guest("complete"); break; }
        catch (e) { err.textContent = say(e); err.hidden = false; await new Promise((r) => setTimeout(r, 2500)); }
      }
      err.hidden = true; await shown;
      await verdict(player!.result !== "normal", img.src);
      result(img.src);
    },
  });
  if (p.phase === "started") load();
}

// ── 4. verdict + result ──
const MARK = (win: boolean) => `<svg class="mark ${win ? "yes" : "no"}" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56"/>${win ? `<path pathLength="1" d="M34 62l18 18 35-40"/>` : `<path pathLength="1" d="M42 42l36 36M78 42l-36 36"/>`}</svg>`;
/** Landscape photos are shown whole (blurred edges fill the rest) so no face is cut off. */
const fit = (i: HTMLImageElement) => i.classList.toggle("whole", i.naturalWidth > i.naturalHeight * 0.9);
async function verdict(win: boolean, src: string) {
  await sound(win ? "win" : "fail"); // server has answered; sound and animation start together
  const o = document.createElement("div"); o.className = `verdict ${win ? "win" : "lose"}`;
  o.innerHTML = `${win ? `<div class="rays"></div>${["s1", "s2", "s3", "s4", "s5"].map((c) => dood(STAR, c)).join("")}` : ""}<div class="stage">
      <p class="en">${win ? "YOU WIN!" : "OOPS!"}</p>
      <div class="scallop tight"><div class="card natural loaded"><img class="main" alt="ภาพที่คุณพบ"></div><div class="stamp">${MARK(win)}</div></div>
      <p class="th">${win ? "ถูกต้อง!" : "ยังไม่ถูกนะ!"}</p></div>`;
  o.querySelectorAll("img").forEach((i) => (i.src = src));
  const m = o.querySelector<HTMLImageElement>(".main")!; await m.decode().catch(() => {});
  if (m.naturalWidth) o.querySelector<HTMLElement>(".card")!.style.setProperty("--ar", String(m.naturalWidth / m.naturalHeight));
  document.body.append(o);
  if (win) { celebrate(); navigator.vibrate?.([60, 500, 80, 300, 80, 300, 200]); } else navigator.vibrate?.([90, 60, 90]);
  await new Promise((r) => setTimeout(r, calm ? 1800 : win ? 3900 : 3100));
  o.classList.add("out"); setTimeout(() => o.remove(), 450);
}
function result(src = player!.image!) {
  const p = player!, win = p.result !== "normal", name = `${p.first} ${p.last}`.trim(), who = p.result === "bride" ? "เจ้าสาวตัวจริง" : "เจ้าบ่าวตัวจริง";
  show(`<main class="screen stripes result ${win ? "win" : "lose"}">
    <div class="banner">${MARK(win)}<div><h2 class="en">${win ? "🎉 YOU WIN! 🎉" : "OOPS!<br>NOT THIS TIME!"}</h2><p>${win ? `<span class="nb">ถูกต้อง!</span> <span class="nb">คุณเจอเจ้าบ่าวเจ้าสาว</span><span class="nb">ตัวจริงแล้ว!</span>` : "ยังไม่ถูกนะ!"}</p></div></div>
    <div class="scallop tight"><div class="card natural loaded"><img class="main" crossorigin="anonymous" alt="ภาพที่คุณพบ"></div></div>
    <div class="sheet"><p class="who">${esc(name)} <small>${p.code}</small></p>
      ${win ? `<p class="prize">คุณพบ${who}<br>แสดงหน้านี้ให้เจ้าหน้าที่เพื่อรับรางวัล</p>` : `<p>ขอบคุณที่มาร่วมสนุกในวันพิเศษของเรา<br>แค่คุณมา เราก็ดีใจที่สุดแล้ว</p>`}
      <div class="acts">${win ? `<button class="btn wide" id="share">แชร์ผล</button>` : ""}${p.wedding_url ? `<a class="btn wide line" rel="noopener" href="${esc(p.wedding_url)}">เว็บไซต์งานแต่งงาน</a>` : `<button class="btn wide line" id="home">กลับหน้าแรก</button>`}</div></div>
  </main>`);
  const img = $<HTMLImageElement>(".card .main");
  img.onload = () => { $(".card").style.setProperty("--ar", String(img.naturalWidth / img.naturalHeight)); };
  let again = true;
  img.onerror = async () => { if (!again) return; again = false; try { player = await guest("me"); img.src = player!.image!; } catch {} };
  img.src = src;
  $("#home")?.addEventListener("click", welcome);
  if (win) $("#share").onclick = () => share(img, "YOU WIN!", name);
}

async function share(photo: HTMLImageElement, title: string, name: string) {
  await Promise.all([document.fonts.load('700 84px "Fredoka"'), document.fonts.load('700 46px "Mali"', "กขAB")]).catch(() => {});
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1350; const x = c.getContext("2d")!;
  x.fillStyle = "#FDF6E6"; x.fillRect(0, 0, 1080, 1350); x.fillStyle = "#628535"; for (let i = 0; i < 1080; i += 108) x.fillRect(i, 0, 54, 1350);
  x.fillStyle = "#BF1108"; x.fillRect(90, 90, 900, 1170);
  for (let i = 0; i < 10; i++) for (const y of [90, 1260]) { x.beginPath(); x.arc(135 + i * 90, y, 46, 0, 7); x.fill(); }
  for (let i = 0; i < 13; i++) for (const px of [90, 990]) { x.beginPath(); x.arc(px, 135 + i * 90, 46, 0, 7); x.fill(); }
  x.fillStyle = "#FDF6E6"; x.fillRect(130, 130, 820, 1090);
  const [w, h] = [700, 720], k = Math.max(w / photo.naturalWidth, h / photo.naturalHeight), sw = w / k, sh = h / k;
  x.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) / 2, sw, sh, 190, 270, w, h);
  x.textAlign = "center"; x.fillStyle = "#085C24"; x.font = '700 88px "Fredoka"'; x.fillText("PALM & TOEY", 540, 232);
  x.fillStyle = "#BF1108"; x.font = '700 96px "Fredoka"'; x.fillText(title, 540, 1092);
  x.fillStyle = "#085C24"; x.font = '700 48px "Mali"'; x.fillText(name, 540, 1172, 760);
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
    show(`<main class="screen stripes reg"><div class="scallop"><div class="panel"><h2>กำลังเชื่อมต่อใหม่</h2><p>${say(e)}<br>สิทธิ์ของคุณยังอยู่ครบ</p><div class="cta"><button class="btn" id="re">ลองใหม่</button></div></div></div></main>`);
    $("#re").onclick = start; poll = window.setTimeout(start, 6000);
    addEventListener("online", start, { once: true });
  }
}
start();
