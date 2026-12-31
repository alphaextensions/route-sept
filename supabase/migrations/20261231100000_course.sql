-- The course: progress, texts and review cards of learners, requests for access, and what staff work with.
-- Only adds to the database, so the site as it was before keeps working. Lessons themselves are files, not rows.

-- One row per lesson that a learner has begun.
create table public.lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  run int not null default 1 check (run >= 1), -- goes up each time the learner starts the lesson again
  -- The furthest position in the lesson's list of steps in this run. The list can change or get shorter later, so
  -- the player must keep it within the lesson's length and not take it for a certain step.
  step int not null default 0 check (step >= 0),
  answers jsonb not null default '{}',       -- of this run, by step id: {"c1": {"right": true, "tries": 2}}
  run_first_right int,                       -- this run's result: marked steps right first time,
  run_marked int,                            -- of how many. Both null until the run is done
  first_right int,                           -- the same of the best run so far; null until the lesson is done
  marked int,
  done_at timestamptz,                       -- when the first run was done
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- What a learner wrote in a writing step. rev goes up with every change to the text, on whichever device.
-- writer is the device it came from: a random id that the browser makes up. Both as in drafts.
create table public.lesson_work (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  step_id text not null,
  body text not null check (char_length(body) <= 9000),
  rev int not null check (rev >= 1),
  writer uuid not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id, step_id)
);

-- Phrases of finished lessons. They keep their text, so that a card outlives a change to its lesson.
create table public.review_cards (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id text not null,                     -- made from the French text, so a phrase of two lessons is one card
  fr text not null,
  en text not null,
  due date not null,                         -- a day of the learner's own calendar
  stage int not null default 0 check (stage >= 0), -- see lib/course/review.ts
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

create table public.access_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid                            -- the staff member; kept when that account is deleted
);

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- What staff did. Its ids are no foreign keys: the record stays when either account is deleted.
create table public.admin_audit (
  id bigint generated always as identity primary key,
  staff_id uuid,                             -- null: a script, which action names
  action text not null,
  target_user uuid,
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);

create table public.problem_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  step_id text,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
-- Deleting an account looks for its rows here. The other tables have the user first in their primary key.
create index problem_reports_user on public.problem_reports (user_id);

-- Only the server writes it, so browser roles get no right to update it.
alter table public.profiles add column daily_minutes smallint check (daily_minutes in (15, 30, 45, 60));

alter table public.lesson_progress enable row level security;
alter table public.lesson_work enable row level security;
alter table public.review_cards enable row level security;
alter table public.access_requests enable row level security;
-- No policies on these three: no browser role reads them.
alter table public.staff enable row level security;
alter table public.admin_audit enable row level security;
alter table public.problem_reports enable row level security;

create policy own_read on public.lesson_progress for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.lesson_work for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.review_cards for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.access_requests for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.lesson_progress, public.lesson_work, public.review_cards, public.access_requests,
  public.staff, public.admin_audit, public.problem_reports from public, anon, authenticated;
revoke all on sequence public.admin_audit_id_seq, public.problem_reports_id_seq from public, anon, authenticated;
grant select on public.lesson_progress, public.lesson_work, public.review_cards, public.access_requests to authenticated;
-- The online project doesn't give the server access to new tables by itself.
grant all on public.lesson_progress, public.lesson_work, public.review_cards, public.access_requests,
  public.staff, public.problem_reports to service_role;
-- The server adds to the record of what staff did, and can never change it.
revoke all on public.admin_audit from service_role;
grant select, insert on public.admin_audit to service_role;

