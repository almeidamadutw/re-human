insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recruitment-cvs', 'recruitment-cvs', false, 10485760, array['application/pdf']);

create table public.recruitment_vacancies (
  id uuid primary key,
  unit_id text not null references public.units(id),
  title text not null check (char_length(title) between 1 and 120 and title ~ '[^[:space:]]' and title !~ '[[:cntrl:]]'),
  description text not null check (char_length(description) between 1 and 2000 and description ~ '[^[:space:]]'),
  status text not null check (status in ('aberto', 'encerrado')),
  created_at timestamptz not null,
  created_by uuid not null,
  created_by_name text not null,
  updated_at timestamptz not null check (updated_at >= created_at),
  updated_by uuid not null,
  updated_by_name text not null,
  closed_at timestamptz check (closed_at between created_at and updated_at),
  unique (id, unit_id),
  constraint recruitment_vacancy_closure check ((status = 'encerrado') = (closed_at is not null))
);

create table public.recruitment_applications (
  id uuid primary key,
  vacancy_id uuid not null,
  unit_id text not null,
  employee_id uuid references public.employee_records(id),
  name text not null check (
    char_length(name) between 1 and 160 and name ~ '[^[:space:]]'
    and (employee_id is not null or (char_length(name) <= 120 and name !~ '[[:cntrl:]]'))
  ),
  email text check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone text check (char_length(phone) <= 40 and phone !~ '[[:cntrl:]]'),
  note text check (char_length(note) <= 480),
  status text not null check (status in ('recebida', 'em_analise', 'entrevista', 'aprovada', 'recusada')),
  cv_file_name text check (
    char_length(cv_file_name) between 1 and 180 and cv_file_name ~ '[^[:space:]]'
    and cv_file_name !~ '[[:cntrl:]]' and position('/' in cv_file_name) = 0 and position(chr(92) in cv_file_name) = 0
  ),
  cv_mime_type text check (cv_mime_type = 'application/pdf'),
  cv_size_bytes integer check (cv_size_bytes between 1 and 10485760),
  cv_object_name text unique,
  cv_available_at timestamptz check (cv_available_at between created_at and updated_at),
  created_at timestamptz not null,
  created_by uuid not null,
  created_by_name text not null,
  updated_at timestamptz not null check (updated_at >= created_at),
  updated_by uuid not null,
  updated_by_name text not null,
  reviewed_at timestamptz check (reviewed_at between created_at and updated_at),
  reviewed_by uuid,
  reviewed_by_name text,
  constraint recruitment_applications_vacancy_id_fkey
    foreign key (vacancy_id, unit_id) references public.recruitment_vacancies(id, unit_id),
  unique (vacancy_id, employee_id),
  constraint recruitment_applications_internal_contact check (employee_id is null or (email is null and phone is null)),
  constraint recruitment_applications_cv_fields check (
    (cv_file_name is null and cv_mime_type is null and cv_size_bytes is null and cv_object_name is null and cv_available_at is null)
    or (cv_file_name is not null and cv_mime_type is not null and cv_size_bytes is not null and cv_object_name is not null)
  ),
  constraint recruitment_applications_review_audit check (
    (reviewed_at is null and reviewed_by is null and reviewed_by_name is null and status = 'recebida')
    or (reviewed_at is not null and reviewed_by is not null and reviewed_by_name is not null)
  )
);

create index recruitment_vacancies_unit_created_idx on public.recruitment_vacancies (unit_id, created_at desc, id desc);
create index recruitment_applications_unit_created_idx on public.recruitment_applications (unit_id, created_at desc, id desc);
create index recruitment_applications_employee_idx on public.recruitment_applications (employee_id) where employee_id is not null;

alter table public.recruitment_vacancies enable row level security;
alter table public.recruitment_applications enable row level security;
revoke all privileges on table public.recruitment_vacancies, public.recruitment_applications from public, anon, authenticated;
grant select on table public.recruitment_vacancies, public.recruitment_applications to authenticated;

-- The application scope does not depend on the vacancy policy. A closed vacancy can
-- check for an existing visible application without creating an RLS cycle.
create policy "Read recruitment applications in scope"
on public.recruitment_applications for select to authenticated
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  and (
    unit_id in (select app_private.current_rh_units())
    or exists (
      select 1 from public.employee_records as entry
      where entry.id = recruitment_applications.employee_id and entry.unit_id = recruitment_applications.unit_id
        and entry.profile_id = (select auth.uid())
    )
  )
);

