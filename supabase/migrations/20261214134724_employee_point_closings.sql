create table public.employee_point_closings (
  id uuid primary key default gen_random_uuid(),
  unit_id text not null references public.units(id),
  employee_id uuid not null,
  month_start date not null check (month_start between date '2000-01-01' and date '2099-12-01' and extract(day from month_start) = 1),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and snapshot ->> 'version' = '1'),
  source_revision text not null check (source_revision ~ '^[0-9a-f]{32}$'),
  closed_at timestamptz not null default clock_timestamp(),
  closed_by uuid not null,
  closed_by_name text not null,
  closing_note text check (closing_note is null or char_length(closing_note) between 1 and 500),
  reopened_at timestamptz,
  reopened_by uuid,
  reopened_by_name text,
  reopen_reason text,
  constraint employee_point_closings_reopen_audit check (
    (reopened_at is null and reopened_by is null and reopened_by_name is null and reopen_reason is null)
    or (reopened_at is not null and reopened_at >= closed_at and reopened_by is not null and reopened_by_name is not null
      and reopen_reason is not null and char_length(reopen_reason) between 1 and 500)
  )
);

create unique index employee_point_closings_current_idx
  on public.employee_point_closings (unit_id, month_start, employee_id) where reopened_at is null;
create index employee_point_closings_history_idx on public.employee_point_closings (unit_id, month_start, id);

alter table public.employee_point_closings enable row level security;
revoke all on public.employee_point_closings from public, anon, authenticated;
grant select on public.employee_point_closings to authenticated;

create policy "RH or owner can read closed monthly timekeeping"
on public.employee_point_closings for select to authenticated
using (
  unit_id in (select app_private.current_rh_units())
  or (reopened_at is null and employee_id = (select auth.uid())
    and app_private.hub_allows_unit(unit_id)
    and exists (
      select 1 from public.profiles as profile where profile.id = (select auth.uid())
        and profile.role = 'colaborador' and profile.active and profile.unit_id = employee_point_closings.unit_id
    ))
);

-- This SQL statement captures all facts in a single MVCC snapshot. Ordered arrays
-- make the revision independent of query plans and concurrent uncommitted writes.
create function app_private.capture_monthly_point_sources(
  request_unit_id text, request_month date, request_employee_id uuid
)
returns table (snapshot jsonb, revision text)
language sql stable security invoker set search_path = ''
as $$
  select source.snapshot, md5(source.snapshot::text)
  from public.profiles as person
  join public.units as unit on unit.id = person.unit_id
  cross join lateral (
    select jsonb_build_object(
      'version', 1,
      'unitId', unit.id,
      'unitName', unit.name,
      'employeeId', person.id,
      'employeeName', person.full_name,
      'month', to_char(request_month, 'YYYY-MM'),
      'shifts', coalesce((
        select jsonb_agg(to_jsonb(shift) order by shift.shift_date)
        from (
          select shift_date, starts_at, ends_at, break_starts_at, break_ends_at from public.shifts
          where employee_id = person.id and unit_id = request_unit_id and cancelled_at is null
            and shift_date >= request_month and shift_date < request_month + interval '1 month'
        ) as shift
      ), '[]'::jsonb),
      'punches', coalesce((
        select jsonb_agg(to_jsonb(punch) order by punch.punch_date, punch.punch_time)
        from (
          select punch_date, punch_time from public.attendance_punches
          where employee_id = person.id and unit_id = request_unit_id
            and punch_date >= request_month and punch_date < request_month + interval '1 month'
        ) as punch
      ), '[]'::jsonb),
      'requests', coalesce((
        select jsonb_agg(to_jsonb(request) order by request.request_date, request.id)
        from (
          select id, request_date, request_type, status, decided_at, requested_minutes, requested_time, adjustment_operation,
            original_punch_time, effective_punch_time, adjustment_recorded_at
          from public.employee_requests
          where employee_id = person.id and unit_id = request_unit_id
            and request_date >= request_month and request_date < request_month + interval '1 month'
        ) as request
      ), '[]'::jsonb),
      'vacations', coalesce((
        select jsonb_agg(jsonb_build_object('startDate', vacation.start_date, 'endDate', vacation.end_date)
          order by vacation.start_date, vacation.end_date, vacation.id)
        from public.employee_vacations as vacation
        join public.employee_records as entry on entry.id = vacation.employee_id
        where entry.profile_id = person.id and entry.unit_id = request_unit_id and vacation.status = 'aprovada'
          and vacation.end_date >= request_month and vacation.start_date < request_month + interval '1 month'
      ), '[]'::jsonb)
    ) as snapshot
  ) as source
  where person.role = 'colaborador' and person.unit_id = request_unit_id
    and (request_employee_id is null or person.id = request_employee_id)
    and request_unit_id in (select app_private.current_rh_units())
    and request_month between date '2000-01-01' and date '2099-12-01' and extract(day from request_month) = 1;
