-- An account keeps its address. The site has no way to change it, but Supabase's public API lets anyone who is signed in ask for
-- it. Someone could move an account of their own to another person's address, stay signed in, and read what that person writes
-- once they sign in. So the auth server may neither change an address nor note down a new one that waits to be confirmed.
-- It acts for learners and for the server's key under one name, so its admin API can't change an address either: staff do it here,
-- in the database. An account that is only marked as deleted loses its address, and may.
create function public.refuse_email_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then return new; end if;
  raise exception 'an account keeps its address' using errcode = 'insufficient_privilege';
end $$;
revoke all on function public.refuse_email_change() from public, anon, authenticated;

create trigger no_email_change before update on auth.users
  for each row when (
    new.deleted_at is null and (
      (new.email is distinct from old.email and old.email is not null)
      or (coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change)
    )
  ) execute function public.refuse_email_change();
