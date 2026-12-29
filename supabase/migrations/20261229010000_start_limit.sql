-- Starts an attempt, unless the learner has started p_limit in the 24 hours before p_now. Starts of one
-- learner run one after another, so asking for many at once doesn't get past the limit.
-- Returns 'ok' or 'too many'. An id that exists changes nothing and is 'ok': the caller then checks whose it is.
create function public.start_attempt(
  p_user uuid, p_attempt uuid, p_paper text, p_set_kind text, p_content_version int, p_item_ids text[],
  p_option_order jsonb, p_now timestamptz, p_deadline timestamptz, p_limit int
) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('start_attempt:' || p_user, 0));
  if exists (select from attempts where id = p_attempt) then return 'ok'; end if;
  if (select count(*) from attempts where user_id = p_user and started_at > p_now - interval '24 hours') >= p_limit then
    return 'too many';
  end if;
  insert into attempts (id, user_id, paper, set_kind, mode, content_version, item_ids, option_order, started_at, deadline_at)
    values (p_attempt, p_user, p_paper, p_set_kind, 'exam', p_content_version, p_item_ids, p_option_order, p_now, p_deadline)
    on conflict (id) do nothing;
  return 'ok';
end $$;
revoke all on function public.start_attempt(uuid, uuid, text, text, int, text[], jsonb, timestamptz, timestamptz, int)
  from public, anon, authenticated;
grant execute on function public.start_attempt(uuid, uuid, text, text, int, text[], jsonb, timestamptz, timestamptz, int)
  to service_role;

-- Deleting an account looks for its rows in these two tables as well.
create index entitlements_user on public.entitlements (user_id);
create index official_results_user on public.official_results (user_id);
