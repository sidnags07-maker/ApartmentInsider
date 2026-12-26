-- Step 6b: messaging. Read tracking, inbox order, and live delivery.
-- (conversations + messages tables and their security rules already exist from 001.)

-- ---------------------------------------------------------------------
-- 1. When was the last message? Lets the inbox sort newest-first cheaply.
-- ---------------------------------------------------------------------
alter table public.conversations
  add column last_message_at timestamptz not null default now();

-- Users can't UPDATE conversations (no grant), so a trigger that runs with the
-- function owner's rights (security definer) keeps this column current.
create function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.sent_at where id = new.conversation_id;
  return new;
end;
$$;
revoke execute on function public.touch_conversation from public, anon, authenticated;

create trigger on_message_sent
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- ---------------------------------------------------------------------
-- 2. Read tracking: one row per (conversation, user) = "I've read up to here".
--    A separate table, so you can only ever change YOUR read marker,
--    never the other person's.
-- ---------------------------------------------------------------------
create table public.conversation_reads (
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  last_read_at     timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.conversation_reads enable row level security;
grant select, insert, update on public.conversation_reads to authenticated;
grant all on public.conversation_reads to service_role;

create policy "reads: own markers, only in your conversations"
  on public.conversation_reads for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.conversations c
                where c.id = conversation_id
                  and (select auth.uid()) in (c.renter_id, c.owner_id))
  );

-- How many conversations have a message from the OTHER person that I haven't read?
-- security invoker: runs as the caller, so RLS limits it to their own conversations.
create function public.unread_conversation_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.conversations c
  left join public.conversation_reads r
    on r.conversation_id = c.id and r.user_id = (select auth.uid())
  where (select auth.uid()) in (c.renter_id, c.owner_id)
    and exists (
      select 1 from public.messages m
      where m.conversation_id = c.id
        and m.sender_id <> (select auth.uid())
        and m.sent_at > coalesce(r.last_read_at, '-infinity')
    );
$$;
grant execute on function public.unread_conversation_count to authenticated;

-- ---------------------------------------------------------------------
-- 3. Live delivery: stream new messages to browsers (Supabase Realtime).
--    Realtime checks the messages RLS policy for EACH listener, so a message
--    only reaches the two people in that conversation.
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.messages;

notify pgrst, 'reload schema';