-- Merges what one device knows about a lesson into what is stored, and returns the row as it is then.
-- Answers belong to a run and merge only within it. A save from an earlier run changes nothing: its device learns from the
-- row that a new run has begun. Null when p_run hasn't begun yet.
-- The result doesn't depend on the order in which saves of a run arrive, and sending one again changes nothing.
-- Of two answers to one step the better is kept: right before wrong, then right in fewer tries, then wrong in more.
-- The first save with p_done sets done_at and adds p_phrases ([{"fr", "en"}]) as cards due on the day after p_today.
-- Only then: phrases added to a lesson later don't become cards for learners who have already finished it.
-- Results are counted against p_marked, the ids of the marked steps as the lesson is now. A stored result is only ever
-- replaced by one with a better share, so editing a lesson never takes away what a learner has reached.
-- The caller checks that the learner may open the lesson. Bad values are an error, and nothing is stored.
create function public.save_lesson(
  p_user uuid, p_lesson text, p_run int, p_step int, p_answers jsonb, p_done boolean,
  p_marked text[], p_phrases jsonb, p_today date, p_now timestamptz
) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare v lesson_progress; v_first_right int; v_marked int := cardinality(p_marked);
begin
  if p_run is null or p_run < 1 or p_step is null or p_step < 0 or p_done is null or p_marked is null
    or p_phrases is null or p_today is null or p_now is null or jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  if exists (
    select from jsonb_each(p_answers) where (value @@ 'strict $.type() == "object" && $.right.type() == "boolean"
      && $.tries.type() == "number" && $.tries >= 1 && $.tries.floor() == $.tries') is not true
  ) then
    raise exception 'bad answer' using errcode = 'invalid_parameter_value';
  end if;

  if p_run = 1 then
    insert into lesson_progress (user_id, lesson_id, started_at, updated_at) values (p_user, p_lesson, p_now, p_now)
      on conflict (user_id, lesson_id) do nothing;
  end if;
  select * into v from lesson_progress where user_id = p_user and lesson_id = p_lesson for update;
  if not found or p_run > v.run then return null; end if;
  if p_run < v.run then return to_jsonb(v); end if;

  if v.done_at is null and p_done then
    -- In the same order for every lesson, so that two lessons finished at once can't block each other.
    insert into review_cards (user_id, card_id, fr, en, due, updated_at)
      select p_user, md5(fr), fr, en, p_today + 1, p_now
      from jsonb_to_recordset(p_phrases) as phrase (fr text, en text) order by md5(fr)
      on conflict (user_id, card_id) do nothing;
    v.done_at := p_now;
  end if;

  v.step := greatest(v.step, p_step);
  select coalesce(jsonb_object_agg(best.id, best.answer), '{}') into v.answers from (
    select distinct on (id) id, answer
    from (select * from jsonb_each(v.answers) union all select * from jsonb_each(p_answers)) both_sides (id, answer),
      lateral (select (answer ->> 'right')::boolean as is_right, (answer ->> 'tries')::int as tries) a
    order by id, is_right desc, case when is_right then -tries else tries end desc
  ) best;

  -- Once the run is done it has a result, which an answer that arrives late can still improve.
  if p_done or v.run_marked is not null then
    select count(*) into v_first_right from unnest(p_marked) id where v.answers -> id @> '{"right": true, "tries": 1}';
    if v.run_marked is null or v_first_right * v.run_marked > v.run_first_right * v_marked then
      v.run_first_right := v_first_right;
      v.run_marked := v_marked;
    end if;
    if v.marked is null or v.run_first_right * v.marked > v.first_right * v.run_marked then
      v.first_right := v.run_first_right;
      v.marked := v.run_marked;
    end if;
  end if;

  update lesson_progress set step = v.step, answers = v.answers, run_first_right = v.run_first_right, run_marked = v.run_marked,
    first_right = v.first_right, marked = v.marked, done_at = v.done_at, updated_at = p_now
  where user_id = p_user and lesson_id = p_lesson
  returning * into v;
  return to_jsonb(v);
end $$;

-- Begins the run after p_run: no answers, back at the first step. The date and the best result stay.
-- If that run has begun already, nothing changes. Returns the row as it is then, null when the lesson wasn't begun.
create function public.restart_lesson(p_user uuid, p_lesson text, p_run int, p_now timestamptz) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare v lesson_progress;
begin
  update lesson_progress set run = run + 1, step = 0, answers = '{}', run_first_right = null, run_marked = null, updated_at = p_now
    where user_id = p_user and lesson_id = p_lesson and run = p_run;
  select * into v from lesson_progress where user_id = p_user and lesson_id = p_lesson;
  if not found then return null; end if;
  return to_jsonb(v);
end $$;

-- Stores the text of a writing step if its revision is higher than the stored one, and the stored one is either this
-- device's own or not newer than p_base, the last one it has seen: another device's text is never replaced unseen.
-- Returns the text that is stored now, with "conflict": true when p_body was left out because of another device's text.
-- The caller checks that the learner may open the lesson and that it has this step. Bad values are an error.
create function public.save_lesson_work(
  p_user uuid, p_lesson text, p_step text, p_body text, p_rev int, p_base int, p_writer uuid, p_now timestamptz
) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare w lesson_work;
begin
  if p_rev is null or p_base is null or p_base < 0 or p_rev <= p_base or p_writer is null then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  insert into lesson_work (user_id, lesson_id, step_id, body, rev, writer, updated_at)
    values (p_user, p_lesson, p_step, p_body, p_rev, p_writer, p_now)
    on conflict (user_id, lesson_id, step_id) do update
    set body = excluded.body, rev = excluded.rev, writer = excluded.writer, updated_at = excluded.updated_at
    where lesson_work.rev < excluded.rev and (lesson_work.rev <= p_base or lesson_work.writer = excluded.writer);
  select * into w from lesson_work where user_id = p_user and lesson_id = p_lesson and step_id = p_step;
  -- After a save that was stored, the writer is always this device.
  return jsonb_build_object('body', w.body, 'rev', w.rev, 'writer', w.writer, 'conflict', w.writer <> p_writer);
end $$;

-- What staff do. Each function changes the data and records it in admin_audit together, or does neither.
-- They return 'ok', 'finished' (nothing was left to change, so nothing is recorded) or 'missing' (also when p_staff isn't
-- staff). The row in staff is locked, so that someone removed at the same moment has either acted before that or not at all.

-- Gives the course from now until p_until. 'finished' when the learner has it that long already.
create function public.staff_give_premium(p_staff uuid, p_user uuid, p_until timestamptz, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_until is null or p_now is null or p_until <= p_now then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  -- One at a time for each learner, so that a double click gives access once.
  perform from profiles where id = p_user for update;
  if not found then return 'missing'; end if;
  insert into entitlements (user_id, product, starts_at, expires_at)
    select p_user, 'course', p_now, p_until where not exists (
      select from entitlements where user_id = p_user and product = 'course' and revoked_at is null
        and starts_at <= p_now and expires_at >= p_until
    );
  if not found then return 'finished'; end if;
  insert into admin_audit (staff_id, action, target_user, detail)
    values (p_staff, 'premium.give', p_user, jsonb_build_object('until', p_until));
  return 'ok';
end $$;

-- Ends the course now, along with any access that would start later.
create function public.staff_end_premium(p_staff uuid, p_user uuid, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  perform from profiles where id = p_user for update;
  if not found then return 'missing'; end if;
  update entitlements set revoked_at = p_now
    where user_id = p_user and product = 'course' and revoked_at is null and expires_at > p_now;
  if not found then return 'finished'; end if;
  insert into admin_audit (staff_id, action, target_user) values (p_staff, 'premium.end', p_user);
  return 'ok';
end $$;

-- Answers a request for access: grants the course until p_until, or declines when that is null.
create function public.staff_answer_request(p_staff uuid, p_user uuid, p_until timestamptz, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v access_requests;
begin
  if p_until <= p_now then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  perform from profiles where id = p_user for update;
  select * into v from access_requests where user_id = p_user for update;
  if not found then return 'missing'; end if;
  if v.handled_at is not null then return 'finished'; end if;
  update access_requests set handled_at = p_now, handled_by = p_staff where user_id = p_user;
  if p_until is not null then
    insert into entitlements (user_id, product, starts_at, expires_at) values (p_user, 'course', p_now, p_until);
  end if;
  insert into admin_audit (staff_id, action, target_user, detail) values (
    p_staff, case when p_until is null then 'request.decline' else 'request.grant' end, p_user,
    case when p_until is null then '{}' else jsonb_build_object('until', p_until) end
  );
  return 'ok';
end $$;

create function public.staff_resolve_report(p_staff uuid, p_report bigint, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v problem_reports;
begin
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  select * into v from problem_reports where id = p_report for update;
  if not found then return 'missing'; end if;
  if v.resolved_at is not null then return 'finished'; end if;
  update problem_reports set resolved_at = p_now where id = p_report;
  insert into admin_audit (staff_id, action, target_user, detail)
    values (p_staff, 'report.resolve', v.user_id, jsonb_build_object('report', p_report));
  return 'ok';
end $$;

-- For scripts/staff.ts, which no staff member runs from the site: the record names the script instead.
create function public.set_staff_by_script(p_user uuid, p_staff boolean) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_staff then
    insert into staff (user_id) values (p_user) on conflict (user_id) do nothing;
  else
    delete from staff where user_id = p_user;
  end if;
  if not found then return 'finished'; end if;
  insert into admin_audit (action, target_user)
    values ('scripts/staff.ts ' || case when p_staff then 'add' else 'remove' end, p_user);
  return 'ok';
end $$;

revoke all on function
  public.save_lesson(uuid, text, int, int, jsonb, boolean, text[], jsonb, date, timestamptz),
  public.restart_lesson(uuid, text, int, timestamptz),
  public.save_lesson_work(uuid, text, text, text, int, int, uuid, timestamptz),
  public.staff_give_premium(uuid, uuid, timestamptz, timestamptz),
  public.staff_end_premium(uuid, uuid, timestamptz),
  public.staff_answer_request(uuid, uuid, timestamptz, timestamptz),
  public.staff_resolve_report(uuid, bigint, timestamptz),
  public.set_staff_by_script(uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  public.save_lesson(uuid, text, int, int, jsonb, boolean, text[], jsonb, date, timestamptz),
  public.restart_lesson(uuid, text, int, timestamptz),
  public.save_lesson_work(uuid, text, text, text, int, int, uuid, timestamptz),
  public.staff_give_premium(uuid, uuid, timestamptz, timestamptz),
  public.staff_end_premium(uuid, uuid, timestamptz),
  public.staff_answer_request(uuid, uuid, timestamptz, timestamptz),
  public.staff_resolve_report(uuid, bigint, timestamptz),
  public.set_staff_by_script(uuid, boolean)
  to service_role;
