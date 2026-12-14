insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('admission-documents', 'admission-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);

create table public.admission_document_requests (
  id uuid primary key,
  employee_id uuid not null references public.employee_records(id) on delete cascade,
  unit_id text not null references public.units(id),
  title text not null check (char_length(title) between 1 and 120 and title ~ '[^[:space:]]' and title !~ '[[:cntrl:]]'),
  note text check (char_length(note) <= 480),
  status text not null check (status in ('solicitado', 'enviado', 'conferido', 'correcao')),
  created_at timestamptz not null,
  created_by uuid not null,
  updated_at timestamptz not null check (updated_at >= created_at)
);
create index admission_requests_employee_idx on public.admission_document_requests (employee_id, unit_id, id);

create table public.admission_document_uploads (
  id uuid primary key,
  request_id uuid not null references public.admission_document_requests(id) on delete cascade,
  object_name text generated always as (request_id::text || '/' || id::text) stored unique,
  request_version timestamptz not null,
  file_name text not null check (
    char_length(file_name) between 1 and 180 and file_name ~ '[^[:space:]]' and file_name !~ '[[:cntrl:]]'
    and position('/' in file_name) = 0 and position(chr(92) in file_name) = 0
  ),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null,
  created_by uuid not null,
  available_at timestamptz check (available_at >= created_at),
  constraint admission_upload_request_file_unique unique (request_id, id)
);

create table public.admission_document_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.admission_document_requests(id) on delete cascade,
  kind text not null check (kind in ('solicitado', 'enviado', 'conferido', 'correcao')),
  actor_id uuid not null,
  actor_name text not null,
  note text check (char_length(note) <= 480),
  upload_id uuid,
  created_at timestamptz not null,
  foreign key (request_id, upload_id) references public.admission_document_uploads(request_id, id) on delete cascade,
  check ((kind = 'enviado') = (upload_id is not null))
);
create index admission_events_request_idx on public.admission_document_events (request_id, id);
create unique index admission_events_upload_idx on public.admission_document_events (upload_id) where upload_id is not null;

alter table public.admission_document_requests enable row level security;
alter table public.admission_document_uploads enable row level security;
alter table public.admission_document_events enable row level security;
revoke all on table public.admission_document_requests, public.admission_document_uploads, public.admission_document_events
from public, anon, authenticated;
grant select on table public.admission_document_requests, public.admission_document_uploads, public.admission_document_events to authenticated;

create policy "Read admission requests for visible employee records"
on public.admission_document_requests for select to authenticated
using (exists (
  select 1 from public.employee_records as employee
  where employee.id = employee_id and employee.unit_id = admission_document_requests.unit_id
    and employee.active
));

create policy "Read scoped admission uploads"
on public.admission_document_uploads for select to authenticated
using (
  (available_at is not null or created_by = (select auth.uid()))
  and exists (select 1 from public.admission_document_requests as request where request.id = request_id)
);

create policy "Read scoped admission history"
on public.admission_document_events for select to authenticated
using (exists (select 1 from public.admission_document_requests as request where request.id = request_id));

-- Read only booleans. Private employee attributes never cross this RPC boundary.
create function public.get_admission_readiness(record_id uuid, request_unit_id text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'identity', coalesce(nullif(btrim(private.details ->> 'birthDate'), '') is not null, false),
    'cpf', nullif(btrim(private.details ->> 'cpf'), '') is not null,
    'contact', nullif(btrim(private.details ->> 'phone'), '') is not null
      or nullif(btrim(private.details ->> 'email'), '') is not null,
    'address', coalesce(
      private.details ?& array['postalCode', 'street', 'addressNumber', 'neighborhood', 'city', 'state']
      and not exists (
        select 1 from unnest(array['postalCode', 'street', 'addressNumber', 'neighborhood', 'city', 'state']) as key(name)
        where nullif(btrim(private.details ->> key.name), '') is null
      ), false),
    'role', nullif(btrim(employee.job_title), '') is not null,
    'department', nullif(btrim(employee.department), '') is not null,
    'admission', employee.admission_date is not null,
    'employment', nullif(btrim(employee.employment_type), '') is not null,
    'workload', employee.weekly_minutes is not null,
    'access', exists (select 1 from public.profiles as profile where profile.id = employee.profile_id
      and profile.unit_id = employee.unit_id and profile.role = 'colaborador' and profile.active),
    'salary', company.salary_cents is not null and company.salary_period is not null,
    'pix', nullif(btrim(private.details ->> 'pixKeyType'), '') is not null
      and nullif(btrim(private.details ->> 'pixKey'), '') is not null
      and nullif(btrim(private.details ->> 'pixHolder'), '') is not null
  )
  from public.employee_records as employee
  left join public.employee_private_details as private on private.employee_id = employee.id
  left join public.employee_company_details as company on company.employee_id = employee.id
  where employee.id = record_id and employee.unit_id = request_unit_id and employee.active
    and employee.unit_id in (select app_private.current_rh_units());
