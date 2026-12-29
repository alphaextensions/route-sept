-- Sign-in is by emailed link only, but Supabase's public API also takes passwords. Without this, a
-- stranger could register someone's address with a password and get in once its owner uses a link.
-- So no password is ever stored: an account without one refuses every password.
create function public.drop_password() returns trigger
language plpgsql set search_path = '' as $$
begin new.encrypted_password := ''; return new; end $$;
revoke all on function public.drop_password() from public, anon, authenticated;

create trigger no_passwords before insert or update on auth.users
  for each row when (new.encrypted_password <> '') execute function public.drop_password();

update auth.users set encrypted_password = '' where encrypted_password <> '';
