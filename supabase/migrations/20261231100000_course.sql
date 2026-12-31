-- The course: progress, texts and review cards of learners, requests for access, and what staff work with.
-- Only adds to the database, so the site as it was before keeps working. Lessons themselves are files, not rows.

-- One row per lesson that a learner has begun.
create table public.lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  step int not null default 0,               -- the furthest one reached
  answers jsonb not null default '{}',       -- {"c1": {"right": true, "tries": 2}}, by step id
  first_right int,                           -- how many of the marked steps were right first time; null until done
  marked int,                                -- how many marked steps there are; null until done
  done_at timestamptz,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- What a learner wrote in a writing step. rev goes up with every change to the text.
create table public.lesson_work (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  step_id text not null,
  body text not null check (char_length(body) <= 9000),
  rev int not null default 0,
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
  stage int not null default 0,              -- see lib/course/review.ts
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
  staff_id uuid not null,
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
  public.staff, public.admin_audit, public.problem_reports to service_role;

-- Merges what one device knows about a lesson into what is stored, and returns the row as it is then.
-- The result doesn't depend on the order in which saves arrive, and sending one again changes nothing.
-- Of two answers to one step the better is kept: right before wrong, then right in fewer tries, then wrong in more.
-- The first save with p_done sets done_at and adds p_phrases ([{"fr", "en"}]) as cards due on the day after p_today.
-- p_marked: the ids of the lesson's marked steps. The caller checks that the learner may open the lesson.
create function public.save_lesson(
  p_user uuid, p_lesson text, p_step int, p_answers jsonb, p_done boolean,
  p_marked text[], p_phrases jsonb, p_today date, p_now timestamptz
) returns lesson_progress
language plpgsql set search_path = public, pg_temp as $$
declare v lesson_progress; v_answers jsonb; v_done timestamptz;
begin
  insert into lesson_progress (user_id, lesson_id, started_at) values (p_user, p_lesson, p_now)
    on conflict (user_id, lesson_id) do nothing;
  select * into v from lesson_progress where user_id = p_user and lesson_id = p_lesson for update;

  select coalesce(jsonb_object_agg(best.id, best.answer), '{}') into v_answers from (
    select distinct on (id) id, answer
    from (select * from jsonb_each(v.answers) union all select * from jsonb_each(p_answers)) both_sides (id, answer),
      lateral (select (answer ->> 'right')::boolean as is_right, (answer ->> 'tries')::int as tries) a
    order by id, is_right desc, case when is_right then -tries else tries end desc
  ) best;
  v_done := coalesce(v.done_at, case when p_done then p_now end);

  if v.done_at is null and p_done then
    -- In the same order for every lesson, so that two lessons finished at once can't block each other.
    insert into review_cards (user_id, card_id, fr, en, due, updated_at)
      select p_user, md5(fr), fr, en, p_today + 1, p_now
      from jsonb_to_recordset(p_phrases) as phrase (fr text, en text) order by md5(fr)
      on conflict (user_id, card_id) do nothing;
  end if;

  update lesson_progress set
    step = greatest(step, p_step),
    answers = v_answers,
    done_at = v_done,
    -- Counted on every save once the lesson is done, for an answer that arrives late.
    first_right = case when v_done is not null then
      (select count(*) from unnest(p_marked) id where v_answers -> id @> '{"right": true, "tries": 1}') end,
    marked = case when v_done is not null then cardinality(p_marked) end,
    updated_at = p_now
  where user_id = p_user and lesson_id = p_lesson
  returning * into v;
  return v;
end $$;

-- Stores the text of a writing step if its revision is higher than the stored one. Returns the text that is stored now.
-- The caller checks that the learner may open the lesson and that it has this step.
create function public.save_lesson_work(p_user uuid, p_lesson text, p_step text, p_body text, p_rev int, p_now timestamptz) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
begin
  insert into lesson_work (user_id, lesson_id, step_id, body, rev, updated_at) values (p_user, p_lesson, p_step, p_body, p_rev, p_now)
    on conflict (user_id, lesson_id, step_id) do update
    set body = excluded.body, rev = excluded.rev, updated_at = excluded.updated_at
    where lesson_work.rev < excluded.rev;
  return (select jsonb_build_object('body', body, 'rev', rev) from lesson_work
    where user_id = p_user and lesson_id = p_lesson and step_id = p_step);
end $$;

revoke all on function public.save_lesson(uuid, text, int, jsonb, boolean, text[], jsonb, date, timestamptz),
  public.save_lesson_work(uuid, text, text, text, int, timestamptz) from public, anon, authenticated;
grant execute on function public.save_lesson(uuid, text, int, jsonb, boolean, text[], jsonb, date, timestamptz),
  public.save_lesson_work(uuid, text, text, text, int, timestamptz) to service_role;
