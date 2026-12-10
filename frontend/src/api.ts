import { API } from "./config";
export class ApiError extends Error { constructor(public code: string) { super(code); } }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** POST with timeout; retries only on network/server trouble (all guest calls are safe to repeat). */
export async function post(route: string, opt: { body?: unknown; raw?: Blob; headers?: Record<string, string>; tries?: number; ms?: number } = {}): Promise<any> {
  const tries = opt.tries ?? 1;
  for (let n = 1; ; n++) {
    let code = "OFFLINE";
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), opt.ms ?? 15000);
    try {
      const r = await fetch(`${API}/${route}`, { method: "POST", headers: opt.headers, signal: ctl.signal,
        body: opt.raw ?? (opt.body === undefined ? undefined : JSON.stringify(opt.body)) });
      const d = await r.json().catch(() => null);
      if (r.ok && d) return d;
      code = d?.error ?? "SERVER_ERROR";
      if (r.status < 500) throw new ApiError(code);
    } catch (e) { if (e instanceof ApiError) throw e; }
    finally { clearTimeout(timer); }
    if (n >= tries) throw new ApiError(code);
    await sleep(700 * n + Math.random() * 500);
  }
}
