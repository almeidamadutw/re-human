create table public.employee_records (
  id uuid primary key,
  unit_id text not null references public.units (id),
  profile_id uuid references public.profiles (id) on delete set null,
  full_name text not null check (char_length(full_name) <= 160 and full_name ~ '[^[:space:]]'),
  job_title text check (char_length(job_title) <= 100),
  department text check (char_length(department) <= 100),
  registration_number text check (char_length(registration_number) <= 40 and registration_number ~ '[^[:space:]]'),
  admission_date date check (admission_date between date '1900-01-01' and date '2099-12-31'),
  employment_type text check (char_length(employment_type) <= 60),
  supervisor_name text check (char_length(supervisor_name) <= 160),
  weekly_minutes integer check (weekly_minutes between 1 and 10080),
  active boolean not null default true,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp() check (updated_at >= created_at),
  created_by uuid not null,
  updated_by uuid not null,
  constraint employee_records_unique_unit_profile unique (unit_id, profile_id)
);

create unique index employee_records_unit_registration_idx
  on public.employee_records (unit_id, lower(btrim(registration_number, E' \t\n\r\f\013')))
  where registration_number is not null;
create index employee_records_unit_full_name_idx on public.employee_records (unit_id, full_name, id);
create index employee_records_profile_idx on public.employee_records (profile_id) where profile_id is not null;

alter table public.employee_records enable row level security;
revoke all privileges on table public.employee_records from public, anon, authenticated;
grant select on table public.employee_records to authenticated;

create policy "RH can read operational records from authorized units"
on public.employee_records for select to authenticated
using (unit_id in (select app_private.current_rh_units()));

create policy "Active employees can read their own record from their unit"
on public.employee_records for select to authenticated
using (
  profile_id = (select auth.uid())
  and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  and exists (
    select 1 from public.profiles as profile
    where profile.id = employee_records.profile_id
      and profile.unit_id = employee_records.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create policy "Hub session scope"
on public.employee_records as restrictive for select to authenticated
using (app_private.hub_allows_unit(unit_id));

create function app_private.save_employee_record(
  record_id uuid,
  request_unit_id text,
  record_name text,
  record_active boolean,
  record_position text,
  record_department text,
  record_registration text,
  record_admission_date date,
  record_employment_type text,
  record_supervisor text,
  record_weekly_minutes integer,
  record_profile_id uuid,
  expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing public.employee_records%rowtype;
  whitespace constant text := E' \t\n\r\f\013';
  normalized_name text := nullif(btrim(record_name, whitespace), '');
  normalized_position text := nullif(btrim(record_position, whitespace), '');
  normalized_department text := nullif(btrim(record_department, whitespace), '');
  normalized_registration text := nullif(btrim(record_registration, whitespace), '');
  normalized_employment_type text := nullif(btrim(record_employment_type, whitespace), '');
  normalized_supervisor text := nullif(btrim(record_supervisor, whitespace), '');
  same_payload boolean;
begin
  if not exists (select 1 from app_private.current_rh_units() as allowed(unit_id) where allowed.unit_id = request_unit_id) then
    return false;
  end if;

  if record_id is null or normalized_name is null or record_active is null then
    raise exception using errcode = '22023', message = 'Invalid employee record fields.';
  end if;

  select entry.* into existing
  from public.employee_records as entry
  where entry.id = record_id and entry.unit_id = request_unit_id
  for update;

  if existing.id is null and expected_updated_at is not null then
    return false;
  end if;

  if record_profile_id is not null and record_profile_id is distinct from existing.profile_id then
    if existing.profile_id is not null then
      raise exception using errcode = '22023', message = 'The linked employee profile cannot be replaced.';
    end if;

    -- Hold the target profile's unit and role stable while establishing a link.
    perform profile.id
    from public.profiles as profile
    where profile.id = record_profile_id
      and profile.unit_id = request_unit_id
      and profile.role = 'colaborador'
    for share;
    if not found then
      raise exception using errcode = '22023', message = 'The employee profile is unavailable in this unit.';
    end if;
  end if;

  if existing.id is null then
    insert into public.employee_records (
      id, unit_id, profile_id, full_name, job_title, department, registration_number, admission_date,
      employment_type, supervisor_name, weekly_minutes, active, created_by, updated_by
    ) values (
      record_id, request_unit_id, record_profile_id, normalized_name, normalized_position,
      normalized_department, normalized_registration, record_admission_date, normalized_employment_type,
      normalized_supervisor, record_weekly_minutes, record_active, actor_id, actor_id
    ) on conflict (id) do nothing;
    if found then
      return true;
    end if;

    -- A concurrent retry may have inserted the record with the same ID.
    select entry.* into existing
    from public.employee_records as entry
    where entry.id = record_id and entry.unit_id = request_unit_id
    for update;
    if not found then
      return false;
    end if;
  end if;

  same_payload := row(
    existing.full_name, existing.job_title, existing.department, existing.registration_number, existing.admission_date,
    existing.employment_type, existing.supervisor_name, existing.weekly_minutes, existing.active, existing.profile_id
  ) is not distinct from row(
    normalized_name, normalized_position, normalized_department, normalized_registration, record_admission_date,
    normalized_employment_type, normalized_supervisor, record_weekly_minutes, record_active,
    coalesce(record_profile_id, existing.profile_id)
  );

  if expected_updated_at is null then
    return existing.created_by = actor_id and same_payload;
  end if;
  if existing.updated_at <> expected_updated_at then
    return existing.updated_by = actor_id and same_payload;
  end if;
  if same_payload then
    return true;
  end if;

  update public.employee_records as entry
  set full_name = normalized_name,
      job_title = normalized_position,
      department = normalized_department,
      registration_number = normalized_registration,
      admission_date = record_admission_date,
      employment_type = normalized_employment_type,
      supervisor_name = normalized_supervisor,
      weekly_minutes = record_weekly_minutes,
      active = record_active,
      profile_id = coalesce(entry.profile_id, record_profile_id),
      updated_by = actor_id,
      updated_at = greatest(clock_timestamp(), entry.updated_at + interval '1 microsecond')
  where entry.id = record_id and entry.unit_id = request_unit_id
    and entry.unit_id in (select app_private.current_rh_units());
  return found;
end;
$$;

create function public.save_employee_record(
  record_id uuid,
  request_unit_id text,
  record_name text,
  record_active boolean,
  record_position text default null,
  record_department text default null,
  record_registration text default null,
  record_admission_date date default null,
  record_employment_type text default null,
  record_supervisor text default null,
  record_weekly_minutes integer default null,
  record_profile_id uuid default null,
  expected_updated_at timestamptz default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.save_employee_record(
    record_id, request_unit_id, record_name, record_active, record_position, record_department,
    record_registration, record_admission_date, record_employment_type, record_supervisor,
    record_weekly_minutes, record_profile_id, expected_updated_at
  );
$$;

revoke all privileges on function
  app_private.save_employee_record(uuid, text, text, boolean, text, text, text, date, text, text, integer, uuid, timestamptz),
  public.save_employee_record(uuid, text, text, boolean, text, text, text, date, text, text, integer, uuid, timestamptz)
from public, anon, authenticated;

grant execute on function
  app_private.save_employee_record(uuid, text, text, boolean, text, text, text, date, text, text, integer, uuid, timestamptz),
  public.save_employee_record(uuid, text, text, boolean, text, text, text, date, text, text, integer, uuid, timestamptz)
to authenticated;
