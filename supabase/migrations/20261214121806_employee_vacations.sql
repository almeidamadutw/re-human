create table public.employee_vacations (
  id uuid primary key,
  employee_id uuid not null references public.employee_records (id) on delete cascade,
  start_date date not null check (start_date between date '2000-01-01' and date '2099-12-31'),
  end_date date not null check (end_date between start_date and date '2099-12-31'),
  status text not null check (status in ('pendente', 'aprovada', 'recusada', 'cancelada')),
  note text check (char_length(note) <= 240),
  created_at timestamptz not null,
  created_by uuid not null,
  created_by_name text not null,
  decided_at timestamptz,
  decided_by uuid,
  decided_by_name text,
  decision_note text check (char_length(decision_note) <= 240),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancelled_by_name text,
  cancellation_note text check (char_length(cancellation_note) <= 240),
  constraint employee_vacations_decision_audit check (
    (decided_at is null and decided_by is null and decided_by_name is null and decision_note is null)
    or (decided_at >= created_at and decided_at is not null and decided_by is not null and decided_by_name is not null)
  ),
  constraint employee_vacations_cancellation_audit check (
    (cancelled_at is null and cancelled_by is null and cancelled_by_name is null and cancellation_note is null)
    or (cancelled_at >= greatest(created_at, decided_at) and cancelled_at is not null
      and cancelled_by is not null and cancelled_by_name is not null)
  ),
  constraint employee_vacations_status_audit check (
    (status = 'pendente' and decided_at is null and cancelled_at is null)
    or (status in ('aprovada', 'recusada') and decided_at is not null and cancelled_at is null)
    or (status = 'cancelada' and cancelled_at is not null)
  )
);

create index employee_vacations_employee_period_idx
  on public.employee_vacations (employee_id, start_date, end_date, id);

alter table public.employee_vacations enable row level security;
revoke all privileges on table public.employee_vacations from public, anon, authenticated;
grant select on table public.employee_vacations to authenticated;

-- Reads follow the operational record's RH, employee ownership, and Hub policies.
create policy "View vacations for a visible employee record"
on public.employee_vacations for select to authenticated
using (
  exists (select 1 from public.employee_records as entry where entry.id = employee_vacations.employee_id)
);

-- Lock the same employee record before checking overlap or changing a vacation's status.
create function app_private.lock_employee_vacation_record(record_id uuid, request_unit_id text, active_only boolean)
returns table (actor_role text, actor_name text)
language sql
security invoker
set search_path = ''
as $$
  select profile.role, profile.full_name
  from public.employee_records as entry
  join public.profiles as profile on profile.id = (select auth.uid()) and profile.active
  where entry.id = record_id and entry.unit_id = request_unit_id and (not active_only or entry.active)
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
    and (
      (profile.role = 'rh' and entry.unit_id in (select app_private.current_rh_units()))
      or (
        profile.role = 'colaborador' and entry.profile_id = profile.id and entry.unit_id = profile.unit_id
        and app_private.hub_allows_unit(entry.unit_id)
      )
    )
  for update of entry;
$$;