$$;

create function public.get_monthly_point_sources(
  request_unit_id text, request_month date, request_employee_id uuid default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(source)), '[]'::jsonb)
  from app_private.capture_monthly_point_sources(request_unit_id, request_month, request_employee_id) as source
  where not exists (
    select 1 from public.employee_point_closings as closing
    where closing.unit_id = request_unit_id and closing.month_start = request_month
      and closing.employee_id = (source.snapshot ->> 'employeeId')::uuid and closing.reopened_at is null
  );
$$;

-- The write boundary requires a saved explanation for unpaired or missing punches,
-- refused adjustments, or punch conflicts with approved vacations. The v1 mirror
-- shows the specific reason instead of including those days in the totals.
create function app_private.monthly_point_requires_note(source jsonb)
returns boolean
language plpgsql immutable security invoker set search_path = ''
as $$
declare
  work_date date;
  schedule jsonb;
  adjustment jsonb;
  punch_times time[];
  before_time time;
  after_time time;
  expected integer;
  compensated integer;
begin
  for work_date in
    select (item ->> 'shift_date')::date from jsonb_array_elements(source -> 'shifts') as item
    union select (item ->> 'punch_date')::date from jsonb_array_elements(source -> 'punches') as item
    union select (item ->> 'request_date')::date from jsonb_array_elements(source -> 'requests') as item
      where item ->> 'status' = 'aprovada'
  loop
    select coalesce(array_agg((item ->> 'punch_time')::time), '{}'::time[]) into punch_times
    from jsonb_array_elements(source -> 'punches') as item where (item ->> 'punch_date')::date = work_date;

    if exists (
      select 1 from jsonb_array_elements(source -> 'vacations') as vacation
      where work_date between (vacation ->> 'startDate')::date and (vacation ->> 'endDate')::date
    ) then
      if cardinality(punch_times) > 0 or exists (
        select 1 from jsonb_array_elements(source -> 'requests') as request
        where request ->> 'status' = 'aprovada' and request ->> 'request_type' = 'ajuste-ponto'
          and (request ->> 'request_date')::date = work_date
      ) then return true; end if;
      continue;
    end if;

    select item into schedule from jsonb_array_elements(source -> 'shifts') as item
    where (item ->> 'shift_date')::date = work_date;
    if not found or (schedule ->> 'ends_at')::time >= time '24:00' or time '24:00' = any(punch_times) then return true; end if;

    for adjustment in
      select request from jsonb_array_elements(source -> 'requests') as request
      where request ->> 'status' = 'aprovada' and request ->> 'request_type' = 'ajuste-ponto'
        and (request ->> 'request_date')::date = work_date
      order by coalesce(request ->> 'adjustment_recorded_at', request ->> 'decided_at')::timestamptz, request ->> 'id'
    loop
      before_time := (adjustment ->> 'original_punch_time')::time;
      after_time := (adjustment ->> 'effective_punch_time')::time;
      if adjustment ->> 'adjustment_operation' = 'adicionar' then
        if not after_time = any(punch_times) then punch_times := array_append(punch_times, after_time); end if;
      elsif adjustment ->> 'adjustment_operation' = 'remover' then
        if not before_time = any(punch_times) then return true; end if;
        punch_times := array_remove(punch_times, before_time);
      elsif adjustment ->> 'adjustment_operation' = 'substituir' then
        if not before_time = any(punch_times) and not after_time = any(punch_times) then return true; end if;
        punch_times := array_remove(punch_times, before_time);
        if not after_time = any(punch_times) then punch_times := array_append(punch_times, after_time); end if;
      end if;
    end loop;

    if cardinality(punch_times) = 0 then
      expected := floor(extract(epoch from (
        (schedule ->> 'ends_at')::time - (schedule ->> 'starts_at')::time
        - coalesce((schedule ->> 'break_ends_at')::time - (schedule ->> 'break_starts_at')::time, interval '0')
      )) / 60);
      select coalesce(sum((request ->> 'requested_minutes')::integer), 0) into compensated
      from jsonb_array_elements(source -> 'requests') as request
      where request ->> 'status' = 'aprovada' and request ->> 'request_type' = 'compensacao'
        and (request ->> 'request_date')::date = work_date;
      if compensated < expected then return true; end if;
    elsif cardinality(punch_times) % 2 <> 0 then return true;
    elsif cardinality(punch_times) = 2 and schedule ->> 'break_starts_at' is not null and exists (
      select 1 from unnest(punch_times) as punch(time)
      having min(punch.time) <= (schedule ->> 'break_starts_at')::time
        and max(punch.time) >= (schedule ->> 'break_ends_at')::time
    ) then return true;
    end if;
  end loop;
  return false;
