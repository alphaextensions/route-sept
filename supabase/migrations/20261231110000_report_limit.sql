-- Keeps a learner's report about a step, unless the learner has an open one about that step, or has sent p_limit in the
-- 24 hours before p_now. Reports of one learner run one after another, so sending many at once doesn't get past the limit.
-- Returns 'ok', 'open' (there is one already, and nothing changes) or 'too many'.
-- The caller checks that the learner may open the lesson and that it has this step.
create function public.report_problem(
  p_user uuid, p_lesson text, p_step text, p_note text, p_now timestamptz, p_limit int
) returns text
language plpgsql set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('report_problem:' || p_user, 0));
  if exists (
    select from problem_reports where user_id = p_user and lesson_id = p_lesson and step_id = p_step and resolved_at is null
  ) then
    return 'open';
  end if;
  if (select count(*) from problem_reports where user_id = p_user and created_at > p_now - interval '24 hours') >= p_limit then
    return 'too many';
  end if;
  insert into problem_reports (user_id, lesson_id, step_id, note, created_at) values (p_user, p_lesson, p_step, p_note, p_now);
  return 'ok';
end $$;
revoke all on function public.report_problem(uuid, text, text, text, timestamptz, int) from public, anon, authenticated;
grant execute on function public.report_problem(uuid, text, text, text, timestamptz, int) to service_role;
