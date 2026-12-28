-- Route Sept: first version of the database, for Supabase Postgres.
-- Rule: people may read only their own rows. Scores, feedback, access and quotas are
-- written only by the server (service role), so nobody can edit their own result.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  ui_lang text not null default 'en' check (ui_lang in ('en','fr')),
  exam text not null default 'tcf-canada' check (exam in ('tcf-canada','tef-canada')),
  test_date date,
  target_nclc smallint not null default 7 check (target_nclc between 4 and 10),
  created_at timestamptz not null default now()
);

-- One row per listening or reading run.
create table public.attempts (
  id uuid primary key,                       -- made in the browser, so a re-send is harmless
  user_id uuid not null references auth.users (id) on delete cascade,
  exam text not null default 'tcf-canada',
  paper char(1) not null check (paper in ('L','R')),
  set_kind text not null check (set_kind in ('full','short','level','mistakes')),
  mode text not null check (mode in ('exam','practice')),
  content_version int not null,
  item_ids text[] not null,
  option_order jsonb not null,               -- {"l1":[2,0,3,1]}: the order the options were shown in
  set_id text not null default '1',          -- which set of this kind
  heard text[] not null default '{}',        -- items whose recording has been played
  current_index int not null default 0,      -- position in item_ids, so a reload returns to it
  started_at timestamptz not null default now(),
  deadline_at timestamptz,                   -- set by the server for exam mode
  finished_at timestamptz,
  points smallint check (points between 0 and 699),
  nclc smallint check (nclc between 3 and 10) -- 3 means below NCLC 4
);
create index attempts_user on public.attempts (user_id, started_at desc);

create table public.responses (
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  item_id text not null,
  choice smallint check (choice between 0 and 3), -- index in the original option list; null = left blank
  correct boolean not null,
  answered_at timestamptz not null default now(),
  primary key (attempt_id, item_id)
);

-- One row per writing or speaking answer sent for feedback.
create table public.submissions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  paper char(1) not null check (paper in ('W','S')),
  task_id text not null,
  body text not null check (char_length(body) <= 9000), -- the text, or the transcript of the recording
  audio_path text,                           -- private storage path; cleared when the recording is deleted
  word_count int not null,
  created_at timestamptz not null default now()
);
create index submissions_user on public.submissions (user_id, created_at desc);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','done','failed')),
  score smallint check (score between 0 and 20),
  nclc smallint check (nclc between 3 and 10),
  result jsonb,
  model text not null,
  prompt_version text not null,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index feedback_submission on public.feedback (submission_id);

create table public.drafts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id text not null,
  body text not null check (char_length(body) <= 9000),
  updated_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product text not null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  stripe_session_id text unique,             -- unique, so a repeated webhook cannot grant access twice
  revoked_at timestamptz                     -- set on refund
);

create table public.usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  kind text not null check (kind in ('writing','speaking','examiner')),
  used int not null default 0,
  primary key (user_id, day, kind)
);

-- Real exam results that learners choose to share. Used to check how accurate our estimates are.
create table public.official_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exam text not null default 'tcf-canada',
  taken_on date not null,
  listening smallint not null check (listening between 0 and 699),
  reading smallint not null check (reading between 0 and 699),
  writing smallint not null check (writing between 0 and 20),
  speaking smallint not null check (speaking between 0 and 20),
  consent_at timestamptz not null default now()
);

-- Takes one use of a daily allowance. Returns false when the allowance is spent.
create function public.use_quota(p_user uuid, p_kind text, p_limit int) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_limit < 1 then return false; end if;
  insert into usage_daily as u (user_id, kind, used) values (p_user, p_kind, 1)
  on conflict (user_id, day, kind) do update set used = u.used + 1 where u.used < p_limit;
  return found;
end $$;
revoke all on function public.use_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.use_quota(uuid, text, int) to service_role;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin insert into public.profiles (id) values (new.id); return new; end $$;
-- Supabase lets browser roles run new functions by default, so take that back.
revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.attempts enable row level security;
alter table public.responses enable row level security;
alter table public.submissions enable row level security;
alter table public.feedback enable row level security;
alter table public.drafts enable row level security;
alter table public.entitlements enable row level security;
alter table public.usage_daily enable row level security;
alter table public.official_results enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant update (display_name, ui_lang, exam, test_date, target_nclc) on public.profiles to authenticated;
grant insert, update, delete on public.drafts to authenticated;
grant insert, delete on public.official_results to authenticated;
grant all on all tables in schema public to service_role;
-- Supabase opens new tables to browser roles by default. Start them closed instead.
alter default privileges in schema public revoke all on tables from anon, authenticated;

create policy own_read on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy own_edit on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- A running attempt is invisible to every browser role: option_order and correct would give the answers away.
create policy own_read on public.attempts for select to authenticated using (user_id = (select auth.uid()) and finished_at is not null);
create policy own_read on public.responses for select to authenticated using (exists (select 1 from public.attempts a where a.id = attempt_id and a.user_id = (select auth.uid()) and a.finished_at is not null));
create policy own_read on public.submissions for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.feedback for select to authenticated using (exists (select 1 from public.submissions s where s.id = submission_id and s.user_id = (select auth.uid())));
create policy own_all on public.drafts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_read on public.entitlements for select to authenticated using (user_id = (select auth.uid()));
create policy own_read on public.usage_daily for select to authenticated using (user_id = (select auth.uid()));
create policy own_all on public.official_results for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
