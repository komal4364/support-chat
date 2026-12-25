"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, type Conversation } from "@/lib/supabase";
import { useThread } from "@/lib/useThread";
import { Composer, Thread } from "@/lib/Thread";

const db = () => supabase("agent");
const order = { waiting: 0, human: 1, ai: 2, closed: 3 };
const labels = { waiting: "Waiting", human: "With a teammate", ai: "With AI", closed: "Closed" };

export default function AgentPage() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const { data } = db().auth.onAuthStateChange((_, session) => setUserId(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  if (userId === undefined) return null;
  return userId ? <Inbox userId={userId} /> : <SignIn />;
}

function SignIn() {
  const [error, setError] = useState("");
  return (
    <form
      className="signin"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const { error } = await db().auth.signInWithPassword({
          email: String(form.get("email")),
          password: String(form.get("password")),
        });
        setError(error?.message ?? "");
      }}
    >
      <h1>Team sign in</h1>
      <input name="email" type="email" placeholder="Email" required autoComplete="username" />
      <input name="password" type="password" placeholder="Password" required autoComplete="current-password" />
      <button className="primary">Sign in</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function Inbox({ userId }: { userId: string }) {
  const [isAgent, setIsAgent] = useState<boolean>();
  const [list, setList] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { conversation, messages, refresh } = useThread(db, selected);

  const load = useCallback(async () => {
    const { data } = await db().from("conversations").select("*")
      .neq("status", "closed").order("updated_at").limit(100);
    // Waiting customers first, longest wait at the top.
    if (data) setList((data as Conversation[]).sort((a, b) => order[a.status] - order[b.status]));
  }, []);

  useEffect(() => {
    db().from("agents").select("user_id").eq("user_id", userId).maybeSingle()
      .then(({ data }) => setIsAgent(!!data));
    const channel = db().channel("inbox")
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, load)
      .subscribe((status) => { if (status === "SUBSCRIBED") load(); });
    load();
    return () => { db().removeChannel(channel); };
  }, [userId, load]);

  const run = async (action: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await action;
    setError(!error ? "" : error.message === "already_taken" ? "A teammate already took this chat." : error.message);
    refresh();
    load();
  };

  if (isAgent === false) {
    return (
      <main className="signin">
        <p>This account isn't on the support team.</p>
        <button onClick={() => db().auth.signOut()}>Sign out</button>
      </main>
    );
  }

  const mine = conversation?.status === "human" && conversation.assigned_agent === userId;
  return (
    <main className="inbox">
      <aside>
        <header>
          <h1>Inbox</h1>
          <button onClick={() => db().auth.signOut()}>Sign out</button>
        </header>
        {list.length === 0 && <p className="system">No open chats.</p>}
        {list.map((c) => (
          <button key={c.id} className={`item ${c.id === selected ? "active" : ""}`} onClick={() => { setSelected(c.id); setError(""); }}>
            <strong>Guest {c.id.slice(0, 4)}</strong>
            <span className={`tag ${c.status}`}>{labels[c.status]}</span>
            <small>{c.handoff_reason}</small>
          </button>
        ))}
      </aside>

      {conversation ? (
        <section>
          <header>
            <div>
              <h2>Guest {conversation.id.slice(0, 4)}</h2>
              <p>{labels[conversation.status]}</p>
            </div>
            {(conversation.status === "ai" || conversation.status === "waiting") && (
              <button className="primary" onClick={() => run(db().rpc("claim_conversation", { conv: selected }))}>Take over</button>
            )}
            {conversation.status !== "closed" && (
              <button onClick={() => run(db().rpc("close_conversation", { conv: selected }))}>End chat</button>
            )}
          </header>
          {conversation.handoff_summary && <p className="summary"><strong>Summary: </strong>{conversation.handoff_summary}</p>}
          <Thread messages={messages} me="agent" />
          {error && <p className="error" role="alert">{error}</p>}
          {mine && (
            <Composer
              key={selected}
              onSend={(body) => run(db().from("messages").insert({ conversation_id: selected, sender: "agent", sender_id: userId, body }))}
            />
          )}
        </section>
      ) : (
        <section className="empty"><p>Pick a chat to read it.</p></section>
      )}
    </main>
  );
}
