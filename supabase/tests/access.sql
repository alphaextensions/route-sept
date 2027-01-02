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
insert into lesson_progress (user_id,lesson_id) values ('00000000-0000-0000-0000-00000000000b','m01-l1');
insert into lesson_work (user_id,lesson_id,step_id,body,rev,writer) values ('00000000-0000-0000-0000-00000000000b','m01-l1','w1','Salut',1,gen_random_uuid());
insert into review_cards (user_id,card_id,fr,en,due) values ('00000000-0000-0000-0000-00000000000b','c1','Salut','Hi','2026-03-02');
insert into access_requests (user_id,note) values ('00000000-0000-0000-0000-00000000000b','Please');
insert into staff (user_id) values ('00000000-0000-0000-0000-00000000000b');
insert into admin_audit (staff_id,action,target_user) values ('00000000-0000-0000-0000-00000000000b','grant','00000000-0000-0000-0000-00000000000b');
insert into problem_reports (user_id,lesson_id,step_id,note) values ('00000000-0000-0000-0000-00000000000b','m01-l1','c1','Two right answers');
insert into staff_used_forms (user_id,request_id) values ('00000000-0000-0000-0000-00000000000b',gen_random_uuid());
do $$ declare t text; begin
  foreach t in array array['update admin_audit set action = action','delete from admin_audit','truncate admin_audit'] loop
    assert chk.fails(t), 'the record of what staff did cannot be changed, not even by the server: ' || t;
  end loop;
  assert (select count(*) from profiles where id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b')) = 2, 'a profile is made for each new user';
  assert chk.fails('select from learner_activity'), 'everybody''s activity is read only inside the staff functions';
  assert use_quota('00000000-0000-0000-0000-00000000000a','writing',2) and use_quota('00000000-0000-0000-0000-00000000000a','writing',2), 'two uses allowed';
  assert not use_quota('00000000-0000-0000-0000-00000000000a','writing',2), 'third use refused';
  assert (select used from usage_daily where user_id = '00000000-0000-0000-0000-00000000000a') = 2, 'a refused use is not counted';
  assert (select set_id = '1' and heard = '{}' and read_as_text = '{}' and current_index = 0 from attempts where id = '10000000-0000-0000-0000-000000000001'), 'new attempt defaults';
end $$;

-- Still the server, as B, who is staff: nothing is done at a time that is missing, or for a missing yes or no.
do $$ declare q text; b text := $q$'00000000-0000-0000-0000-00000000000b'$q$; begin
  foreach q in array array[
    format('staff_end_premium(%s,%s,'''',gen_random_uuid(),null)', b, b),
    format('staff_answer_request(%s,%s,false,null,'''',gen_random_uuid(),null)', b, b),
    format('staff_resolve_report(%s,(select id from problem_reports where user_id = %s),'''',gen_random_uuid(),null)', b, b),
    format('set_staff_by_script(%s,null)', b),
    'set_staff_by_script(null,false)'
  ] loop
    begin
      execute 'select ' || q;
      raise assert_failure using message = 'a null went through: ' || q;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  assert (select count(*) from staff where user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'staff stay staff';
  assert (select count(*) from admin_audit where staff_id = '00000000-0000-0000-0000-00000000000b') = 1, 'nothing is recorded';
end $$;

-- B, who owns both attempts.
reset role; set local role authenticated; set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
do $$ declare t text; c text; begin
  assert (select count(*) from attempts where id = '10000000-0000-0000-0000-000000000001') = 0, 'running attempt hidden from its owner';
  assert (select count(*) from responses where attempt_id = '10000000-0000-0000-0000-000000000001') = 0, 'running answers hidden from their owner';
  assert (select count(*) from attempts where id = '10000000-0000-0000-0000-000000000002') = 1, 'finished attempt visible';
  assert (select count(*) from responses where attempt_id = '10000000-0000-0000-0000-000000000002') = 1, 'finished answers visible';
  assert (select count(*) from attempts) = 1 and (select count(*) from responses) = 1 and (select count(*) from submissions) = 1 and (select count(*) from feedback) = 1 and (select count(*) from entitlements) = 1, 'owner sees own rows';
  assert (select count(*) from drafts) = 1 and (select count(*) from usage_daily) = 1 and (select count(*) from official_results) = 1, 'owner sees own drafts, usage and official results';
  assert (select array_agg(id) from checks) = '{30000000-0000-0000-0000-000000000001}', 'owner sees exactly their own initial test';
  assert (select count(*) from lesson_progress) = 1 and (select count(*) from lesson_work) = 1 and (select count(*) from review_cards) = 1 and (select count(*) from access_requests) = 1, 'owner sees own course rows';
  foreach t in array array['staff','admin_audit','problem_reports','staff_used_forms','sign_in_links','password_tries','password_notes'] loop
    assert chk.fails(format('select from %I', t)), 'even staff cannot read in the browser: ' || t;
  end loop;
  foreach t in array array['lesson_progress','lesson_work','review_cards','access_requests','staff','admin_audit','problem_reports','staff_used_forms'] loop
    c := case t when 'admin_audit' then 'staff_id' else 'user_id' end;
    assert chk.fails(format('insert into %I (%I) values (''00000000-0000-0000-0000-00000000000b'')', t, c)), 'cannot insert into ' || t;
    assert chk.fails(format('update %I set %I = ''00000000-0000-0000-0000-00000000000b''', t, c)), 'cannot change ' || t;
    assert chk.fails(format('delete from %I', t)), 'cannot delete from ' || t;
  end loop;
  assert chk.fails($q$update profiles set daily_minutes = 30$q$), 'cannot change the daily minutes';
  assert chk.fails($q$select save_lesson('00000000-0000-0000-0000-00000000000b','m01-l1',1,1,'{}',true,'{}','[]','2026-03-01',now())$q$), 'the owner cannot call save_lesson';
  assert chk.fails($q$select save_lesson_work('00000000-0000-0000-0000-00000000000b','m01-l1','w1','x',1,0,gen_random_uuid(),now())$q$), 'the owner cannot call save_lesson_work';
  assert chk.fails($q$select restart_lesson('00000000-0000-0000-0000-00000000000b','m01-l1',1,now())$q$), 'the owner cannot call restart_lesson';
  assert chk.fails($q$select report_problem('00000000-0000-0000-0000-00000000000b','m01-l1','c1',null,now(),10)$q$), 'the owner cannot call report_problem';
  assert chk.fails($q$select admin_overview(now())$q$), 'even staff cannot call admin_overview in the browser';
  assert chk.fails($q$select admin_learners('','all',1,0,now())$q$), 'even staff cannot call admin_learners in the browser';
  assert chk.fails($q$select admin_people('{00000000-0000-0000-0000-00000000000b}',now())$q$), 'even staff cannot call admin_people in the browser';
  assert chk.fails($q$select admin_learner('00000000-0000-0000-0000-00000000000b')$q$), 'even staff cannot call admin_learner in the browser';
  assert chk.fails($q$select admin_lesson_results('{m01-l1}')$q$), 'even staff cannot call admin_lesson_results in the browser';
  assert chk.fails($q$select admin_open_reports('m01-l1')$q$), 'even staff cannot call admin_open_reports in the browser';
  assert chk.fails($q$select admin_step_results('m01-l1')$q$), 'even staff cannot call admin_step_results in the browser';
  assert chk.fails($q$select premium_at(now())$q$), 'even staff cannot call premium_at in the browser';
  assert chk.fails($q$select staff_note('x')$q$), 'even staff cannot call staff_note in the browser';
  assert chk.fails($q$select staff_form_used(gen_random_uuid())$q$), 'even staff cannot call staff_form_used in the browser';
  assert chk.fails($q$select staff_give_premium('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b',now() + interval '1 year','',gen_random_uuid(),now())$q$), 'even staff cannot call staff_give_premium in the browser';
  assert chk.fails($q$select staff_end_premium('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b','',gen_random_uuid(),now())$q$), 'even staff cannot call staff_end_premium in the browser';
  assert chk.fails($q$select staff_answer_request('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b',false,null,'',gen_random_uuid(),now())$q$), 'even staff cannot call staff_answer_request in the browser';
  assert chk.fails($q$select staff_resolve_report('00000000-0000-0000-0000-00000000000b',1,'',gen_random_uuid(),now())$q$), 'even staff cannot call staff_resolve_report in the browser';
  assert chk.fails($q$select staff_remove_note('00000000-0000-0000-0000-00000000000b',1,now())$q$), 'even staff cannot call staff_remove_note in the browser';
  assert (select array_agg(note) from access_requests) = '{Please}' and chk.fails('select handled_by from access_requests'), 'the owner reads their request, but not who answered it';
  assert chk.fails($q$insert into drafts (task_id,body) values ('A1','Bonjour')$q$), 'cannot write a draft past the server';
  assert chk.fails($q$update drafts set body = 'x'$q$) and chk.fails('delete from drafts'), 'cannot change a draft past the server';
  assert chk.fails($q$insert into official_results (taken_on,listening,reading,writing,speaking) values ('2026-01-15',458,453,10,10)$q$) and chk.fails('delete from official_results'), 'cannot write official results past the server';
  assert chk.fails($q$update profiles set extra_time = 50$q$), 'more time is saved by the server alone';
  assert chk.fails($q$update profiles set left_out = '{m02}'$q$), 'what is left out is saved by the server alone';
  assert chk.fails($q$select take_sign_in_link('a','c','sign-in',now(),5,5,5)$q$), 'the owner cannot call take_sign_in_link';
  assert chk.fails($q$select take_password_try('a','c',now(),5,5,5)$q$), 'the owner cannot call take_password_try';
  assert chk.fails($q$select note_password('00000000-0000-0000-0000-00000000000b')$q$), 'the owner cannot call note_password';
  assert chk.fails($q$select request_access('00000000-0000-0000-0000-00000000000b',null,null,now(),0)$q$), 'the owner cannot call request_access';
  assert chk.fails($q$select set_staff_by_script('00000000-0000-0000-0000-00000000000b',true)$q$), 'even staff cannot call set_staff_by_script in the browser';
  assert chk.fails($q$insert into checks (user_id) values ('00000000-0000-0000-0000-00000000000b')$q$), 'cannot insert an initial test';
  assert chk.fails($q$update checks set finished_at = now()$q$), 'cannot change an initial test';
  assert chk.fails($q$delete from checks$q$), 'cannot delete an initial test';
  assert chk.fails($q$insert into attempts (id,user_id,paper,set_kind,mode,content_version,item_ids,option_order) values ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000b','L','full','exam',1,'{l1}','{}')$q$), 'cannot insert an attempt';
  assert chk.fails($q$update attempts set finished_at = now() where id = '10000000-0000-0000-0000-000000000001'$q$), 'cannot finish an attempt';
  assert chk.fails($q$insert into responses (attempt_id,item_id,choice,correct) values ('10000000-0000-0000-0000-000000000002','l2',0,true)$q$), 'cannot insert an answer';
  assert chk.fails($q$update responses set correct = true$q$), 'cannot change an answer';
  assert chk.fails($q$select save_answers('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','[]',0)$q$), 'the owner cannot call save_answers';
  assert chk.fails($q$select mark_heard('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','l1',false)$q$), 'the owner cannot call mark_heard';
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
  assert (select count(*) from lesson_progress) + (select count(*) from lesson_work) + (select count(*) from review_cards) + (select count(*) from access_requests) = 0, 'cannot read another user''s course rows';
  update profiles set test_date = '2027-03-01';
  get diagnostics n = row_count;
  assert n = 1, 'can change exactly their own profile';
  assert chk.fails($q$update profiles set created_at = now()$q$), 'cannot change a profile column outside the granted five';
  assert chk.fails($q$update profiles set id = '00000000-0000-0000-0000-00000000000b'$q$), 'cannot change a profile id';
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
  assert chk.fails($q$select mark_heard('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','l1',false)$q$), 'a signed-out visitor cannot call mark_heard';
  assert chk.fails($q$select finish_attempt('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-000000000001','[]',now(),'{}',10)$q$), 'a signed-out visitor cannot call finish_attempt';
  assert chk.fails($q$select merge_answers('10000000-0000-0000-0000-000000000001','[]')$q$), 'a signed-out visitor cannot call merge_answers';
  assert chk.fails($q$select submit_check_writing('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','A1','x',1,now())$q$), 'a signed-out visitor cannot call submit_check_writing';
  assert chk.fails($q$select save_check_draft('00000000-0000-0000-0000-00000000000b','30000000-0000-0000-0000-000000000001','A1','x',1,0,gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call save_check_draft';
  assert chk.fails($q$select save_lesson('00000000-0000-0000-0000-00000000000b','m01-l1',1,1,'{}',true,'{}','[]','2026-03-01',now())$q$), 'a signed-out visitor cannot call save_lesson';
  assert chk.fails($q$select save_lesson_work('00000000-0000-0000-0000-00000000000b','m01-l1','w1','x',1,0,gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call save_lesson_work';
  assert chk.fails($q$select restart_lesson('00000000-0000-0000-0000-00000000000b','m01-l1',1,now())$q$), 'a signed-out visitor cannot call restart_lesson';
  assert chk.fails($q$select report_problem('00000000-0000-0000-0000-00000000000b','m01-l1','c1',null,now(),10)$q$), 'a signed-out visitor cannot call report_problem';
  assert chk.fails($q$select admin_overview(now())$q$), 'a signed-out visitor cannot call admin_overview';
  assert chk.fails($q$select admin_learners('','all',1,0,now())$q$), 'a signed-out visitor cannot call admin_learners';
  assert chk.fails($q$select admin_people('{00000000-0000-0000-0000-00000000000b}',now())$q$), 'a signed-out visitor cannot call admin_people';
  assert chk.fails($q$select admin_learner('00000000-0000-0000-0000-00000000000b')$q$), 'a signed-out visitor cannot call admin_learner';
  assert chk.fails($q$select admin_lesson_results('{m01-l1}')$q$), 'a signed-out visitor cannot call admin_lesson_results';
  assert chk.fails($q$select admin_open_reports('m01-l1')$q$), 'a signed-out visitor cannot call admin_open_reports';
  assert chk.fails($q$select admin_step_results('m01-l1')$q$), 'a signed-out visitor cannot call admin_step_results';
  assert chk.fails($q$select premium_at(now())$q$), 'a signed-out visitor cannot call premium_at';
  assert chk.fails($q$select staff_note('x')$q$), 'a signed-out visitor cannot call staff_note';
  assert chk.fails($q$select staff_form_used(gen_random_uuid())$q$), 'a signed-out visitor cannot call staff_form_used';
  assert chk.fails($q$select staff_give_premium('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b',now() + interval '1 year','',gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call staff_give_premium';
  assert chk.fails($q$select staff_end_premium('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b','',gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call staff_end_premium';
  assert chk.fails($q$select staff_answer_request('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b',false,null,'',gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call staff_answer_request';
  assert chk.fails($q$select staff_resolve_report('00000000-0000-0000-0000-00000000000b',1,'',gen_random_uuid(),now())$q$), 'a signed-out visitor cannot call staff_resolve_report';
  assert chk.fails($q$select staff_remove_note('00000000-0000-0000-0000-00000000000b',1,now())$q$), 'a signed-out visitor cannot call staff_remove_note';
  assert chk.fails($q$select take_sign_in_link('a','c','sign-in',now(),5,5,5)$q$), 'a signed-out visitor cannot call take_sign_in_link';
  assert chk.fails($q$select take_password_try('a','c',now(),5,5,5)$q$), 'a signed-out visitor cannot call take_password_try';
  assert chk.fails($q$select note_password('00000000-0000-0000-0000-00000000000b')$q$), 'a signed-out visitor cannot call note_password';
  assert chk.fails($q$select request_access('00000000-0000-0000-0000-00000000000b',null,null,now(),0)$q$), 'a signed-out visitor cannot call request_access';
  assert chk.fails($q$select set_staff_by_script('00000000-0000-0000-0000-00000000000b',true)$q$), 'a signed-out visitor cannot call set_staff_by_script';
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
  assert found = 'access_requests.created_at:SELECT access_requests.handled_at:SELECT access_requests.note:SELECT access_requests.user_id:SELECT attempts:SELECT checks:SELECT drafts:SELECT entitlements:SELECT feedback:SELECT lesson_progress:SELECT lesson_work:SELECT official_results:SELECT profiles.display_name:UPDATE profiles.exam:UPDATE profiles.target_nclc:UPDATE profiles.test_date:UPDATE profiles.ui_lang:UPDATE profiles:SELECT responses:SELECT review_cards:SELECT submissions:SELECT usage_daily:SELECT',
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
    and not exists (select 1 from checks where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from lesson_progress where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from lesson_work where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from review_cards where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from access_requests where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from staff where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from problem_reports where user_id = '00000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from staff_used_forms where user_id = '00000000-0000-0000-0000-00000000000b'),
    'deleting the account deletes its data';
  assert (select count(*) from admin_audit where target_user = '00000000-0000-0000-0000-00000000000b') = 1, 'the record of what staff did stays';
end $$;

-- The auth server may not move an account to another address, nor note down a new one. Its role can't be taken on here, so its
-- trigger is tried on a copy of the table by another role.
create table chk.users as select id, email, email_change, email_confirmed_at, last_sign_in_at, deleted_at from auth.users where false;
grant select, update on chk.users to authenticated;
do $$ begin
  execute (select replace(pg_get_triggerdef(oid), 'auth.users', 'chk.users') from pg_trigger where tgname = 'no_email_change' and tgrelid = 'auth.users'::regclass);
  insert into chk.users (id, email, email_change) values (gen_random_uuid(), 'a@example.test', ''), (gen_random_uuid(), null, '');
end $$;
set local role authenticated;
do $$ begin
  assert chk.fails('update chk.users set email = ''b@example.test'' where email is not null'), 'an address cannot be changed';
  assert chk.fails('update chk.users set email = null where email is not null'), 'nor taken away';
  assert chk.fails('update chk.users set email_change = ''b@example.test'' where email is not null'), 'nor can a new one wait to be confirmed';
  update chk.users set email = 'c@example.test' where email is null;
  update chk.users set email = email, email_change = '', email_confirmed_at = now(), last_sign_in_at = now();
  update chk.users set email = 'gone', email_change = 'gone', deleted_at = now() where email = 'a@example.test';
end $$;
reset role;
update auth.users set email = 'moved@example.test' where id = '00000000-0000-0000-0000-00000000000a';

rollback;
\echo ALL DATABASE CHECKS PASS
