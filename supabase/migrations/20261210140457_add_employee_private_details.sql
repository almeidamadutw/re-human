create table public.employee_private_details (
  employee_id uuid primary key references public.employee_records (id) on delete cascade,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  updated_at timestamptz not null,
  updated_by uuid not null
);

alter table public.employee_private_details enable row level security;
revoke all privileges on table public.employee_private_details from public, anon, authenticated;
grant select on table public.employee_private_details to authenticated;

create policy "RH can read private details from authorized units"
on public.employee_private_details for select to authenticated
using (
  exists (
    select 1 from public.employee_records as entry
    where entry.id = employee_private_details.employee_id
      and entry.unit_id in (select app_private.current_rh_units())
  )
);

create function public.get_employee_private_details(record_id uuid, request_unit_id text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'details', coalesce(private.details, '{}'::jsonb),
    'updatedAt', entry.updated_at
  )
  from public.employee_records as entry
  left join public.employee_private_details as private on private.employee_id = entry.id
  where entry.id = record_id
    and entry.unit_id = request_unit_id
    and entry.unit_id in (select app_private.current_rh_units());
$$;

create function app_private.normalize_employee_private_details(incoming jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  limits constant jsonb := '{
    "socialName": 160, "birthDate": 10, "cpf": 14, "rg": 30,
    "phone": 32, "email": 254, "postalCode": 9, "street": 160,
    "addressNumber": 20, "complement": 120, "neighborhood": 100,
    "city": 100, "state": 2, "emergencyName": 160, "emergencyPhone": 32,
    "emergencyRelationship": 60, "pixKeyType": 10, "pixKey": 254, "pixHolder": 160
  }'::jsonb;
  whitespace constant text := E' \t\n\r\f\013';
  normalized jsonb := '{}'::jsonb;
  field record;
  field_value text;
  birth_date date;
  pix_type text;
  pix_key text;
  phone_digits text;
