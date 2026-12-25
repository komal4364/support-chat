"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Conversation, Message } from "./supabase";

// Loads one conversation and keeps it live.
export function useThread(db: () => SupabaseClient, id: string | null) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  const refresh = useCallback(async () => {
    if (!id) return;
    const [c, m] = await Promise.all([
      db().from("conversations").select("*").eq("id", id).single(),
      db().from("messages").select("*").eq("conversation_id", id).order("seq"),
    ]);
    if (c.data) setConversation(c.data);
    if (m.data) setMessages(m.data);
  }, [db, id]);

  useEffect(() => {
    setConversation(null);
    setMessages([]);
    if (!id) return;
    const client = db();
    const channel = client
      .channel(`thread-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${id}` }, refresh)
      // Fetch after subscribing (and after reconnects) so nothing slips through the gap.
      .subscribe((status) => { if (status === "SUBSCRIBED") refresh(); });
    refresh();
    return () => { client.removeChannel(channel); };
  }, [db, id, refresh]);

  // Ignore a previous thread's data while switching.
  return {
    conversation: conversation?.id === id ? conversation : null,
    messages: conversation?.id === id ? messages : [],
    refresh,
  };
}
