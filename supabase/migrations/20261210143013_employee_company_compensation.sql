create table public.employee_company_details (
  employee_id uuid primary key references public.employee_records (id) on delete cascade,
  salary_cents integer check (salary_cents >= 0),
  salary_period text check (salary_period in ('mensal', 'quinzenal', 'semanal', 'diaria', 'hora')),
  transport_cents integer check (transport_cents >= 0),
  benefits jsonb not null default '[]'::jsonb check (jsonb_typeof(benefits) = 'array'),
  updated_at timestamptz not null,
  updated_by uuid not null,
  constraint employee_company_details_salary_and_period
    check ((salary_cents is null) = (salary_period is null))
);

create table public.employee_commissions (
  id uuid primary key,
  employee_id uuid not null references public.employee_records (id) on delete cascade,
  competence date not null check (
    competence between date '2000-01-01' and date '2099-12-01' and extract(day from competence) = 1
  ),
  amount_cents integer not null check (amount_cents > 0),
  reference text check (char_length(reference) <= 240),
  created_at timestamptz not null,
  created_by uuid not null,
  updated_at timestamptz not null check (updated_at >= created_at),
  updated_by uuid not null,
  cancelled_at timestamptz,
  cancelled_by uuid,
  constraint employee_commissions_cancellation_audit check (
    (cancelled_at is null and cancelled_by is null)
    or (cancelled_at is not null and cancelled_at = updated_at and cancelled_by = updated_by and cancelled_by is not null)
  )
);

create index employee_commissions_employee_month_idx
  on public.employee_commissions (employee_id, competence, created_at, id);

alter table public.employee_company_details enable row level security;
alter table public.employee_commissions enable row level security;
revoke all privileges on table public.employee_company_details, public.employee_commissions from public, anon, authenticated;
grant select on table public.employee_company_details, public.employee_commissions to authenticated;

-- The parent record already scopes reads to authorized RH units or the employee's own active profile,
-- and enforces the current Hub lease.
create policy "View company details for a visible employee record"
on public.employee_company_details for select to authenticated
using (
  exists (select 1 from public.employee_records as entry where entry.id = employee_company_details.employee_id)
);

create policy "View commissions for a visible employee record"
on public.employee_commissions for select to authenticated
using (
  exists (select 1 from public.employee_records as entry where entry.id = employee_commissions.employee_id)
);

create function public.get_employee_company_data(record_id uuid, request_unit_id text, request_competence date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'settings', (
      select jsonb_build_object(
        'salaryCents', settings.salary_cents,
        'salaryPeriod', settings.salary_period,
        'transportCents', settings.transport_cents,
        'benefits', settings.benefits,
        'updatedAt', settings.updated_at
      )
      from public.employee_company_details as settings
      where settings.employee_id = entry.id
    ),
    'commissions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', commission.id,
        'amountCents', commission.amount_cents,
        'reference', commission.reference,
        'updatedAt', commission.updated_at,
        'cancelledAt', commission.cancelled_at
      ) order by commission.created_at, commission.id)
      from public.employee_commissions as commission
      where commission.employee_id = entry.id and commission.competence = request_competence
    ), '[]'::jsonb)
  )
  from public.employee_records as entry
  where entry.id = record_id and entry.unit_id = request_unit_id
    and request_competence between date '2000-01-01' and date '2099-12-01'
    and extract(day from request_competence) = 1;
$$;

