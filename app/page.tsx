"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BUSINESS_NAME } from "@/lib/knowledge";
import { supabase } from "@/lib/supabase";
import { useThread } from "@/lib/useThread";
import { Composer, Thread } from "@/lib/Thread";

const db = () => supabase("customer");
const starters = ["Where is my refund?", "I need to cancel an order", "I can't sign in"];
type Pending = { id: string; body: string; failed: boolean };

export default function CustomerChat() {
  const [id, setId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [thinking, setThinking] = useState(0);
  const [error, setError] = useState("");
  const starting = useRef<Promise<{ conversation: string; user: string }> | null>(null);
  const { conversation, messages, refresh } = useThread(db, id);
  const status = conversation?.status;

  // Returning visitors pick up where they left off.
  useEffect(() => {
    (async () => {
      const { data } = await db().auth.getSession();
      if (data.session) {
        const last = await db().from("conversations").select("id")
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (last.data) setId(last.data.id);
      }
      setReady(true);
    })();
  }, []);

  // Accounts and conversations are created on the first message, not on page view.
  const start = useCallback(() => {
    starting.current ??= (async () => {
      let { data: { session } } = await db().auth.getSession();
      if (!session) {
        const signIn = await db().auth.signInAnonymously();
        if (signIn.error) throw signIn.error;
        session = signIn.data.session!;
      }
      const user = session.user.id;
      const open = await db().from("conversations").select("id").neq("status", "closed").maybeSingle();
      if (open.error) throw open.error;
      let conversation = open.data?.id as string | undefined;
      if (!conversation) {
        const created = await db().from("conversations").insert({ customer_id: user }).select("id").single();
        if (created.error) throw created.error;
        conversation = created.data.id as string;
      }
      setId(conversation);
      return { conversation, user };
    })().catch((e) => { starting.current = null; throw e; });
    return starting.current;
  }, []);

  const askAssistant = async (conversationId: string) => {
    setThinking((n) => n + 1);
    try {
      const { data } = await db().auth.getSession();
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token}` },
        body: JSON.stringify({ conversationId }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setError("We couldn't get a reply. Your message is saved; you can ask for a person below.");
    } finally {
      setThinking((n) => n - 1);
      refresh();
    }
  };

  const send = async (body: string, messageId: string = crypto.randomUUID()) => {
    setError("");
    setPending((p) => [...p.filter((m) => m.id !== messageId), { id: messageId, body, failed: false }]);
    try {
      const { conversation, user } = await start();
      const { error } = await db().from("messages")
        .insert({ id: messageId, conversation_id: conversation, sender: "customer", sender_id: user, body });
      // 23505: an earlier attempt already saved it.
      if (error && error.code !== "23505") throw error;
      await refresh();
      askAssistant(conversation); // the server ignores this unless the AI is handling the chat
    } catch (e) {
      if ((e as { message?: string }).message === "rate_limited") {
        setError("That's a lot of messages at once. Give it a minute, then retry.");
      }
      setPending((p) => p.map((m) => (m.id === messageId ? { ...m, failed: true } : m)));
    }
  };

  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { error } = await db().rpc(name, args);
    if (error) setError("That didn't work. Please try again.");
    refresh();
  };

  const talkToPerson = async () => {
    try {
      const { conversation } = await start();
      await rpc("request_human", { conv: conversation });
    } catch {
      setError("We couldn't connect you. Please try again.");
    }
  };

  const newChat = () => { starting.current = null; setPending([]); setError(""); setId(null); };
  const saved = new Set(messages.map((m) => m.id));
  const unsent = pending.filter((m) => !saved.has(m.id));
  const subtitle = {
    ai: "AI assistant · a person is one tap away",
    waiting: "In line for a teammate",
    human: "You're chatting with a teammate",
    closed: "Chat ended",
  }[status ?? "ai"];

  return (
    <main className="chat">
      <header>
        <div>
          <h1>{BUSINESS_NAME} Help</h1>
          <p>{subtitle}</p>
        </div>
        {(!status || status === "ai") && <button onClick={talkToPerson}>Talk to a person</button>}
        {status && status !== "closed" && status !== "ai" && (
          <button onClick={() => rpc("close_conversation", { conv: id })}>End chat</button>
        )}
      </header>

      <Thread messages={messages} me="customer">
        {ready && !id && unsent.length === 0 && (
          <div className="welcome">
            <h2>Hi there 👋</h2>
            <p>Tell us what's going on. Our AI assistant answers right away and brings in a teammate when needed.</p>
            {starters.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
          </div>
        )}
        {unsent.map((m) => (
          <div key={m.id} className="bubble mine pending">
            {m.body}
            {m.failed ? <button onClick={() => send(m.body, m.id)}>Not sent. Retry</button> : <span className="who">Sending…</span>}
          </div>
        ))}
        {thinking > 0 && status === "ai" && <p className="system">Assistant is typing…</p>}
      </Thread>

      {error && <p className="error" role="alert">{error}</p>}

      {status === "closed" ? (
        <footer className="rating">
          {conversation!.rating ? <p>Thanks for the feedback!</p> : (
            <>
              <p>How did we do?</p>
              <div>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} aria-label={`${n} out of 5`} onClick={() => rpc("rate_conversation", { conv: id, stars: n })}>
                    {["😞", "🙁", "😐", "🙂", "😍"][n - 1]}
                  </button>
                ))}
              </div>
            </>
          )}
          <button className="primary" onClick={newChat}>Start a new chat</button>
        </footer>
      ) : (
        ready && <Composer onSend={send} />
      )}
    </main>
  );
}
