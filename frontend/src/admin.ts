import "@fontsource/cherry-bomb-one/latin-400.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/ibm-plex-sans-thai/thai-400.css";
import "@fontsource/ibm-plex-sans-thai/latin-400.css";
import "@fontsource/ibm-plex-sans-thai/thai-500.css";
import "@fontsource/ibm-plex-sans-thai/latin-500.css";
import "@fontsource/ibm-plex-sans-thai/thai-600.css";
import "@fontsource/ibm-plex-sans-thai/latin-600.css";
import "./base.css";
import "./admin.css";
import { ApiError, post } from "./api";

const app = document.getElementById("app")!;
const $ = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const when = (s?: string | null) => (s ? new Date(s).toLocaleString("th-TH-u-ca-gregory", { timeZone: "Asia/Bangkok", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");
const ERR: Record<string, string> = {
  LOGIN_FAILED: "อีเมลหรือรหัสผ่านไม่ถูกต้อง", NOT_ADMIN: "บัญชีนี้ไม่มีสิทธิ์ Admin", SESSION_EXPIRED: "หมดเวลาเข้าใช้งาน กรุณาเข้าสู่ระบบใหม่", SLOW_DOWN: "ลองหลายครั้งเกินไป กรุณารอ 10 นาที",
  EMAIL_LIMIT: "ส่งอีเมลบ่อยเกินไป กรุณารอ 1 ชั่วโมง", LINK_INVALID: "ลิงก์ใช้ไม่ได้หรือหมดอายุ กรุณาขอลิงก์ใหม่", OFFLINE: "เชื่อมต่ออินเทอร์เน็ตไม่ได้", BAD_STATE: "ทำคำสั่งนี้ในสถานะปัจจุบันไม่ได้",
  IMAGES_INCOMPLETE: "ต้องมีภาพครบ 20 ภาพ โดยเป็นเจ้าสาว 1 เจ้าบ่าว 1 และทั่วไป 18", IMAGES_LOCKED: "แก้ไขภาพไม่ได้หลังสุ่มผลแล้ว ต้อง Reset เกมก่อน", IMAGE_LIMIT: "มีภาพครบ 20 ภาพแล้ว", IMAGE_TYPE: "รองรับเฉพาะ JPG, PNG, WebP", IMAGE_TOO_BIG: "ไฟล์ใหญ่เกิน 5 MB",
  CAPACITY_LOCKED: "เปลี่ยนจำนวนสิทธิ์ได้ก่อนสุ่มผลเท่านั้น", RESET_EXPIRED: "คำขอ Reset หมดอายุ กรุณาเริ่มใหม่", RESET_PHRASE: "ข้อความยืนยันไม่ถูกต้อง", BAD_VALUE: "ค่าที่กรอกไม่ถูกต้อง", PASSWORD_SHORT: "รหัสผ่านต้องยาวอย่างน้อย 10 ตัว", PASSWORD_REJECTED: "ตั้งรหัสผ่านไม่สำเร็จ ลองใช้รหัสที่คาดเดายากขึ้น",
};
const say = (e: unknown) => ERR[e instanceof ApiError ? e.code : ""] ?? `เกิดข้อผิดพลาด (${e instanceof Error ? e.message : e})`;
const STATUS: Record<string, string> = { draft: "เตรียมภาพ", drawn: "สุ่มผลแล้ว", locked: "ล็อกผลแล้ว", open: "เปิดเกมอยู่", closed: "ปิดเกมแล้ว" };
const KIND: Record<string, string> = { bride: "เจ้าสาวตัวจริง", groom: "เจ้าบ่าวตัวจริง", normal: "ภาพทั่วไป" };

// ── session ──
type Sess = { access_token: string; refresh_token: string; exp: number; email: string };
let sess: Sess | null = null;
try { sess = JSON.parse(localStorage.getItem("pt_admin") || "null"); } catch {}
const keep = (d: any) => { sess = { ...d, exp: Date.now() + d.expires_in * 1000 }; try { localStorage.setItem("pt_admin", JSON.stringify(sess)); } catch {} };
const logout = (why = "") => { sess = null; try { localStorage.removeItem("pt_admin"); } catch {} login(why); };
let refreshing: Promise<void> | null = null;
async function api(route: string, body?: unknown, raw?: Blob): Promise<any> {
  if (!sess) throw new ApiError("SESSION_EXPIRED");
  if (sess.exp - Date.now() < 120_000)
    await (refreshing ??= post("admin/refresh", { body: { refresh_token: sess.refresh_token }, tries: 2 }).then(keep).finally(() => { refreshing = null; }));
  try { return await post(`admin/${route}`, { body, raw, headers: { "x-admin-token": sess!.access_token }, ms: 45000 }); }
  catch (e) { if (e instanceof ApiError && ["SESSION_EXPIRED", "NOT_ADMIN"].includes(e.code)) logout(say(e)); throw e; }
}

// ── dialogs ──
function ask(title: string, html: string, ok = "ยืนยัน", opt: { danger?: boolean; cancel?: boolean; validate?: (d: HTMLDialogElement) => boolean } = {}) {
  return new Promise<HTMLDialogElement | null>((res) => {
    const d = document.createElement("dialog");
    d.innerHTML = `<h3>${title}</h3>${html}<div class="acts">${opt.cancel === false ? "" : `<button class="b" data-x>ยกเลิก</button>`}<button class="b ${opt.danger ? "d" : "p"}" data-ok>${ok}</button></div>`;
    const end = (v: HTMLDialogElement | null) => { d.close(); d.remove(); res(v); };
    d.querySelector<HTMLElement>("[data-x]")?.addEventListener("click", () => end(null));
    d.oncancel = (e) => { e.preventDefault(); end(null); };
    const b = d.querySelector<HTMLButtonElement>("[data-ok]")!;
    b.onclick = () => end(d);
    if (opt.validate) { b.disabled = true; d.oninput = () => { b.disabled = !opt.validate!(d); }; }
    document.body.append(d); d.showModal();
  });
}
const tell = (title: string, html = "") => ask(title, html, "ตกลง", { cancel: false });
async function attempt(fn: () => Promise<unknown>) { try { await fn(); return true; } catch (e) { if (sess) await tell("ทำรายการไม่สำเร็จ", `<p>${esc(say(e))}</p>`); return false; } }

// ── login ──
function login(msg = "", ok = false) {
  clearTimeout(timer);
  app.innerHTML = `<div class="login"><form><div class="brand">PALM &amp; TOEY<small>ระบบจัดการเกม สำหรับ Admin</small></div>
    <label class="f">อีเมล<input name="email" type="email" autocomplete="username" required></label>
    <label class="f">รหัสผ่าน<input name="password" type="password" autocomplete="current-password"></label>
    ${msg ? `<p class="msg ${ok ? "ok" : ""}" role="alert">${esc(msg)}</p>` : ""}
    <p style="margin-top:20px"><button class="b p" style="width:100%">เข้าสู่ระบบ</button></p>
    <button type="button" class="txt" id="mail">เข้าครั้งแรกหรือลืมรหัสผ่าน: ส่งลิงก์ไปที่อีเมล</button><br>
    <button type="button" class="txt" id="paste">มีลิงก์จากอีเมลแล้ว แต่เปิดไม่เข้าหน้านี้</button></form></div>`;
  const form = $<HTMLFormElement>("form"), val = (n: string) => String(new FormData(form).get(n) ?? "").trim();
  form.onsubmit = async (e) => {
    e.preventDefault(); const b = $<HTMLButtonElement>(".b.p"); b.disabled = true;
    try { keep(await post("admin/login", { body: { email: val("email"), password: String(new FormData(form).get("password")) } })); shell(); } catch (x) { login(say(x)); }
  };
  $("#mail").onclick = async () => {
    if (!val("email")) return login("กรอกอีเมลก่อน แล้วกดอีกครั้ง");
    try { await post("admin/email-link", { body: { email: val("email"), redirect: `${location.origin}/admin` } }); login("ถ้าอีเมลนี้มีสิทธิ์ ระบบส่งลิงก์ให้แล้ว เปิดลิงก์บนเครื่องนี้ได้เลย", true); } catch (x) { login(say(x)); }
  };
  $("#paste").onclick = async () => {
    const d = await ask("วางลิงก์จากอีเมล", `<p>ในอีเมล กดค้างหรือคลิกขวาที่ลิงก์ เลือก “คัดลอกลิงก์” (อย่าเพิ่งเปิด) แล้ววางที่นี่</p><input name="l">`, "เข้าสู่ระบบ");
    const h = d?.querySelector("input")!.value.match(/[?&]token(?:_hash)?=([\w-]+)/)?.[1];
    if (!d) return;
    try { keep(await post("admin/verify-link", { body: { token_hash: h ?? "" } })); await shell(); setPassword(); } catch (x) { login(say(x)); }
  };
}
async function setPassword() {
  const d = await ask("ตั้งรหัสผ่าน Admin", `<p>อย่างน้อย 10 ตัว ใช้เข้าสู่ระบบในวันงานโดยไม่ต้องรออีเมล</p><input type="password" autocomplete="new-password">`, "บันทึก", { validate: (d) => d.querySelector("input")!.value.length >= 10 });
  if (d && (await attempt(() => api("password", { password: d.querySelector("input")!.value })))) tell("ตั้งรหัสผ่านแล้ว");
}

// ── shell ──
const TABS: Record<string, [string, () => void | Promise<void>]> = { overview: ["ภาพรวม", overview], images: ["จัดการภาพ", images], players: ["ผู้เล่น", players], control: ["ควบคุมเกม", control], qr: ["QR Code", qr] };
let tab = "overview", timer = 0, ov: any = null;
async function shell() {
  app.innerHTML = `<header><div class="top"><div class="brand" style="font-size:1.5rem">PALM &amp; TOEY</div><span class="chip" id="st"></span>
    <span><button class="txt" id="pw">ตั้งรหัสผ่าน</button> &nbsp;<button class="txt" id="out">ออก</button></span></div>
    <nav>${Object.entries(TABS).map(([k, [n]]) => `<button data-t="${k}">${n}</button>`).join("")}</nav></header><main></main>`;
  $("#out").onclick = () => logout(); $("#pw").onclick = setPassword;
  app.querySelectorAll<HTMLElement>("[data-t]").forEach((b) => (b.onclick = () => go(b.dataset.t!)));
  await go(tab);
}
async function go(t: string) {
  tab = t; clearTimeout(timer);
  app.querySelectorAll<HTMLElement>("[data-t]").forEach((b) => (b.dataset.t === t ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $("main").innerHTML = `<p class="muted">กำลังโหลด…</p>`;
  try { await TABS[t][1](); } catch (e) { if (sess && tab === t) { $("main").innerHTML = `<p class="msg">${esc(say(e))}</p><p style="margin-top:14px"><button class="b" id="re">ลองใหม่</button></p>`; $("#re").onclick = () => go(t); } }
}
const main = (t: string, html: string) => { if (tab === t && sess) $("main").innerHTML = html; };
async function getOv() {
  ov = await api("overview"); const s = $("#st");
  if (s) { s.textContent = STATUS[ov.status]; s.className = `chip ${ov.status}`; }
  return ov;
}
function every(t: string, ms: number, fn: () => Promise<unknown>) {
  clearTimeout(timer);
  timer = window.setTimeout(async () => { if (tab !== t || !sess) return; if (!document.hidden) try { await fn(); } catch {} if (tab === t && sess) every(t, ms, fn); }, ms);
}

// ── overview ──
async function overview() {
  const draw = async () => {
    const o = await getOv(), pct = o.capacity ? Math.round((o.registered / o.capacity) * 100) : 0;
    const win = (k: "bride" | "groom") => { const w = o.winners[k]; return `<div class="${w ? "" : "no"}"><span>ผู้พบ${KIND[k]}</span><b>${w ? esc(w.name) : "ยังไม่พบ"}</b>${w ? `<span>${esc(w.code)} · ${w.completed_at ? when(w.completed_at) : "ยังไม่ได้ขูดภาพ"}</span>` : ""}</div>`; };
    main("overview", `<h2>ภาพรวม</h2><dl class="stats">${([["ผู้เล่นทั้งหมด", `${o.registered}<small>/${o.capacity}</small>`], ["ทีมเจ้าบ่าว", o.team_groom ?? 0], ["ทีมเจ้าสาว", o.team_bride ?? 0], ["ผู้ชนะ", `${o.completed - o.normal}<small>/2</small>`], ["ไม่ถูกรางวัล", o.normal], ["เล่นจบแล้ว", o.completed], ["สิทธิ์คงเหลือ", o.capacity - o.registered], ["อัตราเข้าร่วม", pct + "%"]] as [string, unknown][]).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>
      <div class="wins">${win("bride")}${win("groom")}</div>
      ${o.status === "open" && o.registered < o.capacity && (!o.winners.bride || !o.winners.groom) ? `<p class="msg" style="background:#F7EDDA;color:#6E5220">ยังเหลือ ${o.capacity - o.registered} สิทธิ์ ถ้าใช้ไม่ครบ ผู้โชคดีอาจยังไม่ถูกค้นพบทั้งสองคน</p>` : ""}
      <h2>ผู้ลงทะเบียนสะสม</h2><div class="panel">${chart(o.times, o.capacity)}</div>`);
  };
  await draw(); every("overview", 5000, draw);
}
function chart(t: number[], cap: number) {
  if (!t.length) return `<p class="muted">กราฟจะแสดงเมื่อมีแขกคนแรกลงทะเบียน</p>`;
  const W = 900, H = 260, L = 44, B = 28, a = t[0], z = Math.max(Date.now() / 1000, a + 60), top = Math.max(10, Math.min(cap, Math.ceil((t.length * 1.15) / 10) * 10));
  const X = (s: number) => L + ((s - a) / (z - a)) * (W - L - 12), Y = (n: number) => H - B - (n / top) * (H - B - 14);
  let d = `M${X(a)},${Y(0)}`; t.forEach((s, i) => { d += `H${X(s).toFixed(1)}V${Y(i + 1).toFixed(1)}`; }); d += `H${X(z)}`;
  const hm = (s: number) => new Date(s * 1000).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="ลงทะเบียนสะสม ${t.length} คน">${[0, 0.5, 1].map((k) => `<line x1="${L}" x2="${W - 12}" y1="${Y(top * k)}" y2="${Y(top * k)}" stroke="#E8DACB"/><text x="${L - 8}" y="${Y(top * k) + 4}" text-anchor="end">${Math.round(top * k)}</text>`).join("")}<path d="${d}V${Y(0)}Z" fill="#DDE8CB"/><path d="${d}" fill="none" stroke="#085C24" stroke-width="2"/><text x="${L}" y="${H - 6}">${hm(a)}</text><text x="${W - 12}" y="${H - 6}" text-anchor="end">${hm(z)}</text></svg>`;
}

// ── images ──
async function shrink(f: File) {
  const im = await createImageBitmap(f, { imageOrientation: "from-image" }), k = Math.min(1, 1280 / Math.max(im.width, im.height));
  const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
  const b = await new Promise<Blob>((r) => c.toBlob((v) => r(v!), "image/jpeg", 0.84));
  return { b, w: c.width, h: c.height };
}
async function upload(f: File, q = "") {
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) throw new ApiError("IMAGE_TYPE");
  const { b, w, h } = await shrink(f); await api(`image-upload?w=${w}&h=${h}${q}`, undefined, b);
}
async function images() {
  const [o, list] = await Promise.all([getOv(), api("images")]), edit = o.status === "draft", swap = ["draft", "drawn", "locked"].includes(o.status), n = list.length;
  main("images", `<h2>จัดการภาพ (${n}/20)</h2><p class="muted" style="margin-bottom:14px">เจ้าสาวตัวจริง ${o.images.bride}/1 · เจ้าบ่าวตัวจริง ${o.images.groom}/1 · ภาพทั่วไป ${o.images.normal}/18 · แนะนำภาพแนวตั้งสัดส่วน 4:5</p>
    ${edit ? (n < 20 ? `<div class="drop"><b>ลากภาพมาวาง หรือเลือกไฟล์</b><span class="muted">JPG, PNG, WebP เลือกพร้อมกันได้หลายภาพ ระบบย่อขนาดให้</span><input type="file" id="up" accept="image/jpeg,image/png,image/webp" multiple></div>` : "") : `<p class="msg" style="margin-bottom:16px">สุ่มผลแล้ว จึงลบหรือเปลี่ยนประเภทภาพไม่ได้${swap ? " แต่ยังเปลี่ยนไฟล์ภาพได้" : ""}</p>`}
    <div class="imgs">${list.map((i: any, k: number) => `<div class="im ${i.kind}" data-id="${i.id}"><img src="${esc(i.url)}" alt="ภาพที่ ${k + 1}" loading="lazy"><div>
      <select aria-label="ประเภทภาพ" ${edit ? "" : "disabled"}>${Object.entries(KIND).map(([v, l]) => `<option value="${v}" ${i.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      <div class="row"><button class="b s" data-r ${swap ? "" : "disabled"}>เปลี่ยน</button><button class="b s d" data-d ${edit ? "" : "disabled"}>ลบ</button></div></div></div>`).join("")}</div>`);
  if (tab !== "images") return;
  const many = async (files: File[]) => {
    const take = files.slice(0, 20 - n), bad: string[] = [];
    for (let k = 0; k < take.length; k++) {
      const dz = app.querySelector(".drop"); if (dz) dz.innerHTML = `<b>กำลังอัปโหลด ${k + 1}/${take.length}</b>`;
      try { await upload(take[k]); } catch (e) { bad.push(`${esc(take[k].name)}: ${esc(say(e))}`); }
    }
    if (files.length > take.length) bad.push(`เกิน 20 ภาพ ข้ามไป ${files.length - take.length} ไฟล์`);
    if (bad.length) await tell("บางภาพอัปโหลดไม่สำเร็จ", `<p>${bad.join("<br>")}</p>`);
    go("images");
  };
  const dz = app.querySelector<HTMLElement>(".drop");
  if (dz) {
    $<HTMLInputElement>("#up").onchange = (e) => many([...(e.target as HTMLInputElement).files!]);
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add("over"); }; dz.ondragleave = () => dz.classList.remove("over");
    dz.ondrop = (e) => { e.preventDefault(); many([...e.dataTransfer!.files]); };
  }
  app.querySelectorAll<HTMLElement>(".im").forEach((el) => {
    const id = el.dataset.id!;
    el.querySelector("img")!.onclick = () => tell("ตัวอย่างภาพ", `<p><img src="${el.querySelector("img")!.src}"></p>`);
    el.querySelector("select")!.onchange = async (e) => { await attempt(() => api("image-kind", { id, kind: (e.target as HTMLSelectElement).value })); go("images"); };
    el.querySelector<HTMLElement>("[data-d]")!.onclick = async () => { if (await ask("ลบภาพนี้?", "<p>ลบแล้วกู้คืนไม่ได้</p>", "ลบภาพ", { danger: true })) { await attempt(() => api("image-delete", { id })); go("images"); } };
    el.querySelector<HTMLElement>("[data-r]")!.onclick = () => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/jpeg,image/png,image/webp"; i.onchange = async () => { if (i.files![0]) { await attempt(() => upload(i.files![0], `&id=${id}`)); go("images"); } }; i.click(); };
  });
}

// ── players ──
type P = { id: string; code: string; first: string; last: string; team: "groom" | "bride" | null; registered_at: string; started_at: string | null; completed_at: string | null; result: string | null; same_device: number };
let rows: P[] = [], q = "", flt = "", sortBy: keyof P = "registered_at", dir = -1;
const TEAM: Record<string, string> = { groom: "ทีมเจ้าบ่าว", bride: "ทีมเจ้าสาว" };
const nick = (p: P) => `${p.first} ${p.last}`.trim();
const resTxt = (p: P) => (p.result ? KIND[p.result] : p.started_at ? "กำลังขูด" : "ยังไม่เริ่มขูด");
function view() {
  return rows.filter((p) => (!q || `${p.code} ${p.first} ${p.last}`.toLowerCase().includes(q.toLowerCase())) &&
    (!flt || (flt === "win" ? p.result && p.result !== "normal" : flt === "t-groom" ? p.team === "groom" : flt === "t-bride" ? p.team === "bride" : flt === "lose" ? p.result === "normal" : flt === "wait" ? !p.completed_at : flt === "dup" ? p.same_device > 1 : p.result === flt)))
    .sort((a, b) => String(a[sortBy] ?? "").localeCompare(String(b[sortBy] ?? ""), "th") * dir);
}
async function players() {
  rows = await api("players");
  const cols: [keyof P, string][] = [["code", "Player ID"], ["first", "ชื่อเล่น"], ["team", "ฝ่าย"], ["registered_at", "ลงทะเบียน"], ["completed_at", "เวลาเล่น"], ["result", "ผลลัพธ์"]];
  main("players", `<h2>ผู้เล่น</h2><div class="tools"><input id="q" type="search" placeholder="ค้นหาชื่อหรือ Player ID" value="${esc(q)}">
    <select id="fl" aria-label="กรอง">${[["", "ทั้งหมด"], ["t-groom", "ทีมเจ้าบ่าว"], ["t-bride", "ทีมเจ้าสาว"], ["win", "ผู้ชนะ"], ["lose", "ไม่ถูกรางวัล"], ["wait", "ยังเล่นไม่จบ"], ["dup", "อาจเป็นเครื่องเดียวกัน"]].map(([v, l]) => `<option value="${v}" ${flt === v ? "selected" : ""}>${l}</option>`).join("")}</select>
    <button class="b" id="csv">Export CSV</button><button class="b" id="xls">Export Excel</button></div>
    <div class="tbl"><table><thead><tr>${cols.map(([k, l]) => `<th><button data-s="${k}">${l}</button></th>`).join("")}<th>สถานะผู้ชนะ</th><th></th></tr></thead><tbody></tbody></table></div>
    <p class="muted" style="margin-top:10px">“อาจเป็นเครื่องเดียวกัน” เทียบจากเครือข่ายและรุ่นเครื่อง แขกที่ใช้ Wi-Fi งานและโทรศัพท์รุ่นเดียวกันจะขึ้นซ้ำได้ ใช้ดูประกอบเท่านั้น</p>`);
  if (tab !== "players") return;
  const body = () => {
    const v = view();
    $("tbody").innerHTML = v.length ? v.map((p) => `<tr><td>${esc(p.code)}</td><td><b>${esc(nick(p))}</b></td><td>${p.team ? `<span class="tm ${p.team}">${TEAM[p.team]}</span>` : "–"}</td><td>${when(p.registered_at)}</td><td>${when(p.completed_at)}</td><td>${resTxt(p)}</td><td class="w">${p.result && p.result !== "normal" ? "ผู้ชนะ" : ""}</td><td><button class="b s" data-rec="${p.id}">กู้คืนสิทธิ์</button></td></tr>`).join("") : `<tr><td colspan="8" class="muted">ไม่มีรายชื่อ</td></tr>`;
    app.querySelectorAll<HTMLElement>("th [data-s]").forEach((b) => { b.textContent = b.textContent!.replace(/ [↑↓]$/, "") + (b.dataset.s === sortBy ? (dir > 0 ? " ↑" : " ↓") : ""); });
    app.querySelectorAll<HTMLElement>("[data-rec]").forEach((b) => (b.onclick = () => recover(rows.find((p) => p.id === b.dataset.rec)!)));
  };
  body();
  $<HTMLInputElement>("#q").oninput = (e) => { q = (e.target as HTMLInputElement).value; body(); };
  $<HTMLSelectElement>("#fl").onchange = (e) => { flt = (e.target as HTMLSelectElement).value; body(); };
  app.querySelectorAll<HTMLElement>("th [data-s]").forEach((b) => (b.onclick = () => { const k = b.dataset.s as keyof P; dir = sortBy === k ? -dir : 1; sortBy = k; body(); }));
  $("#csv").onclick = () => attempt(() => exportCsv(view())); $("#xls").onclick = () => attempt(() => exportXls(view()));
  every("players", 8000, async () => { rows = await api("players"); if (tab === "players") body(); });
}
async function recover(p: P) {
  if (!(await ask("ออกลิงก์กู้คืนสิทธิ์?", `<p>สำหรับคุณ${esc(p.first)} (${esc(p.code)}) ที่เข้าเกมเดิมไม่ได้ ผลลัพธ์จะเป็นของเดิม และเครื่องเก่าจะใช้ต่อไม่ได้</p>`))) return;
  await attempt(async () => {
    const { token } = await api("recover", { id: p.id }), { qrCanvas } = await import("./print");
    const c = await qrCanvas(`${location.origin}/#r=${token}`, 320);
    tell(`ให้คุณ${esc(p.first)}สแกน QR นี้`, `<p><img src="${c.toDataURL()}" alt="QR กู้คืนสิทธิ์"></p>`);
  });
}
const HEAD = ["Player ID", "Nickname", "Team", "Registration Time", "Play Time", "Result", "Winner Status"];
const line = (p: P) => [p.code, nick(p), p.team ? TEAM[p.team] : "", when(p.registered_at), when(p.completed_at), p.result ? p.result.toUpperCase() : "-", p.result && p.result !== "normal" ? "WINNER" : ""].map((s) => (/^[=+\-@\t]./.test(s) ? "'" + s : s)); // no spreadsheet formulas from guest names
const save = (b: Blob, name: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
async function exportCsv(v: P[]) {
  save(new Blob(["﻿" + [HEAD, ...v.map(line)].map((r) => r.map((s) => `"${s.replace(/"/g, '""')}"`).join(",")).join("\r\n")], { type: "text/csv" }), `palm-toey-players-${stamp()}.csv`);
  await api("log-export", { kind: "csv" });
}
async function exportXls(v: P[]) {
  const { default: write } = await import("write-excel-file/universal");
  const data = [HEAD.map((value) => ({ value, fontWeight: "bold" as const })), ...v.map((p) => line(p).map((value) => ({ value, type: String })))];
  save(await write(data as any, { sheet: "Players", columns: [14, 20, 20, 24, 24, 12, 14].map((width) => ({ width })) } as any).toBlob(), `palm-toey-players-${stamp()}.xlsx`);
  await api("log-export", { kind: "excel" });
}

// ── control ──
async function control() {
  const o = await getOv(), s = o.status, ready = o.images.total === 20 && o.images.bride === 1 && o.images.groom === 1;
  const step = (act: string, title: string, desc: string, btn: string, on: boolean, now: boolean) => `<li class="${now ? "now" : ""}"><div><b>${title}</b><p>${desc}</p></div><button class="b ${now ? "p" : ""}" data-g="${act}" ${on ? "" : "disabled"}>${btn}</button></li>`;
  main("control", `<h2>ควบคุมเกม</h2><ol class="flow">
    ${step("generate", "1. Generate Random Draw", ready ? `สร้างผลลัพธ์ ${o.capacity} รายการ: เจ้าสาว 1 เจ้าบ่าว 1 ทั่วไป ${o.capacity - 2}` : `ต้องมีภาพครบก่อน ตอนนี้มี ${o.images.total}/20 ภาพ`, s === "drawn" ? "สุ่มใหม่" : "Generate", ready && ["draft", "drawn"].includes(s), s === "draft")}
    ${step("lock", "2. Lock Random Draw", "ล็อกแล้วสุ่มใหม่ไม่ได้ เว้นแต่ Reset", "Lock", s === "drawn", s === "drawn")}
    ${step("open", "3. Open Game", s === "closed" ? "เปิดให้เล่นต่อ ใช้ผลสุ่มชุดเดิม" : "แขกเริ่มลงทะเบียนและเล่นได้ทันที", "Open Game", ["locked", "closed"].includes(s), s === "locked")}
    ${step("close", "4. Close Game", "หยุดรับผู้เล่นใหม่ แขกที่เล่นแล้วยังดูผลของตัวเองได้", "Close Game", s === "open", s === "open")}
    <li><div><b>Export Results</b><p>ดาวน์โหลดผลทั้งหมดเป็น Excel</p></div><button class="b" id="ex">Export Results</button></li>
    <li><div><b>Reset Game</b><p>ล้างผู้เล่นและผลสุ่มทั้งหมด ภาพยังอยู่ครบ ต้องยืนยันสองขั้น</p></div><button class="b d" id="rs">Reset Game</button></li></ol>
    <h2>ตั้งค่า</h2><form class="panel two" id="set"><label class="f">จำนวนสิทธิ์<small>20–200 ปรับได้ก่อนสุ่มผล ถ้าแขกมาน้อยกว่า 200 ให้ลดลงเพื่อให้พบผู้ชนะครบ</small><input name="capacity" type="number" min="20" max="200" value="${o.capacity}" ${s === "draft" ? "" : "disabled"}></label>
    <label class="f">เปิดภาพเมื่อขูดถึง (%)<small>แนะนำ 55</small><input name="threshold" type="number" min="30" max="90" value="${o.threshold}"></label>
    <label class="f">ลิงก์เว็บไซต์งานแต่งงาน<small>แสดงที่หน้าผลลัพธ์ เว้นว่างได้</small><input name="url" type="url" placeholder="https://" value="${esc(o.wedding_url)}"></label><p><button class="b">บันทึกการตั้งค่า</button></p></form>
    <h2>บันทึกการใช้งาน</h2><div class="panel log">${o.logs.map((l: any) => `<div><span>${esc(l.action)} ${l.details?.kind ? esc(l.details.kind) : ""}</span><span class="muted">${when(l.created_at)}</span></div>`).join("") || `<p class="muted">ยังไม่มีรายการ</p>`}</div>`);
  if (tab !== "control") return;
  const TXT: Record<string, [string, string]> = { generate: ["สุ่มผลรางวัล?", s === "drawn" ? "ผลสุ่มชุดเดิมจะถูกแทนที่" : "หลังสุ่มแล้วจะลบหรือเปลี่ยนประเภทภาพไม่ได้"], lock: ["ล็อกผลสุ่ม?", "ล็อกแล้วแก้ไขหรือสุ่มใหม่ไม่ได้"], open: ["เปิดเกมให้แขกเล่น?", "ทุกคนที่สแกน QR จะเริ่มเล่นได้ทันที"], close: ["ปิดเกม?", "แขกใหม่จะลงทะเบียนไม่ได้"] };
  app.querySelectorAll<HTMLElement>("[data-g]").forEach((b) => (b.onclick = async () => { const a = b.dataset.g!; if (await ask(TXT[a][0], `<p>${TXT[a][1]}</p>`)) { await attempt(() => api("game", { action: a })); go("control"); } }));
  $("#ex").onclick = () => attempt(async () => exportXls(await api("players")));
  $("#rs").onclick = async () => {
    if (!(await ask("Reset เกม (ขั้นที่ 1/2)", `<p>ผู้เล่น ${o.registered} คนและผลสุ่มทั้งหมดจะถูกล้าง ควร Export ผลก่อน</p>`, "ไปขั้นที่ 2", { danger: true }))) return;
    await attempt(async () => {
      const { token } = await api("game", { action: "reset_request" }), P = "RESET PALM & TOEY";
      const d = await ask("Reset เกม (ขั้นที่ 2/2)", `<p>พิมพ์ <b>${esc(P)}</b> ภายใน 3 นาที</p><input autocomplete="off">`, "Reset เกม", { danger: true, validate: (d) => d.querySelector("input")!.value.trim().toUpperCase() === P });
      if (d) { await api("game", { action: "reset_confirm", token, phrase: P }); await tell("Reset แล้ว", "<p>เกมกลับสู่ขั้นเตรียมภาพ ข้อมูลเดิมเก็บไว้ใน Audit Log</p>"); }
    }); go("control");
  };
  $<HTMLFormElement>("#set").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target as HTMLFormElement); if (await attempt(() => api("settings", { capacity: Number(f.get("capacity") ?? o.capacity), threshold: Number(f.get("threshold")), wedding_url: String(f.get("url")) }))) { await tell("บันทึกแล้ว"); go("control"); } };
}

// ── QR ──
async function qr() {
  const url = `${location.origin}/`, real = location.protocol === "https:", p = await import("./print");
  const a = await p.qrCanvas(url, 2000), s = await p.sign(url);
  main("qr", `<h2>QR Code สำหรับแขก</h2><p class="muted" style="margin-bottom:16px">เปิดไปที่ <b>${esc(url)}</b> ${real ? "" : "<br>นี่ไม่ใช่เว็บไซต์จริง อย่านำ QR นี้ไปพิมพ์"}<br>ตรวจให้แน่ใจว่าเป็นที่อยู่จริงก่อนพิมพ์ และลองสแกนด้วย iPhone และ Android</p>
    <div class="two"><div><img class="qr" src="${a.toDataURL()}" alt="QR Code"><button class="b p" id="d1">ดาวน์โหลด QR (PNG)</button></div>
    <div><img class="qr" src="${s.toDataURL("image/jpeg", 0.8)}" alt="ป้าย QR ขนาด A4"><button class="b p" id="d2">ป้าย A4 (PDF)</button> <button class="b" id="d3">ป้าย A4 (PNG)</button></div></div>`);
  if (tab !== "qr") return;
  const png = (c: HTMLCanvasElement, n: string) => c.toBlob((b) => save(b!, n), "image/png");
  $("#d1").onclick = () => png(a, "palm-toey-qr.png"); $("#d3").onclick = () => png(s, "palm-toey-qr-sign-a4.png");
  $("#d2").onclick = async () => save(await p.pdf(s), "palm-toey-qr-sign-a4.pdf");
}

// ── start: handle the e-mail link (#access_token=…) ──
(async () => {
  const h = new URLSearchParams(location.hash.slice(1)), at = h.get("access_token");
  if (location.hash) history.replaceState(null, "", location.pathname);
  if (at) {
    try { const me = await post("admin/whoami", { headers: { "x-admin-token": at } }); keep({ access_token: at, refresh_token: h.get("refresh_token"), expires_in: Number(h.get("expires_in") ?? 3600), email: me.email }); await shell(); return setPassword(); }
    catch (e) { return login(say(e)); }
  }
  if (h.get("error_description")) return login("ลิงก์ใช้ไม่ได้หรือหมดอายุ กรุณาขอลิงก์ใหม่");
  sess ? shell() : login();
})();
