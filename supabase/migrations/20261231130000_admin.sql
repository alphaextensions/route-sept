-- For the staff pages: what they read across all learners, and what staff do, with a note for the record.
-- Only adds to the database.

-- The latest staff actions about one learner.
create index admin_audit_target on public.admin_audit (target_user, id desc);
-- The results of one lesson. The primary key has the learner first.
create index lesson_progress_lesson on public.lesson_progress (lesson_id);
-- The overview counts the last days, and what is open now. Without these it would read every row each time.
create index lesson_progress_updated on public.lesson_progress (updated_at);
create index lesson_progress_done on public.lesson_progress (done_at) where done_at is not null;
create index lesson_work_updated on public.lesson_work (updated_at);
create index review_cards_updated on public.review_cards (updated_at);
create index attempts_started on public.attempts (started_at);
create index attempts_finished on public.attempts (finished_at) where finished_at is not null;
create index checks_started on public.checks (started_at);
create index checks_finished on public.checks (finished_at) where finished_at is not null;
create index entitlements_expires on public.entitlements (expires_at) where revoked_at is null;
create index access_requests_waiting on public.access_requests (created_at) where handled_at is null;
create index problem_reports_open on public.problem_reports (lesson_id, step_id) where resolved_at is null;

-- Which form did it, so that the same form does it once however often it is sent. Null for scripts.
alter table public.admin_audit add column request_id uuid unique;

-- Forms about a learner that found nothing to change: admin_audit has no row for those, yet the same form must do nothing later
-- either, when there is something to change again.
create table public.staff_used_forms (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null unique
);
create index staff_used_forms_user on public.staff_used_forms (user_id, id desc);
alter table public.staff_used_forms enable row level security; -- no policy: no browser role reads it
revoke all on public.staff_used_forms from public, anon, authenticated, service_role;
revoke all on sequence public.staff_used_forms_id_seq from public, anon, authenticated;
grant select, insert on public.staff_used_forms to service_role;

-- Each time that a learner did something: signed in, or worked on a lesson, a text, the review or a test.
-- It holds everybody's rows, so nobody reads it but the functions below.
create view public.learner_activity as
  select id as user_id, last_sign_in_at as at from auth.users
  union all select user_id, updated_at from public.lesson_progress
  union all select user_id, updated_at from public.lesson_work
  union all select user_id, updated_at from public.review_cards
  union all select user_id, started_at from public.attempts
  union all select user_id, finished_at from public.attempts
  union all select user_id, started_at from public.checks
  union all select user_id, finished_at from public.checks;
revoke all on public.learner_activity from public, anon, authenticated, service_role;

-- Who has the course at p_now, and until when. As premiumUntil in lib/course/access.ts.
create function public.premium_at(p_now timestamptz) returns table (user_id uuid, until timestamptz)
language sql stable set search_path = public, pg_temp as $$
  select user_id, max(expires_at) from entitlements
  where product = 'course' and revoked_at is null and starts_at <= p_now and expires_at > p_now
  group by user_id
$$;

-- The functions that read run as their owner, because only that role can read the emails in auth.users. A learner is an
-- account whose email was confirmed: an address that someone only typed at sign-in isn't one.

