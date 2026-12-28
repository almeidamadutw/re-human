// Run in an isolated Postgres with PGLITE_MODULE pointing to pglite/dist/index.js.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE
  ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite');
const root = new URL('../supabase/migrations/', import.meta.url);

test('Métricas · somente a autora da operação e sua unidade', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb);
    create table auth.sessions(id uuid primary key, user_id uuid references auth.users);
    create function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,metadata jsonb);
    create schema hub_legacy_directory;
    create table hub_legacy_directory.credentials(app text, token_hash text);
    insert into hub_legacy_directory.credentials values ('re-human',encode(sha256(convert_to(repeat('a',43),'UTF8')),'hex'));
  `);
  const migrate = async file => db.exec(await readFile(new URL(file, root), 'utf8'));
  const migration = '20261228135000_hub_hr_activity.sql';
  for (const file of (await readdir(root)).sort()) if (file <= migration) await migrate(file);
  await migrate(migration);

  const actor = randomUUID(), employee = randomUUID(), session = randomUUID();
  await db.query('insert into auth.users(id) values($1),($2)',[actor, employee]);
  await db.query('insert into auth.sessions values($1,$2)',[session, actor]);
  await db.query(`insert into public.profiles(id,full_name,role,unit_id)
    values ($1,'Gestão','rh','salto'),($2,'Equipe','colaborador','salto')`,[actor,employee]);
  await db.query(`insert into app_private.hub_native_sessions values($1,$2,repeat('a',64),'rh',array['salto'],now()+interval '60 seconds')`,[session,actor]);
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({ sub: actor, session_id: session })]);
  const count = async () => (await db.query('select * from app_private.hub_team_actions')).rows.length;
  await db.exec('set role authenticated');
  const batch = () => db.query(`insert into public.attendance_punches(unit_id,employee_id,punch_date,punch_time)
      values ('salto',$1,current_date,'08:00'),('salto',$1,current_date,'18:00') on conflict do nothing`, [employee]);
  await batch();
  await batch();
  await assert.rejects(db.query('select * from app_private.hub_team_actions'), { code:'42501' });
  await db.exec('reset role');
  assert.equal(await count(),1);
  await db.exec('begin');
  await db.query(`insert into public.employee_records(id,unit_id,full_name,created_by,updated_by)
    values (gen_random_uuid(),'salto','Sigiloso',$1,$1)`, [actor]);
  assert.equal(await count(),2);
  await db.exec('rollback');
  assert.equal(await count(),1);
  await db.exec(`update public.employee_documents set available_at=now() where false;
    update public.employee_vacations set status='pendente' where false;
    update public.recruitment_applications set status='recebida' where false;
    update app_private.hub_team_actions set occurred_at='2026-12-01T02:59:59Z';
    set role anon;`);
  const report = async (units=['salto'], subjects=[actor], token='a'.repeat(43), until='2026-12-01') =>
    (await db.query(`select public.hub_team_metrics('re-human',$1,$2,$3,'2026-11-01',$4) as result`,
      [token,units,subjects,until])).rows[0].result;
  await assert.rejects(report(undefined,undefined,'b'.repeat(43)),{ code:'PT403' });
  await assert.rejects(report(undefined,undefined,undefined,'2026-12-03'),{ code:'22023' });
  assert.deepEqual(await report(['sorocaba']),[]);
  assert.deepEqual(await report(['salto'],[employee]),[]);
  const [row] = await report();
  assert.deepEqual(row,{ subject:actor,unit:'salto',action:'Ponto importado',area:'Ponto',count:1,day:'2026-11-30',lastAt:row.lastAt });
  assert.equal(Date.parse(row.lastAt),Date.parse('2026-12-01T02:59:59Z'));

  await db.exec('reset role');
  const record=randomUUID();
  await db.query("insert into public.employee_records(id,unit_id,full_name,created_by,updated_by) values($1,'salto','Sigiloso',$2,$2)",[record,actor]);
  await db.query(`insert into public.employee_vacations(id,employee_id,start_date,end_date,status,created_at,created_by,created_by_name)
    values(gen_random_uuid(),$1,'2027-01-10','2027-01-15','pendente',now(),$2,'Sigiloso')`,[record,actor]);
  await db.query(`update public.employee_vacations set status='aprovada',decided_at=now(),decided_by=$1,decided_by_name='Sigiloso'`,[actor]);
  await db.exec("update public.employee_vacations set status=status");
  await db.query(`insert into public.recruitment_vacancies(id,unit_id,title,description,status,created_at,created_by,created_by_name,updated_at,updated_by,updated_by_name)
    select gen_random_uuid(),u,'Processo','Interno','aberto',now(),$1,'Sigiloso',now(),$1,'Sigiloso' from unnest(array['salto','sorocaba']) u`,[actor]);
  await db.exec("update public.recruitment_vacancies set status='encerrado',closed_at=now(),updated_at=now()");
  await db.exec("update app_private.hub_team_actions set occurred_at='2026-11-12T20:00Z' where action<>'Ponto importado'");
  const enriched=await report();
  assert.equal(enriched.length,6);
  assert.equal(enriched.find(e=>e.action==='Férias aprovadas').outcome,'aprovado');
  assert.equal(enriched.find(e=>e.action==='Vaga encerrada').area,'Recrutamento');
  assert.ok(enriched.every(e=>e.subject===actor&&e.count===1));
  assert.doesNotMatch(JSON.stringify(enriched),/Sigiloso|Interno|Processo/);
  assert.deepEqual(await report(['sorocaba']),[]);
  await db.exec("update app_private.hub_native_sessions set lease_until=now()-interval '1 minute'");
  await db.exec("update public.recruitment_vacancies set status='aberto',closed_at=null,updated_at=now()");
  assert.equal(await count(),6);
});