create function app_private.lock_employee_company_record(record_id uuid, request_unit_id text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform entry.id
  from public.employee_records as entry
  where entry.id = record_id and entry.unit_id = request_unit_id
    and entry.unit_id in (select app_private.current_rh_units())
  for share;
  return found;
end;
$$;

create function app_private.normalize_employee_benefits(incoming jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  benefit jsonb;
  benefit_name text;
  amount numeric;
  normalized jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(incoming) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Invalid employee benefits.';
  end if;
  if jsonb_array_length(incoming) > 30 then
    raise exception using errcode = '22023', message = 'Invalid employee benefits.';
  end if;

  for benefit in select item.value from jsonb_array_elements(incoming) as item loop
    if jsonb_typeof(benefit) is distinct from 'object' or jsonb_typeof(benefit -> 'name') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'Invalid employee benefit.';
    end if;
    benefit_name := nullif(btrim(benefit ->> 'name', E' \t\n\r\f\013'), '');
    if benefit_name is null or char_length(benefit_name) > 120 then
      raise exception using errcode = '22023', message = 'Invalid employee benefit.';
    end if;

    amount := null;
    if benefit ->> 'amountCents' is not null then
      if jsonb_typeof(benefit -> 'amountCents') <> 'number' then
        raise exception using errcode = '22023', message = 'Invalid employee benefit amount.';
      end if;
      amount := (benefit ->> 'amountCents')::numeric;
      if amount < 0 or amount > 2147483647 or amount <> trunc(amount) then
        raise exception using errcode = '22023', message = 'Invalid employee benefit amount.';
      end if;
    end if;
    normalized := normalized || jsonb_build_array(jsonb_build_object('name', benefit_name, 'amountCents', amount::integer));
  end loop;
  return normalized;
end;
$$;

create function app_private.save_employee_company_details(
  record_id uuid,
  request_unit_id text,
  expected_updated_at timestamptz,
  salary_cents integer,
  salary_period text,
  transport_cents integer,
  benefits jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing public.employee_company_details%rowtype;
  normalized_benefits jsonb;
  same_payload boolean;
begin
  if actor_id is null or not app_private.lock_employee_company_record(record_id, request_unit_id) then
    return false;
  end if;
  if salary_cents < 0 or transport_cents < 0 or (salary_cents is null) <> (salary_period is null)
    or salary_period not in ('mensal', 'quinzenal', 'semanal', 'diaria', 'hora')
  then
    raise exception using errcode = '22023', message = 'Invalid employee company details.';
  end if;
  normalized_benefits := app_private.normalize_employee_benefits(benefits);

  if expected_updated_at is null then
    insert into public.employee_company_details (employee_id, salary_cents, salary_period, transport_cents, benefits, updated_at, updated_by)
    values (record_id, salary_cents, salary_period, transport_cents, normalized_benefits, clock_timestamp(), actor_id)
    on conflict (employee_id) do nothing;
    if found then
      return true;
    end if;
  end if;

  select settings.* into existing
  from public.employee_company_details as settings
  where settings.employee_id = record_id
  for update;
  if not found then
    return false;
  end if;

  same_payload := row(existing.salary_cents, existing.salary_period, existing.transport_cents, existing.benefits)
    is not distinct from row(salary_cents, salary_period, transport_cents, normalized_benefits);
  if existing.updated_at is distinct from expected_updated_at then
    return existing.updated_by = actor_id and same_payload;
  end if;
  if same_payload then
    return true;
  end if;

  update public.employee_company_details as settings
  set salary_cents = save_employee_company_details.salary_cents,
      salary_period = save_employee_company_details.salary_period,
      transport_cents = save_employee_company_details.transport_cents,
      benefits = normalized_benefits,
      updated_at = greatest(clock_timestamp(), settings.updated_at + interval '1 microsecond'),
      updated_by = actor_id
  where settings.employee_id = record_id;
  return found;
end;
$$;

create function app_private.save_employee_commission(
  commission_id uuid,
  record_id uuid,
  request_unit_id text,
  request_competence date,
  amount_cents integer,
  reference text,
  expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing public.employee_commissions%rowtype;
  normalized_reference text := nullif(btrim(reference, E' \t\n\r\f\013'), '');
  same_payload boolean;
begin
  if actor_id is null or not app_private.lock_employee_company_record(record_id, request_unit_id) then
    return false;
  end if;
  if commission_id is null or request_competence is null
    or request_competence not between date '2000-01-01' and date '2099-12-01'
    or extract(day from request_competence) <> 1
    or amount_cents is null or amount_cents <= 0 or char_length(normalized_reference) > 240
  then
    raise exception using errcode = '22023', message = 'Invalid employee commission.';
  end if;

  if expected_updated_at is null then
    insert into public.employee_commissions (
      id, employee_id, competence, amount_cents, reference, created_at, created_by, updated_at, updated_by
    )
    values (
      commission_id, record_id, request_competence, amount_cents, normalized_reference,
      statement_timestamp(), actor_id, statement_timestamp(), actor_id
    )
    on conflict (id) do nothing;
    if found then
      return true;
    end if;
  end if;

  select commission.* into existing
  from public.employee_commissions as commission
  where commission.id = commission_id and commission.employee_id = record_id
    and commission.competence = request_competence and commission.cancelled_at is null
  for update;
  if not found then
    return false;
  end if;

  same_payload := existing.amount_cents = amount_cents and existing.reference is not distinct from normalized_reference;
  if existing.updated_at is distinct from expected_updated_at then
    return existing.updated_by = actor_id and same_payload;
  end if;
  if same_payload then
    return true;
  end if;

  update public.employee_commissions as commission
  set amount_cents = save_employee_commission.amount_cents,
      reference = normalized_reference,
      updated_at = greatest(clock_timestamp(), commission.updated_at + interval '1 microsecond'),
      updated_by = actor_id
  where commission.id = commission_id;
  return found;
end;
$$;

create function app_private.cancel_employee_commission(
  commission_id uuid,
  record_id uuid,
  request_unit_id text,
  request_competence date,
  expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing public.employee_commissions%rowtype;
  cancelled_time timestamptz;
begin
  if actor_id is null or not app_private.lock_employee_company_record(record_id, request_unit_id) then
    return false;
  end if;

  select commission.* into existing
  from public.employee_commissions as commission
  where commission.id = commission_id and commission.employee_id = record_id
    and commission.competence = request_competence
  for update;
  if not found then
    return false;
  end if;
  if existing.cancelled_at is not null then
    return existing.cancelled_by = actor_id;
  end if;
  if existing.updated_at is distinct from expected_updated_at then
    return false;
  end if;

  cancelled_time := greatest(clock_timestamp(), existing.updated_at + interval '1 microsecond');
  update public.employee_commissions as commission
  set cancelled_at = cancelled_time,
      cancelled_by = actor_id,
      updated_at = cancelled_time,
      updated_by = actor_id
  where commission.id = commission_id;
  return found;
end;
$$;

create function public.save_employee_company_details(
  record_id uuid,
  request_unit_id text,
  expected_updated_at timestamptz default null,
  salary_cents integer default null,
  salary_period text default null,
  transport_cents integer default null,
  benefits jsonb default '[]'::jsonb
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.save_employee_company_details(
    record_id, request_unit_id, expected_updated_at, salary_cents, salary_period, transport_cents, benefits
  );
$$;

create function public.save_employee_commission(
  commission_id uuid,
  record_id uuid,
  request_unit_id text,
  request_competence date,
  amount_cents integer,
  reference text default null,
  expected_updated_at timestamptz default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.save_employee_commission(
    commission_id, record_id, request_unit_id, request_competence, amount_cents, reference, expected_updated_at
  );
$$;

create function public.cancel_employee_commission(
  commission_id uuid,
  record_id uuid,
  request_unit_id text,
  request_competence date,
  expected_updated_at timestamptz
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.cancel_employee_commission(
    commission_id, record_id, request_unit_id, request_competence, expected_updated_at
  );
$$;

revoke all privileges on function
  app_private.lock_employee_company_record(uuid, text),
  app_private.normalize_employee_benefits(jsonb)
from public, anon, authenticated;

revoke all privileges on function
  public.get_employee_company_data(uuid, text, date),
  app_private.save_employee_company_details(uuid, text, timestamptz, integer, text, integer, jsonb),
  public.save_employee_company_details(uuid, text, timestamptz, integer, text, integer, jsonb),
  app_private.save_employee_commission(uuid, uuid, text, date, integer, text, timestamptz),
  public.save_employee_commission(uuid, uuid, text, date, integer, text, timestamptz),
  app_private.cancel_employee_commission(uuid, uuid, text, date, timestamptz),
  public.cancel_employee_commission(uuid, uuid, text, date, timestamptz)
from public, anon, authenticated;

grant execute on function
  public.get_employee_company_data(uuid, text, date),
  app_private.save_employee_company_details(uuid, text, timestamptz, integer, text, integer, jsonb),
  public.save_employee_company_details(uuid, text, timestamptz, integer, text, integer, jsonb),
  app_private.save_employee_commission(uuid, uuid, text, date, integer, text, timestamptz),
  public.save_employee_commission(uuid, uuid, text, date, integer, text, timestamptz),
  app_private.cancel_employee_commission(uuid, uuid, text, date, timestamptz),
  public.cancel_employee_commission(uuid, uuid, text, date, timestamptz)
to authenticated;
