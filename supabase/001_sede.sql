
-- Sede electrónica ICGS: almacén de documentos con permisos por ruta (equivalente al de la sede en Claude)
create table public.docs(
  path text primary key check (path ~ '^[^/]+(/[^/]+)+$'),
  parent text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid default auth.uid()
);
create index docs_parent_idx on public.docs(parent);

create table public.reglas(path text primary key, lectura int not null, escritura int not null);
create table public.admins(uid uuid primary key references auth.users(id) on delete cascade, propietario boolean not null default false, creado timestamptz not null default now());
alter table public.reglas enable row level security;
alter table public.admins enable row level security;

insert into public.reglas(path,lectura,escritura) values
('procedimientos',1,3),
('calendario',1,3),
('config',1,3),
('cargos',3,3),
('actos',3,3),
('actos_pdf',3,3),
('notas',3,3),
('expedientes',3,3),
('expedientes/{self}',2,2),
('tramitacion',3,3),
('tramitacion/{self}',2,3),
('usuarios',3,3),
('invitaciones',2,3),
('cuentas',3,3),
('cuentas/{self}',2,2),
('perfiles',3,3),
('perfiles/{self}',2,3),
('publicaciones',1,3),
('pub_socios',3,3),
('pub_soc',2,3),
('socm',3,3),
('socm/{self}',2,3),
('pub_borradores',3,3),
('pdf_pub',1,3),
('pdf_soc',2,3),
('pdf_bor',3,3),
('notificaciones',3,3),
('notificaciones/{self}',2,3),
('acuses',3,3),
('acuses/{self}',2,2),
('salidas',3,3),
('adjuntos',3,3),
('adjuntos/{self}',2,2),
('organos',3,3),
('sesiones',3,3),
('pdf_org',2,3),
('orgm',3,3),
('orgm/{self}',2,3),
('votos',3,3),
('votos/{self}',2,2),
('urna',2,2),
('csv',1,3),
('csv_idx',3,3),
('traza',3,3),
('sellos',3,3),
('data',4,4),
('data/users/{self}',2,2);

-- Nivel de quien accede: 1 visitante, 2 persona registrada, 3 administración, 4 propietario
create or replace function public.nivel_usuario() returns int
language sql stable security definer set search_path='' as $$
  select case when (select auth.uid()) is null then 1
    else coalesce((select case when a.propietario then 4 else 3 end from public.admins a where a.uid=(select auth.uid())),2) end
$$;

-- Nivel exigido por la regla más específica que cubre la ruta ({self} = la propia persona)
create or replace function public.nivel_req(p text, escritura boolean) returns int
language sql stable security definer set search_path='' as $$
  select coalesce((
    select case when escritura then r.escritura else r.lectura end
    from public.reglas r, lateral (select replace(r.path,'{self}',coalesce((select auth.uid())::text,'~sin~')) as pat) x
    where p = x.pat or starts_with(p, x.pat || '/')
    order by length(r.path) desc limit 1), 4)
$$;

alter table public.docs enable row level security;
create policy docs_leer on public.docs for select to anon, authenticated using (public.nivel_usuario() >= public.nivel_req(path,false));
create policy docs_crear on public.docs for insert to anon, authenticated with check (public.nivel_usuario() >= public.nivel_req(path,true));
create policy docs_cambiar on public.docs for update to anon, authenticated using (public.nivel_usuario() >= public.nivel_req(path,true)) with check (public.nivel_usuario() >= public.nivel_req(path,true));
create policy docs_borrar on public.docs for delete to anon, authenticated using (public.nivel_usuario() >= public.nivel_req(path,true));

-- Ruta padre, sellos de tiempo del servidor y autoría
create or replace function public.docs_antes() returns trigger
language plpgsql set search_path='' as $$
begin
  new.parent := regexp_replace(new.path,'/[^/]+$','');
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'INSERT' then new.created_at := now(); new.created_by := auth.uid();
  else new.created_at := old.created_at; new.created_by := old.created_by; new.path := old.path; end if;
  return new;
end $$;
create trigger docs_antes before insert or update on public.docs for each row execute function public.docs_antes();

-- Mezcla profunda de objetos (las listas se sustituyen)
create or replace function public.jsonb_mezclar(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select case when jsonb_typeof(a)='object' and jsonb_typeof(b)='object' then
    coalesce((select jsonb_object_agg(k, case when a ? k and b ? k then public.jsonb_mezclar(a->k, b->k) when b ? k then b->k else a->k end)
      from (select jsonb_object_keys(a) as k union select jsonb_object_keys(b)) ks), '{}'::jsonb)
  else b end
$$;

-- update() de la sede: mezcla los cambios sobre el documento existente (con los permisos de quien llama)
create or replace function public.doc_mezclar(p text, cambios jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r jsonb;
begin
  update public.docs set data = public.jsonb_mezclar(data, cambios) where path = p returning data into r;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

-- Hora del servidor
create or replace function public.ahora() returns timestamptz language sql stable set search_path='' as $$ select now() $$;

revoke all on public.reglas, public.admins from anon, authenticated;
grant select, insert, update, delete on public.docs to anon, authenticated;
grant execute on function public.nivel_usuario(), public.nivel_req(text,boolean), public.doc_mezclar(text,jsonb), public.ahora(), public.jsonb_mezclar(jsonb,jsonb) to anon, authenticated;

alter publication supabase_realtime add table public.docs;
