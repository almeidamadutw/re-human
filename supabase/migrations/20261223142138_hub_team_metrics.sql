-- Only completed writes from an active Hub session. The author is never the
-- beneficiary of an HR operation unless that person submitted it themselves.
set local lock_timeout = '3s';

create table if not exists app_private.hub_team_actions (
  tx bigint not null default pg_current_xact_id()::text::bigint,
  subject uuid not null,
  unit_id text not null,
  action text not null,
  occurred_at timestamptz not null default statement_timestamp(),
  primary key (tx, subject, unit_id, action)
);
alter table app_private.hub_team_actions enable row level security;
revoke all on app_private.hub_team_actions from public, anon, authenticated, service_role;
create index if not exists hub_team_actions_scope on app_private.hub_team_actions (subject, unit_id, occurred_at);

-- Statement triggers keep bulk imports cheap. Count each kind of work once
-- per transaction and unit, even if a single import contains thousands of rows.
create or replace function app_private.record_hub_team_action() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  scope text[];
  touched text[];
begin
  if actor is null then return null; end if;
  select s.units into scope from app_private.hub_native_sessions s
    where s.id = (auth.jwt()->>'session_id')::uuid and s.subject = actor and s.lease_until > now();
  if not found then return null; end if;

  case tg_argv[1]
    when 'employee' then
      select array_agg(distinct r.unit_id) into touched from changed c join public.employee_records r on r.id=c.employee_id;
    when 'document' then
      select array_agg(distinct r.unit_id) into touched from changed c join public.employee_records r on r.id=c.employee_id
        where c.status='disponivel' and c.available_at is not null;
    when 'application' then
      select array_agg(distinct c.unit_id) into touched from changed c join previous p using(id)
        where c.status is distinct from p.status or c.cv_available_at is distinct from p.cv_available_at;
    when 'unit' then
      select array_agg(distinct c.unit_id) into touched from changed c;
  end case;

  insert into app_private.hub_team_actions (subject, unit_id, action)
    select actor, unit, tg_argv[0] from unnest(touched) as unit where unit=any(scope)
    on conflict do nothing;
  return null;
end;
$$;
revoke all on function app_private.record_hub_team_action() from public, anon, authenticated, service_role;

-- Only the final document upload matters. The preparation of a CV is not
-- an application decision. Admission requests already track each transition.
do $$
declare
  item record;
  operation text;
  label text;
begin
  for item in select * from (values
    ('shifts','unit','Escala cadastrada','Escala alterada'),
    ('shift_templates','unit','Modelo de escala criado','Modelo de escala atualizado'),
    ('attendance_punches','unit','Ponto importado',null),
    ('employee_requests','unit','Solicitação enviada','Solicitação tratada'),
    ('employee_records','unit','Cadastro criado','Cadastro atualizado'),
    ('employee_company_details','employee','Vínculo cadastrado','Vínculo atualizado'),
    ('employee_commissions','employee','Comissão registrada','Comissão revisada'),
    ('employee_vacations','employee','Férias registradas','Férias atualizadas'),
    ('employee_vacation_balances','employee','Saldo de férias registrado','Saldo de férias atualizado'),
    ('employee_occurrences','employee','Ocorrência registrada','Ocorrência atualizada'),
    ('employee_documents','document',null,'Documento disponibilizado'),
    ('recruitment_vacancies','unit','Vaga criada','Vaga atualizada'),
    ('recruitment_applications','application','Candidatura registrada','Candidatura atualizada'),
    ('admission_document_requests','unit','Documento solicitado','Checklist de admissão atualizado'),
    ('employee_point_closings','unit','Espelho de ponto fechado','Espelho de ponto reaberto')
  ) as definitions(relation,source,created,edited) loop
    foreach operation in array array['insert','update'] loop
      label := case when operation='insert' then item.created else item.edited end;
      if label is null then continue; end if;
      execute format('create or replace trigger %I after %s on public.%I referencing %s new table as changed
        for each statement execute function app_private.record_hub_team_action(%L, %L)',
        'hub_team_'||operation, operation, item.relation,
        case when item.source='application' and operation='update' then 'old table as previous' else '' end,
        label, case when item.source='application' and operation='insert' then 'unit' else item.source end);
    end loop;
  end loop;
end;
$$;

-- Only the Hub backend holds the directory credential. No account details,
-- business keys, free text or raw audit rows are exposed through this RPC.
create or replace function public.hub_team_metrics(
  p_app text, p_token text, p_units text[], p_subjects uuid[], p_from date, p_until date
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  starts timestamptz;
  ends timestamptz;
  report jsonb;
begin
  if p_app is distinct from 're-human' or p_token is null or octet_length(p_token)<>43
    or p_token !~ '^[A-Za-z0-9_-]{43}$' or not exists (
      select 1 from hub_legacy_directory.credentials c
      where c.app=p_app and c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
    ) then raise exception using errcode='PT403', message='Consulta não autorizada.'; end if;
  if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until)
    or (p_until-p_from) not between 1 and 31
    or coalesce(cardinality(p_units),0) not between 1 and 100
    or coalesce(cardinality(p_subjects),0) not between 1 and 1000
  then raise exception using errcode='22023', message='Período ou escopo inválido.'; end if;
  starts := p_from::timestamp at time zone 'America/Sao_Paulo';
  ends := p_until::timestamp at time zone 'America/Sao_Paulo';

  with events as (
    select a.subject, a.unit_id as unit, a.action, a.occurred_at as occurred
    from app_private.hub_team_actions a
    where a.subject=any(p_subjects) and a.unit_id=any(p_units)
      and a.occurred_at>=starts and a.occurred_at<ends
  ),
  daily as (
    select (occurred at time zone 'America/Sao_Paulo')::date as day, subject, unit, action,
      count(*) as count, max(occurred) as "lastAt"
    from events group by 1,2,3,4
  )
  select coalesce(jsonb_agg(to_jsonb(daily) order by day, subject, unit, action),'[]'::jsonb) into report from daily;
  return report;
end;
$$;
revoke all on function public.hub_team_metrics(text,text,text[],uuid[],date,date) from public, anon, authenticated, service_role;
grant execute on function public.hub_team_metrics(text,text,text[],uuid[],date,date) to anon;
