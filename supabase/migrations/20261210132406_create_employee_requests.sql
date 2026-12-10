create table public.employee_requests (
  id uuid primary key,
  employee_id uuid not null references public.profiles (id),
  employee_name text not null,
  unit_id text not null references public.units (id),
  request_type text not null check (request_type in ('ajuste-ponto', 'compensacao')),
  request_date date not null check (request_date between date '2000-01-01' and date '2099-12-31'),
  reason text not null check (char_length(reason) <= 240 and reason ~ '[^[:space:]]'),
  requested_minutes integer,
  requested_time time without time zone,
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
  created_at timestamptz not null default statement_timestamp(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id),
  decided_by_name text,
  decision_note text check (char_length(decision_note) <= 240),
  constraint employee_request_type_fields check (
    (request_type = 'ajuste-ponto' and requested_minutes is null and (requested_time is null or requested_time < time '24:00'))
    or (request_type = 'compensacao' and requested_minutes is not null and requested_minutes between 1 and 1440 and requested_time is null)
  ),
  constraint employee_request_decision_state check (
    (status = 'pendente' and decided_at is null and decided_by is null and decided_by_name is null and decision_note is null)
    or (status in ('aprovada', 'recusada') and decided_at is not null and decided_at >= created_at
      and decided_by is not null and decided_by_name is not null and decision_note is not null)
  )
);

create index employee_requests_unit_created_idx on public.employee_requests (unit_id, created_at desc, id desc);
create index employee_requests_employee_unit_created_idx on public.employee_requests (employee_id, unit_id, created_at desc, id desc);

alter table public.employee_requests enable row level security;
revoke all privileges on table public.employee_requests from public, anon, authenticated;
grant select on table public.employee_requests to authenticated;

create policy "Active employees can read their own requests from their unit"
on public.employee_requests for select to authenticated
using (
  employee_id = (select auth.uid())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = employee_requests.employee_id
      and profile.unit_id = employee_requests.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create policy "RH can read requests from authorized units"
on public.employee_requests for select to authenticated
using (unit_id in (select app_private.current_rh_units()));

create policy "Hub session scope"
on public.employee_requests as restrictive for select to authenticated
using (app_private.hub_allows_unit(unit_id));

-- The callers can read their scoped queue. Only these functions can write audited state.
create function app_private.create_employee_request(
  request_id uuid,
  request_unit_id text,
  request_type text,
  request_date date,
  request_reason text,
  request_minutes integer,
  request_time time without time zone
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  normalized_reason text := btrim(request_reason);
begin
  select profile.full_name into actor_name
  from public.profiles as profile
  where profile.id = actor_id
    and profile.role = 'colaborador'
    and profile.active
    and profile.unit_id = request_unit_id
    and coalesce(auth.jwt() ->> 'is_anonymous', 'false') <> 'true'
    and app_private.hub_allows_unit(profile.unit_id);

  if not found then
    raise exception using errcode = '42501', message = 'Employee requests are unavailable for this unit.';
  end if;

  insert into public.employee_requests (
    id, employee_id, employee_name, unit_id, request_type, request_date, reason, requested_minutes, requested_time
  ) values (
    request_id, actor_id, actor_name, request_unit_id, request_type, request_date, normalized_reason, request_minutes, request_time
  ) on conflict (id) do nothing;

  if found then
    return true;
  end if;

  -- A retry with the same id and payload returns success without creating another request.
  return exists (
    select 1 from public.employee_requests as existing
    where existing.id = request_id
      and existing.employee_id = actor_id
      and existing.unit_id = request_unit_id
      and existing.request_type = create_employee_request.request_type
      and existing.request_date = create_employee_request.request_date
      and existing.reason = normalized_reason
      and existing.requested_minutes is not distinct from request_minutes
      and existing.requested_time is not distinct from request_time
  );
end;
$$;

create function app_private.decide_employee_request(
  request_id uuid,
  request_unit_id text,
  decision_status text,
  decision_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if decision_status is null or decision_status not in ('aprovada', 'recusada') then
    raise exception using errcode = '22023', message = 'Invalid request decision.';
  end if;

  -- PostgreSQL rechecks the pending predicate after concurrent updates to the row.
  update public.employee_requests as request
  set status = decision_status,
      decided_at = statement_timestamp(),
      decided_by = reviewer.id,
      decided_by_name = reviewer.full_name,
      decision_note = coalesce(btrim(decide_employee_request.decision_note), '')
  from public.profiles as reviewer
  where request.id = request_id
    and request.unit_id = request_unit_id
    and request.status = 'pendente'
    and reviewer.id = (select auth.uid())
    and request.unit_id in (select app_private.current_rh_units());

  return found;
end;
$$;

-- The Data API exposes invoker wrappers. The privileged implementations remain in app_private.
create function public.create_employee_request(
  request_id uuid,
  request_unit_id text,
  request_type text,
  request_date date,
  request_reason text,
  request_minutes integer default null,
  request_time time without time zone default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.create_employee_request(
    request_id, request_unit_id, request_type, request_date, request_reason, request_minutes, request_time
  );
$$;

create function public.decide_employee_request(
  request_id uuid,
  request_unit_id text,
  decision_status text,
  decision_note text
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.decide_employee_request(request_id, request_unit_id, decision_status, decision_note);
$$;

revoke all privileges on function
  app_private.create_employee_request(uuid, text, text, date, text, integer, time without time zone),
  app_private.decide_employee_request(uuid, text, text, text),
  public.create_employee_request(uuid, text, text, date, text, integer, time without time zone),
  public.decide_employee_request(uuid, text, text, text)
from public, anon, authenticated;

grant execute on function
  app_private.create_employee_request(uuid, text, text, date, text, integer, time without time zone),
  app_private.decide_employee_request(uuid, text, text, text),
  public.create_employee_request(uuid, text, text, date, text, integer, time without time zone),
  public.decide_employee_request(uuid, text, text, text)
to authenticated;
