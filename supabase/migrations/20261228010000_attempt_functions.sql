-- Saving, marking as heard and finishing. Each function locks the attempt's row first, so
-- overlapping requests run one after another and a finished attempt never changes.
-- Only the server may call them: they trust the user id and the original option numbers they get.

-- How often the learner had changed this answer. It orders answers, because device clocks can't.
alter table public.responses add column rev int not null default 0;

-- p_answers: [{"item_id", "choice", "answered_at", "rev"}]. The highest rev wins; an equal or lower one
-- changes nothing. Of two with the same rev in one request, the first wins. The caller must hold the attempt's lock.
create function public.merge_answers(p_attempt uuid, p_answers jsonb) returns void
language sql set search_path = public, pg_temp as $$
  insert into responses as r (attempt_id, item_id, choice, correct, answered_at, rev)
  select distinct on (a.item_id)
    p_attempt, a.item_id, a.choice, coalesce(a.choice = 0, false), a.answered_at, a.rev -- option 0 is the right one
  from rows from (jsonb_to_recordset(p_answers) as (item_id text, choice smallint, answered_at timestamptz, rev int))
    with ordinality as a (item_id, choice, answered_at, rev, place)
  order by a.item_id, a.rev desc, a.place
  on conflict (attempt_id, item_id) do update
    set choice = excluded.choice, correct = excluded.correct, answered_at = excluded.answered_at, rev = excluded.rev
    where excluded.rev > r.rev
$$;

-- Returns 'ok', 'finished' or 'missing' (also when the attempt is another user's).
create function public.save_answers(p_user uuid, p_attempt uuid, p_answers jsonb, p_index int) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v attempts;
begin
  select * into v from attempts where id = p_attempt and user_id = p_user for update;
  if not found then return 'missing'; end if;
  if v.finished_at is not null then return 'finished'; end if;
  perform merge_answers(p_attempt, p_answers);
  -- A listening test only moves forward, so a late retry must not move the learner back.
  update attempts set current_index = greatest(current_index, p_index) where id = p_attempt;
  return 'ok';
end $$;

-- Returns the same as save_answers.
create function public.mark_heard(p_user uuid, p_attempt uuid, p_item text) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v attempts;
begin
  select * into v from attempts where id = p_attempt and user_id = p_user for update;
  if not found then return 'missing'; end if;
  if v.finished_at is not null then return 'finished'; end if;
  if p_item <> all (v.heard) then
    update attempts set heard = heard || p_item where id = p_attempt;
  end if;
  return 'ok';
end $$;

-- Merges the last answers and closes the attempt, but only if p_scored ({"l1": 0}, blanks left out)
-- is exactly what is then stored: p_nclc was worked out from it. Otherwise the attempt stays open and
-- the stored choices are returned, to be scored for another call.
-- Returns {"closed": true}, {"closed": false, "choices": {...}}, or null when missing.
create function public.finish_attempt(p_user uuid, p_attempt uuid, p_answers jsonb, p_now timestamptz, p_scored jsonb, p_nclc int) returns jsonb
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
  update attempts set finished_at = p_now, nclc = p_nclc where id = p_attempt;
  return '{"closed": true}';
end $$;

revoke all on function public.merge_answers(uuid, jsonb), public.save_answers(uuid, uuid, jsonb, int),
  public.mark_heard(uuid, uuid, text), public.finish_attempt(uuid, uuid, jsonb, timestamptz, jsonb, int)
  from public, anon, authenticated;
grant execute on function public.merge_answers(uuid, jsonb), public.save_answers(uuid, uuid, jsonb, int),
  public.mark_heard(uuid, uuid, text), public.finish_attempt(uuid, uuid, jsonb, timestamptz, jsonb, int)
  to service_role;
