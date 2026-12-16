-- An administrative login and an employment record have separate lifecycles.
alter table public.employee_records add column access_only_since timestamptz;
alter table public.employee_records add constraint employee_access_only_is_not_operational
  check (access_only_since is null or (not active and profile_id is null));

create policy "Operational queries exclude access-only archives"
on public.employee_records as restrictive for select to authenticated
using (access_only_since is null);

create function app_private.protect_access_only_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = '55000', message = 'This administrative archive is read-only.';
end;
$$;
revoke all on function app_private.protect_access_only_record() from public, anon, authenticated;
create trigger protect_access_only_record before update on public.employee_records
for each row when (old.access_only_since is not null and new.access_only_since is not null)
execute function app_private.protect_access_only_record();

-- These existing RH actions also accept inactive (former) employees. A stale
-- company/document form must not create new entries for an administrative archive.
create function app_private.require_operational_employee() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.employee_records e where e.id=new.employee_id and e.access_only_since is not null) then
    raise exception using errcode='55000', message='This administrative archive is read-only.';
  end if;
  return new;
end;
$$;
revoke all on function app_private.require_operational_employee() from public, anon, authenticated;
create trigger require_operational_employee before insert or update on public.employee_company_details
for each row execute function app_private.require_operational_employee();
create trigger require_operational_employee before insert or update on public.employee_commissions
for each row execute function app_private.require_operational_employee();
create trigger require_operational_employee before insert or update on public.employee_documents
for each row execute function app_private.require_operational_employee();

