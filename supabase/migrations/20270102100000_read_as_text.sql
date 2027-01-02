-- When a recording doesn't play, the learner gets its text instead. That is kept per question, because a listening level
-- may only come from what was heard. Nothing is known of the attempts from before this column: they count as heard.
alter table public.attempts add column read_as_text text[] not null default '{}';
comment on column public.attempts.read_as_text is 'Listening items whose text the learner was given in place of the recording. Also in heard: neither can be played again.';
comment on column public.attempts.nclc is 'Null when the test says nothing about the level, as lib/exam/evidence.ts decides. Attempts finished before read_as_text existed may hold one all the same.';

-- Replaced, not overloaded. The server as it was before calls it without p_failed, which still works.
drop function public.mark_heard(uuid, uuid, text);
-- p_failed: the text is about to be handed out. It is never taken back, whatever is reported later.
-- Returns the same as save_answers.
create function public.mark_heard(p_user uuid, p_attempt uuid, p_item text, p_failed boolean default false) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v attempts;
begin
  select * into v from attempts where id = p_attempt and user_id = p_user for update;
  if not found then return 'missing'; end if;
  if v.finished_at is not null then return 'finished'; end if;
  if p_item <> all (v.heard) then
    update attempts set heard = heard || p_item where id = p_attempt;
  end if;
  if p_failed and v.paper = 'L' and p_item <> all (v.read_as_text) then
    update attempts set read_as_text = read_as_text || p_item where id = p_attempt;
  end if;
  return 'ok';
end $$;
revoke all on function public.mark_heard(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.mark_heard(uuid, uuid, text, boolean) to service_role;

-- As before, but without a level when a text was handed out, which may have happened after the server worked p_nclc out.
-- The attempt is locked here, so no text can come in between.
create or replace function public.finish_attempt(p_user uuid, p_attempt uuid, p_answers jsonb, p_now timestamptz, p_scored jsonb, p_nclc int) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare v attempts; stored jsonb;
begin
  select * into v from attempts where id = p_attempt and user_id = p_user for update;
  if not found then return null; end if;
  if v.finished_at is not null then return '{"closed": true}'; end if;
  perform merge_answers(p_attempt, p_answers);
  select coalesce(jsonb_object_agg(item_id, choice), '{}') into stored
    from responses where attempt_id = p_attempt and choice is not null;
  if stored is distinct from p_scored then
    return jsonb_build_object('closed', false, 'choices', stored);
  end if;
  insert into responses (attempt_id, item_id, choice, correct, answered_at)
    select p_attempt, item, null, false, p_now from unnest(v.item_ids) item
    on conflict (attempt_id, item_id) do nothing;
  update attempts set finished_at = p_now, nclc = case when v.read_as_text = '{}' then p_nclc end where id = p_attempt;
  return '{"closed": true}';
end $$;
