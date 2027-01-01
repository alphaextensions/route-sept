-- How many of a learner's phrases come back on each day, in order. The daily page and the review ask for it on every view, and
-- would read every phrase otherwise. The caller names the learner, so only the server may run it.
create function public.due_days(p_user uuid) returns table (due date, count int)
language sql stable set search_path = public, pg_temp as $$
  select due, count(*)::int from review_cards where user_id = p_user group by due order by due
$$;
revoke all on function public.due_days(uuid) from public, anon, authenticated;
grant execute on function public.due_days(uuid) to service_role;
