-- Collect only timekeeping inputs in one PostgreSQL snapshot. Each table applies
-- its existing profile, unit and Hub session policies to the calling user.
create function public.get_hour_bank_inputs(
  request_unit_id text,
  source_before date,
  request_employee_id uuid default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'shifts', coalesce((
      select jsonb_agg(scheduled)
      from (
        select employee_id, shift_date, starts_at, ends_at, break_starts_at, break_ends_at
        from public.shifts
        where unit_id = request_unit_id
          and shift_date < source_before
          and cancelled_at is null
          and (request_employee_id is null or employee_id = request_employee_id)
      ) as scheduled
    ), '[]'::jsonb),
    'punches', coalesce((
      select jsonb_agg(markings)
      from (
        select employee_id, punch_date, punch_time
        from public.attendance_punches
        where unit_id = request_unit_id
          and punch_date < source_before
          and (request_employee_id is null or employee_id = request_employee_id)
      ) as markings
    ), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(approved)
      from (
        select id, employee_id, request_type, request_date, decided_at, requested_minutes, adjustment_operation,
          original_punch_time, effective_punch_time, adjustment_recorded_at
        from public.employee_requests
        where unit_id = request_unit_id
          and request_date < source_before
          and status = 'aprovada'
          and (request_employee_id is null or employee_id = request_employee_id)
      ) as approved
    ), '[]'::jsonb)
  );
$$;

revoke all privileges on function public.get_hour_bank_inputs(text, date, uuid) from public, anon, authenticated;
grant execute on function public.get_hour_bank_inputs(text, date, uuid) to authenticated;
