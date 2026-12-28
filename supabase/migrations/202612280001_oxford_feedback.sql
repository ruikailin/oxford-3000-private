-- Oxford 3000: anonymous, write-only private feedback inbox.
-- Apply in the existing project's SQL editor / migration tooling before publishing the homepage.
-- No changes to learning_records or authentication.
begin;

create table public.oxford_feedback (
  id uuid primary key,
  created_at timestamptz not null default now(),
  category text not null check (category in ('error','suggestion','technical','experience','other')),
  error_type text check (error_type in ('spelling','definition','pronunciation','example','illustration','level','audio','page','other')),
  related_word text check (char_length(related_word) <= 80),
  nickname text check (char_length(nickname) <= 80),
  email text check (char_length(email) <= 254),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  status text not null default 'pending' check (status in ('pending','reviewing','in_progress','resolved')),
  check ((category = 'error' and error_type is not null) or (category <> 'error' and error_type is null))
);
create index oxford_feedback_created_at_idx on public.oxford_feedback (created_at desc);
alter table public.oxford_feedback enable row level security;
-- Deliberately no policies for website visitors; all direct read/write access denied.
revoke all on table public.oxford_feedback from public, anon, authenticated;

-- Keep the privileged implementation out of the exposed API schema.
create schema oxford_feedback_private;
revoke all on schema oxford_feedback_private from public, anon, authenticated;
grant usage on schema oxford_feedback_private to anon, authenticated;

-- Only the narrow, validated submission operation can access the inbox.
-- A supplied UUID makes network retries safe. No row contents are returned.
create function oxford_feedback_private.submit_validated(
  p_id uuid,
  p_category text,
  p_error_type text,
  p_word text,
  p_name text,
  p_email text,
  p_message text,
  p_website text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_word text := nullif(pg_catalog.btrim(p_word), '');
  v_name text := nullif(pg_catalog.btrim(p_name), '');
  v_email text := nullif(pg_catalog.btrim(p_email), '');
  v_type text := nullif(pg_catalog.btrim(p_error_type), '');
  v_message text := nullif(pg_catalog.btrim(p_message), '');
begin
  if p_id is null or
     p_category is null or p_category not in ('error','suggestion','technical','experience','other') or
     v_message is null or pg_catalog.char_length(v_message) > 2000 or
     pg_catalog.char_length(v_word) > 80 or
     pg_catalog.char_length(v_name) > 80 or
     pg_catalog.char_length(v_email) > 254 or
     (v_email is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') or
     (p_category = 'error' and (v_type is null or v_type not in ('spelling','definition','pronunciation','example','illustration','level','audio','page','other'))) or
     (p_category <> 'error' and v_type is not null) or
     coalesce(pg_catalog.btrim(p_website), '') <> ''
  then
    return 'invalid';
  end if;

  -- Serialize feedback writes only. Bound the volume of anonymous submissions
  -- without collecting IP addresses or requiring users to register.
  perform pg_catalog.pg_advisory_xact_lock(30006001);
  if exists (select 1 from public.oxford_feedback where id = p_id) then
    return 'received';
  end if;
  if (select count(*) from public.oxford_feedback
        where created_at >= pg_catalog.now() - interval '1 minute') >= 25
     or (select count(*) from public.oxford_feedback
        where created_at >= pg_catalog.now() - interval '1 day') >= 500 then
    return 'rate_limited';
  end if;

  insert into public.oxford_feedback (id, category, error_type, related_word, nickname, email, message)
  values (p_id, p_category, v_type, v_word, v_name, v_email, v_message)
  on conflict (id) do nothing;
  return 'received';
end;
$$;

revoke all on function oxford_feedback_private.submit_validated(uuid,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function oxford_feedback_private.submit_validated(uuid,text,text,text,text,text,text,text) to anon, authenticated;

-- Public RPC itself runs with caller permissions; the private implementation
-- has only the fixed, validated write path above, and is not exposed by PostgREST.
create function public.submit_oxford_feedback(
  p_id uuid, p_category text, p_error_type text, p_word text,
  p_name text, p_email text, p_message text, p_website text
) returns text
language sql
security invoker
set search_path = ''
as $wrapper$
  select oxford_feedback_private.submit_validated(
    p_id, p_category, p_error_type, p_word, p_name, p_email, p_message, p_website
  );
$wrapper$;
revoke all on function public.submit_oxford_feedback(uuid,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_oxford_feedback(uuid,text,text,text,text,text,text,text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;

-- Admin review (project dashboard or SQL editor with authorized administrator access):
-- select created_at, category, error_type, related_word, nickname, email, message, status, id
-- from public.oxford_feedback order by created_at desc;
