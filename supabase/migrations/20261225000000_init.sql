-- Initial schema. Apply once: `supabase db push`, or paste into the SQL editor.

create table public.agents (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users on delete cascade,
  status text not null default 'ai' check (status in ('ai', 'waiting', 'human', 'closed')),
  assigned_agent uuid references public.agents,
  handoff_reason text,
  handoff_summary text,
  rating smallint check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_open_conversation on public.conversations (customer_id) where status <> 'closed';

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  conversation_id uuid not null references public.conversations on delete cascade,
  sender text not null check (sender in ('customer', 'ai', 'agent', 'system')),
  sender_id uuid,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index messages_by_conversation on public.messages (conversation_id, seq);

create function public.is_agent() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.agents where user_id = auth.uid());
$$;

-- Bumps the conversation and caps how fast one customer can send (protects the AI bill).
create function public.on_message_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sender = 'customer' and (
    select count(*) from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where c.customer_id = new.sender_id and m.sender = 'customer'
      and m.created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'rate_limited';
  end if;
  update public.conversations set updated_at = now() where id = new.conversation_id;
  return new;
end $$;
create trigger messages_before_insert before insert on public.messages
  for each row execute function public.on_message_insert();

-- Permissions: start from nothing, then grant the minimum.
alter table public.agents enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

revoke all on public.agents, public.conversations, public.messages from anon, authenticated;
grant select on public.agents, public.conversations, public.messages to authenticated;
grant insert (customer_id) on public.conversations to authenticated;
grant insert (id, conversation_id, sender, sender_id, body) on public.messages to authenticated;
grant all on public.agents, public.conversations, public.messages to service_role;

create policy read_own_agent_row on public.agents for select to authenticated
  using (user_id = auth.uid());

create policy read_conversations on public.conversations for select to authenticated
  using (customer_id = auth.uid() or public.is_agent());

create policy start_conversation on public.conversations for insert to authenticated
  with check (customer_id = auth.uid());

create policy read_messages on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id));

create policy customer_sends on public.messages for insert to authenticated
  with check (
    sender = 'customer' and sender_id = auth.uid() and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.customer_id = auth.uid() and c.status <> 'closed'
    )
  );

create policy agent_sends on public.messages for insert to authenticated
  with check (
    sender = 'agent' and sender_id = auth.uid() and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.status = 'human' and c.assigned_agent = auth.uid()
    )
  );

-- State changes go through these functions only.
create function public.request_human(conv uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations
    set status = 'waiting', handoff_reason = 'Customer asked for a person', updated_at = now()
    where id = conv and customer_id = auth.uid() and status = 'ai';
  if found then
    insert into public.messages (conversation_id, sender, body)
      values (conv, 'system', 'You''re in line for a teammate. They can see this whole chat, so no need to repeat yourself.');
  end if;
end $$;

create function public.claim_conversation(conv uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare agent_name text;
begin
  select display_name into agent_name from public.agents where user_id = auth.uid();
  if agent_name is null then raise exception 'not_an_agent'; end if;
  update public.conversations
    set status = 'human', assigned_agent = auth.uid(), updated_at = now()
    where id = conv and status in ('ai', 'waiting');
  if not found then raise exception 'already_taken'; end if;
  insert into public.messages (conversation_id, sender, body)
    values (conv, 'system', agent_name || ' joined the chat.');
end $$;

create function public.close_conversation(conv uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set status = 'closed', updated_at = now()
    where id = conv and status <> 'closed'
      and (customer_id = auth.uid() or public.is_agent());
  if found then
    insert into public.messages (conversation_id, sender, body)
      values (conv, 'system', 'This chat has ended.');
  end if;
end $$;

create function public.rate_conversation(conv uuid, stars int) returns void
language sql security definer set search_path = '' as $$
  update public.conversations set rating = stars
    where id = conv and customer_id = auth.uid() and status = 'closed';
$$;

-- Server only. Drops the reply if a person stepped in or the customer sent something newer.
create function public.post_ai_reply(
  conv uuid, answering uuid, reply text, handoff boolean, reason text, summary text
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.conversations where id = conv and status = 'ai' for update;
  if not found then return false; end if;
  if answering is distinct from (
    select id from public.messages where conversation_id = conv and sender <> 'system'
    order by seq desc limit 1
  ) then return false; end if;

  insert into public.messages (conversation_id, sender, body) values (conv, 'ai', reply);
  if handoff then
    update public.conversations
      set status = 'waiting', handoff_reason = reason, handoff_summary = summary
      where id = conv;
  end if;
  return true;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_agent(), public.request_human(uuid), public.claim_conversation(uuid),
  public.close_conversation(uuid), public.rate_conversation(uuid, int)
  to authenticated;
grant execute on function public.post_ai_reply(uuid, uuid, text, boolean, text, text) to service_role;

-- Live updates (row level security still applies).
alter publication supabase_realtime add table public.conversations, public.messages;
