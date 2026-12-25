import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BUSINESS_NAME, MAX_AI_REPLIES } from "@/lib/config";
import { KNOWLEDGE } from "@/lib/knowledge";
import { generateReply, Reply, type Turn } from "@/lib/llm";

export const maxDuration = 60;

const Body = z.object({ conversationId: z.uuid() });
const SYSTEM = `You are the first-line support assistant for ${BUSINESS_NAME}. You are an AI and say so if asked.

Write like a warm, capable host: acknowledge how the customer feels when it matters, answer directly, keep it to a few short sentences, and use plain text without markdown.

State only what the facts below support. You cannot look up accounts or orders, issue refunds, or change anything, so never say or imply that you did. If you need a detail to understand the problem, ask one question.

Set handoff to true when the customer asks for a person, is upset or repeating themselves, needs an action or account lookup, raises safety, fraud, legal or billing disputes, or asks something the facts don't cover. When you hand off, tell them a teammate will pick up this same chat, without promising how soon.

Facts:
${KNOWLEDGE}`;

const fallback: z.infer<typeof Reply> = {
  reply: "Sorry, I couldn't work that one out. I've put you in line for a teammate, who can see this whole chat.",
  handoff: true,
  handoff_reason: "Assistant could not answer",
  summary: "",
};

async function generate(turns: Turn[]) {
  try {
    return await generateReply(SYSTEM, turns);
  } catch (error) {
    // Never leave a customer hanging: any failure becomes a handoff.
    console.error("Assistant failed:", error);
    return fallback;
  }
}

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!token || !body.success) return Response.json({ error: "bad request" }, { status: 400 });
  const { conversationId } = body.data;

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const conversation = await db.from("conversations").select("customer_id, status").eq("id", conversationId).maybeSingle();
  if (conversation.data?.customer_id !== user.id) return Response.json({ error: "not found" }, { status: 404 });
  if (conversation.data.status !== "ai") return Response.json({ posted: false });

  const history = await db.from("messages").select("id, sender, body")
    .eq("conversation_id", conversationId).neq("sender", "system").order("seq", { ascending: false }).limit(40);
  if (history.error) return Response.json({ error: "database" }, { status: 500 });
  const latest = history.data[0];
  if (latest?.sender !== "customer") return Response.json({ posted: false });

  const turns: Turn[] = history.data.reverse().map((m) => ({
    role: m.sender === "customer" ? "user" : "assistant",
    content: m.body,
  }));
  while (turns[0]?.role === "assistant") turns.shift();

  // Counted over the whole conversation, not just the history sent to the model.
  const counted = await db.from("messages").select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId).eq("sender", "ai");
  const aiReplies = counted.count ?? 0;
  const out = aiReplies >= MAX_AI_REPLIES ? { ...fallback, handoff_reason: "Long conversation" } : await generate(turns);

  const posted = await db.rpc("post_ai_reply", {
    conv: conversationId,
    answering: latest.id,
    reply: out.reply,
    handoff: out.handoff,
    reason: out.handoff_reason,
    summary: out.summary,
  });
  if (posted.error) return Response.json({ error: "database" }, { status: 500 });
  return Response.json({ posted: posted.data });
}
