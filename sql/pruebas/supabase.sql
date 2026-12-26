-- Lo mínimo de Supabase que necesita el esquema: roles, usuarios, archivos y la publicación
-- de cambios en vivo. Solo para las pruebas.

CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE supabase_auth_admin NOLOGIN;
-- En Supabase, el rol del editor SQL es dueño de `public` pero no superusuario. Con un
-- superusuario pasarían sentencias que allá fallan.
CREATE ROLE editor_sql NOLOGIN CREATEROLE;
GRANT anon, authenticated, service_role TO editor_sql;

CREATE SCHEMA extensions;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, extensions, auth, storage TO anon, authenticated, service_role, editor_sql, supabase_auth_admin;
GRANT CREATE ON SCHEMA extensions TO editor_sql;
ALTER SCHEMA public OWNER TO editor_sql;
DO $$ BEGIN EXECUTE format('GRANT CREATE ON DATABASE %I TO editor_sql', current_database()); END $$;

CREATE TABLE auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb DEFAULT '{}'
);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT ALL ON auth.users TO supabase_auth_admin, service_role;
GRANT SELECT, REFERENCES, TRIGGER ON auth.users TO editor_sql;

CREATE TABLE storage.buckets (
  id text PRIMARY KEY, name text NOT NULL, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE
  AS $$ SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects OWNER TO editor_sql;
GRANT ALL ON storage.buckets TO editor_sql;
GRANT ALL ON storage.objects TO anon, authenticated, service_role;

-- PostGIS quedó en `public` con permisos para todos, y solo Supabase los puede quitar.
GRANT ALL ON public.spatial_ref_sys TO anon, authenticated, service_role;

CREATE PUBLICATION supabase_realtime;
ALTER PUBLICATION supabase_realtime OWNER TO editor_sql;

-- Supabase da todos los permisos a lo que se crea en `public`: por eso cada función nueva
-- tiene que quitárselos.
ALTER DEFAULT PRIVILEGES FOR ROLE editor_sql IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE editor_sql IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE editor_sql IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
