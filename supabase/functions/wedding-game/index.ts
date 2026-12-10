import { createHandler } from "./handler.ts";

// These three are injected by Supabase automatically; nothing to configure.
Deno.serve(createHandler({
  url: Deno.env.get("SUPABASE_URL")!,
  anonKey: Deno.env.get("SUPABASE_ANON_KEY")!,
  serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
}));
