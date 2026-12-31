-- The first versions of the staff functions refuse a missing time, as the versions with a note do. Before, a request or a report
-- answered without one was recorded as answered and stayed open. set_staff_by_script refuses a missing yes or no: it took that for
-- a no, and removed the person from staff. Only the functions change: the data, and who may call them, stay as they are.

create or replace function public.staff_end_premium(p_staff uuid, p_user uuid, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_now is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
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

-- p_until: null declines the request.
create or replace function public.staff_answer_request(p_staff uuid, p_user uuid, p_until timestamptz, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v access_requests;
begin
  if p_now is null or p_until <= p_now then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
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

create or replace function public.staff_resolve_report(p_staff uuid, p_report bigint, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v problem_reports;
begin
  if p_now is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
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

create or replace function public.set_staff_by_script(p_user uuid, p_staff boolean) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_user is null or p_staff is null then raise exception 'bad value' using errcode = 'invalid_parameter_value'; end if;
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
