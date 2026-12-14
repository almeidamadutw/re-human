insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'employee-documents', 'employee-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']
);

create table public.employee_documents (
  id uuid primary key,
  employee_id uuid not null references public.employee_records (id) on delete cascade,
  object_name text generated always as (employee_id::text || '/' || id::text) stored unique,
  title text not null check (char_length(title) between 1 and 120 and title !~ '[[:cntrl:]]' and title ~ '[^[:space:]]'),
  category text not null check (category in ('contrato', 'termo', 'holerite', 'comprovante', 'outro')),
  file_name text not null check (
    char_length(file_name) between 1 and 180 and file_name !~ '[[:cntrl:]]' and file_name ~ '[^[:space:]]'
    and position('/' in file_name) = 0 and position(chr(92) in file_name) = 0
  ),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  status text not null check (status in ('pendente', 'disponivel')),
  created_at timestamptz not null,
  created_by uuid not null,
  created_by_name text not null,
  available_at timestamptz check (available_at >= created_at),
  constraint employee_documents_availability
    check ((status = 'disponivel') = (available_at is not null))
);

create index employee_documents_employee_created_idx on public.employee_documents (employee_id, created_at desc, id desc);

alter table public.employee_documents enable row level security;
revoke all privileges on table public.employee_documents from public, anon, authenticated;
grant select on table public.employee_documents to authenticated;

create policy "View scoped employee documents"
on public.employee_documents for select to authenticated
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  and exists (
    select 1 from public.employee_records as entry
    where entry.id = employee_documents.employee_id
      and (
        employee_documents.status = 'disponivel'
        or (employee_documents.created_by = (select auth.uid()) and entry.unit_id in (select app_private.current_rh_units()))
      )
  )
);

create function app_private.can_upload_employee_document(request_path text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.employee_documents as document
    join public.employee_records as entry on entry.id = document.employee_id
    where document.object_name = request_path and document.status = 'pendente'
      and document.created_by = (select auth.uid()) and entry.unit_id in (select app_private.current_rh_units())
  );
$$;

create function app_private.can_download_employee_document(request_path text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.employee_documents as document
    where document.object_name = request_path and document.status = 'disponivel'
  );
$$;

-- Restrictive policies keep this bucket scoped even when a different bucket uses broad policies.
create policy "Employee document storage insert requires an authorized draft"
on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'employee-documents' or app_private.can_upload_employee_document(name));

create policy "Employee document storage select requires a scoped available document"
on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'employee-documents' or app_private.can_download_employee_document(name));

create policy "Employee document storage forbids client updates"
on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'employee-documents')
with check (bucket_id <> 'employee-documents');

create policy "Employee document storage forbids client deletes"
on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'employee-documents');

create policy "Employee document storage requires authentication"
on storage.objects as restrictive for all to anon
using (bucket_id <> 'employee-documents')
with check (bucket_id <> 'employee-documents');

create policy "Upload an authorized draft employee document"
on storage.objects for insert to authenticated
with check (bucket_id = 'employee-documents' and app_private.can_upload_employee_document(name));

create policy "Download an authorized available employee document"
on storage.objects for select to authenticated
using (bucket_id = 'employee-documents' and app_private.can_download_employee_document(name));

create function app_private.create_employee_document(
  document_id uuid, record_id uuid, request_unit_id text, document_title text,
  document_category text, file_name text, mime_type text, size_bytes integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  normalized_title text := nullif(btrim(document_title, ' '), '');
  normalized_file_name text := nullif(btrim(file_name, ' '), '');
  existing public.employee_documents%rowtype;
begin
  select profile.full_name into actor_name
  from public.employee_records as entry
  join public.profiles as profile on profile.id = actor_id
  where entry.id = record_id and entry.unit_id = request_unit_id
    and entry.unit_id in (select app_private.current_rh_units())
  for share of entry;
  if not found then
    return false;
  end if;

  if document_id is null or normalized_title is null or char_length(normalized_title) > 120
    or normalized_title ~ '[[:cntrl:]]' or normalized_title !~ '[^[:space:]]'
    or document_category is null or document_category not in ('contrato', 'termo', 'holerite', 'comprovante', 'outro')
    or normalized_file_name is null or char_length(normalized_file_name) > 180 or normalized_file_name ~ '[[:cntrl:]]'
    or normalized_file_name !~ '[^[:space:]]' or position('/' in normalized_file_name) > 0
    or position(chr(92) in normalized_file_name) > 0
    or mime_type is null or mime_type not in ('application/pdf', 'image/jpeg', 'image/png')
    or size_bytes is null or size_bytes not between 1 and 10485760
  then
    raise exception using errcode = '22023', message = 'Invalid employee document.';
  end if;

  insert into public.employee_documents (
    id, employee_id, title, category, file_name, mime_type, size_bytes, status, created_at, created_by, created_by_name
  )
  values (
    document_id, record_id, normalized_title, document_category, normalized_file_name, mime_type, size_bytes,
    'pendente', clock_timestamp(), actor_id, actor_name
  )
  on conflict (id) do nothing;
  if found then
    return true;
  end if;

  select document.* into existing
  from public.employee_documents as document
  where document.id = document_id and document.employee_id = record_id;
  if not found then
    return false;
  end if;
  return existing.created_by = actor_id and existing.title = normalized_title and existing.category = document_category
    and existing.file_name = normalized_file_name and existing.mime_type = mime_type and existing.size_bytes = size_bytes;
end;
$$;

create function app_private.finalize_employee_document(document_id uuid, request_unit_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing public.employee_documents%rowtype;
begin
  select document.* into existing
  from public.employee_documents as document
  join public.employee_records as entry on entry.id = document.employee_id
  where document.id = document_id and document.created_by = actor_id and entry.unit_id = request_unit_id
    and entry.unit_id in (select app_private.current_rh_units())
  for update of document for share of entry;
  if not found then
    return false;
  end if;

  if existing.status = 'disponivel' then
    return true;
  end if;

  if not exists (
    select 1 from storage.objects as object
    where object.bucket_id = 'employee-documents' and object.name = existing.object_name
      and object.metadata ->> 'size' = existing.size_bytes::text
      and object.metadata ->> 'mimetype' = existing.mime_type
  ) then
    return false;
  end if;

  update public.employee_documents as document
  set status = 'disponivel', available_at = greatest(clock_timestamp(), document.created_at)
  where document.id = document_id;
  return found;
end;
$$;

create function public.create_employee_document(
  document_id uuid, record_id uuid, request_unit_id text, document_title text, document_category text,
  file_name text, mime_type text, size_bytes integer
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.create_employee_document(
    document_id, record_id, request_unit_id, document_title, document_category, file_name, mime_type, size_bytes
  );
$$;

create function public.finalize_employee_document(document_id uuid, request_unit_id text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.finalize_employee_document(document_id, request_unit_id);
$$;

revoke all privileges on function
  app_private.can_upload_employee_document(text),
  app_private.can_download_employee_document(text),
  app_private.create_employee_document(uuid, uuid, text, text, text, text, text, integer),
  public.create_employee_document(uuid, uuid, text, text, text, text, text, integer),
  app_private.finalize_employee_document(uuid, text),
  public.finalize_employee_document(uuid, text)
from public, anon, authenticated;

grant execute on function
  app_private.can_upload_employee_document(text),
  app_private.can_download_employee_document(text),
  app_private.create_employee_document(uuid, uuid, text, text, text, text, text, integer),
  public.create_employee_document(uuid, uuid, text, text, text, text, text, integer),
  app_private.finalize_employee_document(uuid, text),
  public.finalize_employee_document(uuid, text)
to authenticated;