$$;

create function app_private.can_access_admission(record_id uuid, request_unit_id text, actor_role text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
    and app_private.hub_allows_unit(request_unit_id)
    and exists (
      select 1 from public.employee_records as employee
      join public.profiles as actor on actor.id = (select auth.uid())
      where employee.id = record_id and employee.unit_id = request_unit_id and employee.active and actor.active
        and (
          (actor.role = 'rh' and actor_role = 'rh' and employee.unit_id in (select app_private.current_rh_units()))
          or (actor.role = 'colaborador' and actor_role = 'colaborador' and employee.profile_id = actor.id
            and actor.unit_id = employee.unit_id)
        )
    );
$$;

create function app_private.can_upload_admission_file(request_path text)
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.admission_document_uploads as upload
    join public.admission_document_requests as request on request.id = upload.request_id
    where upload.object_name = request_path and upload.available_at is null
      and upload.created_by = (select auth.uid()) and upload.request_version = request.updated_at
      and request.status in ('solicitado', 'correcao')
      and exists (
        select 1 from public.profiles as actor
        where actor.id = (select auth.uid()) and actor.active and actor.role = 'colaborador' and actor.unit_id = request.unit_id
      )
  );
$$;

create function app_private.can_download_admission_file(request_path text)
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.admission_document_uploads as upload
    where upload.object_name = request_path and upload.available_at is not null
  );
$$;

create policy "Scoped admission upload required"
on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'admission-documents' or app_private.can_upload_admission_file(name));
create policy "Scoped admission download required"
on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'admission-documents' or app_private.can_download_admission_file(name));
create policy "Client cannot update admission objects"
on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'admission-documents') with check (bucket_id <> 'admission-documents');
create policy "Client cannot delete admission objects"
on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'admission-documents');
create policy "Anonymous denied admission storage"
on storage.objects as restrictive for all to anon
using (bucket_id <> 'admission-documents') with check (bucket_id <> 'admission-documents');
create policy "Allow scoped admission upload"
on storage.objects for insert to authenticated
with check (bucket_id = 'admission-documents' and app_private.can_upload_admission_file(name));
create policy "Allow scoped admission download"
on storage.objects for select to authenticated
using (bucket_id = 'admission-documents' and app_private.can_download_admission_file(name));

