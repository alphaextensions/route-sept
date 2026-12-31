-- Keeps a learner's request for access to the course. A learner has one row: a new request replaces one that was answered,
-- p_wait_days after the answer at the earliest. p_test_date, when there is one, becomes the exam date of the account.
-- Returns 'ok', 'open' (one is waiting already), 'premium' (the course is open to the learner already), 'too soon', or
-- 'missing' (no such learner). Only 'ok' changes anything.
create function public.request_access(
  p_user uuid, p_note text, p_test_date date, p_now timestamptz, p_wait_days int
) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v access_requests;
begin
  -- One at a time for each learner, and not while staff give access or answer, which hold the same row.
  perform from profiles where id = p_user for update;
  if not found then return 'missing'; end if;
  if exists (
    select from entitlements where user_id = p_user and product = 'course' and revoked_at is null
      and starts_at <= p_now and expires_at > p_now
  ) then
    return 'premium';
  end if;
  select * into v from access_requests where user_id = p_user;
  if found then
    if v.handled_at is null then return 'open'; end if;
    if v.handled_at > p_now - make_interval(days => p_wait_days) then return 'too soon'; end if;
  end if;
  insert into access_requests (user_id, note, created_at) values (p_user, p_note, p_now)
    on conflict (user_id) do update set note = excluded.note, created_at = excluded.created_at, handled_at = null, handled_by = null;
  if p_test_date is not null then update profiles set test_date = p_test_date where id = p_user; end if;
  return 'ok';
end $$;
revoke all on function public.request_access(uuid, text, date, timestamptz, int) from public, anon, authenticated;
grant execute on function public.request_access(uuid, text, date, timestamptz, int) to service_role;
