-- Clave de administración: segunda contraseña, propia de cada administrador, que abre la administración
-- solo en la sesión en que se introduce y durante 30 minutos (se renueva con la actividad).
alter table public.admins
  add column if not exists clave_hash text,
  add column if not exists sesion uuid,
  add column if not exists hasta timestamptz,
  add column if not exists intentos int not null default 0,
  add column if not exists bloqueo timestamptz;

create or replace function public.sesion_actual() returns uuid
language sql stable set search_path='' as $$
  select nullif((select auth.jwt()) ->> 'session_id','')::uuid
$$;

-- El nivel de administración solo vale con la administración abierta en esta sesión
create or replace function public.nivel_usuario() returns int
language sql stable security definer set search_path='' as $$
  select case when (select auth.uid()) is null then 1
    else coalesce((select case when a.propietario then 4 else 3 end from public.admins a
      where a.uid=(select auth.uid()) and a.hasta > now() and a.sesion = public.sesion_actual()),2) end
$$;

create or replace function public.estado_admin() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_build_object('es_admin',true,'tiene_clave',a.clave_hash is not null,
      'abierta', a.hasta > now() and a.sesion = public.sesion_actual(),
      'bloqueada_hasta', case when a.bloqueo > now() then a.bloqueo end)
    from public.admins a where a.uid=(select auth.uid())), jsonb_build_object('es_admin',false))
$$;

create or replace function public.abrir_admin(clave text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.admins;
begin
  select * into a from public.admins where uid = auth.uid() for update;
  if not found then return jsonb_build_object('ok',false,'error','no_admin'); end if;
  if a.clave_hash is null then return jsonb_build_object('ok',false,'error','sin_clave'); end if;
  if a.bloqueo > now() then return jsonb_build_object('ok',false,'error','bloqueada','hasta',a.bloqueo); end if;
  if public.sesion_actual() is null then return jsonb_build_object('ok',false,'error','sin_sesion'); end if;
  if extensions.crypt(coalesce(clave,''), a.clave_hash) = a.clave_hash then
    update public.admins set sesion = public.sesion_actual(), hasta = now() + interval '30 minutes', intentos = 0, bloqueo = null where uid = a.uid;
    return jsonb_build_object('ok',true);
  end if;
  update public.admins set intentos = case when a.intentos + 1 >= 5 then 0 else a.intentos + 1 end,
    bloqueo = case when a.intentos + 1 >= 5 then now() + interval '15 minutes' else null end where uid = a.uid;
  return jsonb_build_object('ok',false,'error', case when a.intentos + 1 >= 5 then 'bloqueada' else 'incorrecta' end);
end $$;

create or replace function public.fijar_clave_admin(actual text, nueva text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.admins;
begin
  select * into a from public.admins where uid = auth.uid() for update;
  if not found then return jsonb_build_object('ok',false,'error','no_admin'); end if;
  if length(coalesce(nueva,'')) < 10 or nueva !~ '[A-Za-z]' or nueva !~ '[0-9]' then return jsonb_build_object('ok',false,'error','debil'); end if;
  if a.clave_hash is not null then
    if a.bloqueo > now() then return jsonb_build_object('ok',false,'error','bloqueada'); end if;
    if extensions.crypt(coalesce(actual,''), a.clave_hash) <> a.clave_hash then return jsonb_build_object('ok',false,'error','incorrecta'); end if;
  end if;
  update public.admins set clave_hash = extensions.crypt(nueva, extensions.gen_salt('bf', 10)),
    sesion = public.sesion_actual(), hasta = now() + interval '30 minutes', intentos = 0, bloqueo = null where uid = a.uid;
  return jsonb_build_object('ok',true);
end $$;

create or replace function public.renovar_admin() returns boolean
language sql security definer set search_path='' as $$
  update public.admins set hasta = now() + interval '30 minutes'
  where uid = (select auth.uid()) and hasta > now() and sesion = public.sesion_actual()
  returning true
$$;

create or replace function public.cerrar_admin() returns void
language sql security definer set search_path='' as $$
  update public.admins set hasta = null, sesion = null where uid = (select auth.uid())
$$;

revoke execute on function public.estado_admin(), public.abrir_admin(text), public.fijar_clave_admin(text,text), public.renovar_admin(), public.cerrar_admin() from public, anon;
grant execute on function public.estado_admin(), public.abrir_admin(text), public.fijar_clave_admin(text,text), public.renovar_admin(), public.cerrar_admin(), public.sesion_actual() to authenticated;
