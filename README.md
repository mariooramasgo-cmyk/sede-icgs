# Sede electrónica del ICGS

Sede electrónica del Instituto Canario de Gobierno y Sociedad.

- `index.html` — la web publicada (GitHub Pages). **No se edita a mano**: se genera con `python3 fuente/build.py`.
- `fuente/sede.html` — el programa de la sede (el mismo que funcionaba como artefacto de Claude).
- `fuente/sb-shim.js` — capa que conecta la sede con Supabase (datos, acceso por correo y contraseña).
- `fuente/build.py` — une la librería de Supabase, la capa y la sede en `index.html`.
- `supabase/001_sede.sql` — tabla de documentos y permisos (RLS) del proyecto Supabase `sede-icgs`.
- `supabase/reglas.json` — reglas de acceso por ruta (mismas que la sede original).
- `pruebas/fake-supabase.js` — Supabase simulado para probar en local.
