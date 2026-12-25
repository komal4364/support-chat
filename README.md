# Support chat

## Live demo

- Customer chat: https://support-chat-one.vercel.app
- Team inbox (team members only): https://support-chat-one.vercel.app/agent

This is a demo: the policies it quotes are made-up samples. Please don't enter personal or
real order details.

AI answers first; a person can take over the same chat at any time.

New here? Follow the [step-by-step guide (PDF)](docs/build-your-own-support-chat.pdf).

Building it with an AI coding assistant? Use the [prompt sequence](docs/PROMPTS.md).

- `/` customer chat
- `/agent` team inbox
- `lib/knowledge.ts` sample facts the assistant may state (**replace them**, or set `SUPPORT_FACTS`)
- `supabase/migrations/` tables and access rules

## Architecture

![System architecture and stack](docs/architecture.svg)

| Layer | Stack |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, plain CSS |
| Server | One Next.js route, `/api/reply`, with zod validation |
| Data, sign-in, live updates | Supabase: Postgres with row level security, Auth, Realtime |
| AI model | Any OpenAI-compatible server (tested with Qwen2.5-7B-Instruct-AWQ), or Claude |
| Hosting | Vercel (Netlify config included) |
| Tests | Node test runner with PGlite (in-memory Postgres) |

## Call flow

![Call flow from first message to rating](docs/call-flow.svg)

A chat moves from `ai` to `waiting` to `human` to `closed`. A teammate can also take over while
it is still `ai`. A late AI reply is dropped if a person has stepped in or the customer has
sent something newer.

## Setup

### 1. Supabase
1. Create a project at supabase.com.
2. Apply the database, either way:
   - SQL Editor: paste and run `supabase/migrations/20261225000000_init.sql`, or
   - CLI: `npx supabase login`, `npx supabase init`, `npx supabase link --project-ref <ref>`,
     `npx supabase db push`
3. Authentication > Sign In / Providers: turn on **Anonymous sign-ins**.
4. Authentication > Users: add a user with email and password for yourself, then run:
   ```sql
   insert into public.agents (user_id, display_name)
   select id, 'Your name' from auth.users where email = 'you@example.com';
   ```

Later database changes go in a new file in `supabase/migrations/`.

### 2. Run locally
```sh
npm install
cp -n .env.example .env.local   # then fill in the Supabase URL and both keys
npm run check:setup             # says what is still missing
npm run dev
```
**Choosing the model.** To use an OpenAI-compatible server such as Qwen, set `LLM_BASE_URL`
(the address before `/chat/completions`), `LLM_API_KEY` and `LLM_MODEL`; set the same three
on your host. It must support `response_format` with a JSON schema.

Otherwise Claude is used. Either sign in with `ant auth login` (install the CLI first:
`curl -fsSL https://platform.claude.com/install/ant.sh | sh`) or set `ANTHROPIC_API_KEY`.
If Claude Code says its own `/login` is expiring or has ended, run `/login` before going on,
or it can switch to this sign-in without asking, which sends the conversation to your Console
organization and bills it.

Without a working model every chat goes straight to the team inbox.

### 3. Host it (pick one)
Set these in the host's dashboard **before the first build** (Vercel accepts the contents of
`.env.local` pasted into the first variable field):

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` for an OpenAI-compatible server, **or**
  `ANTHROPIC_API_KEY` for Claude

Changing a `NEXT_PUBLIC_` value needs a redeploy.

- **Vercel:** import the GitHub repo at vercel.com, or run `npx vercel`, add the variables,
  then `npx vercel --prod`. No config file needed.
- **Netlify:** import the repo at netlify.com, or run `npx netlify-cli deploy --build --prod`.
  Settings are in `netlify.toml`. AI replies must finish within Netlify's 60 second limit.

After deploying, open the site, send a message, and answer it from `/agent`.

## Settings

Required values are in `.env.example`, followed by optional ones: business name, brand color,
starter questions, facts, Claude model, reply cap and history size. Set them in `.env.local`, or
in your host's dashboard, then restart or redeploy. Never put a secret in a `NEXT_PUBLIC_` value.

The limit of 10 customer messages a minute is in the database migration.

## Before real customers
- Add CAPTCHA to anonymous sign-ins (Supabase supports Turnstile and hCaptcha; the app
  must also pass the token). Messages are limited per visitor, but a script can create many visitors.
- Set a spend limit in the Claude Console.
- Replace the sample facts (`SUPPORT_FACTS` or `lib/knowledge.ts`).

## Checks
```sh
npm test            # database access rules
npm run typecheck
npm run build
```

## Next ideas
1. Notify the team when a customer is waiting, and show an off-hours message with email follow-up.
2. Streamed AI replies.
3. Knowledge base in Supabase, editable from the inbox.
4. Signed-in customers with order context, so the assistant can look things up.
5. Metrics: handoff rate, first response time, satisfaction.
