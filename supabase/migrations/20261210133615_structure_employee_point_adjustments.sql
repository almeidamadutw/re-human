alter table public.employee_requests
  add column adjustment_operation text,
  add column original_punch_time time(0) without time zone,
  add column effective_punch_time time(0) without time zone,
  add column adjustment_recorded_at timestamptz,
  add column adjustment_recorded_by uuid references public.profiles (id),
  add column adjustment_recorded_by_name text,
  add constraint employee_request_adjustment_state check (
    (
      adjustment_operation is null
      and original_punch_time is null
      and effective_punch_time is null
      and adjustment_recorded_at is null
      and adjustment_recorded_by is null
      and adjustment_recorded_by_name is null
    )
    or (
      request_type = 'ajuste-ponto'
      and status = 'aprovada'
      and adjustment_recorded_at is not null
      and adjustment_recorded_at >= decided_at
      and adjustment_recorded_by is not null
      and adjustment_recorded_by_name is not null
      and case adjustment_operation
        when 'adicionar' then original_punch_time is null
          and effective_punch_time is not null and effective_punch_time < time '24:00'
        when 'substituir' then original_punch_time is not null and original_punch_time < time '24:00'
          and effective_punch_time is not null and effective_punch_time < time '24:00'
          and original_punch_time <> effective_punch_time
        when 'remover' then original_punch_time is not null and original_punch_time < time '24:00'
          and effective_punch_time is null
        else false
      end
    )
  );

create index employee_requests_approved_date_idx
  on public.employee_requests (unit_id, request_date, employee_id, adjustment_recorded_at, id)
  where status = 'aprovada';

create function app_private.record_employee_point_adjustment(
  request_id uuid,
  request_unit_id text,
  operation text,
  original_time time without time zone,
  effective_time time without time zone,
  approve_pending boolean,
  decision_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  reviewer_id uuid := auth.uid();
  reviewer_name text;
  expected_status text := case when approve_pending then 'pendente' else 'aprovada' end;
  normalized_note text := coalesce(btrim(decision_note), '');
  source_time time(0) without time zone := original_time;
  target_time time(0) without time zone := effective_time;
  requested_employee_id uuid;
  requested_day date;
  effective_times time without time zone[];
  previous record;
  last_recorded_at timestamptz;
  recorded_at timestamptz;
begin
  select profile.full_name into reviewer_name
  from public.profiles as profile
  where profile.id = reviewer_id
    and request_unit_id in (select app_private.current_rh_units());

  if not found then
    return false;
  end if;

  if approve_pending is null or char_length(normalized_note) > 240
    or source_time >= time '24:00' or target_time >= time '24:00'
    or not (case operation
      when 'adicionar' then source_time is null and target_time is not null
      when 'substituir' then source_time is not null and target_time is not null and source_time <> target_time
      when 'remover' then source_time is not null and target_time is null
      else false
    end)
  then
    raise exception using errcode = '22023', message = 'Invalid adjustment fields.';
  end if;

  select request.employee_id, request.request_date into requested_employee_id, requested_day
  from public.employee_requests as request
  where request.id = request_id
    and request.unit_id = request_unit_id
    and request.request_type = 'ajuste-ponto'
    and request.status = expected_status
    and request.adjustment_operation is null;

  if not found then
    return false;
  end if;

  -- Serialize changes to the same effective timeline, including separate requests.
  perform pg_advisory_xact_lock(hashtextextended(
    'employee-point:' || request_unit_id || ':' || requested_employee_id::text || ':'
      || (requested_day - date '2000-01-01')::text, 0
  ));

  select request.employee_id, request.request_date into requested_employee_id, requested_day
  from public.employee_requests as request
  where request.id = request_id
    and request.unit_id = request_unit_id
    and request.status = expected_status
    and request.adjustment_operation is null
    and request.unit_id in (select app_private.current_rh_units());

  if not found then
    return false;
  end if;

  select coalesce(array_agg(punch.punch_time), '{}'::time[]) into effective_times
  from public.attendance_punches as punch
  where punch.unit_id = request_unit_id
    and punch.employee_id = requested_employee_id
    and punch.punch_date = requested_day;

  for previous in
    select request.original_punch_time, request.effective_punch_time, request.adjustment_recorded_at
    from public.employee_requests as request
    where request.unit_id = request_unit_id
      and request.employee_id = requested_employee_id
      and request.request_date = requested_day
      and request.status = 'aprovada'
      and request.adjustment_operation is not null
    order by request.adjustment_recorded_at, request.id
  loop
    if previous.original_punch_time is not null then
      effective_times := array_remove(effective_times, previous.original_punch_time);
    end if;
    if previous.effective_punch_time is not null and not (previous.effective_punch_time = any(effective_times)) then
      effective_times := array_append(effective_times, previous.effective_punch_time);
    end if;
    last_recorded_at := previous.adjustment_recorded_at;
  end loop;

  if source_time is not null and not (source_time = any(effective_times))
    or target_time is not null and target_time = any(effective_times)
  then
    raise exception using errcode = '22023', message = 'Adjustment conflicts with effective punches.';
  end if;

  recorded_at := greatest(clock_timestamp(), last_recorded_at + interval '1 microsecond');

  update public.employee_requests as request
  set status = 'aprovada',
      decided_at = coalesce(request.decided_at, greatest(recorded_at, request.created_at)),
      decided_by = coalesce(request.decided_by, reviewer_id),
      decided_by_name = coalesce(request.decided_by_name, reviewer_name),
      decision_note = coalesce(request.decision_note, normalized_note),
      adjustment_operation = operation,
      original_punch_time = source_time,
      effective_punch_time = target_time,
      adjustment_recorded_at = greatest(recorded_at, request.created_at, request.decided_at),
      adjustment_recorded_by = reviewer_id,
      adjustment_recorded_by_name = reviewer_name
  where request.id = request_id
    and request.unit_id = request_unit_id
    and request.status = expected_status
    and request.adjustment_operation is null
    and request.unit_id in (select app_private.current_rh_units());

  return found;
end;
$$;

create function public.record_employee_point_adjustment(
  request_id uuid,
  request_unit_id text,
  operation text,
  original_time time without time zone default null,
  effective_time time without time zone default null,
  approve_pending boolean default false,
  decision_note text default ''
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.record_employee_point_adjustment(
    request_id, request_unit_id, operation, original_time, effective_time, approve_pending, decision_note
  );
$$;

revoke all privileges on function
  app_private.record_employee_point_adjustment(uuid, text, text, time without time zone, time without time zone, boolean, text),
  public.record_employee_point_adjustment(uuid, text, text, time without time zone, time without time zone, boolean, text)
from public, anon, authenticated;

grant execute on function
  app_private.record_employee_point_adjustment(uuid, text, text, time without time zone, time without time zone, boolean, text),
  public.record_employee_point_adjustment(uuid, text, text, time without time zone, time without time zone, boolean, text)
to authenticated;