create function app_private.create_employee_vacation(
  request_id uuid, record_id uuid, request_unit_id text, starts_on date, ends_on date, request_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.employee_vacations%rowtype;
  normalized_note text := nullif(btrim(request_note, E' \t\n\r\f\013'), '');
  created_time timestamptz;
begin
  select * into actor from app_private.lock_employee_vacation_record(record_id, request_unit_id, true);
  if not found then
    return false;
  end if;

  if request_id is null or starts_on is null or ends_on is null
    or starts_on < date '2000-01-01' or ends_on > date '2099-12-31'
    or ends_on < starts_on or char_length(normalized_note) > 240
  then
    raise exception using errcode = '22023', message = 'Invalid employee vacation.';
  end if;

  select vacation.* into existing
  from public.employee_vacations as vacation
  where vacation.id = request_id;
  if found then
    return existing.employee_id = record_id and existing.created_by = actor_id
      and existing.start_date = starts_on and existing.end_date = ends_on
      and existing.note is not distinct from normalized_note;
  end if;

  if exists (
    select 1 from public.employee_vacations as vacation
    where vacation.employee_id = record_id
      and vacation.status in ('pendente', 'aprovada')
      and vacation.start_date <= ends_on and vacation.end_date >= starts_on
  ) then
    raise exception using errcode = '23P01', message = 'The employee already has an overlapping vacation period.';
  end if;

  created_time := clock_timestamp();
  insert into public.employee_vacations (
    id, employee_id, start_date, end_date, status, note, created_at, created_by, created_by_name,
    decided_at, decided_by, decided_by_name
  )
  values (
    request_id, record_id, starts_on, ends_on, case when actor.actor_role = 'rh' then 'aprovada' else 'pendente' end,
    normalized_note, created_time, actor_id, actor.actor_name,
    case when actor.actor_role = 'rh' then created_time end,
    case when actor.actor_role = 'rh' then actor_id end,
    case when actor.actor_role = 'rh' then actor.actor_name end
  )
  on conflict (id) do nothing;
  return found;
end;
$$;

create function app_private.update_employee_vacation(
  request_id uuid, request_unit_id text, new_status text, expected_status text, request_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  subject_id uuid;
  existing public.employee_vacations%rowtype;
  normalized_note text := nullif(btrim(request_note, E' \t\n\r\f\013'), '');
  action_time timestamptz;
begin
  select vacation.employee_id into subject_id
  from public.employee_vacations as vacation
  join public.employee_records as entry on entry.id = vacation.employee_id
  where vacation.id = request_id and entry.unit_id = request_unit_id;
  if not found then
    return false;
  end if;

  select * into actor from app_private.lock_employee_vacation_record(subject_id, request_unit_id, false);
  if not found then
    return false;
  end if;

  if new_status is null or expected_status is null
    or new_status not in ('aprovada', 'recusada', 'cancelada')
    or expected_status not in ('pendente', 'aprovada')
  then
    return false;
  end if;
  if actor.actor_role = 'colaborador' and (new_status <> 'cancelada' or expected_status <> 'pendente') then
    return false;
  end if;
  if new_status <> 'cancelada' and expected_status <> 'pendente' then
    return false;
  end if;
  if char_length(normalized_note) > 240 then
    raise exception using errcode = '22023', message = 'Invalid vacation action note.';
  end if;

  select vacation.* into existing
  from public.employee_vacations as vacation
  where vacation.id = request_id and vacation.employee_id = subject_id
  for update;
  if not found then
    return false;
  end if;

  if existing.status <> expected_status then
    if existing.status <> new_status then
      return false;
    end if;
    if new_status = 'cancelada' then
      return existing.cancelled_by = actor_id
        and existing.cancellation_note is not distinct from normalized_note
        and expected_status = case when existing.decided_at is null then 'pendente' else 'aprovada' end;
    end if;
    return existing.decided_by = actor_id and existing.decision_note is not distinct from normalized_note;
  end if;

  action_time := greatest(clock_timestamp(), existing.created_at, existing.decided_at);
  if new_status = 'cancelada' then
    update public.employee_vacations as vacation
    set status = new_status,
        cancelled_at = action_time,
        cancelled_by = actor_id,
        cancelled_by_name = actor.actor_name,
        cancellation_note = normalized_note
    where vacation.id = request_id;
  else
    update public.employee_vacations as vacation
    set status = new_status,
        decided_at = action_time,
        decided_by = actor_id,
        decided_by_name = actor.actor_name,
        decision_note = normalized_note
    where vacation.id = request_id;
  end if;
  return found;
end;
$$;

create function public.create_employee_vacation(
  request_id uuid, record_id uuid, request_unit_id text, starts_on date, ends_on date,
  request_note text default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.create_employee_vacation(request_id, record_id, request_unit_id, starts_on, ends_on, request_note);
$$;

create function public.update_employee_vacation(
  request_id uuid, request_unit_id text, new_status text, expected_status text, request_note text default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.update_employee_vacation(request_id, request_unit_id, new_status, expected_status, request_note);
$$;

revoke all privileges on function app_private.lock_employee_vacation_record(uuid, text, boolean)
from public, anon, authenticated;

revoke all privileges on function
  app_private.create_employee_vacation(uuid, uuid, text, date, date, text),
  public.create_employee_vacation(uuid, uuid, text, date, date, text),
  app_private.update_employee_vacation(uuid, text, text, text, text),
  public.update_employee_vacation(uuid, text, text, text, text)
from public, anon, authenticated;

grant execute on function
  app_private.create_employee_vacation(uuid, uuid, text, date, date, text),
  public.create_employee_vacation(uuid, uuid, text, date, date, text),
  app_private.update_employee_vacation(uuid, text, text, text, text),
  public.update_employee_vacation(uuid, text, text, text, text)
to authenticated;
