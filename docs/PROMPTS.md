# Build this product with an AI coding assistant

A sequence of prompts for [Claude Code](https://claude.com/claude-code) or a similar assistant that
can edit files and run commands. You make the decisions; the assistant does the building.

**How to use it**
1. Start in an empty folder.
2. Paste one prompt at a time, in order.
3. Answer the assistant's questions.
4. Do the **You do** steps yourself.
5. Move on only when the **Check** passes.

Your result will not be identical to this repository, because assistants vary. Use this code
as a reference.

---

## Step 0. Set the rules

```text
We are going to build a customer support chat together, one step at a time. Rules for every step:
- Ask me before any decision that is mine: product behaviour, accounts, cost, publishing.
- Tell me exactly what I must click or type myself, then wait until I say "done".
- Never ask me to paste a key or password into this chat. I will put them in .env.local myself.
- Never put secrets in code, commits or anything sent to the browser.
- Test what you build, and say plainly what you have not tested.
- Ask before you deploy, publish or delete anything.
Confirm you understand, and do nothing else yet.
```

**Check:** the assistant repeats the rules and waits.

## Step 1. Agree on the product

```text
I want a customer support chat web app using Supabase, deployed on Vercel. The bar is an
excellent customer experience. Before writing any code, ask me:
1. Who answers: a person, AI first with handoff to a person, or AI only?
2. Which AI model, and what may it cost?
3. What is the business, and what facts may the assistant state?
Then propose a small first version, listing what is in and what is left out. Wait for my approval.
```

**You do:** answer, and prepare a few real facts (refunds, cancellations, support hours).
**Check:** you have approved a short plan.

## Step 2. Database and access rules

```text
Design the Supabase schema as a migration file. Requirements:
- Customers chat without signing up (anonymous sign-in) and see only their own chat.
- Team members are listed in their own table and can see and take over chats.
- A chat is: AI answering, waiting for a person, with a person, or closed. Customers can rate it.
- State changes happen only through database functions.
- A late AI reply is dropped if a person joined or the customer sent something newer.
- Limit how fast one customer can send messages.
Write tests that try to break these rules, run them without needing my account, and show me results.
```

**Check:** tests pass, including ones where a customer tries to read another chat or pose as staff.

## Step 3. The app

```text
Build the Next.js app:
- Customer chat: starter questions, "Talk to a person" always visible, retry for unsent
  messages, history on return, rating at the end.
- Team inbox at /agent: waiting chats first, with the reason and a summary.
- One server route that gets the AI reply. Any failure must hand the chat to a person.
- Business name, color, starter questions and facts come from environment variables.
Build it, run the type check, and show me screenshots of both pages.
```

**Check:** both pages look right to you.

## Step 4. Connect Supabase

```text
Walk me through creating a Supabase project, one click at a time. Create .env.local with blank
values for me to fill in, and write a command that reports what is still missing without printing
secrets. After I say "done", run it and test the chat against my real database with temporary
data, then delete that data.
```

**You do:** create the project, run the SQL, turn on anonymous sign-ins, create your team login,
and copy the keys into `.env.local`.
**Check:** the setup command reports no failures for Supabase.

## Step 5. Connect the AI model and try to fool it

```text
Connect the AI model we chose. I will put the key in .env.local.
Then test at least 12 questions: ones my facts answer, ones they do not, requests that need an
account lookup, an angry customer, and an attempt to make you promise a discount.
Show me each question and reply in a table. Point out every invented statement, slow reply and
failure, and the server's rate limit. Propose fixes and ask before applying them.
```

**You do:** read every answer. You know your business; the assistant does not.
**Check:** nothing is invented in your test set, and unknown questions reach a person. Small
models can still invent answers later, so keep reviewing real chats.

## Step 6. Use it yourself

```text
Start the app locally and tell me what to open. I will play the customer in one tab and the
agent in another. After each problem I report, fix it and retest.
```

**Check:** you have sent, handed off, taken over, replied, closed and rated a chat in the browser.

## Step 7. Deploy

```text
Get the app ready for Vercel: production build, no secrets in the browser bundle, dependency
audit. Tell me how to sign in to Vercel. Ask before deploying, then test the live site.
```

**You do:** sign in, and approve the deploy.
**Check:** the live site answers a question and hands off another.

## Step 8. Publish the code

```text
Prepare this project for GitHub. Scan every file and the whole history for keys, passwords,
personal details and server addresses, and show me the result. Ask me: public or private,
which license, and which email to use on commits. Push only after I agree.
```

**You do:** create or sign in to your GitHub account.
**Check:** `.env.local` is not in the repository.

## Step 9. Share a demo safely

```text
I want classmates to try it. Create a separate demo team account, never my own. Tell me what
anyone holding that login can see and change, and how to remove it afterwards. Then write a
short message I can send, warning people not to enter personal details.
```

**Check:** you know when you will delete the demo account.

## Step 10. Improve, one thing at a time

```text
Review the app as a demanding customer and as a support agent. List the five improvements that
matter most, with effort for each. Build only the one I choose, test it, and ask before deploying.
```

Good first choices: alert the team when someone is waiting, CAPTCHA, streamed replies, and an
editable knowledge base.

---

## Mistakes we made, so you don't have to
- Keys and a database password were pasted into the chat. Put them in `.env.local`, and replace
  any that you have shared.
- A file's path was pasted into the SQL Editor. Paste the file's **contents**.
- A small model claimed a shipping policy that did not exist. Test with questions your facts
  do not cover.
- A Claude key was accepted but had no credit. Test with a real request.
- Heavy testing hit Supabase's hourly limit for anonymous sign-ins.
