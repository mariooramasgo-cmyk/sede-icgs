-- 1) Alta de cuentas por la propia persona (personas no asociadas).
--    Crea el usuario de la sede, su perfil y su cuenta, igual que una activación, con la condición de no asociada.
create or replace function public.registrar_persona(datos jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid(); em text; d text; num text; nid text; tok text;
  ahora text := to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  letras text := 'TRWAGMYFPDXBNJZSQVHLCKE';
  nom text := btrim(coalesce(datos->>'nombre','')); ape text := btrim(coalesce(datos->>'apellidos',''));
  campo text;
begin
  if u is null then return jsonb_build_object('ok',false,'error','sin_sesion'); end if;
  if exists(select 1 from public.docs where path = 'perfiles/'||u::text)
     or exists(select 1 from public.docs where path = 'cuentas/'||u::text and data ? 'token') then
    return jsonb_build_object('ok',false,'error','ya_registrada'); end if;
  select au.email into em from auth.users au where au.id = u;
  d := upper(regexp_replace(coalesce(datos->>'dni',''),'[\s.-]','','g'));
  if d ~ '^[0-9]{8}[A-Z]$' then num := substr(d,1,8);
  elsif d ~ '^[XYZ][0-9]{7}[A-Z]$' then num := translate(substr(d,1,1),'XYZ','012')||substr(d,2,7);
  else return jsonb_build_object('ok',false,'error','dni'); end if;
  if substr(letras, (num::bigint % 23)::int + 1, 1) <> substr(d,9,1) then return jsonb_build_object('ok',false,'error','dni'); end if;
  if nom = '' or ape = '' or length(nom) > 120 or length(ape) > 160 then return jsonb_build_object('ok',false,'error','datos'); end if;
  foreach campo in array array['telefono','domicilio','municipio','codigo_postal'] loop
    if length(coalesce(datos->>campo,'')) > 200 then return jsonb_build_object('ok',false,'error','datos'); end if;
  end loop;
  if exists(select 1 from public.docs where parent = 'usuarios' and data->>'dni' = d and coalesce(data->>'estado','') in ('activo','pendiente')) then
    return jsonb_build_object('ok',false,'error','dni_existe'); end if;
  nid := 'usr-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  tok := rtrim(translate(encode(extensions.gen_random_bytes(18),'base64'),'+/','-_'),'=');
  insert into public.docs(path,parent,data) values
   ('usuarios/'||nid,'usuarios', jsonb_build_object('nombre',nom,'apellidos',ape,'dni',d,'email',em,
      'telefono',btrim(coalesce(datos->>'telefono','')),'domicilio',btrim(coalesce(datos->>'domicilio','')),
      'municipio',btrim(coalesce(datos->>'municipio','')),'codigo_postal',btrim(coalesce(datos->>'codigo_postal','')),
      'socio',false,'admin',false,'estado','activo','uid',u::text,'token',tok,'creado',ahora,'activado',ahora,'origen','registro',
      'historial', jsonb_build_array(jsonb_build_object('fecha',ahora,'accion','Alta de la cuenta por la propia persona en la sede (persona no asociada)')))),
   ('perfiles/'||u::text,'perfiles', jsonb_build_object('socio',false,'usuario',nid,'nombre',nom,'apellidos',ape,'dni',d,'email',em,
      'telefono',btrim(coalesce(datos->>'telefono','')),'domicilio',btrim(coalesce(datos->>'domicilio','')),
      'municipio',btrim(coalesce(datos->>'municipio','')),'codigo_postal',btrim(coalesce(datos->>'codigo_postal','')),'verificado',ahora)),
   ('cuentas/'||u::text,'cuentas', jsonb_build_object('token',tok,'fecha',ahora,'email',em,'origen','registro'));
  return jsonb_build_object('ok',true,'usuario',nid);
end $$;
revoke execute on function public.registrar_persona(jsonb) from public, anon;
grant execute on function public.registrar_persona(jsonb) to authenticated;

-- 2) Control en el servidor de quién puede presentar cada procedimiento, y hora oficial del registro.
create or replace function public.docs_control_presentacion() returns trigger
language plpgsql security definer set search_path='' as $$
declare uidtxt text; k text; reg jsonb; acc text; socio boolean; tok text; est text;
begin
  if new.path !~ '^expedientes/[^/]+$' then return new; end if;
  for k, reg in select key, value from jsonb_each(case when jsonb_typeof(new.data->'registros')='object' then new.data->'registros' else '{}'::jsonb end) loop
    if tg_op = 'UPDATE' and (old.data->'registros') ? k then continue; end if;
    -- hora oficial del registro, puesta por el servidor
    new.data := jsonb_set(new.data, array['registros',k,'fechaServidor'], to_jsonb(to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), true);
    if public.nivel_usuario() >= 3 then continue; end if;
    uidtxt := split_part(new.path,'/',2);
    if socio is null then
      select (data->>'socio')::boolean into socio from public.docs where path = 'perfiles/'||uidtxt;
      if socio is null then
        select data->>'token' into tok from public.docs where path = 'cuentas/'||uidtxt;
        if tok is not null then select (data->>'socio')::boolean into socio from public.docs where path = 'invitaciones/'||tok||'/d/datos'; end if;
      end if;
    end if;
    if socio is null then raise exception 'Para presentar solicitudes necesita una cuenta registrada en la sede.' using errcode = '42501'; end if;
    select coalesce(data->>'acceso','todos'), coalesce(data->>'estado','') into acc, est from public.docs where path = 'procedimientos/'||coalesce(reg->>'proc','');
    if est is distinct from 'activo' then raise exception 'Este procedimiento no admite solicitudes.' using errcode = '42501'; end if;
    if acc = 'socios' and not socio then raise exception 'Este procedimiento solo puede presentarlo una persona asociada.' using errcode = '42501'; end if;
    if acc = 'no_socios' and socio then raise exception 'Este procedimiento solo puede presentarlo una persona no asociada.' using errcode = '42501'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists docs_control_presentacion on public.docs;
create trigger docs_control_presentacion before insert or update on public.docs for each row execute function public.docs_control_presentacion();
