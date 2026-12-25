// Gets one structured reply from a model. Uses an OpenAI-compatible server (such as Qwen)
// when LLM_BASE_URL is set, and Claude otherwise.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CLAUDE_MODEL, LLM_HISTORY_CHARS } from "./config";

export const Reply = z.object({
  reply: z.string().describe("The message shown to the customer"),
  handoff: z.boolean().describe("True if a human teammate should take over"),
  handoff_reason: z.string().describe("A few words for the teammate; empty if no handoff"),
  summary: z.string().describe("The customer's issue and what was tried, for the teammate; empty if no handoff"),
});

export type Turn = { role: "user" | "assistant"; content: string };

// Small self-hosted models have small context windows: keep the newest turns that fit.
function recent(turns: Turn[]) {
  let used = 0;
  let start = turns.length;
  while (start > 0 && (start === turns.length || used + turns[start - 1].content.length <= LLM_HISTORY_CHARS)) {
    used += turns[--start].content.length;
  }
  return turns.slice(start);
}

// Small models invent facts, so this path makes the model decide and cite a numbered fact before
// it writes, and the server rejects answers without one. The model fills properties in this order.
const Grounded = z.object({
  kind: z.enum(["answer", "ask", "handoff"]),
  fact_number: z.number(),
  reply: z.string(), // before the notes: this model tends to stall after an empty string
  handoff_reason: z.string(),
  summary: z.string(),
});

const RULES = `
Fill the fields in this order.
kind: "answer" if one of the Facts answers the question. "ask" only for a greeting, or a message too vague to understand. "handoff" for everything else.
fact_number: for "answer", the number of that fact. Otherwise 0.
Choose "handoff" when the customer wants something done to their own order or account, reports a money problem, or asks about anything the Facts do not mention.

handoff_reason and summary: short notes to your teammate, not to the customer.

Examples:
"Do you have a shop in Paris?" -> handoff (the Facts say nothing about shops)
"Change the address on my order" -> handoff (needs an action)
"Something is wrong" -> ask
"Do you sell phone cases?" -> handoff (a clear question the Facts do not cover, so do not ask a follow-up)
"How do I reset my password?" -> answer
"Is it too late to cancel?" -> answer (give the cancellation fact)`;

const HANDOFF_MESSAGE =
  "I'm sorry for the trouble. I can't sort this one out myself, so I've put you in line for a teammate. They can see this whole chat, so you won't need to repeat yourself.";

// "- first\n- second" becomes "1. first\n2. second".
function numberFacts(system: string) {
  let count = 0;
  const numbered = system.replace(/^- /gm, () => `${++count}. `);
  return { numbered, count };
}

async function ask(system: string, turns: Turn[], temperature: number) {
  const res = await fetch(`${process.env.LLM_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({
      model: process.env.LLM_MODEL,
      max_tokens: 500,
      temperature,
      repetition_penalty: 1.05, // discourages the endless-whitespace failure
      messages: [{ role: "system", content: `${system}\n${RULES}` }, ...recent(turns)],
      response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema: z.toJSONSchema(Grounded) } },
    }),
    signal: AbortSignal.timeout(22_000), // two tries stay under the hosts' 60s limit
  });
  const data = await res.json();
  // Some servers report errors with status 200, so check for an actual answer.
  const choice = data.choices?.[0];
  if (!res.ok || choice?.finish_reason !== "stop") {
    throw new Error(`Model server: ${res.status} ${data.error?.message ?? data.detail ?? choice?.finish_reason}`);
  }
  return Grounded.parse(JSON.parse(choice.message.content));
}

const GREETING = /^(hi|hii+|hello|hey|good (morning|afternoon|evening))( there)?[\s!.]*$/i;

async function openAiCompatible(system: string, turns: Turn[]) {
  if (GREETING.test(turns.at(-1)?.content.trim() ?? "")) {
    return { reply: "Hello! What can I help you with today?", handoff: false, handoff_reason: "", summary: "" };
  }
  const { numbered, count } = numberFacts(system);
  // A second try with a little randomness usually gets past a stuck generation.
  const out = await ask(numbered, turns, 0).catch((error: Error) => {
    if (error.message.includes("429")) throw error; // retrying only burns more of the quota
    return ask(numbered, turns, 0.4);
  });

  const cited = Number.isInteger(out.fact_number) && out.fact_number >= 1 && out.fact_number <= count;
  const handoff =
    out.kind === "handoff" ||
    (out.kind === "answer" && !cited) ||
    (out.kind === "ask" && !out.reply.trim().endsWith("?"));
  return {
    reply: handoff ? HANDOFF_MESSAGE : out.reply,
    handoff,
    handoff_reason: handoff ? out.handoff_reason || "Not covered by the facts" : "",
    summary: handoff ? out.summary : "",
  };
}

async function claude(system: string, turns: Turn[]) {
  const anthropic = new Anthropic({ timeout: 22_000, maxRetries: 1 });
  const response = await anthropic.beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Reply) },
    system,
    messages: turns,
  });
  if (response.stop_reason !== "end_turn" || !response.parsed_output) {
    throw new Error(`No usable reply: ${response.stop_reason}`);
  }
  return response.parsed_output;
}

export async function generateReply(system: string, turns: Turn[]) {
  const out = await (process.env.LLM_BASE_URL ? openAiCompatible : claude)(system, turns);
  if (!out.reply.trim()) throw new Error("Empty reply");
  return { ...out, reply: out.reply.slice(0, 4000) };
}
