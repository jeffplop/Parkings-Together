-- 018 · PostGIS fuera de la parte pública
--
-- La API publica todo lo que hay en el esquema `public`, también las tablas de PostGIS, de las
-- que depende la búsqueda por distancia. Supabase recomienda instalarlo en `extensions`:
-- https://supabase.com/docs/guides/database/extensions/postgis
--
-- PostGIS no se puede mover: hay que borrarlo e instalarlo otra vez. Lo único que lo usa es
-- la columna `coordenadas`, que se calcula de nuevo a partir de `lat` y `lng`.
--
-- CUÁNDO   Después de 017, en un momento de poco uso.
-- CÓMO     Supabase → SQL Editor → pega todo → Run. Se aplica completo o no se aplica, y se
--          puede repetir. Supabase avisa que hay operaciones destructivas: son esas dos.
-- DESPUÉS  Debe decir «extensions» y la cantidad de estacionamientos con coordenadas. Si el
--          mapa no carga, reinicia el proyecto en Settings → General.

BEGIN;

ALTER TABLE public.estacionamientos DROP COLUMN coordenadas;
-- Sin CASCADE a propósito: si algo más lo usara, esto falla y todo queda como estaba.
DROP EXTENSION postgis;
CREATE EXTENSION postgis WITH SCHEMA extensions;

ALTER FUNCTION public.sync_coordenadas() SET search_path = 'public', 'extensions';
ALTER TABLE public.estacionamientos ADD COLUMN coordenadas extensions.geometry(Point, 4326);
UPDATE public.estacionamientos SET lat = lat WHERE id IS NOT NULL; -- la calcula trg_sync_coordenadas
CREATE INDEX idx_estacionamientos_geografia ON public.estacionamientos USING gist ((coordenadas::extensions.geography));

COMMIT;

-- Las conexiones abiertas seguirían buscando PostGIS donde estaba. La API abre otras enseguida.
SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE usename = 'authenticator';

SELECT extnamespace::regnamespace::text AS postgis, (SELECT count(coordenadas) FROM public.estacionamientos) AS con_coordenadas
FROM pg_extension WHERE extname = 'postgis';
