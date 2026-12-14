create table public.employee_occurrences (
  id uuid primary key,
  employee_id uuid not null references public.employee_records (id) on delete cascade,
  occurrence_date date not null check (occurrence_date between date '2000-01-01' and date '2099-12-31'),
  occurrence_type text not null check (occurrence_type in ('falta', 'atraso', 'saida_antecipada', 'outro')),
  minutes integer check (minutes between 1 and 1440),
  note text check (char_length(note) <= 480),
  status text not null check (
    status in ('aguardando_justificativa', 'em_analise', 'justificada', 'nao_justificada', 'cancelada')
  ),
  created_at timestamptz not null,
  created_by uuid not null,
  created_by_name text not null,
  justification text check (char_length(justification) <= 480 and justification ~ '[^[:space:]]'),
  submitted_at timestamptz,
  submitted_by uuid,
  submitted_by_name text,
  decision_note text check (char_length(decision_note) <= 480),
  decided_at timestamptz,
  decided_by uuid,
  decided_by_name text,
  cancellation_note text check (char_length(cancellation_note) <= 480),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancelled_by_name text,
  cancelled_from_status text check (
    cancelled_from_status in ('aguardando_justificativa', 'em_analise', 'justificada', 'nao_justificada')
  ),
  constraint employee_occurrences_submission_audit check (
    (submitted_at is null and submitted_by is null and submitted_by_name is null and justification is null)
    or (
      submitted_at is not null and submitted_at >= created_at
      and submitted_by is not null and submitted_by_name is not null and justification is not null
    )
  ),
  constraint employee_occurrences_decision_audit check (
    (decided_at is null and decided_by is null and decided_by_name is null and decision_note is null)
    or (
      decided_at is not null and decided_at >= greatest(created_at, submitted_at)
      and decided_by is not null and decided_by_name is not null
    )
  ),
  constraint employee_occurrences_cancellation_audit check (
    (status <> 'cancelada' and cancelled_at is null and cancelled_by is null and cancelled_by_name is null
      and cancellation_note is null and cancelled_from_status is null)
    or (
      status = 'cancelada' and cancelled_at is not null and cancelled_at >= greatest(created_at, submitted_at, decided_at)
      and cancelled_by is not null and cancelled_by_name is not null and cancelled_from_status is not null
    )
  ),
  constraint employee_occurrences_status_audit check (
    case coalesce(cancelled_from_status, status)
      when 'aguardando_justificativa' then submitted_at is null and decided_at is null
      when 'em_analise' then submitted_at is not null and decided_at is null
      when 'justificada' then decided_at is not null
      when 'nao_justificada' then decided_at is not null
      else false
    end
  )
);

create index employee_occurrences_employee_date_idx
  on public.employee_occurrences (employee_id, occurrence_date desc, id);

alter table public.employee_occurrences enable row level security;
revoke all privileges on table public.employee_occurrences from public, anon, authenticated;
grant select on table public.employee_occurrences to authenticated;

-- Occurrences follow the operational record's unit, ownership, and Hub scope.
create policy "View occurrences for a visible employee record"
on public.employee_occurrences for select to authenticated
using (
  exists (select 1 from public.employee_records as entry where entry.id = employee_occurrences.employee_id)
);

create function app_private.lock_employee_occurrence_record(record_id uuid, request_unit_id text, active_only boolean)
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

