-- When a recording doesn't play, the learner gets its text instead. That is kept per question, because a listening level
-- may only come from what was heard. Nothing is known of the attempts from before this column: they count as heard.
alter table public.attempts add column read_as_text text[] not null default '{}';
comment on column public.attempts.read_as_text is 'Listening items whose text the learner was given in place of the recording. Also in heard: neither can be played again.';
comment on column public.attempts.nclc is 'Worked out at the end, whatever was answered or read. Whether it may be shown is decided in lib/exam/evidence.ts.';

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
