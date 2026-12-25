// Reports what is still missing before the app can work. Prints no secrets.
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
let failed = false;
const ok = (text) => console.log(`ok    ${text}`);
const fail = (text, fix) => { failed = true; console.log(`FAIL  ${text}\n      -> ${fix}`); };

async function checkSupabase() {
  const missing = Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicKey,
    SUPABASE_SECRET_KEY: secretKey,
  }).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) return fail(`Missing: ${missing.join(", ")}`, "Fill them in .env.local (Supabase > Project Settings).");
  if (publicKey.startsWith("sb_secret_") || publicKey === secretKey) {
    return fail("The public key is a secret key", "It is sent to browsers. Use the publishable key, and rotate the secret one if it was deployed.");
  }

  let settings;
  try {
    const res = await fetch(new URL("/auth/v1/settings", url), { headers: { apikey: publicKey } });
    if (!res.ok) return fail(`Supabase rejected the publishable key (${res.status})`, "Check the URL and key belong to the same project.");
    settings = await res.json();
  } catch {
    return fail("Cannot reach Supabase", "Check NEXT_PUBLIC_SUPABASE_URL.");
  }
  ok("Supabase reachable, publishable key accepted");
  if (settings.external?.anonymous_users) ok("Anonymous sign-ins enabled");
  else fail("Anonymous sign-ins are off", "Supabase > Authentication > Sign In / Providers.");

  // This script never opens a live connection; the stub lets the client start on Node 20.
  const db = createClient(url, secretKey, { auth: { persistSession: false }, realtime: { transport: class {} } });
  const agents = await db.from("agents").select("user_id");
  if (agents.error) return fail(`Cannot read tables: ${agents.error.message}`, "Apply supabase/migrations, and check SUPABASE_SECRET_KEY.");
  const nil = "00000000-0000-0000-0000-000000000000";
  const probe = await db.rpc("post_ai_reply", { conv: nil, answering: nil, reply: "x", handoff: false, reason: "", summary: "" });
  if (probe.error) return fail(`Database functions unavailable: ${probe.error.message}`, "Apply supabase/migrations.");
  ok("Tables and functions present, secret key accepted");
  if (agents.data.length) ok(`${agents.data.length} team member(s)`);
  else fail("No team members yet", "See README, step 1.");
}

// A tiny real request, so a wrong key, address or empty balance shows up here.
async function checkModel() {
  const { LLM_BASE_URL: base, LLM_API_KEY: key, LLM_MODEL: model } = process.env;
  try {
    if (base) {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: "user", content: "Say ok" }] }),
        signal: AbortSignal.timeout(20_000),
      });
      const data = await res.json();
      if (!data.choices?.length) throw new Error(`${res.status} ${data.error?.message ?? data.detail}`);
      ok(`${model} answers requests`);
      if (base.startsWith("http://")) console.log("note  The model server uses plain http: chats and the key travel unencrypted.");
    } else {
      await new Anthropic({ maxRetries: 1, timeout: 15_000 }).messages.create({
        model: process.env.CLAUDE_MODEL || "claude-opus-5-6",
        max_tokens: 16,
        output_config: { effort: "low" },
        messages: [{ role: "user", content: "Say ok" }],
      });
      ok("Claude answers requests");
    }
  } catch (error) {
    fail(`Model unavailable: ${error.message}`, "Check the model settings in .env.local. Until then every chat goes to the team.");
  }
}

await checkSupabase();
await checkModel();
process.exit(failed ? 1 : 0);
