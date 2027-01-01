-- Refuses a missing yes or no: it took that for a no, and removed the person from staff. Only the function changes: the data, and
-- who may call it, stay as they are.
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
