-- One row per initial test across four skills ("check"). Listening and reading are rows in attempts,
-- writing is a row in submissions, and speaking is kept here, because recordings never leave the device.
create table public.checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Chosen here, before the attempts exist, so that every device starts and resumes the same ones.
  listening_id uuid not null unique default gen_random_uuid(),
  reading_id uuid not null unique default gen_random_uuid(),
  submission_id uuid references public.submissions (id) on delete set null,
  speaking_skipped boolean,                  -- null until speaking is finished
  speaking jsonb,                            -- {"i3": {"seconds": 32, "pauses": 1}, "t1": null}; null: not measured
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index checks_one_open on public.checks (user_id) where finished_at is null;
create index checks_user on public.checks (user_id, started_at desc);
-- Deleting an account deletes its texts, and each one looks for its rows here.
create index checks_submission on public.checks (submission_id);

alter table public.checks enable row level security;
create policy own_read on public.checks for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.checks from public, anon, authenticated;
grant select on public.checks to authenticated;
-- The online project doesn't give the server access to new tables by itself.
grant all on public.checks to service_role;

-- Stores the text of the writing part, once, and deletes its draft. The caller checks that writing is the current part.
-- Returns 'ok', 'finished' (already submitted) or 'missing' (also when the test is another user's).
create function public.submit_check_writing(p_user uuid, p_check uuid, p_task text, p_body text, p_words int, p_now timestamptz) returns text
language plpgsql set search_path = public, pg_temp as $$
declare v checks; v_submission uuid := gen_random_uuid();
begin
  select * into v from checks where id = p_check and user_id = p_user for update;
  if not found then return 'missing'; end if;
  if v.submission_id is not null or v.finished_at is not null then return 'finished'; end if;
  insert into submissions (id, user_id, paper, task_id, body, word_count, created_at)
    values (v_submission, p_user, 'W', p_task, p_body, p_words, p_now);
  update checks set submission_id = v_submission where id = p_check;
  delete from drafts where user_id = p_user and task_id = p_task;
  return 'ok';
end $$;
revoke all on function public.submit_check_writing(uuid, uuid, text, text, int, timestamptz) from public, anon, authenticated;
grant execute on function public.submit_check_writing(uuid, uuid, text, text, int, timestamptz) to service_role;

-- Goes up with every change to the text, so that one arriving late never replaces a newer one.
alter table public.drafts add column rev int not null default 0;

-- Stores the draft of the writing part if its revision is higher than the stored one. The caller checks that writing is
-- the current part. Waits for a submit of the same test, so that no draft appears after it.
-- Returns the outcome ('ok', 'finished' or 'missing', as above), the stored revision, and whether the stored text is p_body.
create function public.save_check_draft(p_user uuid, p_check uuid, p_task text, p_body text, p_rev int, p_now timestamptz) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare v checks; d drafts;
begin
  select * into v from checks where id = p_check and user_id = p_user for update;
  if not found then return '{"outcome": "missing"}'; end if;
  if v.submission_id is not null or v.finished_at is not null then return '{"outcome": "finished"}'; end if;
  insert into drafts (user_id, task_id, body, rev, updated_at) values (p_user, p_task, p_body, p_rev, p_now)
    on conflict (user_id, task_id) do update set body = excluded.body, rev = excluded.rev, updated_at = excluded.updated_at
    where drafts.rev < excluded.rev;
  select * into d from drafts where user_id = p_user and task_id = p_task;
  return jsonb_build_object('outcome', 'ok', 'rev', d.rev, 'saved', d.body = p_body);
end $$;
revoke all on function public.save_check_draft(uuid, uuid, text, text, int, timestamptz) from public, anon, authenticated;
grant execute on function public.save_check_draft(uuid, uuid, text, text, int, timestamptz) to service_role;
