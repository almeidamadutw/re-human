-- One entry per operation, transaction and unit. Imports still use the
-- original statement trigger. No personnel, payroll or medical fields are stored.
set local lock_timeout = '3s';

create or replace function app_private.describe_hub_hr_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  branch text;
  label text := tg_argv[0];
  scope text[];
begin
  if actor is null then return null; end if;
  select s.units into scope from app_private.hub_native_sessions s
    where s.id = (auth.jwt()->>'session_id')::uuid and s.subject=actor and s.lease_until > now();
  if not found then return null; end if;

  if tg_argv[1]='employee' then
    select r.unit_id into branch from public.employee_records r
      where r.id=new.employee_id and r.access_only_since is null;
  else
    branch := new.unit_id;
  end if;
  if branch is null or not coalesce(branch=any(scope), false) then return null; end if;

  case tg_table_name
    when 'employee_records' then
      if new.access_only_since is not null then return null; end if;
      if new.active is distinct from old.active then
        label := case when new.active then 'Cadastro reativado' else 'Cadastro inativado' end;
      end if;
    when 'employee_requests' then
      if new.status is distinct from old.status then
        label := case new.status when 'aprovada' then 'Solicitação aprovada'
          when 'recusada' then 'Solicitação recusada' else label end;
      elsif new.adjustment_recorded_at is distinct from old.adjustment_recorded_at then
        label := 'Ajuste de ponto registrado';
      else return null;
      end if;
    when 'employee_vacations' then
      if new.status is distinct from old.status then
        label := case new.status when 'aprovada' then 'Férias aprovadas'
          when 'recusada' then 'Férias recusadas' when 'cancelada' then 'Férias canceladas' else label end;
      end if;
    when 'employee_commissions' then
      if new.cancelled_at is not null and old.cancelled_at is null then label := 'Comissão cancelada'; end if;
    when 'employee_occurrences' then
      if new.status is distinct from old.status then
        label := case new.status when 'em_analise' then 'Justificativa enviada'
          when 'justificada' then 'Justificativa aceita' when 'nao_justificada' then 'Justificativa recusada'
          when 'cancelada' then 'Ocorrência cancelada' else label end;
      end if;
    when 'employee_point_closings' then
      if new.reopened_at is not null and old.reopened_at is null then label := 'Espelho de ponto reaberto';
      elsif new.closed_at is distinct from old.closed_at then label := 'Espelho de ponto fechado';
      else return null;
      end if;
    when 'employee_documents' then
      if new.status <> 'disponivel' or new.available_at is null or old.available_at is not null then return null; end if;
    when 'recruitment_vacancies' then
      if new.status is distinct from old.status then
        label := case new.status when 'encerrado' then 'Vaga encerrada' else 'Vaga reaberta' end;
      end if;
    when 'recruitment_applications' then
      if new.status is distinct from old.status then
        label := case new.status when 'entrevista' then 'Candidatura para entrevista'
          when 'em_analise' then 'Candidatura em análise' when 'aprovada' then 'Candidatura aprovada'
          when 'recusada' then 'Candidatura recusada' else label end;
      elsif new.cv_available_at is distinct from old.cv_available_at and new.cv_available_at is not null then
        label := 'Currículo recebido';
      else return null;
      end if;
    when 'admission_document_requests' then
      if new.status is not distinct from old.status then return null; end if;
      label := case new.status when 'enviado' then 'Documento de admissão enviado'
        when 'conferido' then 'Documento de admissão conferido'
        when 'correcao' then 'Correção de documento solicitada' else label end;
    when 'shifts' then
      if new.cancelled_at is not null and old.cancelled_at is null then label := 'Escala cancelada'; end if;
    else null;
  end case;

  insert into app_private.hub_team_actions(subject,unit_id,action)
    values(actor,branch,label) on conflict do nothing;
  return null;
end;
$$;
revoke all on function app_private.describe_hub_hr_change() from public,anon,authenticated,service_role;

