// All HTTP logic. No dependencies, so it runs the same in Supabase Edge (Deno) and in the Node test server.
export type Env = { url: string; anonKey: string; serviceKey: string };

const BUCKET = "game-images";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-player-token, x-admin-token",
  "Access-Control-Max-Age": "86400",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
class Fail extends Error {
  status: number;
  constructor(code: string, status = 400) { super(code); this.status = status; }
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sniff(b: Uint8Array): ["jpg" | "png" | "webp", string] | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["jpg", "image/jpeg"];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ["png", "image/png"];
  const t = String.fromCharCode(...b.slice(0, 12));
  if (t.startsWith("RIFF") && t.slice(8) === "WEBP") return ["webp", "image/webp"];
  return null;
}

export function createHandler(env: Env) {
  // ── Supabase calls ──
  async function rpc(fn: string, args: unknown, jwt?: string) {
    const r = await fetch(`${env.url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: jwt ? env.anonKey : env.serviceKey,
        Authorization: `Bearer ${jwt ?? env.serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args ?? {}),
    });
    const body = await r.json().catch(() => null);
    if (r.ok) return body;
    if (r.status === 401) throw new Fail("SESSION_EXPIRED", 401);
    if (body?.code === "42501") throw new Fail("NOT_ADMIN", 403);
    if (body?.code === "P0001") throw new Fail(body.message, 400);
    if (body?.code === "23514") throw new Fail("BAD_VALUE", 400);
    console.error("rpc failed", fn, r.status, body?.code, body?.message);
    throw new Fail("SERVER_ERROR", 500);
  }
  const storage = (path: string, init: RequestInit) =>
    fetch(`${env.url}/storage/v1/object/${path}`, {
      ...init,
      headers: { apikey: env.serviceKey, Authorization: `Bearer ${env.serviceKey}`, ...(init.headers ?? {}) },
    });
  async function sign(paths: string[], seconds: number): Promise<Record<string, string>> {
    if (!paths.length) return {};
    const r = await storage(`sign/${BUCKET}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: seconds, paths }),
    });
    if (!r.ok) { console.error("sign failed", r.status); throw new Fail("SERVER_ERROR", 500); }
    const out: Record<string, string> = {};
    for (const x of await r.json()) if (x.signedURL) out[x.path] = `${env.url}/storage/v1${x.signedURL}`;
    return out;
  }
  const removeFile = (path?: string | null) =>
    path ? storage(`${BUCKET}/${path}`, { method: "DELETE" }).catch(() => null) : null;
  async function auth(path: string, body: unknown, jwt?: string, method = "POST") {
    const r = await fetch(`${env.url}/auth/v1/${path}`, {
      method,
      headers: { apikey: env.anonKey, "Content-Type": "application/json", ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
      body: JSON.stringify(body),
    });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
  }
  // Hand out a session only to people in admin_users.
  async function adminSession(b: any) {
    if (!b?.access_token) throw new Fail("LOGIN_FAILED", 401);
    const me = await rpc("admin_whoami", {}, b.access_token);
    return { access_token: b.access_token, refresh_token: b.refresh_token, expires_in: b.expires_in, email: me.email };
  }

  async function withImage(state: any) {
    if (state?.error) throw new Fail(state.error, state.error === "NO_SESSION" ? 401 : 409);
    const { path, ...rest } = state;
    return path ? { ...rest, image: (await sign([path], 1800))[path] } : rest;
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      if (req.method !== "POST") throw new Fail("METHOD", 405);
      const url = new URL(req.url);
      const route = url.pathname.replace(/^.*\/wedding-game\/?/, "");
      const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
      const ipHash = (await sha256(`${ip}|${env.serviceKey}`)).slice(0, 24);
      const limit = async (name: string, max: number, secs: number) => {
        if (!(await rpc("game_rate_ok", { p_key: `${name}:${ipHash}`, p_limit: max, p_seconds: secs })))
          throw new Fail("SLOW_DOWN", 429);
      };
      const body = async () => {
        const t = await req.text();
        if (t.length > 8000) throw new Fail("BAD_REQUEST");
        try { return t ? JSON.parse(t) : {}; } catch { throw new Fail("BAD_REQUEST"); }
      };

      // ───────── guests ─────────
      if (route === "status") return json(await rpc("game_status", {}));
      if (["register", "me", "begin", "complete"].includes(route)) {
        const token = req.headers.get("x-player-token") ?? "";
        if (!/^[0-9a-f]{64}$/.test(token)) throw new Fail("NO_SESSION", 401);
        const h = await sha256(token);
        // Generous on purpose: at the venue all 200 guests may share one Wi-Fi address.
        await limit(route === "register" ? "reg" : "play", route === "register" ? 600 : 6000, 600);
        if (route === "register") {
          const b = await body();
          if (b.website) throw new Fail("BAD_REQUEST"); // honeypot
          const device = (await sha256(`${ip}|${req.headers.get("user-agent") ?? ""}|${env.serviceKey}`)).slice(0, 24);
          return json(await withImage(await rpc("game_register", {
            p_first: String(b.first ?? "").slice(0, 80), p_last: String(b.last ?? "").slice(0, 80),
            p_token_hash: h, p_device_hash: device,
            // pages loaded before the team choice existed send no team
            ...(b.team === undefined ? {} : { p_team: String(b.team).slice(0, 10) }),
          })));
        }
        return json(await withImage(await rpc(`game_${route}`, { p_token_hash: h })));
      }

      // ───────── admin: sign-in ─────────
      if (route === "admin/login") {
        await limit("login", 15, 600);
        const b = await body();
        const r = await auth("token?grant_type=password", { email: String(b.email ?? ""), password: String(b.password ?? "") });
        if (!r.ok) throw new Fail(r.status === 429 ? "SLOW_DOWN" : "LOGIN_FAILED", r.status === 429 ? 429 : 401);
        return json(await adminSession(r.body));
      }
      if (route === "admin/refresh") {
        const r = await auth("token?grant_type=refresh_token", { refresh_token: String((await body()).refresh_token ?? "") });
        if (!r.ok) throw new Fail(r.status >= 500 ? "SERVER_ERROR" : "SESSION_EXPIRED", r.status >= 500 ? 500 : 401);
        return json(await adminSession(r.body));
      }
      if (route === "admin/email-link") {
        await limit("otp", 4, 900);
        const b = await body();
        const r = await auth(`otp?redirect_to=${encodeURIComponent(String(b.redirect ?? ""))}`, { email: String(b.email ?? ""), create_user: false });
        if (r.status === 429) throw new Fail("EMAIL_LIMIT", 429);
        return json({ ok: true }); // never says whether the address exists
      }
      if (route === "admin/verify-link") {
        await limit("login", 15, 600);
        const r = await auth("verify", { type: "magiclink", token_hash: String((await body()).token_hash ?? "") });
        if (!r.ok) throw new Fail("LINK_INVALID", 401);
        return json(await adminSession(r.body));
      }

      // ───────── admin: signed in ─────────
      if (route.startsWith("admin/")) {
        const jwt = req.headers.get("x-admin-token") ?? "";
        if (!jwt) throw new Fail("SESSION_EXPIRED", 401);
        const A = (fn: string, args: unknown = {}) => rpc(fn, args, jwt);
        switch (route.slice(6)) {
          case "whoami": return json(await A("admin_whoami"));
          case "overview": return json(await A("admin_overview"));
          case "players": return json(await A("admin_players"));
          case "images": {
            const list = await A("admin_images");
            const urls = await sign(list.map((i: any) => i.path), 3600);
            return json(list.map(({ path, ...i }: any) => ({ ...i, url: urls[path] })));
          }
          case "image-upload": {
            await A("admin_whoami");
            const bytes = new Uint8Array(await req.arrayBuffer());
            if (bytes.length > 5_000_000) throw new Fail("IMAGE_TOO_BIG");
            const type = sniff(bytes);
            if (!type) throw new Fail("IMAGE_TYPE");
            const path = `${crypto.randomUUID()}.${type[0]}`; // random name: reveals nothing about its type
            const up = await storage(`${BUCKET}/${path}`, {
              method: "POST", headers: { "Content-Type": type[1], "Cache-Control": "max-age=3600" }, body: bytes,
            });
            if (!up.ok) { console.error("upload failed", up.status, await up.text()); throw new Fail("UPLOAD_FAILED", 500); }
            try {
              const q = url.searchParams;
              const saved = await A("admin_image_save", {
                p_id: q.get("id") || null, p_kind: q.get("kind") || "normal", p_path: path, p_bytes: bytes.length,
                p_width: Number(q.get("w")) || null, p_height: Number(q.get("h")) || null,
              });
              await removeFile(saved.old_path);
              return json({ id: saved.id });
            } catch (e) { await removeFile(path); throw e; }
          }
          case "image-kind": { const b = await body(); return json(await A("admin_image_kind", { p_id: b.id, p_kind: b.kind })); }
          case "image-delete": {
            const r = await A("admin_image_delete", { p_id: (await body()).id });
            await removeFile(r.old_path);
            return json({ ok: true });
          }
          case "settings": {
            const b = await body();
            return json(await A("admin_settings", { p_capacity: b.capacity, p_threshold: b.threshold, p_wedding_url: b.wedding_url }));
          }
          case "game": {
            const b = await body();
            return json(await A("admin_game", { p_action: b.action, p_token: b.token ?? null, p_phrase: b.phrase ?? null }));
          }
          case "recover": {
            const token = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join("");
            await A("admin_player_recover", { p_id: (await body()).id, p_token_hash: await sha256(token) });
            return json({ token });
          }
          case "log-export": return json(await A("admin_log_export", { p_kind: String((await body()).kind ?? "") }));
          case "password": {
            await A("admin_whoami");
            const pw = String((await body()).password ?? "");
            if (pw.length < 10) throw new Fail("PASSWORD_SHORT");
            const r = await auth("user", { password: pw }, jwt, "PUT");
            if (!r.ok) throw new Fail("PASSWORD_REJECTED");
            return json({ ok: true });
          }
        }
      }
      throw new Fail("NOT_FOUND", 404);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "SERVER_ERROR" }, 500);
    }
  };
}
