// Browser test: real pages + local backend. Run through run-e2e.sh.
const { chromium, devices } = require("playwright"); const fs = require("fs"), path = require("path");
const WEB = "http://127.0.0.1:4173", API = "http://127.0.0.1:8787/functions/v1/wedding-game/", OUT = process.env.OUT || "/tmp/e2e";
fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, n, x = "") => { if (!c) bad++; console.log(`${c ? "PASS" : "FAIL"}  ${n} ${x}`); };
const call = async (r, h = {}, b) => (await fetch(API + r, { method: "POST", headers: h, body: b ? JSON.stringify(b) : undefined })).json();
const hex = () => require("crypto").randomBytes(32).toString("hex");
(async () => {
  const br = await chromium.launch(); const errs = [];
  const watch = (p) => { p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/40[01]|409|ERR_INTERNET|Failed to load/.test(m.text()) && errs.push(m.text())); return p; };
  // photos
  const gen = await br.newPage({ viewport: { width: 400, height: 500 } }); const files = [];
  for (let i = 0; i < 20; i++) { await gen.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;font:700 70px serif;color:#fff;background:hsl(${i * 18} 35% 60%)">${["BRIDE", "GROOM"][i] ?? "No." + (i - 1)}`); const f = path.join(OUT, `p${String(i).padStart(2, "0")}.png`); await gen.screenshot({ path: f }); files.push(f); }
  await gen.close();
  // ── admin ──
  const ac = await br.newContext({ viewport: { width: 1200, height: 850 }, acceptDownloads: true }), a = watch(await ac.newPage());
  await a.goto(WEB + "/admin/"); await a.fill("[name=email]", "admin@local.test"); await a.fill("[name=password]", "nope"); await a.click(".b.p");
  await a.waitForSelector(".msg"); ok(true, "Admin: wrong password shows an error");
  await a.fill("[name=email]", "admin@local.test"); await a.fill("[name=password]", "local-test-only"); await a.click(".b.p"); await a.waitForSelector(".stats");
  await a.click("[data-t=images]"); await a.waitForSelector("#up"); await a.setInputFiles("#up", files);
  await a.waitForFunction(() => document.querySelectorAll(".im").length === 20, null, { timeout: 60000 });
  const pick = async (n, k) => { await a.locator(".im").nth(n).locator("select").selectOption(k); await a.waitForFunction((k) => document.querySelector(".im." + k), k); };
  // order is by upload time, so 0 = bride photo, 1 = groom photo
  await pick(0, "bride"); await pick(1, "groom"); ok(await a.locator(".im.groom").count() === 1, "Admin: 20 images uploaded, bride and groom assigned");
  await a.screenshot({ path: OUT + "/admin-images.png" });
  // guest sees waiting
  const phone = await br.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined }), g = watch(await phone.newPage());
  await g.goto(WEB); await g.waitForFunction(() => /ยังไม่เปิด/.test(document.querySelector("#note")?.textContent)); ok(await g.locator("#go").isDisabled(), "Guest: start disabled until opened");
  await a.click("[data-t=control]");
  for (const act of ["generate", "lock", "open"]) { await a.click(`[data-g=${act}]:not([disabled])`); await a.click("dialog [data-ok]"); await a.waitForFunction((x) => !document.querySelector("dialog") && document.querySelector(`[data-g=${x}]`)?.disabled !== (x === "generate" ? "x" : false), act); await a.waitForTimeout(500); }
  ok(/เปิดเกมอยู่/.test(await a.textContent("#st")), "Admin: generate → lock → open"); await a.screenshot({ path: OUT + "/admin-control.png", fullPage: true });
  // ── guest ──
  await g.reload(); await g.waitForSelector("#go:not([disabled])"); await g.waitForTimeout(1500); await g.screenshot({ path: OUT + "/g1.png" });
  for (const [w, h] of [[320, 568], [375, 667], [430, 932], [820, 1180], [1366, 768]]) { const p = await br.newPage({ viewport: { width: w, height: h } }); await p.goto(WEB); await p.waitForSelector("#go:not([disabled])"); const r = await p.evaluate(() => ({ o: document.documentElement.scrollWidth > innerWidth, y: document.querySelector("#go").getBoundingClientRect().bottom })); ok(!r.o && r.y <= h, `Layout ${w}×${h}: no sideways scroll, start button visible`, Math.round(r.y)); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/w${w}.png` }); await p.close(); }
  await g.click("#go"); await g.waitForTimeout(900); ok(await g.locator("form .btn.wide").isDisabled(), "Guest: cannot start without nickname and team");
  await g.fill("[name=first]", "สมหญิง <b>"); ok(await g.locator("form .btn.wide").isDisabled(), "Guest: cannot start without choosing a team"); await g.locator(".team.bride").click(); ok(await g.locator("form .btn.wide").isEnabled(), "Guest: nickname + team enables the button"); await g.waitForTimeout(400); await g.screenshot({ path: OUT + "/g2.png" });
  let begun = 0; g.on("request", (r) => /\/begin$/.test(r.url()) && begun++);
  await g.click("form .btn.wide"); await g.waitForSelector("canvas"); await g.waitForTimeout(1300); await g.screenshot({ path: OUT + "/g3.png" });
  ok(begun === 0 && !(await g.locator(".card .main").getAttribute("src")), "Guest: photo is not downloaded before scratching");
  const rub = async (rows) => { const b = await g.locator("canvas").boundingBox(); for (let i = 0; i < rows; i++) { const y = b.y + b.height * (0.1 + 0.8 * i / 7); await g.mouse.move(b.x + 10, y); await g.mouse.down(); await g.mouse.move(b.x + b.width - 10, y, { steps: 14 }); await g.mouse.up(); } };
  await rub(3); await g.waitForTimeout(700); await g.screenshot({ path: OUT + "/g4.png" });
  const pct = await g.textContent(".bar b"); ok(parseInt(pct) > 10, "Guest: progress shown", pct);
  await g.reload(); await g.waitForSelector("canvas"); ok(true, "Guest: refresh mid-game returns to the same card");
  await phone.setOffline(true); await g.reload().catch(() => {}); await phone.setOffline(false); await g.goto(WEB); await g.waitForSelector("canvas"); await g.waitForTimeout(800); ok(true, "Guest: comes back after losing the connection");
  await rub(8); await g.waitForSelector(".verdict"); ok(await g.locator(".verdict .main").evaluate((i) => i.naturalWidth > 0), "Wrong answer: the photo stays visible next to the cross"); ok(await g.evaluate(() => document.documentElement.dataset.sound) === "fail", "Sound: fail sound really plays after the result"); await g.waitForTimeout(450); await g.screenshot({ path: OUT + "/g-v0.png" }); await g.waitForTimeout(1700); await g.screenshot({ path: OUT + "/g-verdict.png" }); await g.waitForSelector(".result", { timeout: 15000 }); await g.waitForTimeout(1500); await g.screenshot({ path: OUT + "/g5.png" });
  const h = await g.textContent(".result h2"); await g.reload(); await g.waitForSelector(".result"); await g.waitForTimeout(600); ok(!(await g.evaluate(() => document.documentElement.dataset.sound)) && !(await g.locator(".verdict").count()), "Sound: silent after refresh"); await g.click(".sound"); await g.reload(); await g.waitForSelector(".sound"); ok((await g.getAttribute(".sound", "aria-label")) === "เปิดเสียง", "Sound: OFF is remembered"); await g.click(".sound"); ok((await g.textContent(".result h2")) === h, "Guest: refresh keeps the result", h);
  // ── everyone else, then the two winners through their recovery link ──
  for (let i = 0; i < 199; i += 25) await Promise.all(Array.from({ length: Math.min(25, 199 - i) }, (_, k) => { const t = hex(); return call("register", { "x-player-token": t }, { first: "แขก " + (i + k), team: k % 2 ? "groom" : "bride" }).then(() => call("begin", { "x-player-token": t })).then(() => call("complete", { "x-player-token": t })); }));
  await a.click("[data-t=overview]"); await a.waitForTimeout(1500); await a.screenshot({ path: OUT + "/admin-overview.png", fullPage: true });
  const tok = (await call("admin/login", {}, { email: "admin@local.test", password: "local-test-only" })).access_token;
  const ps = await call("admin/players", { "x-admin-token": tok });
  for (const k of ["bride", "groom"]) { const w = ps.find((p) => p.result === k); const { token } = await call("admin/recover", { "x-admin-token": tok }, { id: w.id }); const c = await br.newContext({ ...devices["Pixel 7"], defaultBrowserType: undefined }), p = watch(await c.newPage()); await p.goto(`${WEB}/#r=${token}`); await p.waitForSelector(".result.win"); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/win-${k}.png` }); ok((await p.textContent(".result h2")).includes("YOU WIN") && (await p.textContent(".prize")).includes(k === "bride" ? "เจ้าสาว" : "เจ้าบ่าว") && !p.url().includes("#r"), `Winner page: ${k}, recovery link works`); await p.click("#share"); await p.waitForSelector("dialog img"); await p.waitForTimeout(500); const d = await p.getAttribute("dialog img", "src"); const buf = await p.evaluate(async (u) => [...new Uint8Array(await (await fetch(u)).arrayBuffer())], d); fs.writeFileSync(`${OUT}/share-${k}.jpg`, Buffer.from(buf)); ok(buf.length > 30000, `Share card: ${k}`); await c.close(); }
  // admin resets: the same phones may play again
  const A2 = { "x-admin-token": tok }, rt = (await call("admin/game", A2, { action: "reset_request" })).token; globalThis.snap = ps;
  const late = await br.newPage(); await late.goto(WEB); await late.waitForFunction(() => /ครบแล้ว/.test(document.querySelector("#note")?.textContent)); ok(true, "Guest 201 sees that the game is full");
  // ── exports & QR ──
  await a.click("[data-t=players]"); await a.waitForSelector("tbody tr"); await a.waitForTimeout(400); ok(await a.locator("tbody tr").count() === 200, "Admin: table lists 200 players");
  for (const [b, n] of [["#csv", "players.csv"], ["#xls", "players.xlsx"]]) { const [d] = await Promise.all([a.waitForEvent("download"), a.click(b)]); await d.saveAs(`${OUT}/${n}`); ok(fs.statSync(`${OUT}/${n}`).size > 3000, `Admin: export ${n}`); }
  await a.selectOption("#fl", "t-bride"); ok(await a.locator("tbody tr").count() > 90 && await a.locator(".tm.groom").count() === 0, "Admin: team filter"); await a.selectOption("#fl", "win"); ok(await a.locator("tbody tr").count() === 2, "Admin: winner filter shows 2"); await a.fill("#q", "ไม่มีจริง"); ok(/ไม่มีรายชื่อ/.test(await a.textContent("tbody")), "Admin: search"); await a.fill("#q", ""); await a.selectOption("#fl", ""); await a.waitForTimeout(300); await a.screenshot({ path: OUT + "/admin-players.png" });
  await a.click("[data-t=qr]"); await a.waitForSelector("#d1"); for (const [b, n] of [["#d1", "qr.png"], ["#d3", "sign.png"], ["#d2", "sign.pdf"]]) { const [d] = await Promise.all([a.waitForEvent("download"), a.click(b)]); await d.saveAs(`${OUT}/${n}`); }
  const am = await br.newPage({ viewport: { width: 390, height: 844 } }); await am.goto(WEB + "/admin/"); await am.evaluate((s) => localStorage.setItem("pt_admin", s), await a.evaluate(() => localStorage.getItem("pt_admin"))); await am.reload(); await am.waitForSelector(".stats"); ok(!(await am.evaluate(() => document.documentElement.scrollWidth > innerWidth)), "Admin: fits a phone screen"); await am.screenshot({ path: OUT + "/admin-phone.png" });
  await call("admin/game", A2, { action: "reset_confirm", token: rt, phrase: "RESET PALM & TOEY" }); for (const act of ["generate", "lock", "open"]) await call("admin/game", A2, { action: act });
  await g.bringToFront(); await g.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await g.waitForSelector("#go:not([disabled])", { timeout: 15000 }); ok(true, "Reset: an open result page returns to the cover by itself");
  await g.click("#go"); await g.fill("#nick", "สมหญิง <b>"); await g.locator(".team.groom").click(); await g.click("form .btn.wide"); await g.waitForSelector("canvas"); ok(true, "Reset: the same phone and nickname can play again");
  ok(errs.length === 0, "No JavaScript errors", errs.slice(0, 3).join(" | ")); console.log(bad ? `${bad} FAILED` : "ALL PASSED"); await br.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
