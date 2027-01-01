-- Passwords that the owner of the mailbox chose, and a limit on wrong ones.

-- Until now no password was ever kept (20261229000000). Now one is, but only when the server's key has just said so, for one write:
-- it calls note_password right before it sets a password, after an emailed link or the current password was proven. So a password
-- that came in by Supabase's public sign-up, which anyone can call with another person's address, still disappears at once: it opens
-- nothing, also when a mail scanner opens the link and so confirms the address. And whoever holds a learner's session can't use
-- Supabase's public API to replace the password: the old one stays. The code that is live now never calls note_password, so nothing
-- changes for it.
create table public.password_notes (
  user_id uuid primary key references auth.users on delete cascade,
  at timestamptz not null default clock_timestamp()
);
alter table public.password_notes enable row level security; -- no policy: no browser role reads it
revoke all on public.password_notes from public, anon, authenticated;
grant all on public.password_notes to service_role;

-- Lets the next password of this account through, within a minute.
create function public.note_password(p_user uuid) returns void
language sql set search_path = public, pg_temp as $$
  insert into password_notes (user_id) values (p_user) on conflict (user_id) do update set at = clock_timestamp();
$$;
revoke all on function public.note_password(uuid) from public, anon, authenticated;
grant execute on function public.note_password(uuid) to service_role;

-- As its owner, because the auth server has no right to the notes. A note is used up by the write that it lets through, in the same
-- transaction. What the account keeps then is for which address its password was chosen, in the app metadata, which only the server's
-- key can write. Taking that away takes the password away too.
-- It can't tell a new password from an old one that the auth server stores in another form (encrypted, or with another key): see README.md.
create or replace function public.drop_password() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_mark text := encode(sha256(convert_to('password:' || lower(new.email), 'UTF8')), 'hex');
begin
  if tg_op = 'INSERT' then
    new.encrypted_password := '';
  elsif coalesce(new.encrypted_password, '') <> '' and new.encrypted_password is distinct from old.encrypted_password then
    delete from public.password_notes where user_id = new.id and at > clock_timestamp() - interval '1 minute';
    if found then
      new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}') || jsonb_build_object('password_for', v_mark);
      return new;
    end if;
    new.encrypted_password := coalesce(old.encrypted_password, '');
  end if;
  if new.raw_app_meta_data ->> 'password_for' is distinct from v_mark then
    new.encrypted_password := '';
  end if;
  -- No password, no mark: the site would ask for a current one that doesn't exist.
  if coalesce(new.encrypted_password, '') = '' then new.raw_app_meta_data := new.raw_app_meta_data - 'password_for'; end if;
  return new;
end $$;

-- Before, only for a password that isn't empty.
drop trigger no_passwords on auth.users;
create trigger no_passwords before insert or update on auth.users for each row execute function public.drop_password();

-- Passwords that were tried. One that was right is taken out again, so these are the wrong ones, and those being checked right now.
-- The next try clears away those older than a day. The keys are those of sign_in_links: keyed hashes, no email, no network address.
create table public.password_tries (
  id bigint generated always as identity primary key,
  address text not null,
  client text,
  at timestamptz not null
);
create index password_tries_address on public.password_tries (address, at);
create index password_tries_client on public.password_tries (client, at);
create index password_tries_at on public.password_tries (at);
alter table public.password_tries enable row level security; -- no policy: no browser role reads it
revoke all on public.password_tries from public, anon, authenticated;
revoke all on sequence public.password_tries_id_seq from public, anon, authenticated;
grant all on public.password_tries to service_role;

-- Counts a password that is about to be checked, and returns its number; null when there were too many in the hour before p_now:
-- p_pair_limit by this visitor for this address, p_client_limit by this visitor, or p_address_limit by everyone for this address.
-- The last is much higher than the first, so that one stranger can't keep the owner's password from working.
-- One after another, so that many at once don't get past a limit. One that is refused isn't counted, so the limit ends by itself.
create function public.take_password_try(p_address text, p_client text, p_now timestamptz, p_pair_limit int, p_client_limit int, p_address_limit int) returns bigint
language plpgsql set search_path = public, pg_temp as $$
declare
  v_since timestamptz := p_now - interval '1 hour';
  v_id bigint;
begin
  if p_address is null or p_now is null or p_pair_limit is null or p_client_limit is null or p_address_limit is null then
    raise exception 'bad value' using errcode = 'invalid_parameter_value';
  end if;
  -- Always the client first, so that two requests can't wait for each other.
  if p_client is not null then perform pg_advisory_xact_lock(hashtextextended('password_client:' || p_client, 0)); end if;
  perform pg_advisory_xact_lock(hashtextextended('password_address:' || p_address, 0));
  delete from password_tries where at < p_now - interval '1 day';
  if (select count(*) from password_tries where address = p_address and client is not distinct from p_client and at > v_since) >= p_pair_limit
    or (select count(*) from password_tries where client = p_client and at > v_since) >= p_client_limit
    or (select count(*) from password_tries where address = p_address and at > v_since) >= p_address_limit then
    return null;
  end if;
  insert into password_tries (address, client, at) values (p_address, p_client, p_now) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.take_password_try(text, text, timestamptz, int, int, int) from public, anon, authenticated;
grant execute on function public.take_password_try(text, text, timestamptz, int, int, int) to service_role;