create function app_private.request_admission_document(request_id uuid, record_id uuid, request_unit_id text, document_title text, request_note text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  title_value text := nullif(btrim(document_title), '');
  note_value text := nullif(btrim(request_note, E' \t\n\r\f\013'), '');
  actor_id uuid := auth.uid();
  actor_name text;
  event_time timestamptz := clock_timestamp();
  existing public.admission_document_requests%rowtype;
begin
  perform employee.id from public.employee_records as employee
  where employee.id = record_id and employee.unit_id = request_unit_id for share;
  if not found or not app_private.can_access_admission(record_id, request_unit_id, 'rh')
    or request_id is null or title_value is null or char_length(title_value) > 120
    or title_value ~ '[[:cntrl:]]' or title_value !~ '[^[:space:]]' or char_length(note_value) > 480
  then return false; end if;

  select profile.full_name into actor_name from public.profiles as profile where profile.id = actor_id;
  insert into public.admission_document_requests (id, employee_id, unit_id, title, note, status, created_at, created_by, updated_at)
  values (request_id, record_id, request_unit_id, title_value, note_value, 'solicitado', event_time, actor_id, event_time)
  on conflict (id) do nothing;
  if found then
    insert into public.admission_document_events (request_id, kind, actor_id, actor_name, note, created_at)
    values (request_id, 'solicitado', actor_id, actor_name, note_value, event_time);
    return true;
  end if;
  select request.* into existing from public.admission_document_requests as request where request.id = request_id;
  return existing.employee_id = record_id and existing.unit_id = request_unit_id and existing.created_by = actor_id
    and existing.title = title_value and existing.note is not distinct from note_value;
end;
$$;

create function app_private.prepare_admission_upload(
  upload_id uuid, document_request_id uuid, request_unit_id text, file_name text, mime_type text, size_bytes integer
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  file_value text := nullif(btrim(file_name), '');
  request_row public.admission_document_requests%rowtype;
  upload_row public.admission_document_uploads%rowtype;
begin
  select request.* into request_row
  from public.admission_document_requests as request
  join public.employee_records as employee on employee.id = request.employee_id and employee.unit_id = request.unit_id
  where request.id = document_request_id and request.unit_id = request_unit_id
  for update of request for share of employee;
  if not found or not app_private.can_access_admission(request_row.employee_id, request_unit_id, 'colaborador')
    or upload_id is null or file_value is null or char_length(file_value) > 180
    or file_value ~ '[[:cntrl:]]' or file_value !~ '[^[:space:]]'
    or position('/' in file_value) > 0 or position(chr(92) in file_value) > 0
    or mime_type is null or mime_type not in ('application/pdf', 'image/jpeg', 'image/png')
    or size_bytes is null or size_bytes not between 1 and 10485760
  then return false; end if;

  select upload.* into upload_row from public.admission_document_uploads as upload where upload.id = upload_id;
  if found then
    return upload_row.request_id = document_request_id and upload_row.created_by = actor_id and upload_row.file_name = file_value
      and upload_row.mime_type = prepare_admission_upload.mime_type and upload_row.size_bytes = prepare_admission_upload.size_bytes
      and (upload_row.available_at is not null or
        (request_row.status in ('solicitado', 'correcao') and upload_row.request_version = request_row.updated_at));
  end if;
  if request_row.status not in ('solicitado', 'correcao') then return false; end if;
  insert into public.admission_document_uploads
    (id, request_id, request_version, file_name, mime_type, size_bytes, created_at, created_by)
  values (upload_id, document_request_id, request_row.updated_at, file_value, mime_type, size_bytes, clock_timestamp(), actor_id)
  on conflict (id) do nothing;
  return found;
end;
$$;

create function app_private.finalize_admission_upload(upload_id uuid, request_unit_id text, expected_path text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  request_row public.admission_document_requests%rowtype;
  upload_row public.admission_document_uploads%rowtype;
  event_time timestamptz;
begin
  select request.* into request_row
  from public.admission_document_requests as request
  join public.admission_document_uploads as upload on upload.request_id = request.id
  join public.employee_records as employee on employee.id = request.employee_id and employee.unit_id = request.unit_id
  where upload.id = upload_id and request.unit_id = request_unit_id
  for update of request for share of employee;
  if not found or not app_private.can_access_admission(request_row.employee_id, request_unit_id, 'colaborador')
  then return false; end if;

  select upload.* into upload_row
  from public.admission_document_uploads as upload
  where upload.id = upload_id and upload.created_by = actor_id and upload.object_name = expected_path;
  if not found then return false; end if;
  if upload_row.available_at is not null then return true; end if;
  if request_row.status not in ('solicitado', 'correcao') or upload_row.request_version <> request_row.updated_at
    or not exists (
      select 1 from storage.objects as object
      where object.bucket_id = 'admission-documents' and object.name = upload_row.object_name
        and object.metadata ->> 'size' = upload_row.size_bytes::text and object.metadata ->> 'mimetype' = upload_row.mime_type
    )
  then return false; end if;

  event_time := greatest(clock_timestamp(), request_row.updated_at + interval '1 microsecond', upload_row.created_at);
  select profile.full_name into actor_name from public.profiles as profile where profile.id = actor_id;
  update public.admission_document_uploads as upload set available_at = event_time where upload.id = upload_id;
  update public.admission_document_requests as request set status = 'enviado', updated_at = event_time where request.id = request_row.id;
  insert into public.admission_document_events (request_id, kind, actor_id, actor_name, upload_id, created_at)
  values (request_row.id, 'enviado', actor_id, actor_name, upload_row.id, event_time);
  return true;
end;
$$;

create function app_private.review_admission_document(
  request_id uuid, request_unit_id text, decision text, expected_updated_at timestamptz, decision_note text
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  request_row public.admission_document_requests%rowtype;
  note_value text := nullif(btrim(decision_note, E' \t\n\r\f\013'), '');
  event_time timestamptz;
begin
  if decision is null or decision not in ('conferido', 'correcao')
    or (decision = 'correcao' and note_value is null) or char_length(note_value) > 480
  then return false; end if;
  select request.* into request_row
  from public.admission_document_requests as request
  join public.employee_records as employee on employee.id = request.employee_id and employee.unit_id = request.unit_id
  where request.id = request_id and request.unit_id = request_unit_id
  for update of request for share of employee;
  if not found or not app_private.can_access_admission(request_row.employee_id, request_unit_id, 'rh')
    or request_row.status <> 'enviado' or request_row.updated_at is distinct from expected_updated_at
  then return false; end if;

  event_time := greatest(clock_timestamp(), request_row.updated_at + interval '1 microsecond');
  select profile.full_name into actor_name from public.profiles as profile where profile.id = actor_id;
  update public.admission_document_requests as request set status = decision, updated_at = event_time where request.id = request_id;
  insert into public.admission_document_events (request_id, kind, actor_id, actor_name, note, created_at)
  values (request_id, decision, actor_id, actor_name, note_value, event_time);
  return true;
end;
$$;

create function public.request_admission_document(request_id uuid, record_id uuid, request_unit_id text, document_title text, request_note text default null)
returns boolean language sql security invoker set search_path = ''
as $$ select app_private.request_admission_document(request_id, record_id, request_unit_id, document_title, request_note); $$;
create function public.prepare_admission_upload(upload_id uuid, document_request_id uuid, request_unit_id text, file_name text, mime_type text, size_bytes integer)
returns boolean language sql security invoker set search_path = ''
as $$ select app_private.prepare_admission_upload(upload_id, document_request_id, request_unit_id, file_name, mime_type, size_bytes); $$;
create function public.finalize_admission_upload(upload_id uuid, request_unit_id text, expected_path text)
returns boolean language sql security invoker set search_path = ''
as $$ select app_private.finalize_admission_upload(upload_id, request_unit_id, expected_path); $$;
create function public.review_admission_document(request_id uuid, request_unit_id text, decision text, expected_updated_at timestamptz, decision_note text default null)
returns boolean language sql security invoker set search_path = ''
as $$ select app_private.review_admission_document(request_id, request_unit_id, decision, expected_updated_at, decision_note); $$;

revoke all on function app_private.can_access_admission(uuid, text, text) from public, anon, authenticated;
revoke all on function
  public.get_admission_readiness(uuid, text),
  app_private.can_upload_admission_file(text), app_private.can_download_admission_file(text),
  app_private.request_admission_document(uuid, uuid, text, text, text), public.request_admission_document(uuid, uuid, text, text, text),
  app_private.prepare_admission_upload(uuid, uuid, text, text, text, integer), public.prepare_admission_upload(uuid, uuid, text, text, text, integer),
  app_private.finalize_admission_upload(uuid, text, text), public.finalize_admission_upload(uuid, text, text),
  app_private.review_admission_document(uuid, text, text, timestamptz, text), public.review_admission_document(uuid, text, text, timestamptz, text)
from public, anon, authenticated;

grant execute on function
  public.get_admission_readiness(uuid, text),
  app_private.can_upload_admission_file(text), app_private.can_download_admission_file(text),
  app_private.request_admission_document(uuid, uuid, text, text, text), public.request_admission_document(uuid, uuid, text, text, text),
  app_private.prepare_admission_upload(uuid, uuid, text, text, text, integer), public.prepare_admission_upload(uuid, uuid, text, text, text, integer),
  app_private.finalize_admission_upload(uuid, text, text), public.finalize_admission_upload(uuid, text, text),
  app_private.review_admission_document(uuid, text, text, timestamptz, text), public.review_admission_document(uuid, text, text, timestamptz, text)
to authenticated;
