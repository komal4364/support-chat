// Fail a hosted build early: these values are baked into the browser bundle at build time.
if (process.env.VERCEL || process.env.NETLIFY) {
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"]
    .filter((name) => !process.env[name]);
  const { LLM_BASE_URL, LLM_API_KEY, LLM_MODEL, ANTHROPIC_API_KEY } = process.env;
  if (LLM_BASE_URL) {
    if (!LLM_API_KEY) missing.push("LLM_API_KEY");
    if (!LLM_MODEL) missing.push("LLM_MODEL");
  } else if (!ANTHROPIC_API_KEY) {
    missing.push("LLM_BASE_URL (or ANTHROPIC_API_KEY)");
  }
  if (missing.length) throw new Error(`Set these environment variables, then redeploy: ${missing.join(", ")}`);
}

// Stops other sites from embedding the chat or inbox to trick people into clicking.
const headers = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

export default {
  devIndicators: false,
  turbopack: { root: import.meta.dirname },
  headers: async () => [{ source: "/:path*", headers }],
};