create function app_private.create_employee_occurrence(
  request_id uuid, record_id uuid, request_unit_id text, occurs_on date, request_type text,
  request_minutes integer, request_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.employee_occurrences%rowtype;
  normalized_note text := nullif(btrim(request_note, E' \t\n\r\f\013'), '');
begin
  select * into actor from app_private.lock_employee_occurrence_record(record_id, request_unit_id, true);
  if not found or actor.actor_role <> 'rh' then
    return false;
  end if;

  if request_id is null or occurs_on is null or occurs_on not between date '2000-01-01' and date '2099-12-31'
    or request_type is null or request_type not in ('falta', 'atraso', 'saida_antecipada', 'outro')
    or request_minutes not between 1 and 1440 or char_length(normalized_note) > 480
  then
    raise exception using errcode = '22023', message = 'Invalid employee occurrence.';
  end if;

  insert into public.employee_occurrences (
    id, employee_id, occurrence_date, occurrence_type, minutes, note, status, created_at, created_by, created_by_name
  )
  values (
    request_id, record_id, occurs_on, request_type, request_minutes, normalized_note,
    'aguardando_justificativa', clock_timestamp(), actor_id, actor.actor_name
  )
  on conflict (id) do nothing;
  if found then
    return true;
  end if;

  select occurrence.* into existing
  from public.employee_occurrences as occurrence
  where occurrence.id = request_id and occurrence.employee_id = record_id;
  if not found then
    return false;
  end if;
  return existing.created_by = actor_id and existing.occurrence_date = occurs_on
    and existing.occurrence_type = request_type
    and existing.minutes is not distinct from request_minutes and existing.note is not distinct from normalized_note;
end;
$$;

create function app_private.update_employee_occurrence(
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
  existing public.employee_occurrences%rowtype;
  normalized_note text := nullif(btrim(request_note, E' \t\n\r\f\013'), '');
  action_time timestamptz;
begin
  select occurrence.employee_id into subject_id
  from public.employee_occurrences as occurrence
  join public.employee_records as entry on entry.id = occurrence.employee_id
  where occurrence.id = request_id and entry.unit_id = request_unit_id;
  if not found then
    return false;
  end if;

  select * into actor from app_private.lock_employee_occurrence_record(subject_id, request_unit_id, false);
  if not found then
    return false;
  end if;

  if new_status is null or expected_status is null then
    return false;
  end if;
  if actor.actor_role = 'colaborador' then
    if new_status <> 'em_analise' or expected_status <> 'aguardando_justificativa' then
      return false;
    end if;
  elsif new_status in ('justificada', 'nao_justificada') then
    if expected_status not in ('aguardando_justificativa', 'em_analise') then
      return false;
    end if;
  elsif new_status <> 'cancelada'
    or expected_status not in ('aguardando_justificativa', 'em_analise', 'justificada', 'nao_justificada')
  then
    return false;
  end if;
  if (new_status = 'em_analise' and normalized_note is null) or char_length(normalized_note) > 480 then
    raise exception using errcode = '22023', message = 'Invalid occurrence action note.';
  end if;

  select occurrence.* into existing
  from public.employee_occurrences as occurrence
  where occurrence.id = request_id and occurrence.employee_id = subject_id
  for update;
  if not found then
    return false;
  end if;

  if existing.status <> expected_status then
    if existing.status <> new_status then
      return false;
    end if;
    case new_status
      when 'em_analise' then
        return existing.submitted_by = actor_id and existing.justification is not distinct from normalized_note;
      when 'cancelada' then
        return existing.cancelled_by = actor_id and existing.cancelled_from_status = expected_status
          and existing.cancellation_note is not distinct from normalized_note;
      else
        return existing.decided_by = actor_id and existing.decision_note is not distinct from normalized_note
          and expected_status = case
            when existing.submitted_at is not null then 'em_analise' else 'aguardando_justificativa' end;
    end case;
  end if;

  action_time := greatest(clock_timestamp(), existing.created_at, existing.submitted_at, existing.decided_at);
  case new_status
    when 'em_analise' then
      update public.employee_occurrences as occurrence
      set status = new_status,
          justification = normalized_note,
          submitted_at = action_time,
          submitted_by = actor_id,
          submitted_by_name = actor.actor_name
      where occurrence.id = request_id;
    when 'cancelada' then
      update public.employee_occurrences as occurrence
      set status = new_status,
          cancellation_note = normalized_note,
          cancelled_at = action_time,
          cancelled_by = actor_id,
          cancelled_by_name = actor.actor_name,
          cancelled_from_status = existing.status
      where occurrence.id = request_id;
    else
      update public.employee_occurrences as occurrence
      set status = new_status,
          decision_note = normalized_note,
          decided_at = action_time,
          decided_by = actor_id,
          decided_by_name = actor.actor_name
      where occurrence.id = request_id;
  end case;
  return found;
end;
$$;

create function public.create_employee_occurrence(
  request_id uuid, record_id uuid, request_unit_id text, occurs_on date, request_type text,
  request_minutes integer default null, request_note text default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.create_employee_occurrence(
    request_id, record_id, request_unit_id, occurs_on, request_type, request_minutes, request_note
  );
$$;

create function public.update_employee_occurrence(
  request_id uuid, request_unit_id text, new_status text, expected_status text, request_note text default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.update_employee_occurrence(request_id, request_unit_id, new_status, expected_status, request_note);
$$;

revoke all privileges on function app_private.lock_employee_occurrence_record(uuid, text, boolean)
from public, anon, authenticated;

revoke all privileges on function
  app_private.create_employee_occurrence(uuid, uuid, text, date, text, integer, text),
  public.create_employee_occurrence(uuid, uuid, text, date, text, integer, text),
  app_private.update_employee_occurrence(uuid, text, text, text, text),
  public.update_employee_occurrence(uuid, text, text, text, text)
from public, anon, authenticated;

grant execute on function
  app_private.create_employee_occurrence(uuid, uuid, text, date, text, integer, text),
  public.create_employee_occurrence(uuid, uuid, text, date, text, integer, text),
  app_private.update_employee_occurrence(uuid, text, text, text, text),
  public.update_employee_occurrence(uuid, text, text, text, text)
to authenticated;
