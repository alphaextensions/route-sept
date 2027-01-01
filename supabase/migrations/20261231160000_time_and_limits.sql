-- More time in timed tests, a limit on sign-in links, counts that leave the mock exams out, and rights that browsers don't need.

-- How much longer every timed part is for this learner, in per cent. Null: the exam's own time. Only the server writes it.
alter table public.profiles add column extra_time smallint check (extra_time in (25, 50));

-- A learner reads their own request, but not which staff member answered it.
revoke select on public.access_requests from authenticated;
grant select (user_id, note, created_at, handled_at) on public.access_requests to authenticated;

-- The site writes both through the server. From the browser there would be no limit on how much.
revoke insert, update, delete on public.drafts, public.official_results from authenticated;

-- Links that were asked for. The next one that is asked for clears away those older than a day. Both keys are keyed hashes made by
-- the server: of the email address, and of the network address of whoever asked, which is null when it isn't known.
create table public.sign_in_links (
  id bigint generated always as identity primary key,
  address text not null,
  client text,
  kind text not null check (kind in ('sign-in', 'password')),
  at timestamptz not null
);
create index sign_in_links_address on public.sign_in_links (address, at);
create index sign_in_links_client on public.sign_in_links (client, at);
create index sign_in_links_at on public.sign_in_links (at);
alter table public.sign_in_links enable row level security; -- no policy: no browser role reads it
revoke all on public.sign_in_links from public, anon, authenticated;
revoke all on sequence public.sign_in_links_id_seq from public, anon, authenticated;
grant all on public.sign_in_links to service_role;

-- Counts a link that is about to be asked for, unless p_address_limit of this kind were in the hour before p_now for this address, or p_client_limit
-- by this client ('too many'), or the last one for this address was less than p_wait seconds ago ('wait'). It knows nothing of accounts,
-- so the answer doesn't tell whether there is one. 'password' is for a forgotten one: it mails nothing where there is no account, so it
-- has a limit of its own. One after another, so that asking for many at once doesn't get past a limit.
-- One that is refused isn't counted, so the limit ends an hour after the links that were asked for.
-- Someone who asks for another person's address can use up its links; the newest one in that inbox still works.
create function public.take_sign_in_link(p_address text, p_client text, p_kind text, p_now timestamptz, p_address_limit int, p_client_limit int, p_wait int) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_address is null or p_kind is null or p_now is null or p_address_limit is null or p_client_limit is null or p_wait is null then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  -- Always the client first, so that two requests can't wait for each other.
  if p_client is not null then perform pg_advisory_xact_lock(hashtextextended('sign_in_client:' || p_client, 0)); end if;
  perform pg_advisory_xact_lock(hashtextextended('sign_in_address:' || p_address, 0));
  delete from sign_in_links where at < p_now - interval '1 day';
  if (select count(*) from sign_in_links where address = p_address and kind = p_kind and at > p_now - interval '1 hour') >= p_address_limit
    or (select count(*) from sign_in_links where client = p_client and at > p_now - interval '1 hour') >= p_client_limit then
    return 'too many';
  end if;
  if exists (select from sign_in_links where address = p_address and at > p_now - make_interval(secs => p_wait)) then return 'wait'; end if;
  insert into sign_in_links (address, client, kind, at) values (p_address, p_client, p_kind, p_now);
  return 'ok';
end $$;
revoke all on function public.take_sign_in_link(text, text, text, timestamptz, int, int, int) from public, anon, authenticated;
grant execute on function public.take_sign_in_link(text, text, text, timestamptz, int, int, int) to service_role;

-- The papers of the mock exams ("x01-reading") are kept as lessons are ("m01-l1"). As before, but for that: the staff's counts of
-- lessons leave them out.
create or replace function public.admin_overview(p_now timestamptz) returns jsonb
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
    'lessonsFinished', (select count(*) from lesson_progress where done_at > v_week and lesson_id like 'm%'),
    'openRequests', (select count(*) from access_requests where handled_at is null),
    'openReports', (select count(*) from problem_reports where resolved_at is null)
  );
end $$;

create or replace function public.admin_learners(p_search text, p_access text, p_limit int, p_offset int, p_now timestamptz)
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
      (select count(*) from lesson_progress l where l.user_id = f.id and l.done_at is not null and l.lesson_id like 'm%'),
      (select max(a.at) from learner_activity a where a.user_id = f.id),
      f.total
    from found f order by f.created_at desc, f.id;
end $$;
