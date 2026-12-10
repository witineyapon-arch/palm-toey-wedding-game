// Local stand-in for Supabase (REST rpc + auth + storage) around a real PostgreSQL,
// running the REAL migration and the REAL edge-function handler.
import http from "node:http";
import pg from "pg";
import { createHandler } from "../supabase/functions/wedding-game/handler.ts";

const PORT = Number(process.env.PORT ?? 8787), BASE = `http://127.0.0.1:${PORT}`;
export const ADMIN = { id: "00000000-0000-4000-8000-000000000001", email: "admin@local.test", password: "local-test-only" };
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgresql://postgres@/game?host=/tmp&port=5499", max: 30 });
const files = new Map();
const handler = createHandler({ url: BASE, anonKey: "anon", serviceKey: "service" });

async function rpc(fn, args, bearer) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const role = bearer === "service" ? "service_role" : bearer === "anon" ? "anon" : "authenticated";
    if (role === "authenticated") await c.query("select set_config('request.jwt.sub',$1,true)", [bearer.replace("jwt-", "")]);
    await c.query(`set local role ${role}`);
    const keys = Object.keys(args);
    if (!/^[a-z_]+$/.test(fn) || keys.some((k) => !/^[a-z_]+$/.test(k))) throw new Error("bad name");
    const r = await c.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`)}) as x`, Object.values(args));
    await c.query("commit");
    return [200, r.rows[0].x];
  } catch (e) {
    await c.query("rollback");
    return [e.code === "42501" ? 403 : 400, { code: e.code, message: e.message }];
  } finally { c.release(); }
}

export const server = http.createServer(async (q, s) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const body = Buffer.concat(chunks), u = new URL(q.url, BASE);
  const send = (st, o) => { s.writeHead(st, { "content-type": "application/json", "access-control-allow-origin": "*" }); s.end(JSON.stringify(o)); };
  const bearer = (q.headers.authorization ?? "").replace("Bearer ", "");
  try {
    if (u.pathname.startsWith("/functions/v1/")) {
      const r = await handler(new Request(u, { method: q.method, headers: q.headers, body: body.length ? body : undefined }));
      s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(Buffer.from(await r.arrayBuffer()));
    }
    if (u.pathname.startsWith("/rest/v1/rpc/")) return send(...(await rpc(u.pathname.split("/").pop(), JSON.parse(body), bearer)));
    if (u.pathname === "/auth/v1/token") {
      const b = JSON.parse(body);
      const ok = (b.email === ADMIN.email && b.password === ADMIN.password) || b.refresh_token === "refresh";
      return ok ? send(200, { access_token: `jwt-${ADMIN.id}`, refresh_token: "refresh", expires_in: 3600 }) : send(400, {});
    }
    if (u.pathname === "/storage/v1/object/sign/game-images")
      return send(200, JSON.parse(body).paths.map((path) => ({ path, signedURL: `/object/file/${path}?token=x` })));
    const name = u.pathname.split("/").pop();
    if (u.pathname.startsWith("/storage/v1/object/file/")) {
      s.writeHead(200, { "content-type": "image/jpeg", "access-control-allow-origin": "*" }); return s.end(files.get(name));
    }
    if (u.pathname.startsWith("/storage/v1/object/game-images/")) {
      if (q.method === "DELETE") files.delete(name); else files.set(name, body);
      return send(200, {});
    }
    send(404, {});
  } catch (e) { console.error(e); send(500, {}); }
});
await pool.query("insert into auth.users values ($1,$2),('00000000-0000-4000-8000-000000000002','stranger@local.test') on conflict do nothing", [ADMIN.id, ADMIN.email]);
await pool.query("insert into admin_users(user_id) values ($1) on conflict do nothing", [ADMIN.id]);
await new Promise((r) => server.listen(PORT, r));
console.log("local backend on", BASE);
export { pool, BASE };