begin
  if jsonb_typeof(incoming) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Invalid employee private details.';
  end if;

  for field in select item.key, item.value from jsonb_each(incoming) as item loop
    if not (limits ? field.key) or jsonb_typeof(field.value) <> 'string' then
      raise exception using errcode = '22023', message = 'Invalid employee private details.';
    end if;
    field_value := nullif(btrim(field.value #>> '{}', whitespace), '');
    if field_value is null then
      continue;
    end if;
    if char_length(field_value) > (limits ->> field.key)::integer then
      raise exception using errcode = '22023', message = 'Invalid employee private details.';
    end if;
    if field.key = 'state' then
      field_value := upper(field_value);
    end if;
    normalized := normalized || jsonb_build_object(field.key, field_value);
  end loop;

  if normalized ? 'birthDate' then
    if (normalized ->> 'birthDate') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception using errcode = '22023', message = 'Invalid birth date.';
    end if;
    begin
      birth_date := (normalized ->> 'birthDate')::date;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception using errcode = '22023', message = 'Invalid birth date.';
    end;
    if birth_date not between date '1900-01-01' and timezone('America/Sao_Paulo', statement_timestamp())::date then
      raise exception using errcode = '22023', message = 'Invalid birth date.';
    end if;
  end if;

  if (normalized ->> 'cpf') !~ '^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$'
    or (normalized ->> 'postalCode') !~ '^\d{5}-?\d{3}$'
    or (normalized ->> 'state') !~ '^[A-Z]{2}$'
    or (normalized ->> 'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  then
    raise exception using errcode = '22023', message = 'Invalid employee private details.';
  end if;
  if normalized ? 'cpf' then
    normalized := normalized || jsonb_build_object('cpf', regexp_replace(normalized ->> 'cpf', '[^0-9]', '', 'g'));
  end if;
  if normalized ? 'postalCode' then
    normalized := normalized || jsonb_build_object('postalCode', replace(normalized ->> 'postalCode', '-', ''));
  end if;

  pix_type := normalized ->> 'pixKeyType';
  pix_key := normalized ->> 'pixKey';
  if pix_type is not null or pix_key is not null then
    if pix_type is null or pix_key is null then
      raise exception using errcode = '22023', message = 'Invalid Pix key.';
    end if;
    if not (case pix_type
      when 'cpf' then pix_key ~ '^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$'
      when 'cnpj' then upper(pix_key) ~ '^([A-Z0-9]{12}\d{2}|[A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}/[A-Z0-9]{4}-\d{2})$'
      when 'telefone' then pix_key ~ '^\+?[0-9 ()-]+$'
      when 'email' then char_length(pix_key) <= 77 and pix_key ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      when 'aleatoria' then pix_key ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
      else false
    end) then
      raise exception using errcode = '22023', message = 'Invalid Pix key.';
    end if;
    case pix_type
      when 'cpf', 'cnpj' then pix_key := upper(regexp_replace(pix_key, '[./-]', '', 'g'));
      when 'telefone' then
        phone_digits := regexp_replace(pix_key, '[^0-9]', '', 'g');
        if pix_key !~ '^\+' and char_length(phone_digits) between 10 and 11 then
          phone_digits := '55' || phone_digits;
        elsif pix_key !~ '^\+' and phone_digits !~ '^55[0-9]{10,11}$' then
          raise exception using errcode = '22023', message = 'Invalid Pix key.';
        end if;
        if phone_digits !~ '^[1-9][0-9]{1,14}$' then
          raise exception using errcode = '22023', message = 'Invalid Pix key.';
        end if;
        pix_key := '+' || phone_digits;
      else pix_key := lower(pix_key);
    end case;
    normalized := normalized || jsonb_build_object('pixKey', pix_key);
  end if;

  return normalized;
end;
$$;

create function app_private.save_employee_profile(
  record_id uuid,
  request_unit_id text,
  record_name text,
  record_active boolean,
  record_position text,
  record_department text,
  record_admission_date date,
  record_employment_type text,
  record_supervisor text,
  record_weekly_minutes integer,
  record_profile_id uuid,
  expected_updated_at timestamptz,
  record_details jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing public.employee_records%rowtype;
  previous_details jsonb;
  normalized_details jsonb;
  details_changed boolean;
  current_version timestamptz;
begin
  if not exists (select 1 from app_private.current_rh_units() as allowed(unit_id) where allowed.unit_id = request_unit_id) then
    return false;
  end if;
  if record_id is null then
    raise exception using errcode = '22023', message = 'Invalid employee record fields.';
  end if;
  if record_details is not null then
    normalized_details := app_private.normalize_employee_private_details(record_details);
  end if;

  -- Serialize profile saves even before the legacy base row has been inserted.
  perform pg_advisory_xact_lock(hashtextextended('employee-profile:' || record_id::text, 0));
  select entry.* into existing
  from public.employee_records as entry
  where entry.id = record_id and entry.unit_id = request_unit_id
  for update;

  select private.details into previous_details
  from public.employee_private_details as private
  where private.employee_id = existing.id;
  details_changed := normalized_details is not null and normalized_details <> coalesce(previous_details, '{}'::jsonb);

  if existing.id is not null and existing.updated_at is distinct from expected_updated_at and details_changed then
    return false;
  end if;

  if not app_private.save_employee_record(
    record_id, request_unit_id, record_name, record_active, record_position, record_department,
    existing.registration_number, record_admission_date, record_employment_type, record_supervisor,
    record_weekly_minutes, record_profile_id, expected_updated_at
  ) then
    return false;
  end if;

  if details_changed then
    update public.employee_records as entry
    set updated_at = greatest(clock_timestamp(), entry.updated_at + interval '1 microsecond'),
        updated_by = actor_id
    where entry.id = record_id and entry.unit_id = request_unit_id
    returning entry.updated_at into current_version;

    insert into public.employee_private_details (employee_id, details, updated_at, updated_by)
    values (record_id, normalized_details, current_version, actor_id)
    on conflict (employee_id) do update
      set details = excluded.details, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  end if;

  return true;
end;
$$;

create function public.save_employee_profile(
  record_id uuid,
  request_unit_id text,
  record_name text,
  record_active boolean,
  record_position text default null,
  record_department text default null,
  record_admission_date date default null,
  record_employment_type text default null,
  record_supervisor text default null,
  record_weekly_minutes integer default null,
  record_profile_id uuid default null,
  expected_updated_at timestamptz default null,
  record_details jsonb default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.save_employee_profile(
    record_id, request_unit_id, record_name, record_active, record_position, record_department,
    record_admission_date, record_employment_type, record_supervisor, record_weekly_minutes,
    record_profile_id, expected_updated_at, record_details
  );
$$;

revoke all privileges on function app_private.normalize_employee_private_details(jsonb)
from public, anon, authenticated;

revoke all privileges on function
  public.get_employee_private_details(uuid, text),
  app_private.save_employee_profile(uuid, text, text, boolean, text, text, date, text, text, integer, uuid, timestamptz, jsonb),
  public.save_employee_profile(uuid, text, text, boolean, text, text, date, text, text, integer, uuid, timestamptz, jsonb)
from public, anon, authenticated;

grant execute on function
  public.get_employee_private_details(uuid, text),
  app_private.save_employee_profile(uuid, text, text, boolean, text, text, date, text, text, integer, uuid, timestamptz, jsonb),
  public.save_employee_profile(uuid, text, text, boolean, text, text, date, text, text, integer, uuid, timestamptz, jsonb)
to authenticated;
