# Redraws docs/architecture.svg and docs/call-flow.svg:  python3 scripts/draw-diagrams.py
from html import escape
from pathlib import Path

INK, MUTED, BRAND, LINE, SOFT = "#222", "#666", "#b23a0b", "#bbb", "#f6f4f2"

def text(x, y, s, size=13, color=INK, weight=400, anchor="middle"):
    return f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}" text-anchor="{anchor}">{escape(s)}</text>'

def box(x, y, w, h, title, lines):
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{SOFT}" stroke="{LINE}"/>',
           text(x + w / 2, y + 26, title, 15, BRAND, 700)]
    out += [text(x + w / 2, y + 48 + i * 18, s, 12) for i, s in enumerate(lines)]
    return "".join(out)

def arrow(x1, y1, x2, y2, dashed=False, both=False):
    dash = ' stroke-dasharray="6 4"' if dashed else ""
    start = ' marker-start="url(#a)"' if both else ""
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{INK}" stroke-width="1.3" marker-end="url(#a)"{start}{dash}/>'

def save(name, w, h, parts):
    head = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            'font-family="-apple-system, Helvetica, Arial, sans-serif">'
            '<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M0 0L10 5L0 10z" fill="{INK}"/></marker></defs><rect width="{w}" height="{h}" fill="#fff"/>')
    Path(f"docs/{name}.svg").write_text(head + "".join(parts) + "</svg>\n")

save("architecture", 760, 520, [
    box(430, 20, 300, 100, "Customer chat", ["Next.js 16, React 19, TypeScript", "supabase-js, publishable key"]),
    box(30, 20, 300, 100, "Team inbox  /agent", ["Same stack", "Email and password sign-in"]),
    box(30, 215, 300, 130, "Supabase", ["Auth: anonymous and team sign-in", "Postgres: row level security, functions", "Realtime: live updates", "Trigger: 10 messages a minute"]),
    box(430, 215, 300, 130, "Server route  /api/reply", ["Next.js on Vercel (or Netlify)", "Holds the secret and model keys", "zod checks input and model output", "Any failure hands off to a person"]),
    box(430, 410, 300, 90, "AI model", ["Qwen2.5-7B (OpenAI-compatible)", "or Claude"]),
    arrow(150, 121, 150, 214, both=True), text(160, 165, "claim, reply,", 12, MUTED, anchor="start"), text(160, 181, "close, live updates", 12, MUTED, anchor="start"),
    arrow(470, 121, 300, 214, both=True), text(410, 174, "sign-in, messages,", 12, MUTED, anchor="start"), text(410, 190, "live updates", 12, MUTED, anchor="start"),
    arrow(600, 121, 600, 214, dashed=True), text(610, 170, "“please reply”", 12, MUTED, anchor="start"),
    arrow(429, 280, 331, 280, both=True), text(380, 270, "read, save", 12, MUTED),
    arrow(580, 346, 580, 409, both=True), text(590, 382, "facts + chat / decision", 12, MUTED, anchor="start"),
])

columns = {"C": (90, "Customer"), "S": (300, "Supabase"), "A": (500, "/api/reply"), "M": (660, "AI model"), "T": (830, "Team")}
steps = [
    ("AI answers first", None),
    ("C", "S", "anonymous sign-in (first message only)"),
    ("C", "S", "create chat, save message"),
    ("C", "A", "chat id + access token"),
    ("A", "S", "verify user, load history"),
    ("A", "M", "facts + history"),
    ("M", "A", "answer, ask or hand off"),
    ("A", "S", "post_ai_reply()"),
    ("S", "C", "reply appears live"),
    ("A person takes over (handoff, or “Talk to a person”)", None),
    ("S", "T", "chat shows as Waiting"),
    ("T", "S", "claim_conversation()"),
    ("T", "S", "teammate replies"),
    ("S", "C", "reply appears live"),
    ("Wrap up", None),
    ("T", "S", "close_conversation()"),
    ("C", "S", "rate_conversation()"),
]
parts, y, n = [], 70, 0
body = []
for step in steps:
    if step[1] is None:
        body.append(f'<rect x="20" y="{y - 4}" width="880" height="24" rx="6" fill="{SOFT}"/>' + text(32, y + 13, step[0], 13, BRAND, 700, "start"))
        y += 48
        continue
    a, b, label = step
    n += 1
    x1, x2 = columns[a][0], columns[b][0]
    body.append(arrow(x1, y, x2 + (-2 if x2 > x1 else 2), y))
    body.append(text((x1 + x2) / 2, y - 7, f"{n}. {label}", 12))
    y += 38
for x, name in columns.values():
    parts.append(f'<line x1="{x}" y1="48" x2="{x}" y2="{y - 10}" stroke="{LINE}" stroke-dasharray="3 5"/>')
    parts.append(f'<rect x="{x - 62}" y="14" width="124" height="34" rx="8" fill="{SOFT}" stroke="{LINE}"/>' + text(x, 36, name, 14, INK, 700))
save("call-flow", 920, y + 6, parts + body)
