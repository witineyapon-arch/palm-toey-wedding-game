// Public address of the game's backend. Not a secret: it holds no key.
export const API = (import.meta.env.VITE_API_BASE || "https://ebbnmgngfufrdjkkmhnx.supabase.co/functions/v1/wedding-game").replace(/\/$/, "");
