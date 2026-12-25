"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Message } from "./supabase";

const names = { customer: "Customer", ai: "AI assistant", agent: "Teammate", system: "" };

export function Thread({ messages, me, children }: { messages: Message[]; me: "customer" | "agent"; children?: ReactNode }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length, children]);

  return (
    <div className="thread" role="log" aria-live="polite">
      {messages.map((m) =>
        m.sender === "system" ? (
          <p key={m.id} className="system">{m.body}</p>
        ) : (
          <div key={m.id} className={`bubble ${m.sender === me ? "mine" : "theirs"}`}>
            {m.sender !== me && <span className="who">{names[m.sender]}</span>}
            {m.body}
          </div>
        ),
      )}
      {children}
      <div ref={end} />
    </div>
  );
}

export function Composer({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  const submit = () => {
    if (!text.trim()) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea
        aria-label="Message"
        placeholder="Write a message"
        rows={1}
        maxLength={4000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <button className="primary" disabled={!text.trim()}>Send</button>
    </form>
  );
}
