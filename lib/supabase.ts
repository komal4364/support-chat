import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const clients = new Map<string, SupabaseClient>();

// Customers and agents keep separate sessions, so both can be open in one browser.
export function supabase(role: "customer" | "agent"): SupabaseClient {
  let client = clients.get(role);
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { storageKey: `support-${role}` } },
    );
    clients.set(role, client);
  }
  return client;
}

export type Conversation = {
  id: string;
  status: "ai" | "waiting" | "human" | "closed";
  assigned_agent: string | null;
  handoff_reason: string | null;
  handoff_summary: string | null;
  rating: number | null;
  updated_at: string;
};

export type Message = {
  id: string;
  seq: number;
  sender: "customer" | "ai" | "agent" | "system";
  body: string;
  created_at: string;
};
