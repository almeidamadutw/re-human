begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('01000000-0000-4000-8000-000000000001', 'conta-ficticia-1@example.com', '{"rh_central_created":true}'),
  ('01000000-0000-4000-8000-000000000002', 'conta-ficticia-2@example.com', '{}');

do $test$
declare
  first_id uuid := '01000000-0000-4000-8000-000000000001';
  second_id uuid := '01000000-0000-4000-8000-000000000002';
  ticket uuid := '02000000-0000-4000-8000-000000000001';
  actor uuid := '02000000-0000-4000-8000-000000000002';
  create_id uuid := '02000000-0000-4000-8000-000000000003';
  update_id uuid := '02000000-0000-4000-8000-000000000004';
  blocked_id uuid := '02000000-0000-4000-8000-000000000005';
begin
  if has_function_privilege('authenticated','public.central_support_rh_accounts(text,uuid)','EXECUTE')
    or has_function_privilege('anon','public.central_support_rh_claim(uuid,uuid,uuid,text,text,text,text)','EXECUTE')
    or not has_function_privilege('service_role','public.central_support_rh_apply(uuid,uuid,text,text,boolean,text)','EXECUTE') then
    raise exception 'Bridge ACL differs';
  end if;
  if not exists (select 1 from public.central_support_rh_find_email('conta-ficticia-1@example.com')
    where id=first_id and managed and not has_profile) then raise exception 'Managed orphan unavailable'; end if;

  if public.central_support_rh_claim(create_id,ticket,actor,'account.create','salto','test-first','test-fingerprint') <> 'acquired'
    then raise exception 'Creation claim lost'; end if;
  if public.central_support_rh_claim(create_id,ticket,actor,'account.create','salto','test-first','other') <> 'conflict'
    then raise exception 'Replay changed inputs'; end if;
  if public.central_support_rh_claim(update_id,ticket,actor,'account.code','salto','test-first','new') <> 'running'
    then raise exception 'Concurrent code emission permitted'; end if;
  perform public.central_support_rh_apply(create_id,first_id,'Conta fictícia','colaborador',true,null);
  if public.central_support_rh_operation(create_id,ticket,actor,'account.create','salto','test-fingerprint') <> 'succeeded'
    then raise exception 'Completed operation not idempotent'; end if;

  insert into public.profiles(id,full_name,role,unit_id) values(second_id,'Outra conta','colaborador','salto');
  if public.central_support_rh_claim(update_id,ticket,actor,'account.update','salto','test-first','test-update') <> 'acquired'
    then raise exception 'Update claim lost'; end if;
  perform public.central_support_rh_apply(update_id,first_id,'Outra grafia','rh',false,'sorocaba');
  if exists (select 1 from public.central_support_rh_accounts('salto',first_id))
    or not exists (select 1 from public.central_support_rh_accounts('sorocaba',first_id)
      where status='inactive' and role='rh' and name='Outra grafia')
    then raise exception 'Account update or unit scoping incorrect'; end if;

  insert into public.attendance_punches (unit_id,employee_id,punch_date,punch_time)
  values ('salto',second_id,date '2026-12-02',time '09:00');
  if public.central_support_rh_claim(blocked_id,ticket,actor,'account.update','salto','test-second','test-move') <> 'acquired'
    then raise exception 'Second claim lost'; end if;
  begin
    perform public.central_support_rh_apply(blocked_id,second_id,null,null,null,'sorocaba');
    raise exception 'Moved profile with prior punches';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    insert into public.attendance_punches (unit_id,employee_id,punch_date,punch_time)
    values ('sorocaba',second_id,date '2026-12-02',time '09:00');
    raise exception 'Inserted punch cross-unit';
  exception when insufficient_privilege then null;
  end;
  perform public.central_support_rh_finish(blocked_id,'failed',second_id);
  if public.central_support_rh_operation(blocked_id,ticket,actor,'account.update','salto','test-move') <> 'failed'
    then raise exception 'Failed operation not tracked'; end if;
end;
$test$;

rollback;
