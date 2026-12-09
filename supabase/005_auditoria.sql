-- Auditoría de diciembre de 2026
-- La función del disparador de control de presentaciones no debe poder llamarse directamente por la API.
-- Los disparadores siguen ejecutándose: PostgreSQL solo comprueba EXECUTE al crear el disparador.
revoke execute on function public.docs_control_presentacion() from public, anon, authenticated;
