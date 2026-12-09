-- Avales de las solicitudes de admisión (artículo 5.2 de los Estatutos del ICGS).
-- La persona solicitante indica en su solicitud el correo de dos personas asociadas; la sede les pide el aval
-- y cada una lo confirma o lo rechaza con su cuenta. Solo estas funciones escriben en avales/ y avalm/.
insert into public.reglas(path,lectura,escritura) values
 ('avales',3,3),('avales/{self}',2,3),('avalm',3,3),('avalm/{self}',2,3)
on conflict (path) do update set lectura=excluded.lectura, escritura=excluded.escritura;

create or replace function public.pedir_avales(exp text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid(); reg jsonb; em text; i int; au uuid; soc boolean; anom text; est text; sol jsonb; res jsonb;
  ahora text := to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if u is null then return jsonb_build_object('ok',false,'error','sin_sesion'); end if;
  select d.data->'registros'->exp into reg from public.docs d where d.path = 'expedientes/'||u::text;
  if reg is null then return jsonb_build_object('ok',false,'error','expediente'); end if;
  for i in 1..2 loop
    if exists(select 1 from public.docs d where d.path = 'avales/'||u::text and (d.data->exp) ? ('a'||i)) then continue; end if;
    select lower(btrim(r->>'valor')) into em from jsonb_array_elements(coalesce(reg->'respuestas','[]'::jsonb)) r where r->>'id' = 'aval'||i||'_email' limit 1;
    au := null; soc := null; anom := '';
    if coalesce(em,'') <> '' then select x.id into au from auth.users x where lower(x.email) = em limit 1; end if;
    if au is not null and au <> u then
      select (d.data->>'socio')::boolean, btrim(coalesce(d.data->>'nombre','')||' '||coalesce(d.data->>'apellidos',''))
        into soc, anom from public.docs d where d.path = 'perfiles/'||au::text;
    end if;
    est := case when coalesce(em,'') = '' then 'sin_indicar' when au is null or au = u or soc is not true then 'no_asociado' else 'pendiente' end;
    -- un mismo aval no puede servir dos veces
    if est = 'pendiente' and exists(select 1 from public.docs d where d.path = 'avales/'||u::text and (d.data->exp->'a1'->>'uid') = au::text) then est := 'repetido'; end if;
    sol := jsonb_build_object('email',em,'estado',est,'fecha',ahora)
           || case when est = 'pendiente' then jsonb_build_object('uid',au::text,'nombre',anom) else '{}'::jsonb end;
    insert into public.docs(path,parent,data) values ('avales/'||u::text,'avales',jsonb_build_object(exp,jsonb_build_object('a'||i,sol)))
      on conflict (path) do update set data = public.docs.data || jsonb_build_object(exp, coalesce(public.docs.data->exp,'{}'::jsonb) || jsonb_build_object('a'||i,sol));
    if est = 'pendiente' then
      insert into public.docs(path,parent,data) values ('avalm/'||au::text,'avalm',
        jsonb_build_object(u::text||'~'||exp, jsonb_build_object('sol',u::text,'exp',exp,'nombre',coalesce(reg->>'interesado',''),'fecha',ahora,'estado','pendiente')))
        on conflict (path) do update set data = public.docs.data || excluded.data;
    end if;
  end loop;
  select d.data->exp into res from public.docs d where d.path = 'avales/'||u::text;
  return jsonb_build_object('ok',true,'avales',coalesce(res,'{}'::jsonb));
end $$;
revoke execute on function public.pedir_avales(text) from public, anon;
grant execute on function public.pedir_avales(text) to authenticated;

create or replace function public.responder_aval(clave text, acepta boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid(); req jsonb; soc boolean; sol text; ex text; slot text; est text;
  ahora text := to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if u is null then return jsonb_build_object('ok',false,'error','sin_sesion'); end if;
  select d.data->clave into req from public.docs d where d.path = 'avalm/'||u::text;
  if req is null or req->>'estado' <> 'pendiente' then return jsonb_build_object('ok',false,'error','peticion'); end if;
  select (d.data->>'socio')::boolean into soc from public.docs d where d.path = 'perfiles/'||u::text;
  if acepta and soc is not true then return jsonb_build_object('ok',false,'error','no_asociado'); end if;
  sol := req->>'sol'; ex := req->>'exp'; est := case when acepta then 'confirmado' else 'rechazado' end;
  select e.key into slot from public.docs d, jsonb_each(coalesce(d.data->ex,'{}'::jsonb)) e
    where d.path = 'avales/'||sol and e.value->>'uid' = u::text limit 1;
  if slot is null then return jsonb_build_object('ok',false,'error','peticion'); end if;
  update public.docs set data = jsonb_set(data, array[ex,slot], (data->ex->slot) || jsonb_build_object('estado',est,'respuesta',ahora)) where path = 'avales/'||sol;
  update public.docs set data = jsonb_set(data, array[clave], (data->clave) || jsonb_build_object('estado',est,'respuesta',ahora)) where path = 'avalm/'||u::text;
  return jsonb_build_object('ok',true,'estado',est);
end $$;
revoke execute on function public.responder_aval(text,boolean) from public, anon;
grant execute on function public.responder_aval(text,boolean) to authenticated;