-- Keep the insert triggers. Replace the former undifferentiated update for
-- each table instead of adding another event on top of it.
do $$
declare item record;
begin
  for item in select * from (values
    ('shifts','unit','Escala alterada'),
    ('shift_templates','unit','Modelo de escala atualizado'),
    ('employee_requests','unit','Solicitação tratada'),
    ('employee_records','unit','Cadastro atualizado'),
    ('employee_company_details','employee','Vínculo atualizado'),
    ('employee_commissions','employee','Comissão revisada'),
    ('employee_vacations','employee','Férias atualizadas'),
    ('employee_vacation_balances','employee','Saldo de férias atualizado'),
    ('employee_occurrences','employee','Ocorrência atualizada'),
    ('employee_documents','employee','Documento disponibilizado'),
    ('recruitment_vacancies','unit','Vaga atualizada'),
    ('recruitment_applications','unit','Candidatura atualizada'),
    ('admission_document_requests','unit','Checklist de admissão atualizado'),
    ('employee_point_closings','unit','Espelho de ponto reaberto')
  ) as entries(rel,src,label) loop
    execute format('create or replace trigger hub_team_update after update on public.%I
       for each row when (old.* is distinct from new.*)
       execute function app_private.describe_hub_hr_change(%L,%L)',item.rel,item.label,item.src);
  end loop;
end;
$$;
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
    select a.subject, a.unit_id as unit, a.action, a.occurred_at as occurred,
      case
        when a.action like '%escala%' or a.action like 'Escala%' then 'Escalas'
        when a.action like '%ponto%' or a.action='Ponto importado' then 'Ponto'
        when a.action like 'Solicitação%' then 'Solicitações'
        when a.action like 'Férias%' or a.action like 'Saldo de férias%' then 'Férias'
        when a.action like 'Vaga%' or a.action like 'Candidatura%' or a.action='Currículo recebido' then 'Recrutamento'
        when a.action like 'Ocorrência%' or a.action like 'Justificativa%' then 'Ocorrências'
        when a.action like 'Comissão%' then 'Comissões'
        when a.action='Documento disponibilizado' then 'Documentos'
        when a.action like '%admissão%' or a.action in ('Correção de documento solicitada','Documento solicitado') then 'Admissão'
        else 'Cadastros'
      end as area,
      case
        when a.action in ('Solicitação aprovada','Férias aprovadas','Candidatura aprovada','Justificativa aceita') then 'aprovado'
        when a.action in ('Solicitação recusada','Férias recusadas','Candidatura recusada','Justificativa recusada') then 'recusado'
        when a.action like '%cancelada%' then 'cancelada'
        when a.action in ('Espelho de ponto reaberto','Vaga reaberta') then 'reaberto'
        when a.action in ('Espelho de ponto fechado','Vaga encerrada') then 'encerrado'
        when a.action='Candidatura em análise' then 'em_analise'
        when a.action='Candidatura para entrevista' then 'entrevista'
        when a.action='Documento de admissão conferido' then 'conferido'
        when a.action='Correção de documento solicitada' then 'correcao'
      end as outcome
    from app_private.hub_team_actions a
    where a.subject=any(p_subjects) and a.unit_id=any(p_units)
      and a.occurred_at>=starts and a.occurred_at<ends
  ),
  daily as (
    select (occurred at time zone 'America/Sao_Paulo')::date as day,subject,unit,action,area,outcome,
      count(*) as count,max(occurred) as "lastAt"
    from events group by 1,2,3,4,5,6
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(daily)) order by day,subject,unit,action),'[]'::jsonb) into report from daily;
  return report;
end;
$$;
revoke all on function public.hub_team_metrics(text,text,text[],uuid[],date,date) from public,anon,authenticated,service_role;
grant execute on function public.hub_team_metrics(text,text,text[],uuid[],date,date) to anon;
