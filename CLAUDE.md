# Instrucciones para trabajar en este repositorio

- Los cambios de la sede se hacen en `fuente/sede.html` (y en `fuente/sb-shim.js` si afectan al acceso o a los datos). Después se ejecuta `python3 fuente/build.py` para regenerar `index.html`. Nunca editar `index.html` a mano.
- La librería de Supabase se obtiene con `mkdir -p /tmp/sbjs && cd /tmp/sbjs && npm init -y && npm i @supabase/supabase-js@2`.
- Proyecto Supabase: `sede-icgs` (id `uufizmmfexxigwqdparv`, región eu-west-1). Los datos están en `public.docs` (ruta → JSON) con permisos por ruta en `public.reglas`; administradores en `public.admins`.
- Antes de publicar, probar con `pruebas/fake-supabase.js` (construir con `SB_LIB=pruebas/fake-supabase.js SB_OUT=/tmp/index.test.html`).
- Nunca subir datos personales de socios al repositorio: es público.
- Textos y comunicación con Mario en español.
