// 200-guest simulation + security checks. Uses the real SQL and real handler.
import crypto from "node:crypto";
import { server, pool, BASE, ADMIN } from "./local-server.mjs";
const API = `${BASE}/functions/v1/wedding-game/`;
let pass = 0, fail = 0;
const ok = (c, name, extra = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${name} ${extra}`); };
const token = () => crypto.randomBytes(32).toString("hex");
const call = async (route, { body, t, a, raw, ip = "203.0.113.9" } = {}) => {
  const r = await fetch(API + route, { method: "POST", body: raw ?? (body ? JSON.stringify(body) : undefined),
    headers: { "x-forwarded-for": ip, ...(t && { "x-player-token": t }), ...(a && { "x-admin-token": a }) } });
  return { status: r.status, ...(await r.json().then((x) => (Array.isArray(x) ? { list: x } : x))) };
};
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const game = (action, x = {}) => call("admin/game", { a: A, body: { action, ...x } });

// clean start
await pool.query("set game.draw_write='on'; delete from draw_results; delete from players; delete from images; delete from private.game_rate; update game_settings set status='draft',capacity=200; reset game.draw_write");

// ── admin auth ──
ok((await call("admin/login", { body: { email: ADMIN.email, password: "wrong" } })).status === 401, "Admin: wrong password refused");
const A = (await call("admin/login", { body: { email: ADMIN.email, password: ADMIN.password } })).access_token;
ok(!!A, "Admin: login works");
const stranger = "jwt-00000000-0000-4000-8000-000000000002";
for (const r of ["overview", "players", "images", "game", "recover", "settings", "image-upload"])
  ok((await call(`admin/${r}`, { a: stranger, body: { action: "open", id: ADMIN.id, capacity: 200, threshold: 55, wedding_url: "" } })).status === 403, `Admin: signed-in non-admin refused (${r})`);
ok((await call("admin/overview")).status === 401, "Admin: anonymous refused");

// ── images ──
ok((await game("generate")).error === "IMAGES_INCOMPLETE", "Draw refused before 20 images");
ok((await call("admin/image-upload", { a: A, raw: Buffer.from("<svg onload=alert(1)>") })).error === "IMAGE_TYPE", "Upload: non-image refused");
for (let i = 0; i < 20; i++) await call(`admin/image-upload?kind=${["bride", "groom"][i] ?? "normal"}`, { a: A, raw: jpg });
let o = await call("admin/overview", { a: A });
ok(o.images.total === 20 && o.images.bride === 1 && o.images.groom === 1, "Images: 20 stored, 1 bride, 1 groom");
ok((await call("admin/image-upload", { a: A, raw: jpg })).error === "IMAGE_LIMIT", "Images: 21st refused");

// ── draw ──
ok((await call("register", { t: token(), body: { first: "early" } })).error === "NOT_OPEN", "Guest refused before opening");
ok((await game("open")).error === "BAD_STATE", "Cannot open before draw is locked");
await game("generate");
const order = async () => (await pool.query("select string_agg(result_type||image_id::text,',' order by slot) x from draw_results")).rows[0].x;
const first = await order(); await game("generate");
ok(first !== (await order()), "Regenerating before lock gives a different order");
const c = (await pool.query("select count(*)::int n, count(*) filter (where result_type='bride')::int b, count(*) filter (where result_type='groom')::int g, count(*) filter (where result_type='normal')::int m from draw_results")).rows[0];
ok(c.n === 200 && c.b === 1 && c.g === 1 && c.m === 198, "Draw: 200 results = 1 bride + 1 groom + 198 normal");
const spread = (await pool.query("select min(n)::int a,max(n)::int b from (select count(*) n from draw_results where result_type='normal' group by image_id) x")).rows[0];
ok(spread.a === 11 && spread.b === 11, "Draw: 18 normal images dealt 11 times each");
await game("lock");
ok((await game("generate")).error === "BAD_STATE", "Draw cannot be regenerated after lock");
const img = (await call("admin/images", { a: A })).list[5];
ok((await call("admin/image-delete", { a: A, body: { id: img.id } })).error === "IMAGES_LOCKED", "Images cannot be deleted after draw");
const tamper = async (sql) => pool.query(sql).then(() => false, () => true);
ok(await tamper("update draw_results set result_type='normal' where result_type='bride'"), "DB refuses editing a result");
ok(await tamper("delete from draw_results where slot=1"), "DB refuses deleting a result");
ok(await tamper("set game.draw_write='on'; update draw_results set result_type='bride' where slot=(select min(slot) from draw_results where result_type='normal')"), "DB refuses a second bride even with guard off");
await pool.query("reset game.draw_write").catch(() => {});
await game("open");
const before = await order();

// ── 200 guests at the same instant ──
const guests = Array.from({ length: 200 }, (_, i) => ({ t: token(), first: `แขก${i + 1}`, last: "ทดสอบ" }));
const extra = Array.from({ length: 30 }, (_, i) => ({ t: token(), first: `เกิน${i + 1}`, last: "" }));
let t0 = Date.now();
const regs = await Promise.all([...guests, ...extra].map((g) => call("register", { t: g.t, body: g }).then((r) => ({ g, r }))));
const won = regs.filter((x) => x.r.code), full = regs.filter((x) => x.r.error === "FULL");
ok(won.length === 200, "230 people register simultaneously: exactly 200 get a slot", `(${Date.now() - t0} ms)`);
ok(full.length === 30, "The other 30 are told the game is full");
ok(new Set(won.map((x) => x.r.code)).size === 200, "200 unique Player IDs");
ok(!won.some((x) => "result" in x.r && x.r.result) && !won.some((x) => x.r.image), "Registration reveals neither result nor image");
ok((await call("register", { t: token(), body: { first: "คนที่ 201" } })).error === "FULL", "Guest 201 refused");
ok((await call("status")).state === "full", "Public status says full");
const pub = JSON.stringify(await call("status"));
ok(!/bride|groom|slot|image/.test(pub), "Public status leaks nothing", pub);

// retry / refresh / offline
const me = won[0];
ok((await call("register", { t: me.g.t, body: { first: "ชื่ออื่น" } })).code === me.r.code, "Re-sending registration returns the same player, no new slot");
ok((await call("complete", { t: me.g.t })).error === "NOT_STARTED", "Cannot jump to the result without playing");
const b1 = await call("begin", { t: me.g.t }), b2 = await call("begin", { t: me.g.t });
ok(b1.image && b1.image === b2.image, "Refreshing / repeating begin gives the same image");
ok(!/bride|groom|normal/.test(JSON.stringify(b1)), "Image link does not reveal its type");
ok((await call("me", { t: token() })).status === 401, "Unknown session refused");

await Promise.all(won.map((x) => call("begin", { t: x.g.t })));
const done = await Promise.all(won.map((x) => call("complete", { t: x.g.t })));
ok(done.filter((x) => x.result === "bride").length === 1, "Exactly 1 bride winner");
ok(done.filter((x) => x.result === "groom").length === 1, "Exactly 1 groom winner");
ok(done.filter((x) => x.result === "normal").length === 198, "198 normal results → 2 winners in total");
const again = await Promise.all(won.map((x) => call("me", { t: x.g.t })));
ok(again.every((x, i) => x.result === done[i].result && x.image === done[i].image), "All 200 reload: every result unchanged");
ok((await order()) === before, "Draw order untouched by play");
const dup = (await pool.query("select count(*)::int n,count(distinct player_id)::int d from draw_results")).rows[0];
ok(dup.n === 200 && dup.d === 200, "Every slot belongs to a different player");

// ── direct database access with the public key ──
for (const role of ["anon", "authenticated"]) {
  for (const t of ["players", "draw_results", "images", "game_settings", "game_logs", "admin_users"]) {
    const cl = await pool.connect();
    let leaked;
    try { await cl.query(`begin; set local role ${role}`); leaked = (await cl.query(`select * from ${t}`)).rowCount > 0; } catch { leaked = false; }
    await cl.query("rollback"); cl.release();
    ok(!leaked, `RLS: ${role} cannot read ${t}`);
  }
  for (const f of ["game_register('a','b',repeat('a',64),'x')", "game_me('x')", "game_complete('x')", "game_status()"]) {
    const cl = await pool.connect(); let blocked = false;
    try { await cl.query(`begin; set local role ${role}`); await cl.query(`select ${f}`); } catch { blocked = true; }
    await cl.query("rollback"); cl.release();
    ok(blocked, `${role} cannot call ${f.split("(")[0]} directly`);
  }
}

// ── admin after play ──
o = await call("admin/overview", { a: A });
ok(o.registered === 200 && o.completed === 200 && o.normal === 198 && o.winners.bride && o.winners.groom, "Dashboard totals are right");
const pl = (await call("admin/players", { a: A })).list;
ok(pl.length === 200 && pl.every((p) => p.result), "Player list has all 200 rows for export");
const rec = await call("admin/recover", { a: A, body: { id: pl[0].id } });
ok((await call("me", { t: rec.token })).code === pl[0].code, "Recovery link restores the same player");
await game("close"); ok((await call("status")).state === "closed", "Close works");
ok((await call("me", { t: won[5].g.t })).result === done[5].result, "Guests still see their result after closing");
ok((await game("reset_confirm", { token: "x", phrase: "RESET PALM & TOEY" })).error === "RESET_EXPIRED", "Reset refused without step 1");
const rt = (await game("reset_request")).token;
ok((await game("reset_confirm", { token: rt, phrase: "yes" })).error === "RESET_PHRASE", "Reset refused with wrong phrase");
ok((await game("reset_confirm", { token: rt, phrase: "RESET PALM & TOEY" })).ok, "Two-step reset works");
const log = (await pool.query("select jsonb_array_length(details->'snapshot'->'players') n from game_logs where action='reset' order by id desc limit 1")).rows[0];
ok(log.n === 200, "Reset keeps a full snapshot in the audit log");
ok(await tamper("delete from game_logs"), "Audit log cannot be erased");
// restore exactly as documented in docs/BACKUP.md
const md = (await import("node:fs")).readFileSync(new URL("../docs/BACKUP.md", import.meta.url), "utf8");
await pool.query(md.split("```sql")[2].split("```")[0]); await game("open");
ok((await order()) === before && (await call("me", { t: won[7].g.t })).result === done[7].result, "Restoring from the audit log brings every result back");
const rt2 = (await game("reset_request")).token; await game("reset_confirm", { token: rt2, phrase: "RESET PALM & TOEY" });

// ── small game, name rules, concurrency on one name ──
await game("generate"); await game("lock"); await game("open");
const same = await Promise.all(Array.from({ length: 10 }, () => call("register", { t: token(), body: { first: " สมชาย ", last: "ใจดี" } })));
ok(same.filter((x) => x.code).length === 1 && same.filter((x) => x.error === "NAME_TAKEN").length === 9, "Same name 10× at once: only one accepted");
const tt = token(), tr = await call("register", { t: tt, body: { first: "มุก", last: "", team: "bride" } });
ok(!!tr.code, "Nickname + team registers");
await call("register", { t: tt, body: { first: "มุก", team: "groom" } });
const pt = (await call("admin/players", { a: A })).list.find((x) => x.code === tr.code), ov2 = await call("admin/overview", { a: A });
ok(pt.team === "bride" && ov2.team_bride === 1 && ov2.team_groom === 0, "Team is stored once, cannot be switched, and is counted for Admin");
ok((await call("register", { t: token(), body: { first: "x", team: "hacker" } })).error === "TEAM_REQUIRED", "Invalid team refused");
ok((await call("register", { t: token(), body: { first: "มุก", team: "groom" } })).error === "NAME_TAKEN", "Duplicate nickname refused");
ok((await call("register", { t: token(), body: { first: "  " } })).error === "NAME_REQUIRED", "Empty name refused");
ok((await call("register", { t: token(), body: { first: "bot", website: "x" } })).status === 400, "Honeypot blocks bots");
const p = (await call("admin/players", { a: A })).list[0];
ok(p.result === null, "Admin cannot see a result before the card is scratched");
let limited = false; for (let i = 0; i < 20 && !limited; i++) limited = (await call("admin/login", { body: { email: "x", password: "y" }, ip: "198.51.100.7" })).status === 429;
ok(limited, "Admin login is rate limited");
const t = (await game("reset_request")).token; await game("reset_confirm", { token: t, phrase: "RESET PALM & TOEY" });

// ── fairness of the draw ──
const pos = []; for (let i = 0; i < 60; i++) { await game("generate"); pos.push((await pool.query("select slot from draw_results where result_type='bride'")).rows[0].slot); }
const avg = pos.reduce((x, y) => x + y) / 60;
ok(avg > 75 && avg < 126 && new Set(pos).size > 40, "60 draws: winner position is spread evenly", `(avg ${avg.toFixed(0)}, ideal 100)`);
await pool.query("set game.draw_write='on'; delete from draw_results; delete from images; update game_settings set status='draft'; reset game.draw_write");

console.log(`\n${pass} passed, ${fail} failed`);
if (process.env.KEEP !== "1") { server.close(); server.closeAllConnections(); await pool.end(); }
process.exitCode = fail ? 1 : 0;
