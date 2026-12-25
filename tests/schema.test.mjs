// Runs the migration in an in-memory Postgres with a minimal stand-in for Supabase,
// then checks the access rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const alice = "00000000-0000-0000-0000-00000000000a";
const bob = "00000000-0000-0000-0000-00000000000b";
const sam = "00000000-0000-0000-0000-00000000000c";

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to authenticated, service_role;
  create publication supabase_realtime;
`);
await db.exec(await readFile(new URL("../supabase/migrations/20261225000000_init.sql", import.meta.url), "utf8"));
await db.exec(`
  insert into auth.users values ('${alice}'), ('${bob}'), ('${sam}');
  insert into public.agents values ('${sam}', 'Sam');
`);

async function as(uid, sql, params) {
  await db.exec(`reset role; set test.uid = '${uid}'; set role authenticated;`);
  return (await db.query(sql, params)).rows;
}
async function asServer(sql, params) {
  await db.exec("reset role; set role service_role;");
  return (await db.query(sql, params)).rows;
}
const send = (uid, conv, sender, body = "hello") =>
  as(uid, "insert into messages (conversation_id, sender, sender_id, body) values ($1,$2,$3,$4) returning id", [conv, sender, uid, body]);
const reply = async (conv, answering, handoff = false) =>
  (await asServer("select post_ai_reply($1,$2,'hi',$3,'why','sum') as ok", [conv, answering, handoff]))[0].ok;

const [{ id: conv }] = await as(alice, "insert into conversations (customer_id) values ($1) returning id", [alice]);

test("customers only see their own chat", async () => {
  await send(alice, conv, "customer");
  assert.equal((await as(bob, "select * from conversations")).length, 0);
  assert.equal((await as(bob, "select * from messages")).length, 0);
  assert.equal((await as(sam, "select * from conversations")).length, 1);
});

test("customers cannot impersonate or change state directly", async () => {
  await assert.rejects(send(alice, conv, "ai"));
  await assert.rejects(send(alice, conv, "agent"));
  await assert.rejects(send(bob, conv, "customer"));
  await assert.rejects(as(alice, "update conversations set status = 'human'"));
  await assert.rejects(as(alice, "select post_ai_reply($1,$1,'x',false,'','')", [conv]));
  await assert.rejects(as(alice, "select claim_conversation($1)", [conv]));
});

test("a stale AI reply is dropped", async () => {
  const [{ id: older }] = await send(alice, conv, "customer", "first");
  const [{ id: newer }] = await send(alice, conv, "customer", "second");
  assert.equal(await reply(conv, older), false);
  assert.equal(await reply(conv, newer), true);
  assert.equal(await reply(conv, newer), false, "no double reply");
});

test("handoff, takeover, close and rating", async () => {
  const [{ id }] = await send(alice, conv, "customer", "I need help");
  assert.equal(await reply(conv, id, true), true);
  await assert.rejects(send(sam, conv, "agent"), "must claim first");
  await as(sam, "select claim_conversation($1)", [conv]);
  await assert.rejects(as(sam, "select claim_conversation($1)", [conv]), /already_taken/);
  await send(sam, conv, "agent", "Hi, Sam here");
  assert.equal(await reply(conv, id), false, "AI stays quiet once a person joins");

  await as(bob, "select close_conversation($1)", [conv]);
  assert.equal((await as(alice, "select status from conversations"))[0].status, "human");
  await as(sam, "select close_conversation($1)", [conv]);
  await assert.rejects(send(alice, conv, "customer"));
  await as(alice, "select rate_conversation($1, 5)", [conv]);
  assert.equal((await as(alice, "select rating from conversations"))[0].rating, 5);
});

test("customers are rate limited", async () => {
  const [{ id }] = await as(bob, "insert into conversations (customer_id) values ($1) returning id", [bob]);
  for (let i = 0; i < 10; i++) await send(bob, id, "customer");
  await assert.rejects(send(bob, id, "customer"), /rate_limited/);
});