create function public.admin_overview(p_now timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_week timestamptz := p_now - interval '7 days';
begin
  if p_now is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
  return jsonb_build_object(
    'learners', (select count(*) from auth.users where email_confirmed_at is not null),
    'newLearners', (select count(*) from auth.users where email_confirmed_at is not null and created_at > v_week),
    'active', (select count(distinct user_id) from learner_activity where at > v_week),
    'premium', (select count(*) from premium_at(p_now)),
    'testsFinished', (select count(*) from checks where finished_at is not null),
    'lessonsFinished', (select count(*) from lesson_progress where done_at > v_week),
    'openRequests', (select count(*) from access_requests where handled_at is null),
    'openReports', (select count(*) from problem_reports where resolved_at is null)
  );
end $$;

-- One page of the learners, newest first. p_search: how the email begins, '' for everyone. p_access: 'all', 'premium' or
-- 'free'. total counts all that match, on every row.
create function public.admin_learners(p_search text, p_access text, p_limit int, p_offset int, p_now timestamptz)
returns table (id uuid, email text, joined timestamptz, premium_until timestamptz, lessons_done bigint, last_active timestamptz, total bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if p_search is null or p_access is null or p_access not in ('all', 'premium', 'free') or p_limit is null or p_limit < 1
    or p_offset is null or p_offset < 0 or p_now is null then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  return query
    with found as (
      select u.id, u.email::text as email, u.created_at, p.until, count(*) over () as total
      from auth.users u left join premium_at(p_now) p on p.user_id = u.id
      where u.email_confirmed_at is not null and starts_with(u.email::text, lower(p_search))
        and (p_access = 'all' or (p_access = 'premium') = (p.until is not null))
      order by u.created_at desc, u.id
      limit p_limit offset p_offset
    )
    select f.id, f.email, f.created_at, f.until,
      (select count(*) from lesson_progress l where l.user_id = f.id and l.done_at is not null),
      (select max(a.at) from learner_activity a where a.user_id = f.id),
      f.total
    from found f order by f.created_at desc, f.id;
end $$;

-- One account. No row when there is none.
create function public.admin_learner(p_user uuid)
returns table (email text, joined timestamptz, test_date date, last_active timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.email::text, u.created_at, p.test_date, (select max(a.at) from learner_activity a where a.user_id = u.id)
  from auth.users u join profiles p on p.id = u.id where u.id = p_user
$$;

-- The emails behind the ids in a list, and until when each has the course. Deleted accounts are left out.
create function public.admin_people(p_ids uuid[], p_now timestamptz) returns table (id uuid, email text, premium_until timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.id, u.email::text, p.until from auth.users u left join premium_at(p_now) p on p.user_id = u.id where u.id = any (p_ids)
$$;

-- For each of these lessons that somebody has begun: how many began it, how many finished it at least once, and in the best run of
-- those, how many of the marked steps were right first time.
create function public.admin_lesson_results(p_lessons text[]) returns table (lesson_id text, started bigint, finished bigint, first_right bigint, marked bigint)
language sql stable set search_path = public, pg_temp as $$
  select lesson_id, count(*), count(done_at), coalesce(sum(first_right), 0), coalesce(sum(marked), 0) from lesson_progress
  where lesson_id = any (p_lessons) group by lesson_id
$$;

-- How many reports are open about each step of a lesson.
create function public.admin_open_reports(p_lesson text) returns table (step_id text, open bigint)
language sql stable set search_path = public, pg_temp as $$
  select step_id, count(*) from problem_reports where lesson_id = p_lesson and step_id is not null and resolved_at is null group by step_id
$$;

-- For each step of a lesson: how many learners have answered it in their latest run, and how many of them were right first time.
create function public.admin_step_results(p_lesson text) returns table (step_id text, answered bigint, first_right bigint)
language sql stable set search_path = public, pg_temp as $$
  select key, count(*), count(*) filter (where value @> '{"right": true, "tries": 1}')
  from lesson_progress, jsonb_each(answers) where lesson_id = p_lesson group by key
$$;

-- What staff do, with a note for the record: '' for none, at most 500 characters. Each function changes the data and records it in
-- admin_audit together, or does neither. They return 'ok', 'finished' (nothing was left to change, so nothing is recorded) or
-- 'missing' (also when p_staff isn't staff). The row in staff is locked, so that someone removed at the same moment has either acted
-- before that or not at all. No argument may be null, unless it says so. Learners can read their own row in
-- access_requests, so the note is kept in admin_audit alone. p_request names the form: once it was answered 'ok' or
-- 'finished' it does nothing more, and the answer is 'repeated'. (A report that is resolved stays so, and needs no such memory.)

create function public.staff_note(p_note text) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p_note is null or char_length(p_note) > 500 then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
  return case when p_note = '' then '{}' else jsonb_build_object('note', p_note) end;
end $$;

create function public.staff_form_used(p_request uuid) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select exists (select from admin_audit where request_id = p_request) or exists (select from staff_used_forms where request_id = p_request)
$$;

create function public.staff_give_premium(p_staff uuid, p_user uuid, p_until timestamptz, p_note text, p_request uuid, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v_note jsonb := staff_note(p_note);
begin
  if p_staff is null or p_user is null or p_until is null or p_request is null or p_now is null or p_until <= p_now then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  -- One at a time for each learner, so that a double click gives access once.
  perform from profiles where id = p_user for update;
  if not found then return 'missing'; end if;
  if staff_form_used(p_request) then return 'repeated'; end if;
  insert into entitlements (user_id, product, starts_at, expires_at)
    select p_user, 'course', p_now, p_until where not exists (
      select from entitlements where user_id = p_user and product = 'course' and revoked_at is null
        and starts_at <= p_now and expires_at >= p_until
    );
  if not found then
    insert into staff_used_forms (user_id, request_id) values (p_user, p_request);
    return 'finished';
  end if;
  insert into admin_audit (staff_id, action, target_user, request_id, detail)
    values (p_staff, 'premium.give', p_user, p_request, jsonb_build_object('until', p_until) || v_note);
  return 'ok';
end $$;

create function public.staff_end_premium(p_staff uuid, p_user uuid, p_note text, p_request uuid, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v_note jsonb := staff_note(p_note);
begin
  if p_staff is null or p_user is null or p_request is null or p_now is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  perform from profiles where id = p_user for update;
  if not found then return 'missing'; end if;
  if staff_form_used(p_request) then return 'repeated'; end if;
  update entitlements set revoked_at = p_now
    where user_id = p_user and product = 'course' and revoked_at is null and expires_at > p_now;
  if not found then
    insert into staff_used_forms (user_id, request_id) values (p_user, p_request);
    return 'finished';
  end if;
  insert into admin_audit (staff_id, action, target_user, request_id, detail) values (p_staff, 'premium.end', p_user, p_request, v_note);
  return 'ok';
end $$;

-- p_until: until when to grant the course. Null when the request is declined, and only then.
create function public.staff_answer_request(
  p_staff uuid, p_user uuid, p_grant boolean, p_until timestamptz, p_note text, p_request uuid, p_now timestamptz
) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v access_requests; v_note jsonb := staff_note(p_note);
begin
  if p_staff is null or p_user is null or p_grant is null or p_request is null or p_now is null or p_grant <> (p_until is not null) or p_until <= p_now then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  perform from profiles where id = p_user for update;
  select * into v from access_requests where user_id = p_user for update;
  if not found then return 'missing'; end if;
  if staff_form_used(p_request) then return 'repeated'; end if;
  if v.handled_at is not null then
    insert into staff_used_forms (user_id, request_id) values (p_user, p_request);
    return 'finished';
  end if;
  update access_requests set handled_at = p_now, handled_by = p_staff where user_id = p_user;
  if p_grant then
    insert into entitlements (user_id, product, starts_at, expires_at) values (p_user, 'course', p_now, p_until);
    insert into admin_audit (staff_id, action, target_user, request_id, detail)
      values (p_staff, 'request.grant', p_user, p_request, jsonb_build_object('until', p_until) || v_note);
  else
    insert into admin_audit (staff_id, action, target_user, request_id, detail) values (p_staff, 'request.decline', p_user, p_request, v_note);
  end if;
  return 'ok';
end $$;

create function public.staff_resolve_report(p_staff uuid, p_report bigint, p_note text, p_request uuid, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v problem_reports; v_note jsonb := staff_note(p_note);
begin
  if p_staff is null or p_report is null or p_request is null or p_now is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  select * into v from problem_reports where id = p_report for update;
  if not found then return 'missing'; end if;
  if exists (select from admin_audit where request_id = p_request) then return 'repeated'; end if;
  if v.resolved_at is not null then return 'finished'; end if;
  update problem_reports set resolved_at = p_now where id = p_report;
  insert into admin_audit (staff_id, action, target_user, request_id, detail)
    values (p_staff, 'report.resolve', v.user_id, p_request, jsonb_build_object('report', p_report, 'lesson', v.lesson_id, 'step', v.step_id) || v_note);
  return 'ok';
end $$;

-- Takes a note out of the record, as when it says more about someone than it should. The rest of the row stays, and a new row says
-- who did it. The server can't change admin_audit itself, so this runs as its owner. 'finished': it was taken out already.
create function public.staff_remove_note(p_staff uuid, p_entry bigint, p_now timestamptz) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v admin_audit;
begin
  if p_staff is null or p_entry is null or p_now is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
  perform from staff where user_id = p_staff for share;
  if not found then return 'missing'; end if;
  select * into v from admin_audit where id = p_entry for update;
  if not found or not v.detail ? 'note' then return 'missing'; end if;
  if v.detail ->> 'note' = '[removed]' then return 'finished'; end if;
  update admin_audit set detail = detail || '{"note": "[removed]"}' where id = p_entry;
  insert into admin_audit (staff_id, action, target_user, detail, at)
    values (p_staff, 'note.remove', v.target_user, jsonb_build_object('entry', p_entry), p_now);
  return 'ok';
end $$;

revoke all on function
  public.premium_at(timestamptz),
  public.admin_overview(timestamptz),
  public.admin_learners(text, text, int, int, timestamptz),
  public.admin_learner(uuid),
  public.admin_people(uuid[], timestamptz),
  public.admin_lesson_results(text[]),
  public.admin_open_reports(text),
  public.admin_step_results(text),
  public.staff_note(text),
  public.staff_form_used(uuid),
  public.staff_give_premium(uuid, uuid, timestamptz, text, uuid, timestamptz),
  public.staff_end_premium(uuid, uuid, text, uuid, timestamptz),
  public.staff_answer_request(uuid, uuid, boolean, timestamptz, text, uuid, timestamptz),
  public.staff_resolve_report(uuid, bigint, text, uuid, timestamptz),
  public.staff_remove_note(uuid, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.premium_at(timestamptz),
  public.admin_overview(timestamptz),
  public.admin_learners(text, text, int, int, timestamptz),
  public.admin_learner(uuid),
  public.admin_people(uuid[], timestamptz),
  public.admin_lesson_results(text[]),
  public.admin_open_reports(text),
  public.admin_step_results(text),
  public.staff_note(text),
  public.staff_form_used(uuid),
  public.staff_give_premium(uuid, uuid, timestamptz, text, uuid, timestamptz),
  public.staff_end_premium(uuid, uuid, text, uuid, timestamptz),
  public.staff_answer_request(uuid, uuid, boolean, timestamptz, text, uuid, timestamptz),
  public.staff_resolve_report(uuid, bigint, text, uuid, timestamptz),
  public.staff_remove_note(uuid, bigint, timestamptz)
  to service_role;