create function app_private.team_name_key(person_name text) returns text
language sql immutable strict set search_path = '' as $$
  select translate(lower(btrim(regexp_replace(person_name, '[[:space:]]+', ' ', 'g'))),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
$$;
revoke all on function app_private.team_name_key(text) from public, anon, authenticated;
grant execute on function app_private.team_name_key(text) to authenticated;

create function public.get_team_setup(request_unit_id text, month_start date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with permitted as (
    select request_unit_id as unit_id
    where request_unit_id in (select app_private.current_rh_units())
      and month_start between date '2000-01-01' and date '2099-12-01' and extract(day from month_start) = 1
  ), records as (
    select e.* from public.employee_records e join permitted p using (unit_id)
    where e.access_only_since is null
  ), accounts as (
    select p.id, p.full_name, p.active from public.profiles p join permitted u using (unit_id)
    where p.role = 'colaborador'
  ), team as (
    select r.id as record_id, r.profile_id, coalesce(a.active, false) as profile_active,
      r.full_name, r.department, false as needs_link_review
    from records r left join accounts a on a.id = r.profile_id where r.active
    union all
    select null::uuid, a.id, true, a.full_name, null::text, exists (
      select from records r where app_private.team_name_key(r.full_name) = app_private.team_name_key(a.full_name)
    ) or exists (
      select from accounts other where other.id<>a.id and app_private.team_name_key(other.full_name)=app_private.team_name_key(a.full_name)
    )
    from accounts a where a.active and not exists (select from records r where r.profile_id = a.id)
  ), shift_counts as (
    select employee_id, count(*) as days from public.shifts s join permitted u using (unit_id)
    where s.cancelled_at is null and s.shift_date >= month_start and s.shift_date < month_start + interval '1 month'
    group by employee_id
  )
  select (select coalesce(jsonb_agg(jsonb_build_object(
    'recordId', t.record_id, 'profileId', t.profile_id, 'profileActive', t.profile_active,
    'name', t.full_name, 'department', t.department, 'needsLinkReview', t.needs_link_review,
    'openingDays', b.opening_days, 'referenceDate', b.reference_date, 'shiftDays', coalesce(s.days, 0)
  ) order by t.full_name, coalesce(t.record_id,t.profile_id)), '[]'::jsonb)
  from team t left join public.employee_vacation_balances b on b.employee_id=t.record_id
  left join shift_counts s on s.employee_id=t.profile_id)
  from permitted;
$$;
revoke all on function public.get_team_setup(text,date) from public, anon, authenticated;
grant execute on function public.get_team_setup(text,date) to authenticated;

-- Each row is an explicit choice reviewed by HR. An unlinked name never grants portal access.
-- All changes share a transaction, including creation of the first vacation balances.
create function app_private.initialize_employee_team(request_unit_id text, changes jsonb, balance_date date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  item record;
  input jsonb;
  source text;
  target_id uuid;
  account_id uuid;
  display_name text;
  account_name text;
  days integer;
  entry public.employee_records%rowtype;
  balance public.employee_vacation_balances%rowtype;
  created_count integer := 0;
  balance_count integer := 0;
begin
  if actor is null or not exists (select from app_private.current_rh_units() u(id) where u.id=request_unit_id) then
    raise exception using errcode='42501', message='Unit is unavailable.';
  end if;
  if jsonb_typeof(changes) is distinct from 'array' then
    raise exception using errcode='22023', message='Invalid batch.';
  end if;
  if jsonb_array_length(changes) not between 1 and 100 or balance_date not between date '2000-01-01' and date '2099-12-31'
    or exists (select 1 from jsonb_array_elements(changes) x group by lower(x->>'recordId') having count(*) > 1) then
    raise exception using errcode='22023', message='Invalid batch or duplicate record.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('team-intake:' || request_unit_id, 0));
  for item in select value, ordinality from jsonb_array_elements(changes) with ordinality loop
    input := item.value;
    source := input->>'source';
    display_name := btrim(input->>'name');
    if jsonb_typeof(input) is distinct from 'object' or source is null or source not in ('record', 'profile', 'new')
      or coalesce(input->>'recordId','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      or jsonb_typeof(input->'name') is distinct from 'string' or char_length(display_name) not between 1 and 160
      or display_name !~ '[^[:space:]]' or display_name ~ '[[:cntrl:]]'
      or (source='profile' and coalesce(input->>'profileId','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
      or (source<>'profile' and input->>'profileId' is not null)
      or not (input ? 'openingDays') or (input->>'openingDays' is not null and
        (jsonb_typeof(input->'openingDays') <> 'number' or input->>'openingDays' !~ '^[0-9]{1,3}$'))
    then raise exception using errcode='22023', message='Invalid team row.', detail=item.ordinality::text; end if;
    target_id := (input->>'recordId')::uuid;
    account_id := (input->>'profileId')::uuid;
    days := (input->>'openingDays')::integer;
    if (source='record' and days is null) or days not between 0 and 366 or (days is not null and balance_date is null) then
      raise exception using errcode='22023', message='Invalid opening balance.', detail=item.ordinality::text;
    end if;

    select e.* into entry from public.employee_records e where e.id=target_id and e.unit_id=request_unit_id for update;
    if found then
      if not entry.active or entry.access_only_since is not null or btrim(entry.full_name) <> display_name or
        (source<>'record' and (entry.created_by<>actor or entry.profile_id is distinct from account_id)) then
        raise exception using errcode='40001', message='Record changed.', detail=item.ordinality::text;
      end if;
    else
      if source='record' then raise exception using errcode='40001', message='Record unavailable.', detail=item.ordinality::text; end if;
      if source='profile' then
        select p.full_name into account_name from public.profiles p where p.id=account_id and p.unit_id=request_unit_id
          and p.role='colaborador' and p.active for share;
        if not found or btrim(account_name)<>display_name then
          raise exception using errcode='40001', message='Account changed.', detail=item.ordinality::text;
        end if;
      end if;
      if exists (select from public.employee_records e where e.unit_id=request_unit_id and
          (e.profile_id=account_id or app_private.team_name_key(e.full_name)=app_private.team_name_key(display_name)))
        or exists (select from public.profiles p
          where app_private.team_name_key(p.full_name)=app_private.team_name_key(display_name)
            and p.id is distinct from account_id
            and (p.unit_id=request_unit_id or (p.role='rh' and exists (
              select from app_private.rh_unit_memberships m where m.profile_id=p.id and m.unit_id=request_unit_id))))
      then raise exception using errcode='23505', message='Review existing person.', detail=item.ordinality::text; end if;
      if not app_private.save_employee_record(target_id,request_unit_id,display_name,true,null,null,null,null,null,null,null,account_id,null) then
        raise exception using errcode='40001', message='Record changed.', detail=item.ordinality::text;
      end if;
      created_count := created_count + 1;
    end if;

    if days is not null then
      select b.* into balance from public.employee_vacation_balances b where b.employee_id=target_id for update;
      if found then
        if balance.opening_days<>days or balance.reference_date<>balance_date then
          raise exception using errcode='40001', message='Balance changed.', detail=item.ordinality::text;
        end if;
      else
        if not app_private.save_employee_vacation_balance(target_id,request_unit_id,balance_date,days,null,null,null) then
          raise exception using errcode='40001', message='Balance changed.', detail=item.ordinality::text;
        end if;
        balance_count := balance_count + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('created',created_count,'balances',balance_count);
end;
$$;

create function public.initialize_employee_team(request_unit_id text, changes jsonb, balance_date date default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.initialize_employee_team(request_unit_id,changes,balance_date);
$$;
revoke all on function app_private.initialize_employee_team(text,jsonb,date), public.initialize_employee_team(text,jsonb,date)
from public, anon, authenticated;
grant execute on function app_private.initialize_employee_team(text,jsonb,date), public.initialize_employee_team(text,jsonb,date)
to authenticated;
