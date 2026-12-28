-- Saving, marking as heard and finishing. Each function locks the attempt's row first, so
-- overlapping requests run one after another and a finished attempt never changes.
-- Only the server may call them: they trust the user id and the original option numbers they get.

-- When the learner's device says it answered. answered_at is the same, but never later than arrival.
alter table public.responses add column sent_at timestamptz;

-- p_answers: [{"item_id", "choice", "answered_at", "sent_at"}]. The caller must hold the attempt's lock.
create function public.merge_answers(p_attempt uuid, p_answers jsonb) returns void
language sql set search_path = public, pg_temp as $$
  insert into responses as r (attempt_id, item_id, choice, correct, answered_at, sent_at)
  select distinct on (a.item_id)
    p_attempt, a.item_id, a.choice, coalesce(a.choice = 0, false), a.answered_at, a.sent_at -- option 0 is the right one
  from rows from (jsonb_to_recordset(p_answers)
    as (item_id text, choice smallint, answered_at timestamptz, sent_at timestamptz)) with ordinality
    as a (item_id, choice, answered_at, sent_at, n)
  order by a.item_id, a.answered_at desc, a.sent_at desc, a.n desc
  on conflict (attempt_id, item_id) do update
    set choice = excluded.choice, correct = excluded.correct, answered_at = excluded.answered_at, sent_at = excluded.sent_at
    where excluded.sent_at <> r.sent_at -- the same answer again
      -- Two answers from a fast clock both count as made on arrival, so compare what the clock said.
      and case when excluded.sent_at > excluded.answered_at and r.sent_at > r.answered_at
        then excluded.sent_at > r.sent_at else excluded.answered_at > r.answered_at end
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
