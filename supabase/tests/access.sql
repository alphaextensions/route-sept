-- Checks the access rules on the local Supabase database (npm run db:test).
-- Everything runs in one transaction that rolls back. The first failed check stops psql with an error.
begin;

-- Learner A is ...0a, learner B is ...0b.
insert into auth.users (id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create schema chk; grant usage on schema chk to public;
create function chk.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when insufficient_privilege then return true; end $$;

-- B has a running attempt (...01) and a finished one (...02), each with one answer.
set local role service_role;
insert into attempts (id,user_id,paper,set_kind,mode,content_version,item_ids,option_order) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','L','full','exam',1,'{l1}','{"l1":[2,0,3,1]}');
insert into attempts (id,user_id,paper,set_kind,mode,content_version,item_ids,option_order,finished_at,points,nclc) values ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000b','L','full','exam',1,'{l1}','{"l1":[2,0,3,1]}',now(),458,7);
insert into responses (attempt_id,item_id,choice,correct) values ('10000000-0000-0000-0000-000000000001','l1',0,true), ('10000000-0000-0000-0000-000000000002','l1',0,true);
insert into submissions values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','W','A1','Salut',null,1);
insert into feedback (submission_id,model,prompt_version) values ('20000000-0000-0000-0000-000000000001','m','v1');
insert into entitlements (user_id,product,expires_at,stripe_session_id) values ('00000000-0000-0000-0000-00000000000b','course',now()+interval '1 year','cs_access_test');
insert into drafts (user_id,task_id,body) values ('00000000-0000-0000-0000-00000000000b','A2','Brouillon');
insert into usage_daily (user_id,kind,used) values ('00000000-0000-0000-0000-00000000000b','speaking',1);
insert into official_results (user_id,taken_on,listening,reading,writing,speaking) values ('00000000-0000-0000-0000-00000000000b','2026-01-15',458,453,10,10);
insert into checks (id,user_id,submission_id) values ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000001');
insert into checks (user_id) values ('00000000-0000-0000-0000-00000000000a');
do $$ begin
  assert (select count(*) from profiles where id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b')) = 2, 'a profile is made for each new user';
  assert use_quota('00000000-0000-0000-0000-00000000000a','writing',2) and use_quota('00000000-0000-0000-0000-00000000000a','writing',2), 'two uses allowed';
  assert not use_quota('00000000-0000-0000-0000-00000000000a','writing',2), 'third use refused';
  assert (select used from usage_daily where user_id = '00000000-0000-0000-0000-00000000000a') = 2, 'a refused use is not counted';
  assert (select set_id = '1' and heard = '{}' and current_index = 0 from attempts where id = '10000000-0000-0000-0000-000000000001'), 'new attempt defaults';
end $$;

-- B, who owns both attempts.
reset role; set local role authenticated; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
do $$ begin
  assert (select count(*) from attempts where id = '10000000-0000-0000-0000-000000000001') = 0, 'running attempt hidden from its owner';
  assert (select count(*) from responses where attempt_id = '10000000-0000-0000-0000-000000000001') = 0, 'running answers hidden from their owner';
  assert (select count(*) from attempts where id = '10000000-0000-0000-0000-000000000002') = 1, 'finished attempt visible';
  assert (select count(*) from responses where attempt_id = '10000000-0000-0000-0000-000000000002') = 1, 'finished answers visible';
  assert (select count(*) from attempts) = 1 and (select count(*) from responses) = 1 and (select count(*) from submissions) = 1 and (select count(*) from feedback) = 1 and (select count(*) from entitlements) = 1, 'owner sees own rows';
  assert (select count(*) from drafts) = 1 and (select count(*) from usage_daily) = 1 and (select count(*) from official_results) = 1, 'owner sees own drafts, usage and official results';
  assert (select array_agg(id) from checks) = '{30000000-0000-0000-0000-000000000001}', 'owner sees exactly their own initial test';
  assert chk.fails($q$insert into checks (user_id) values ('00000000-0000-0000-0000-00000000000b')$q$), 'cannot insert an initial test';
  assert chk.fails($q$update checks set finished_at = now()$q$), 'cannot change an initial test';
  assert chk.fails($q$delete from checks$q$), 'cannot delete an initial test';
  assert chk.fails($q$insert into attempts (id,user_id,paper,set_kind,mode,content_version,item_ids,option_order) values ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000b','L','full','exam',1,'{l1}','{}')$q$), 'cannot insert an attempt';
  assert chk.fails($q$update attempts set finished_at = now() where id = '10000000-0000-0000-0000-000000000001'$q$), 'cannot finish an attempt';
  assert chk.fails($q$insert into responses (attempt_id,item_id,choice,correct) values ('10000000-0000-0000-0000-000000000002','l2',0,true)$q$), 'cannot insert an answer';
  assert chk.fails($q$update responses set correct = true$q$), 'cannot change an answer';
  assert chk.fails($q$select save_answers('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','[]',0)$q$), 'the owner cannot call save_answers';
  assert chk.fails($q$select mark_heard('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','l1')$q$), 'the owner cannot call mark_heard';
  assert chk.fails($q$select finish_attempt('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','[]',now(),'{}',10)$q$), 'the owner cannot call finish_attempt';
  assert chk.fails($q$select merge_answers('10000000-0000-0000-0000-000000000001','[]')$q$), 'the owner cannot call merge_answers';
  assert chk.fails($q$select submit_check_writing('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','A1','x',1,now())$q$), 'the owner cannot call submit_check_writing';
  assert chk.fails($q$select save_check_draft('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','A1','x',1,0,gen_random_uuid(),now())$q$), 'the owner cannot call save_check_draft';
end $$;

-- A, who must see nothing of B's.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
do $$ declare n bigint; begin
  assert (select count(*) from profiles) = 1, 'sees only own profile';
  assert (select count(*) from attempts where id = '10000000-0000-0000-0000-000000000002') = 0, 'cannot see another user''s finished attempt';
  assert (select count(*) from responses where attempt_id = '10000000-0000-0000-0000-000000000002') = 0, 'cannot see another user''s answers';
  assert (select count(*) from attempts) + (select count(*) from responses) + (select count(*) from submissions) + (select count(*) from feedback) + (select count(*) from entitlements) = 0, 'sees nothing of another user';
  assert (select count(*) from drafts) = 0, 'cannot read another user''s drafts';
  assert (select count(*) from official_results) = 0, 'cannot read another user''s official results';
  assert (select count(*) from usage_daily where user_id <> '00000000-0000-0000-0000-00000000000a') = 0, 'cannot read another user''s usage';
  assert (select count(*) from checks where user_id <> '00000000-0000-0000-0000-00000000000a') = 0, 'cannot read another user''s initial test';
  update profiles set test_date = '2027-03-01';
  get diagnostics n = row_count;
  assert n = 1, 'can change exactly their own profile';
  assert chk.fails($q$update profiles set created_at = now()$q$), 'cannot change a profile column outside the granted five';
  assert chk.fails($q$update profiles set id = '00000000-0000-0000-0000-00000000000b'$q$), 'cannot change a profile id';
  insert into drafts (task_id, body) values ('A1','Bonjour');
  assert chk.fails($q$insert into entitlements (user_id,product,expires_at) values ('00000000-0000-0000-0000-00000000000a','course',now())$q$), 'cannot grant own access';
  assert chk.fails($q$update attempts set points = 699$q$), 'cannot change a score';
  assert chk.fails($q$update usage_daily set used = 0$q$), 'cannot reset quota';
  assert chk.fails($q$select use_quota('00000000-0000-0000-0000-00000000000a','writing',99)$q$), 'cannot call quota function';
  assert chk.fails($q$insert into drafts (user_id,task_id,body) values ('00000000-0000-0000-0000-00000000000b','A1','x')$q$), 'cannot write another user''s draft';
end $$;

-- Signed-out visitors.
reset role; set local role anon; set local request.jwt.claims = '{"role":"anon"}';
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    assert chk.fails(format('select * from public.%I', t)), 'signed-out visitors read nothing: ' || t;
  end loop;
  assert chk.fails($q$select save_answers('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','[]',0)$q$), 'a signed-out visitor cannot call save_answers';
  assert chk.fails($q$select mark_heard('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','l1')$q$), 'a signed-out visitor cannot call mark_heard';
  assert chk.fails($q$select finish_attempt('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','[]',now(),'{}',10)$q$), 'a signed-out visitor cannot call finish_attempt';
  assert chk.fails($q$select merge_answers('10000000-0000-0000-0000-000000000001','[]')$q$), 'a signed-out visitor cannot call merge_answers';
  assert chk.fails($q$select submit_check_writing('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','A1','x',1,now())$q$), 'a signed-out visitor cannot call submit_check_writing';
  assert chk.fails($q$select save_check_draft('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','A1','x',1,0,gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call save_check_draft';
end $$;

-- The schema as a whole.
reset role;
do $$ declare found text; begin
  select string_agg(relname, ', ') into found from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p') and not relrowsecurity;
  assert found is null, 'row level security is off on: ' || found;
  select string_agg(distinct p.oid::regprocedure::text, ', ') into found from pg_proc p, unnest(array['anon','authenticated']) r where p.pronamespace = 'public'::regnamespace and has_function_privilege(r, p.oid, 'execute');
  assert found is null, 'browser roles can call: ' || found;
  -- A view runs as its owner, past row level security, unless it is security_invoker. A materialized view cannot be.
  select string_agg(distinct c.relname, ', ') into found from pg_class c, unnest(array['anon','authenticated']) r
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('v','m')
      and (has_table_privilege(r, c.oid, 'select') or has_any_column_privilege(r, c.oid, 'select'))
      and not coalesce((select o.option_value::boolean from pg_options_to_table(c.reloptions) o where o.option_name = 'security_invoker'), false);
  assert found is null, 'browser roles can read views that skip row level security: ' || found;
  -- Everything signed-in learners may do, whether granted to them or to everyone.
  select string_agg(g, ' ' order by g collate "C") into found from (
    select c.relname || ':' || a.privilege_type as g from pg_class c, aclexplode(c.relacl) a
      where c.relnamespace = 'public'::regnamespace and a.grantee in (0, 'authenticated'::regrole)
    union all
    select c.relname || '.' || t.attname || ':' || a.privilege_type from pg_class c join pg_attribute t on t.attrelid = c.oid, aclexplode(t.attacl) a
      where c.relnamespace = 'public'::regnamespace and a.grantee in (0, 'authenticated'::regrole)
  ) grants;
  assert found = 'attempts:SELECT checks:SELECT drafts:DELETE drafts:INSERT drafts:SELECT drafts:UPDATE entitlements:SELECT feedback:SELECT official_results:DELETE official_results:INSERT official_results:SELECT profiles.display_name:UPDATE profiles.exam:UPDATE profiles.target_nclc:UPDATE profiles.test_date:UPDATE profiles.ui_lang:UPDATE profiles:SELECT responses:SELECT submissions:SELECT usage_daily:SELECT',
    'grants of authenticated differ from the expected list: ' || found;
end $$;

-- A table added later starts closed to browser roles.
create table public.chk_later (id int);
do $$ begin
  assert not has_table_privilege('anon', 'public.chk_later', 'select,insert,update,delete,truncate,references,trigger'), 'new tables are closed to anon';
  assert not has_table_privilege('authenticated', 'public.chk_later', 'select,insert,update,delete,truncate,references,trigger'), 'new tables are closed to authenticated';
end $$;

delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert not exists (select 1 from attempts where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from responses where attempt_id in ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'))
    and not exists (select 1 from submissions where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from feedback where submission_id = '20000000-0000-0000-0000-000000000001')
    and not exists (select 1 from entitlements where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from drafts where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from usage_daily where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from official_results where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from checks where user_id = '00000000-0000-0000-0000-00000000000b'),
    'deleting the account deletes its data';
end $$;

rollback;
\echo ALL DATABASE CHECKS PASS