create policy "Read open vacancies and own application vacancies in scope"
on public.recruitment_vacancies for select to authenticated
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  and (
    unit_id in (select app_private.current_rh_units())
    or (
      app_private.hub_allows_unit(unit_id)
      and exists (
        select 1 from public.profiles as profile
        where profile.id = (select auth.uid()) and profile.active and profile.role = 'colaborador'
          and profile.unit_id = recruitment_vacancies.unit_id
      )
      and (
        status = 'aberto'
        or exists (
          select 1 from public.recruitment_applications as application
          where application.vacancy_id = recruitment_vacancies.id
        )
      )
    )
  )
);

create function app_private.get_recruitment_actor(request_unit_id text)
returns table (actor_role text, actor_name text, actor_employee_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select profile.role, profile.full_name, entry.id
  from public.profiles as profile
  left join public.employee_records as entry on entry.profile_id = profile.id
    and entry.unit_id = request_unit_id and entry.active and profile.role = 'colaborador'
  where profile.id = (select auth.uid()) and profile.active
    and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
    and (
      (profile.role = 'rh' and request_unit_id in (select app_private.current_rh_units()))
      or (profile.role = 'colaborador' and profile.unit_id = request_unit_id and app_private.hub_allows_unit(request_unit_id))
    );
$$;

create function app_private.can_manage_recruitment_cv(request_unit_id text, application_employee_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from app_private.get_recruitment_actor(request_unit_id) as actor
    where (actor.actor_role = 'rh' and application_employee_id is null)
      or (actor.actor_role = 'colaborador' and actor.actor_employee_id = application_employee_id)
  );
$$;

create function app_private.can_upload_recruitment_cv(request_path text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.recruitment_applications as application
    where application.cv_object_name = request_path and application.cv_available_at is null
      and app_private.can_manage_recruitment_cv(application.unit_id, application.employee_id)
  );
$$;

create function app_private.can_download_recruitment_cv(request_path text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.recruitment_applications as application
    where application.cv_object_name = request_path and application.cv_available_at is not null
  );
$$;

create policy "Recruitment CV insert requires an authorized draft"
on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'recruitment-cvs' or app_private.can_upload_recruitment_cv(name));

create policy "Recruitment CV select requires a scoped available file"
on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'recruitment-cvs' or app_private.can_download_recruitment_cv(name));

create policy "Recruitment CV bucket forbids client updates"
on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'recruitment-cvs')
with check (bucket_id <> 'recruitment-cvs');

create policy "Recruitment CV bucket forbids client deletes"
on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'recruitment-cvs');

create policy "Recruitment CV bucket requires authentication"
on storage.objects as restrictive for all to anon
using (bucket_id <> 'recruitment-cvs')
with check (bucket_id <> 'recruitment-cvs');

create policy "Upload an authorized recruitment CV draft"
on storage.objects for insert to authenticated
with check (bucket_id = 'recruitment-cvs' and app_private.can_upload_recruitment_cv(name));

create policy "Download an authorized recruitment CV"
on storage.objects for select to authenticated
using (bucket_id = 'recruitment-cvs' and app_private.can_download_recruitment_cv(name));