end;
$$;

revoke all on function app_private.monthly_point_requires_note(jsonb) from public, anon, authenticated;

create function app_private.close_monthly_point(
  request_unit_id text, request_month date, request_employee_id uuid, expected_revision text, closing_note text
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  captured record;
  normalized_note text := nullif(btrim(closing_note, E' \t\n\r\f\013'), '');
begin
  if request_unit_id is null or request_employee_id is null or request_month is null or expected_revision is null
    or char_length(normalized_note) > 500
    or request_month not between date '2000-01-01' and date '2099-12-01' or extract(day from request_month) <> 1
    or request_month >= date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
    or request_unit_id not in (select app_private.current_rh_units()) then return false;
  end if;

  select profile.full_name into actor_name from public.profiles as profile where profile.id = actor_id;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'employee-point', request_unit_id, request_month, request_employee_id), 0));

  if exists (select 1 from public.employee_point_closings as closing where closing.unit_id = request_unit_id
      and closing.month_start = request_month and closing.employee_id = request_employee_id and closing.reopened_at is null) then
    return false;
  end if;

  select * into captured from app_private.capture_monthly_point_sources(request_unit_id, request_month, request_employee_id);
  if not found or captured.revision <> expected_revision or exists (
    select 1 from jsonb_array_elements(captured.snapshot -> 'requests') as request
    where request ->> 'status' = 'pendente'
      or (request ->> 'status' = 'aprovada' and request ->> 'request_type' = 'ajuste-ponto' and request ->> 'adjustment_operation' is null)
  ) or (
    jsonb_array_length(captured.snapshot -> 'shifts') = 0 and jsonb_array_length(captured.snapshot -> 'punches') = 0
    and jsonb_array_length(captured.snapshot -> 'requests') = 0 and jsonb_array_length(captured.snapshot -> 'vacations') = 0
  ) or (normalized_note is null and app_private.monthly_point_requires_note(captured.snapshot)) then return false;
  end if;

  insert into public.employee_point_closings (unit_id, employee_id, month_start, snapshot, source_revision, closed_by, closed_by_name, closing_note)
  values (request_unit_id, request_employee_id, request_month, captured.snapshot, captured.revision, actor_id, actor_name, normalized_note);
  return true;
end;
$$;

create function app_private.reopen_monthly_point(request_unit_id text, closing_id uuid, reopen_reason text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  closure public.employee_point_closings;
  normalized_reason text := btrim(reopen_reason, E' \t\n\r\f\013');
begin
  if request_unit_id is null or request_unit_id not in (select app_private.current_rh_units())
    or normalized_reason is null or char_length(normalized_reason) not between 1 and 500 then return false;
  end if;

  select closing.* into closure from public.employee_point_closings as closing
  where closing.id = closing_id and closing.unit_id = request_unit_id and closing.reopened_at is null;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'employee-point', closure.unit_id, closure.month_start, closure.employee_id), 0));

  select profile.full_name into actor_name from public.profiles as profile where profile.id = actor_id;
  update public.employee_point_closings as closing set reopened_at = clock_timestamp(), reopened_by = actor_id,
    reopened_by_name = actor_name, reopen_reason = normalized_reason
  where closing.id = closing_id and closing.unit_id = request_unit_id and closing.reopened_at is null;
  return found;
end;
$$;

create function public.close_monthly_point(request_unit_id text, request_month date, request_employee_id uuid, expected_revision text, closing_note text default null)
returns boolean language sql security invoker set search_path = '' as $$
  select app_private.close_monthly_point(request_unit_id, request_month, request_employee_id, expected_revision, closing_note);
$$;

create function public.reopen_monthly_point(request_unit_id text, closing_id uuid, reopen_reason text)
returns boolean language sql security invoker set search_path = '' as $$
  select app_private.reopen_monthly_point(request_unit_id, closing_id, reopen_reason);
$$;

revoke all privileges on function app_private.capture_monthly_point_sources(text, date, uuid),
  public.get_monthly_point_sources(text, date, uuid), app_private.close_monthly_point(text, date, uuid, text, text),
  public.close_monthly_point(text, date, uuid, text, text), app_private.reopen_monthly_point(text, uuid, text),
  public.reopen_monthly_point(text, uuid, text) from public, anon, authenticated;
grant execute on function app_private.capture_monthly_point_sources(text, date, uuid),
  public.get_monthly_point_sources(text, date, uuid), app_private.close_monthly_point(text, date, uuid, text, text),
  public.close_monthly_point(text, date, uuid, text, text), app_private.reopen_monthly_point(text, uuid, text),
  public.reopen_monthly_point(text, uuid, text) to authenticated;
