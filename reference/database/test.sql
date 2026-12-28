-- Checks the access rules on a plain Postgres. Run: psql -v ON_ERROR_STOP=1 -f test.sql (on an EMPTY throwaway database only)
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
\i schema.sql
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
create schema chk; grant usage on schema chk to public;
create function chk.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when insufficient_privilege then return true; end $$;
set role service_role;
insert into attempts (id,user_id,paper,set_kind,mode,content_version,item_ids,option_order,points,nclc) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','L','full','exam',1,'{l1}','{}',458,7);
insert into responses values ('10000000-0000-0000-0000-000000000001','l1',0,true);
insert into submissions values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','W','A1','Salut',null,1);
insert into feedback (submission_id,model,prompt_version) values ('20000000-0000-0000-0000-000000000001','m','v1');
insert into entitlements (user_id,product,expires_at,stripe_session_id) values ('00000000-0000-0000-0000-00000000000b','course',now()+interval '1 year','cs_1');
do $$ begin
  assert (select count(*) from profiles) = 2, 'a profile is made for each new user';
  assert use_quota('00000000-0000-0000-0000-00000000000a','writing',2) and use_quota('00000000-0000-0000-0000-00000000000a','writing',2), 'two uses allowed';
  assert not use_quota('00000000-0000-0000-0000-00000000000a','writing',2), 'third use refused';
  assert (select used from usage_daily) = 2, 'a refused use is not counted';
end $$;
reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  assert (select count(*) from profiles) = 1, 'sees only own profile';
  assert (select count(*) from attempts) + (select count(*) from responses) + (select count(*) from submissions) + (select count(*) from feedback) + (select count(*) from entitlements) = 0, 'sees nothing of another user';
  update profiles set test_date = '2027-03-01'; insert into drafts (task_id, body) values ('A1','Bonjour');
  assert chk.fails($q$insert into entitlements (user_id,product,expires_at) values ('00000000-0000-0000-0000-00000000000a','course',now())$q$), 'cannot grant own access';
  assert chk.fails($q$update attempts set points = 699$q$), 'cannot change a score';
  assert chk.fails($q$update usage_daily set used = 0$q$), 'cannot reset quota';
  assert chk.fails($q$select use_quota('00000000-0000-0000-0000-00000000000a','writing',99)$q$), 'cannot call quota function';
  assert chk.fails($q$insert into drafts (user_id,task_id,body) values ('00000000-0000-0000-0000-00000000000b','A1','x')$q$), 'cannot write another user''s draft';
end $$;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert (select count(*) from attempts) = 1 and (select count(*) from responses) = 1 and (select count(*) from feedback) = 1, 'owner sees own rows'; end $$;
reset role; set role anon;
do $$ begin assert chk.fails('select * from profiles'), 'signed-out visitors read nothing'; end $$;
reset role; delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert (select count(*) from attempts) + (select count(*) from submissions) + (select count(*) from feedback) + (select count(*) from entitlements) = 0, 'deleting the account deletes its data'; end $$;
\echo ALL DATABASE CHECKS PASS