create function app_private.validate_recruitment_vacancy(normalized_title text, normalized_description text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if normalized_title is null or char_length(normalized_title) > 120 or normalized_title !~ '[^[:space:]]'
    or normalized_title ~ '[[:cntrl:]]' or normalized_description is null
    or char_length(normalized_description) > 2000 or normalized_description !~ '[^[:space:]]'
  then
    raise exception using errcode = '22023', message = 'Invalid recruitment vacancy.';
  end if;
end;
$$;

create function app_private.validate_recruitment_cv(normalized_file_name text, supplied_mime text, supplied_size integer)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if normalized_file_name is null or char_length(normalized_file_name) > 180
    or normalized_file_name ~ '[[:cntrl:]]' or normalized_file_name !~ '[^[:space:]]'
    or position('/' in normalized_file_name) > 0 or position(chr(92) in normalized_file_name) > 0
    or supplied_mime is distinct from 'application/pdf' or supplied_size is null or supplied_size not between 1 and 10485760
  then
    raise exception using errcode = '22023', message = 'Invalid PDF resume.';
  end if;
end;
$$;

create function app_private.create_recruitment_vacancy(
  vacancy_id uuid, request_unit_id text, vacancy_title text, vacancy_description text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  normalized_title text := nullif(btrim(vacancy_title, ' '), '');
  normalized_description text := nullif(btrim(vacancy_description, E' \t\n\r\f\013'), '');
  action_time timestamptz := clock_timestamp();
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found or actor.actor_role <> 'rh' or vacancy_id is null then
    return false;
  end if;
  perform app_private.validate_recruitment_vacancy(normalized_title, normalized_description);
  insert into public.recruitment_vacancies (
    id, unit_id, title, description, status, created_at, created_by, created_by_name, updated_at, updated_by, updated_by_name
  )
  values (
    vacancy_id, request_unit_id, normalized_title, normalized_description, 'aberto',
    action_time, actor_id, actor.actor_name, action_time, actor_id, actor.actor_name
  )
  on conflict (id) do nothing;
  if found then
    return true;
  end if;
  return exists (
    select 1 from public.recruitment_vacancies as vacancy
    where vacancy.id = vacancy_id and vacancy.unit_id = request_unit_id and vacancy.created_by = actor_id
      and vacancy.title = normalized_title and vacancy.description = normalized_description
  );
end;
$$;

create function app_private.update_recruitment_vacancy(
  vacancy_id uuid, request_unit_id text, vacancy_title text, vacancy_description text, expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.recruitment_vacancies%rowtype;
  normalized_title text := nullif(btrim(vacancy_title, ' '), '');
  normalized_description text := nullif(btrim(vacancy_description, E' \t\n\r\f\013'), '');
  same_payload boolean;
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found or actor.actor_role <> 'rh' or expected_updated_at is null then
    return false;
  end if;
  perform app_private.validate_recruitment_vacancy(normalized_title, normalized_description);
  select vacancy.* into existing from public.recruitment_vacancies as vacancy
  where vacancy.id = vacancy_id and vacancy.unit_id = request_unit_id for update;
  if not found then
    return false;
  end if;
  same_payload := existing.title = normalized_title and existing.description = normalized_description;
  if existing.updated_at <> expected_updated_at then
    return existing.updated_by = actor_id and same_payload;
  end if;
  if same_payload then
    return true;
  end if;
  update public.recruitment_vacancies as vacancy
  set title = normalized_title, description = normalized_description,
      updated_at = greatest(clock_timestamp(), vacancy.updated_at + interval '1 microsecond'),
      updated_by = actor_id, updated_by_name = actor.actor_name
  where vacancy.id = vacancy_id;
  return found;
end;
$$;

create function app_private.set_recruitment_vacancy_status(
  vacancy_id uuid, request_unit_id text, new_status text, expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.recruitment_vacancies%rowtype;
  action_time timestamptz;
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found or actor.actor_role <> 'rh' or expected_updated_at is null
    or new_status is null or new_status not in ('aberto', 'encerrado')
  then
    return false;
  end if;
  select vacancy.* into existing from public.recruitment_vacancies as vacancy
  where vacancy.id = vacancy_id and vacancy.unit_id = request_unit_id for update;
  if not found then
    return false;
  end if;
  if existing.updated_at <> expected_updated_at then
    return existing.updated_by = actor_id and existing.status = new_status;
  end if;
  if existing.status = new_status then
    return true;
  end if;
  action_time := greatest(clock_timestamp(), existing.updated_at + interval '1 microsecond');
  update public.recruitment_vacancies as vacancy
  set status = new_status, closed_at = case when new_status = 'encerrado' then action_time end,
      updated_at = action_time, updated_by = actor_id, updated_by_name = actor.actor_name
  where vacancy.id = vacancy_id;
  return found;
end;
$$;

create function app_private.create_recruitment_application(
  application_id uuid, request_vacancy_id uuid, request_unit_id text,
  candidate_name text, candidate_email text, candidate_phone text, candidate_note text,
  file_name text, mime_type text, size_bytes integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  vacancy_status text;
  applicant_name text;
  normalized_email text := nullif(btrim(candidate_email, ' '), '');
  normalized_phone text := nullif(btrim(candidate_phone, ' '), '');
  normalized_note text := nullif(btrim(candidate_note, E' \t\n\r\f\013'), '');
  normalized_file_name text := nullif(btrim(file_name, ' '), '');
  includes_cv boolean := file_name is not null or mime_type is not null or size_bytes is not null;
  existing public.recruitment_applications%rowtype;
  action_time timestamptz := clock_timestamp();
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found or application_id is null then
    return false;
  end if;

  if actor.actor_role = 'colaborador' then
    if actor.actor_employee_id is null or candidate_name is not null or normalized_email is not null or normalized_phone is not null then
      return false;
    end if;
    select entry.full_name into applicant_name
    from public.employee_records as entry
    where entry.id = actor.actor_employee_id and entry.active
      and entry.profile_id = actor_id and entry.unit_id = request_unit_id
    for share;
    if not found then
      return false;
    end if;
  else
    applicant_name := nullif(btrim(candidate_name, ' '), '');
  end if;

  if applicant_name is null
    or (actor.actor_role = 'rh' and (
      char_length(applicant_name) > 120 or applicant_name !~ '[^[:space:]]' or applicant_name ~ '[[:cntrl:]]'
    ))
    or char_length(normalized_email) > 254 or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or char_length(normalized_phone) > 40 or normalized_phone ~ '[[:cntrl:]]' or char_length(normalized_note) > 480
  then
    raise exception using errcode = '22023', message = 'Invalid recruitment application.';
  end if;
  if includes_cv then
    perform app_private.validate_recruitment_cv(normalized_file_name, mime_type, size_bytes);
  end if;

  select vacancy.status into vacancy_status
  from public.recruitment_vacancies as vacancy
  where vacancy.id = request_vacancy_id and vacancy.unit_id = request_unit_id
  for share;
  if not found then
    return false;
  end if;

  if vacancy_status = 'aberto' then
    insert into public.recruitment_applications (
      id, vacancy_id, unit_id, employee_id, name, email, phone, note, status,
      cv_file_name, cv_mime_type, cv_size_bytes, cv_object_name,
      created_at, created_by, created_by_name, updated_at, updated_by, updated_by_name
    )
    values (
      application_id, request_vacancy_id, request_unit_id, actor.actor_employee_id,
      applicant_name, normalized_email, normalized_phone, normalized_note, 'recebida',
      normalized_file_name, mime_type, size_bytes,
      case when includes_cv then request_vacancy_id::text || '/' || application_id::text end,
      action_time, actor_id, actor.actor_name, action_time, actor_id, actor.actor_name
    )
    on conflict do nothing;
    if found then
      return true;
    end if;
  end if;

  select application.* into existing
  from public.recruitment_applications as application
  where application.id = application_id and application.vacancy_id = request_vacancy_id and application.unit_id = request_unit_id;
  if not found then
    return false;
  end if;
  return existing.created_by = actor_id
    and existing.employee_id is not distinct from actor.actor_employee_id
    and (actor.actor_role = 'colaborador' or existing.name = applicant_name)
    and existing.email is not distinct from normalized_email
    and existing.phone is not distinct from normalized_phone
    and existing.note is not distinct from normalized_note
    and (
      not includes_cv or (
        existing.cv_file_name is not distinct from normalized_file_name
        and existing.cv_mime_type is not distinct from mime_type
        and existing.cv_size_bytes is not distinct from size_bytes
      )
    );
end;
$$;

create function app_private.prepare_recruitment_cv(
  application_id uuid, request_unit_id text, file_name text, mime_type text, size_bytes integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.recruitment_applications%rowtype;
  normalized_file_name text := nullif(btrim(file_name, ' '), '');
  upload_path text;
  same_draft boolean;
  stored_file_matches boolean;
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found then
    return false;
  end if;
  select application.* into existing
  from public.recruitment_applications as application
  where application.id = application_id and application.unit_id = request_unit_id
    and (
      (actor.actor_role = 'rh' and application.employee_id is null)
      or (actor.actor_role = 'colaborador' and application.employee_id = actor.actor_employee_id)
    )
  for update;
  if not found then
    return false;
  end if;

  perform app_private.validate_recruitment_cv(normalized_file_name, mime_type, size_bytes);

  same_draft := existing.cv_file_name is not distinct from normalized_file_name
    and existing.cv_mime_type is not distinct from mime_type
    and existing.cv_size_bytes is not distinct from size_bytes;
  if existing.cv_available_at is not null then
    return same_draft;
  end if;
  select coalesce(
    object.metadata ->> 'size' = existing.cv_size_bytes::text
    and object.metadata ->> 'mimetype' = existing.cv_mime_type,
    false
  ) into stored_file_matches
  from storage.objects as object
  where object.bucket_id = 'recruitment-cvs' and object.name = existing.cv_object_name;
  if found then
    if stored_file_matches then
      return same_draft;
    end if;
  elsif same_draft then
    return true;
  end if;

  upload_path := existing.vacancy_id::text || '/' || existing.id::text;
  if existing.cv_object_name is not null then
    -- A previously issued token can only upload to its previous, unpublished path.
    upload_path := upload_path || '/' || gen_random_uuid()::text;
  end if;

  update public.recruitment_applications as application
  set cv_file_name = normalized_file_name,
      cv_mime_type = prepare_recruitment_cv.mime_type,
      cv_size_bytes = prepare_recruitment_cv.size_bytes,
      cv_object_name = upload_path,
      updated_at = greatest(clock_timestamp(), application.updated_at + interval '1 microsecond'),
      updated_by = actor_id,
      updated_by_name = actor.actor_name
  where application.id = application_id;
  return found;
end;
$$;

create function app_private.finalize_recruitment_cv(application_id uuid, request_unit_id text, expected_object_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.recruitment_applications%rowtype;
  action_time timestamptz;
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found then
    return false;
  end if;
  select application.* into existing
  from public.recruitment_applications as application
  where application.id = application_id and application.unit_id = request_unit_id
    and (
      (actor.actor_role = 'rh' and application.employee_id is null)
      or (actor.actor_role = 'colaborador' and application.employee_id = actor.actor_employee_id)
    )
  for update;
  if not found or (expected_object_name is not null and existing.cv_object_name is distinct from expected_object_name) then
    return false;
  end if;
  if existing.cv_available_at is not null then
    return true;
  end if;
  if not exists (
    select 1 from storage.objects as object
    where object.bucket_id = 'recruitment-cvs' and object.name = existing.cv_object_name
      and object.metadata ->> 'size' = existing.cv_size_bytes::text
      and object.metadata ->> 'mimetype' = existing.cv_mime_type
  ) then
    return false;
  end if;

  action_time := greatest(clock_timestamp(), existing.updated_at + interval '1 microsecond');
  update public.recruitment_applications as application
  set cv_available_at = action_time, updated_at = action_time, updated_by = actor_id, updated_by_name = actor.actor_name
  where application.id = application_id;
  return found;
end;
$$;

create function app_private.update_recruitment_application(
  application_id uuid, request_unit_id text, new_status text, expected_status text, expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor record;
  existing public.recruitment_applications%rowtype;
  action_time timestamptz;
begin
  select * into actor from app_private.get_recruitment_actor(request_unit_id);
  if not found or actor.actor_role <> 'rh' or expected_updated_at is null or expected_status is null
    or new_status is null or new_status not in ('recebida', 'em_analise', 'entrevista', 'aprovada', 'recusada')
    or expected_status not in ('recebida', 'em_analise', 'entrevista', 'aprovada', 'recusada')
  then
    return false;
  end if;
  select application.* into existing
  from public.recruitment_applications as application
  where application.id = application_id and application.unit_id = request_unit_id for update;
  if not found then
    return false;
  end if;
  if existing.updated_at <> expected_updated_at or existing.status <> expected_status then
    return coalesce(existing.reviewed_by = actor_id and existing.status = new_status, false);
  end if;
  if existing.status = new_status then
    return true;
  end if;

  action_time := greatest(clock_timestamp(), existing.updated_at + interval '1 microsecond');
  update public.recruitment_applications as application
  set status = new_status,
      reviewed_at = action_time, reviewed_by = actor_id, reviewed_by_name = actor.actor_name,
      updated_at = action_time, updated_by = actor_id, updated_by_name = actor.actor_name
  where application.id = application_id;
  return found;
end;
$$;

create function public.create_recruitment_vacancy(
  vacancy_id uuid, request_unit_id text, vacancy_title text, vacancy_description text
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.create_recruitment_vacancy(vacancy_id, request_unit_id, vacancy_title, vacancy_description);
$$;

create function public.update_recruitment_vacancy(
  vacancy_id uuid, request_unit_id text, vacancy_title text, vacancy_description text, expected_updated_at timestamptz
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.update_recruitment_vacancy(vacancy_id, request_unit_id, vacancy_title, vacancy_description, expected_updated_at);
$$;

create function public.set_recruitment_vacancy_status(
  vacancy_id uuid, request_unit_id text, new_status text, expected_updated_at timestamptz
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.set_recruitment_vacancy_status(vacancy_id, request_unit_id, new_status, expected_updated_at);
$$;

create function public.create_recruitment_application(
  application_id uuid, request_vacancy_id uuid, request_unit_id text,
  candidate_name text default null, candidate_email text default null, candidate_phone text default null,
  candidate_note text default null, file_name text default null, mime_type text default null, size_bytes integer default null
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.create_recruitment_application(
    application_id, request_vacancy_id, request_unit_id, candidate_name, candidate_email, candidate_phone,
    candidate_note, file_name, mime_type, size_bytes
  );
$$;

create function public.prepare_recruitment_cv(
  application_id uuid, request_unit_id text, file_name text, mime_type text, size_bytes integer
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.prepare_recruitment_cv(application_id, request_unit_id, file_name, mime_type, size_bytes);
$$;

create function public.finalize_recruitment_cv(
  application_id uuid, request_unit_id text, expected_object_name text default null
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.finalize_recruitment_cv(application_id, request_unit_id, expected_object_name);
$$;

create function public.update_recruitment_application(
  application_id uuid, request_unit_id text, new_status text, expected_status text, expected_updated_at timestamptz
)
returns boolean language sql security invoker set search_path = ''
as $$
  select app_private.update_recruitment_application(application_id, request_unit_id, new_status, expected_status, expected_updated_at);
$$;

revoke all privileges on function
  app_private.validate_recruitment_vacancy(text, text),
  app_private.validate_recruitment_cv(text, text, integer)
from public, anon, authenticated;

revoke all privileges on function
  app_private.get_recruitment_actor(text),
  app_private.can_manage_recruitment_cv(text, uuid),
  app_private.can_upload_recruitment_cv(text),
  app_private.can_download_recruitment_cv(text),
  app_private.create_recruitment_vacancy(uuid, text, text, text),
  public.create_recruitment_vacancy(uuid, text, text, text),
  app_private.update_recruitment_vacancy(uuid, text, text, text, timestamptz),
  public.update_recruitment_vacancy(uuid, text, text, text, timestamptz),
  app_private.set_recruitment_vacancy_status(uuid, text, text, timestamptz),
  public.set_recruitment_vacancy_status(uuid, text, text, timestamptz),
  app_private.create_recruitment_application(uuid, uuid, text, text, text, text, text, text, text, integer),
  public.create_recruitment_application(uuid, uuid, text, text, text, text, text, text, text, integer),
  app_private.prepare_recruitment_cv(uuid, text, text, text, integer),
  public.prepare_recruitment_cv(uuid, text, text, text, integer),
  app_private.finalize_recruitment_cv(uuid, text, text),
  public.finalize_recruitment_cv(uuid, text, text),
  app_private.update_recruitment_application(uuid, text, text, text, timestamptz),
  public.update_recruitment_application(uuid, text, text, text, timestamptz)
from public, anon, authenticated;

grant execute on function
  app_private.get_recruitment_actor(text),
  app_private.can_manage_recruitment_cv(text, uuid),
  app_private.can_upload_recruitment_cv(text),
  app_private.can_download_recruitment_cv(text),
  app_private.create_recruitment_vacancy(uuid, text, text, text),
  public.create_recruitment_vacancy(uuid, text, text, text),
  app_private.update_recruitment_vacancy(uuid, text, text, text, timestamptz),
  public.update_recruitment_vacancy(uuid, text, text, text, timestamptz),
  app_private.set_recruitment_vacancy_status(uuid, text, text, timestamptz),
  public.set_recruitment_vacancy_status(uuid, text, text, timestamptz),
  app_private.create_recruitment_application(uuid, uuid, text, text, text, text, text, text, text, integer),
  public.create_recruitment_application(uuid, uuid, text, text, text, text, text, text, text, integer),
  app_private.prepare_recruitment_cv(uuid, text, text, text, integer),
  public.prepare_recruitment_cv(uuid, text, text, text, integer),
  app_private.finalize_recruitment_cv(uuid, text, text),
  public.finalize_recruitment_cv(uuid, text, text),
  app_private.update_recruitment_application(uuid, text, text, text, timestamptz),
  public.update_recruitment_application(uuid, text, text, text, timestamptz)
to authenticated;
