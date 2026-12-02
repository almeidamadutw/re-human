create table app_private.central_support_rh_operations (
  id uuid primary key,
  ticket_id uuid not null,
  actor_id uuid not null,
  action text not null check (action in ('account.create', 'account.update', 'account.code')),
  unit_id text not null references public.units (id),
  resource_key text not null,
  fingerprint text not null,
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  outcome text check (outcome in ('succeeded', 'failed', 'unknown')),
  profile_id uuid
);

revoke all on table app_private.central_support_rh_operations from public, anon, authenticated, service_role;

create unique index central_support_rh_op_running
  on app_private.central_support_rh_operations (resource_key) where finished_at is null;

create function public.central_support_rh_operation(
  op_id uuid, related_ticket uuid, operator_id uuid, op_action text,
  unit_code text, input_fingerprint text
) returns text
language sql stable security definer set search_path = ''
as $$
  select case when ticket_id <> related_ticket or actor_id <> operator_id
      or action <> op_action or unit_id <> unit_code or fingerprint <> input_fingerprint
    then 'conflict'
    when finished_at is not null then outcome
    when started_at > clock_timestamp() - interval '5 minutes' then 'running'
    else 'unknown'
  end
  from app_private.central_support_rh_operations
  where id = op_id;
$$;

create function public.central_support_rh_claim(
  op_id uuid, related_ticket uuid, operator_id uuid, op_action text,
  unit_code text, account_key text, input_fingerprint text
) returns text
language plpgsql security definer set search_path = ''
as $$
declare previous app_private.central_support_rh_operations%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account_key, 0));

  select * into previous from app_private.central_support_rh_operations where id = op_id;
  if found then
    if previous.ticket_id <> related_ticket or previous.actor_id <> operator_id
      or previous.action <> op_action or previous.unit_id <> unit_code
      or previous.resource_key <> account_key or previous.fingerprint <> input_fingerprint then
      return 'conflict';
    end if;
    if previous.finished_at is not null then return previous.outcome; end if;
    if previous.started_at > clock_timestamp() - interval '5 minutes' then return 'running'; end if;
  end if;

  update app_private.central_support_rh_operations
  set outcome = 'unknown', finished_at = clock_timestamp()
  where resource_key = account_key and finished_at is null
    and started_at <= clock_timestamp() - interval '5 minutes';
  if previous.id is not null then return 'unknown'; end if;

  insert into app_private.central_support_rh_operations
    (id, ticket_id, actor_id, action, unit_id, resource_key, fingerprint)
  values (op_id, related_ticket, operator_id, op_action, unit_code, account_key, input_fingerprint)
  on conflict do nothing;
  if not found then return 'running'; end if;
  return 'acquired';
end;
$$;

create function public.central_support_rh_finish(op_id uuid, result text, target_id uuid default null)
returns boolean
language sql security definer set search_path = ''
as $$
  with finished as (
    update app_private.central_support_rh_operations
    set outcome = result, finished_at = clock_timestamp(), profile_id = target_id
    where id = op_id and finished_at is null
    returning id
  )
  select exists (select 1 from finished);
$$;

create function public.central_support_rh_accounts(unit_code text, target_id uuid default null)
returns table(id uuid, name text, email text, unit text, role text, status text)
language sql stable security definer set search_path = ''
as $$
  select profile.id, profile.full_name, auth_user.email::text, profile.unit_id,
    profile.role, case when profile.active then 'active' else 'inactive' end
  from public.profiles as profile
  join auth.users as auth_user on auth_user.id = profile.id
  where profile.unit_id = unit_code and (target_id is null or profile.id = target_id)
  order by profile.full_name, profile.id;
$$;

create function public.central_support_rh_find_email(email_address text)
returns table(id uuid, managed boolean, has_profile boolean)
language sql stable security definer set search_path = ''
as $$
  select auth_user.id,
    coalesce(auth_user.raw_app_meta_data -> 'rh_central_created' = 'true'::jsonb, false),
    exists (select 1 from public.profiles as profile where profile.id = auth_user.id)
  from auth.users as auth_user
  where lower(auth_user.email) = email_address and auth_user.deleted_at is null;
$$;

create function app_private.guard_employee_unit_record()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.profiles
  where id = new.employee_id and unit_id = new.unit_id and role = 'colaborador' and active
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'Este colaborador não tem acesso ativo na unidade.';
  end if;
  return new;
end;
$$;

revoke all on function app_private.guard_employee_unit_record() from public, anon, authenticated;
create trigger guard_employee_unit_shift before insert on public.shifts
for each row execute function app_private.guard_employee_unit_record();
create trigger guard_employee_unit_punch before insert on public.attendance_punches
for each row execute function app_private.guard_employee_unit_record();

create function public.central_support_rh_apply(
  op_id uuid, target_id uuid, target_name text, target_role text,
  target_status boolean, target_unit text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  operation app_private.central_support_rh_operations%rowtype;
  saved public.profiles%rowtype;
begin
  select * into operation from app_private.central_support_rh_operations
  where id = op_id and finished_at is null for update;

  if not found or operation.action not in ('account.create', 'account.update') then
    raise exception using errcode = 'PT409', message = 'Operação de acesso indisponível.';
  end if;
  if operation.action = 'account.create' then
    insert into public.profiles (id, full_name, role, unit_id, active)
    values (target_id, target_name, target_role, operation.unit_id, target_status);
  else
    select * into saved from public.profiles
    where id = target_id and unit_id = operation.unit_id for update;
    if not found then
      raise exception using errcode = 'PT404', message = 'Conta indisponível na unidade.';
    end if;
    if target_unit is not null and target_unit <> saved.unit_id and (
      exists (select 1 from public.shifts where employee_id = saved.id)
      or exists (select 1 from public.attendance_punches where employee_id = saved.id)
    ) then
      raise exception using errcode = 'PT409', message = 'A pessoa possui histórico de ponto ou escala na unidade. A transferência exige preservar esses registros.';
    end if;
    if target_role = 'rh' and saved.role = 'colaborador' and exists (
      select 1 from public.shifts where employee_id = saved.id and cancelled_at is null
        and shift_date >= (now() at time zone 'America/Sao_Paulo')::date
    ) then
      raise exception using errcode = 'PT409', message = 'Existem turnos atuais ou futuros. Revise a escala antes de alterar o perfil.';
    end if;
    update public.profiles
    set full_name = coalesce(target_name, saved.full_name),
        role = coalesce(target_role, saved.role),
        active = coalesce(target_status, saved.active),
        unit_id = coalesce(target_unit, saved.unit_id)
    where id = saved.id;
  end if;

  perform public.central_support_rh_finish(op_id, 'succeeded', target_id);
end;
$$;

revoke all on function
  public.central_support_rh_operation(uuid, uuid, uuid, text, text, text),
  public.central_support_rh_claim(uuid, uuid, uuid, text, text, text, text),
  public.central_support_rh_finish(uuid, text, uuid),
  public.central_support_rh_accounts(text, uuid),
  public.central_support_rh_find_email(text),
  public.central_support_rh_apply(uuid, uuid, text, text, boolean, text)
from public, anon, authenticated;

grant execute on function
  public.central_support_rh_operation(uuid, uuid, uuid, text, text, text),
  public.central_support_rh_claim(uuid, uuid, uuid, text, text, text, text),
  public.central_support_rh_finish(uuid, text, uuid),
  public.central_support_rh_accounts(text, uuid),
  public.central_support_rh_find_email(text),
  public.central_support_rh_apply(uuid, uuid, text, text, boolean, text)
to service_role;
