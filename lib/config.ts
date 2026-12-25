// Everything you are likely to change, set through environment variables (see .env.example).
// NEXT_PUBLIC_ values are sent to the browser and fixed at build time. Never put a secret in one.

const positive = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export const BUSINESS_NAME = process.env.NEXT_PUBLIC_BUSINESS_NAME || "Harbor";
export const BRAND_COLOR = process.env.NEXT_PUBLIC_BRAND_COLOR || "#d9480f";
export const STARTER_QUESTIONS = (
  process.env.NEXT_PUBLIC_STARTER_QUESTIONS || "Where is my refund?|I need to cancel an order|I can't sign in"
).split("|").map((q) => q.trim()).filter(Boolean);

// Server only.
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-6";
export const MAX_AI_REPLIES = positive(process.env.MAX_AI_REPLIES, 30);
export const LLM_HISTORY_CHARS = positive(process.env.LLM_HISTORY_CHARS, 6000);
