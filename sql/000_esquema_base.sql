-- 000 · Esquema base
--
-- La estructura de la base de producción tal como estaba el 25 de diciembre de 2026:
-- tablas, funciones, permisos y depósitos de fotos. No contiene datos.
--
-- Sirve para crear un proyecto de Supabase desde cero y para las pruebas de sql/pruebas.
-- NO lo ejecutes en producción: todo esto ya existe ahí.
--
-- Después van 017_reglas_en_la_base.sql, que corrige los permisos, y
-- 018_postgis_fuera_de_public.sql.

BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


-- ── Tablas ──────────────────────────────────────────────────────────────────────────────

-- Lugares publicados. Los que no tienen user_id son recintos de demostración, sin anfitrión.
CREATE TABLE public.estacionamientos (
  id serial,
  nombre text NOT NULL,
  lat float8 NOT NULL,
  lng float8 NOT NULL,
  precio_hora integer DEFAULT 1500,
  es_pmr boolean DEFAULT false,
  rating real DEFAULT 4.5,
  reviews_count integer DEFAULT 10,
  comuna text,
  created_at timestamptz DEFAULT now(),
  coordenadas geometry(Point, 4326),
  user_id uuid,
  arrendador text,
  total_spots integer NOT NULL DEFAULT 1,
  occupied_spots integer NOT NULL DEFAULT 0,
  price_per_minute numeric,
  price_per_day numeric,
  allowed_vehicle_types text[] DEFAULT ARRAY['car'::text],
  activo boolean NOT NULL DEFAULT true,
  photos text[] DEFAULT '{}'::text[],
  descripcion text,
  direccion text,
  destacado boolean DEFAULT false,
  CONSTRAINT estacionamientos_pkey PRIMARY KEY (id),
  CONSTRAINT estacionamientos_spots_validos CHECK (occupied_spots >= 0 AND occupied_spots <= total_spots),
  CONSTRAINT estacionamientos_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Datos de cada persona. La fila se crea sola al registrarse (handle_new_user).
CREATE TABLE public.perfiles (
  id uuid NOT NULL,
  nombre text NOT NULL DEFAULT '',
  telefono text,
  avatar_url text,
  requiere_pmr boolean DEFAULT false,
  rol text NOT NULL DEFAULT 'cliente',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  apellido text,
  tipo_vehiculo text,
  empresa text,
  plan text DEFAULT 'free',
  plan_desde timestamptz,
  plan_ciclo text DEFAULT 'mensual',
  CONSTRAINT perfiles_pkey PRIMARY KEY (id),
  CONSTRAINT perfiles_rol_check CHECK (rol IN ('cliente', 'arrendador')),
  CONSTRAINT perfiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Tabla de la primera versión. No la usa la aplicación y está vacía.
CREATE TABLE public.usuarios (
  id uuid NOT NULL,
  email text NOT NULL,
  nombre_completo text,
  rut text,
  rol text,
  patente text,
  created_at timestamptz DEFAULT now(),
  telefono text,
  CONSTRAINT usuarios_pkey PRIMARY KEY (id),
  CONSTRAINT usuarios_rol_check CHECK (rol IN ('cliente', 'arrendador')),
  CONSTRAINT usuarios_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Vehículos de cada persona; uno es el principal.
CREATE TABLE public.vehiculos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  patente text NOT NULL,
  marca text NOT NULL DEFAULT '',
  modelo text NOT NULL,
  color text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  es_principal boolean NOT NULL DEFAULT false,
  CONSTRAINT vehiculos_pkey PRIMARY KEY (id),
  CONSTRAINT vehiculos_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Estacionamientos guardados.
CREATE TABLE public.favoritos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  estacionamiento_id integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT favoritos_pkey PRIMARY KEY (id),
  CONSTRAINT favoritos_user_id_estacionamiento_id_key UNIQUE (user_id, estacionamiento_id),
  CONSTRAINT favoritos_estacionamiento_id_fkey FOREIGN KEY (estacionamiento_id) REFERENCES public.estacionamientos(id) ON DELETE CASCADE,
  CONSTRAINT favoritos_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Reservas, y la reseña que deja el conductor al terminar.
CREATE TABLE public.reservas (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  estacionamiento_id integer,
  conductor_id uuid,
  estado text DEFAULT 'pendiente',
  patente_registrada text,
  created_at timestamptz DEFAULT timezone('utc', now()),
  fecha_inicio timestamptz,
  fecha_fin timestamptz,
  precio_total numeric,
  updated_at timestamptz NOT NULL DEFAULT now(),
  calificacion integer,
  comentario text,
  calificada_at timestamptz,
  spot_label text,
  duration_hours numeric,
  review_photo_url text,
  CONSTRAINT reservas_pkey PRIMARY KEY (id),
  CONSTRAINT reservas_calificacion_rango CHECK (calificacion IS NULL OR (calificacion >= 1 AND calificacion <= 5)),
  CONSTRAINT reservas_estado_check CHECK (estado IN ('pendiente', 'confirmada', 'activa', 'completada', 'cancelada')),
  CONSTRAINT reservas_rango_valido CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin > fecha_inicio),
  CONSTRAINT fk_reservas_estacionamiento FOREIGN KEY (estacionamiento_id) REFERENCES public.estacionamientos(id),
  CONSTRAINT reservas_conductor_id_fkey FOREIGN KEY (conductor_id) REFERENCES auth.users(id)
);

-- Pagos de reservas. En metadata van la comisión y los datos de Transbank.
CREATE TABLE public.payments (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reserva_id uuid,
  user_id uuid NOT NULL,
  amount numeric(10,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  provider text NOT NULL DEFAULT 'mock',
  transaction_id text,
  metadata jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT payments_pkey PRIMARY KEY (id),
  CONSTRAINT payments_status_check CHECK (status IN ('pending', 'completed', 'failed', 'expired', 'refunded'))
);

-- Plaza retenida unos minutos mientras alguien completa su reserva.
CREATE TABLE public.spot_locks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  estacionamiento_id integer NOT NULL,
  spot_label text NOT NULL,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz DEFAULT now(),
  CONSTRAINT spot_locks_pkey PRIMARY KEY (id),
  CONSTRAINT spot_locks_estacionamiento_id_spot_label_key UNIQUE (estacionamiento_id, spot_label),
  CONSTRAINT spot_locks_estacionamiento_id_fkey FOREIGN KEY (estacionamiento_id) REFERENCES public.estacionamientos(id) ON DELETE CASCADE
);

-- Chat entre un conductor y un anfitrión sobre un estacionamiento.
CREATE TABLE public.conversaciones (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  estacionamiento_id integer,
  conductor_id uuid NOT NULL,
  arrendador_id uuid NOT NULL,
  conductor_nombre text,
  arrendador_nombre text,
  estacionamiento_nombre text,
  last_message text,
  last_message_at timestamptz DEFAULT now(),
  conductor_unread integer NOT NULL DEFAULT 0,
  arrendador_unread integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT conversaciones_pkey PRIMARY KEY (id),
  CONSTRAINT conversaciones_estacionamiento_id_conductor_id_arrendador_i_key UNIQUE (estacionamiento_id, conductor_id, arrendador_id),
  CONSTRAINT conversaciones_arrendador_id_fkey FOREIGN KEY (arrendador_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT conversaciones_conductor_id_fkey FOREIGN KEY (conductor_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT conversaciones_estacionamiento_id_fkey FOREIGN KEY (estacionamiento_id) REFERENCES public.estacionamientos(id) ON DELETE SET NULL
);

-- Mensajes de cada conversación.
CREATE TABLE public.mensajes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  conversacion_id uuid NOT NULL,
  sender_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT mensajes_pkey PRIMARY KEY (id),
  CONSTRAINT mensajes_body_check CHECK (char_length(body) >= 1 AND char_length(body) <= 2000),
  CONSTRAINT mensajes_conversacion_id_fkey FOREIGN KEY (conversacion_id) REFERENCES public.conversaciones(id) ON DELETE CASCADE,
  CONSTRAINT mensajes_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE
);


-- ── Índices ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX estacionamientos_coordenadas_idx ON public.estacionamientos USING gist (coordenadas);
CREATE INDEX idx_conv_arrendador ON public.conversaciones (arrendador_id, last_message_at DESC);
CREATE INDEX idx_conv_conductor ON public.conversaciones (conductor_id, last_message_at DESC);
CREATE INDEX idx_estacionamientos_available ON public.estacionamientos (occupied_spots, total_spots) WHERE total_spots IS NOT NULL;
CREATE INDEX idx_estacionamientos_nombre_trgm ON public.estacionamientos USING gin (nombre gin_trgm_ops);
CREATE INDEX idx_estacionamientos_photos ON public.estacionamientos USING gin (photos) WHERE photos IS NOT NULL AND photos <> '{}'::text[];
CREATE INDEX idx_estacionamientos_user_id ON public.estacionamientos (user_id);
CREATE INDEX idx_favoritos_estacionamiento_id ON public.favoritos (estacionamiento_id);
CREATE INDEX idx_favoritos_user_id ON public.favoritos (user_id);
CREATE INDEX idx_mensajes_conv ON public.mensajes (conversacion_id, created_at);
CREATE INDEX idx_perfiles_rol ON public.perfiles (rol);
CREATE INDEX idx_reservas_conductor ON public.reservas (conductor_id);
CREATE INDEX idx_reservas_conductor_estado_fecha ON public.reservas (conductor_id, estado, fecha_inicio DESC);
CREATE INDEX idx_reservas_estacionamiento_estado ON public.reservas (estacionamiento_id, estado);
CREATE INDEX idx_reservas_estacionamiento_rango ON public.reservas (estacionamiento_id, fecha_inicio, fecha_fin);
CREATE INDEX idx_vehiculos_user_id ON public.vehiculos (user_id);
CREATE UNIQUE INDEX vehiculos_un_principal_por_usuario ON public.vehiculos (user_id) WHERE es_principal = true;


-- ── Funciones ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.auto_confirm_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.email_confirmed_at = NOW();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.buscar_estacionamientos_cercanos(usuario_lat double precision, usuario_lng double precision, radio_metros integer)
 RETURNS TABLE(id integer, nombre text, lat double precision, lng double precision, precio_hora integer, es_pmr boolean, rating real, distancia_metros double precision)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    e.id, e.nombre, e.lat, e.lng, e.precio_hora, e.es_pmr, e.rating,
    ST_Distance(e.coordenadas, ST_SetSRID(ST_MakePoint(usuario_lng, usuario_lat), 4326), true) AS distancia_metros
  FROM
    public.estacionamientos e
  WHERE
    ST_DWithin(e.coordenadas, ST_SetSRID(ST_MakePoint(usuario_lng, usuario_lat), 4326), radio_metros, true)
  ORDER BY
    e.es_pmr DESC, -- Prioridad Ética 1: Plazas PMR
    distancia_metros ASC; -- Prioridad 2: Distancia
END;
$function$;

CREATE OR REPLACE FUNCTION public.buscar_estacionamientos_radio(p_lat double precision, p_lng double precision, p_radio_km double precision DEFAULT 5, p_q text DEFAULT NULL::text, p_comuna text DEFAULT NULL::text, p_pmr boolean DEFAULT NULL::boolean, p_precio_max integer DEFAULT NULL::integer, p_disponible boolean DEFAULT NULL::boolean)
 RETURNS SETOF estacionamientos
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  punto geometry;
BEGIN
  punto := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326);
  RETURN QUERY
  SELECT e.*
  FROM estacionamientos e
  WHERE
    e.activo = true
    AND ST_DWithin(e.coordenadas, punto, p_radio_km * 1000)
    AND (p_q IS NULL OR e.nombre ILIKE '%' || replace(replace(p_q, '%', '\%'), '_', '\_') || '%')
    AND (p_comuna IS NULL OR lower(e.comuna) = lower(p_comuna))
    AND (p_pmr IS NULL OR e.es_pmr = p_pmr)
    AND (p_precio_max IS NULL OR e.precio_hora <= p_precio_max)
    AND (p_disponible IS NULL OR p_disponible = false
         OR e.total_spots IS NULL OR e.occupied_spots < e.total_spots)
  ORDER BY ST_Distance(e.coordenadas, punto);
END;
$function$;

CREATE OR REPLACE FUNCTION public.calificar_reserva(p_reserva_id uuid, p_calificacion integer, p_comentario text DEFAULT NULL::text)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid     uuid := auth.uid();
  v_reserva public.reservas%ROWTYPE;
  v_avg     numeric;
  v_cnt     integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  IF p_calificacion < 1 OR p_calificacion > 5 THEN
    RAISE EXCEPTION 'La calificación debe estar entre 1 y 5';
  END IF;

  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  IF v_reserva.conductor_id <> v_uid THEN
    RAISE EXCEPTION 'Solo el conductor puede calificar su reserva';
  END IF;
  IF v_reserva.estado <> 'completada' THEN
    RAISE EXCEPTION 'Solo se califican reservas completadas';
  END IF;

  UPDATE public.reservas
    SET calificacion  = p_calificacion,
        comentario    = p_comentario,
        calificada_at = now()
    WHERE id = p_reserva_id
    RETURNING * INTO v_reserva;

  SELECT ROUND(AVG(calificacion)::numeric, 2), COUNT(*)
    INTO v_avg, v_cnt
    FROM public.reservas
    WHERE estacionamiento_id = v_reserva.estacionamiento_id
      AND calificacion IS NOT NULL;

  UPDATE public.estacionamientos
    SET rating        = COALESCE(v_avg, 0),
        reviews_count = COALESCE(v_cnt, 0)
    WHERE id = v_reserva.estacionamiento_id;

  RETURN v_reserva;
END; $function$;

CREATE OR REPLACE FUNCTION public.cancelar_reserva(p_reserva_id uuid)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reserva public.reservas%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;

  SELECT * INTO v_reserva FROM public.reservas
  WHERE id = p_reserva_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reserva no encontrada';
  END IF;

  -- Solo el conductor dueño de la reserva puede cancelarla
  IF v_reserva.conductor_id <> v_uid THEN
    RAISE EXCEPTION 'No autorizado para cancelar esta reserva';
  END IF;

  IF v_reserva.estado <> 'activa' THEN
    RAISE EXCEPTION 'La reserva no esta activa';
  END IF;

  UPDATE public.reservas SET estado = 'cancelada' WHERE id = p_reserva_id
  RETURNING * INTO v_reserva;

  UPDATE public.estacionamientos
  SET occupied_spots = GREATEST(occupied_spots - 1, 0)
  WHERE id = v_reserva.estacionamiento_id;

  RETURN v_reserva;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_reserva_pro(p_reserva_id uuid)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reserva public.reservas%ROWTYPE;
  v_owner uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;

  SELECT user_id INTO v_owner FROM public.estacionamientos
    WHERE id = v_reserva.estacionamiento_id;
  IF v_reserva.conductor_id <> v_uid AND v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'No autorizado para cancelar esta reserva';
  END IF;
  IF v_reserva.estado IN ('completada','cancelada') THEN
    RAISE EXCEPTION 'La reserva ya está finalizada';
  END IF;

  UPDATE public.reservas SET estado = 'cancelada' WHERE id = p_reserva_id
    RETURNING * INTO v_reserva;
  RETURN v_reserva;
END; $function$;

CREATE OR REPLACE FUNCTION public.completar_reserva(p_reserva_id uuid)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid     uuid := auth.uid();
  v_reserva public.reservas%ROWTYPE;
  v_owner   uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;

  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;

  SELECT user_id INTO v_owner
    FROM public.estacionamientos WHERE id = v_reserva.estacionamiento_id;

  IF v_reserva.conductor_id <> v_uid AND v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  IF v_reserva.estado NOT IN ('confirmada','activa') THEN
    RAISE EXCEPTION 'Solo se completan reservas confirmadas o activas';
  END IF;

  UPDATE public.reservas SET estado = 'completada'
    WHERE id = p_reserva_id
    RETURNING * INTO v_reserva;

  RETURN v_reserva;
END; $function$;

CREATE OR REPLACE FUNCTION public.confirmar_reserva(p_reserva_id uuid)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reserva public.reservas%ROWTYPE;
  v_owner uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;

  SELECT user_id INTO v_owner FROM public.estacionamientos
    WHERE id = v_reserva.estacionamiento_id;
  IF v_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Solo el arrendador puede confirmar la reserva';
  END IF;
  IF v_reserva.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'Solo se confirman reservas pendientes';
  END IF;

  UPDATE public.reservas SET estado = 'confirmada' WHERE id = p_reserva_id
    RETURNING * INTO v_reserva;
  RETURN v_reserva;
END; $function$;

CREATE OR REPLACE FUNCTION public.crear_reserva_pro(p_estacionamiento_id integer, p_fecha_inicio timestamp with time zone, p_fecha_fin timestamp with time zone)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_parking public.estacionamientos%ROWTYPE;
  v_solapadas int;
  v_horas numeric;
  v_reserva public.reservas%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  IF p_fecha_inicio IS NULL OR p_fecha_fin IS NULL THEN
    RAISE EXCEPTION 'Faltan fechas de la reserva';
  END IF;
  IF p_fecha_fin <= p_fecha_inicio THEN
    RAISE EXCEPTION 'El fin debe ser posterior al inicio';
  END IF;
  -- 5-minute grace window to absorb client/server clock skew and network latency
  IF p_fecha_inicio < now() - INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'No se puede reservar en el pasado';
  END IF;

  SELECT * INTO v_parking FROM public.estacionamientos
    WHERE id = p_estacionamiento_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Estacionamiento no encontrado'; END IF;

  SELECT count(*) INTO v_solapadas
  FROM public.reservas r
  WHERE r.estacionamiento_id = p_estacionamiento_id
    AND r.estado IN ('pendiente','confirmada','activa')
    AND r.fecha_inicio IS NOT NULL AND r.fecha_fin IS NOT NULL
    AND r.fecha_inicio < p_fecha_fin
    AND r.fecha_fin   > p_fecha_inicio;

  IF v_solapadas >= v_parking.total_spots THEN
    RAISE EXCEPTION 'Estacionamiento lleno para el horario solicitado';
  END IF;

  v_horas := EXTRACT(EPOCH FROM (p_fecha_fin - p_fecha_inicio)) / 3600.0;

  INSERT INTO public.reservas
    (estacionamiento_id, conductor_id, estado, fecha_inicio, fecha_fin, precio_total)
  VALUES
    (p_estacionamiento_id, v_uid, 'pendiente', p_fecha_inicio, p_fecha_fin,
     ROUND(v_horas * COALESCE(v_parking.precio_hora, 0)))
  RETURNING * INTO v_reserva;

  RETURN v_reserva;
END; $function$;

CREATE OR REPLACE FUNCTION public.enviar_mensaje(p_conversacion_id uuid, p_body text)
 RETURNS mensajes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conv public.conversaciones;
  v_msg public.mensajes;
  v_body text := left(btrim(coalesce(p_body, '')), 2000);
begin
  if v_uid is null then raise exception 'No autenticado'; end if;
  if v_body = '' then raise exception 'Mensaje vacío'; end if;

  select * into v_conv from public.conversaciones where id = p_conversacion_id;
  if v_conv.id is null then raise exception 'Conversación no encontrada'; end if;
  if v_uid not in (v_conv.conductor_id, v_conv.arrendador_id) then
    raise exception 'No participas en esta conversación';
  end if;

  insert into public.mensajes (conversacion_id, sender_id, body)
  values (p_conversacion_id, v_uid, v_body)
  returning * into v_msg;

  update public.conversaciones set
    last_message = left(v_body, 200),
    last_message_at = now(),
    conductor_unread  = conductor_unread  + (case when v_uid = arrendador_id then 1 else 0 end),
    arrendador_unread = arrendador_unread + (case when v_uid = conductor_id  then 1 else 0 end)
  where id = p_conversacion_id;

  return v_msg;
end; $function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rol text;
  v_nombre text;
BEGIN
  -- Nombre: soporta 'nombre', 'nombre_completo', y fallback a email
  v_nombre := COALESCE(
    NEW.raw_user_meta_data->>'nombre',
    NEW.raw_user_meta_data->>'nombre_completo',
    split_part(NEW.email, '@', 1)
  );

  -- Rol: normaliza valores legacy
  v_rol := COALESCE(NEW.raw_user_meta_data->>'rol', 'cliente');
  IF v_rol = 'anfitrion' THEN v_rol := 'arrendador'; END IF;
  IF v_rol NOT IN ('cliente', 'arrendador') THEN v_rol := 'cliente'; END IF;

  INSERT INTO public.perfiles (id, nombre, rol)
  VALUES (NEW.id, v_nombre, v_rol)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.handle_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.iniciar_conversacion(p_estacionamiento_id integer)
 RETURNS conversaciones
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_arr_id uuid;
  v_arr_nombre text;
  v_est_nombre text;
  v_cond_nombre text;
  v_conv public.conversaciones;
begin
  if v_uid is null then raise exception 'No autenticado'; end if;

  select user_id, coalesce(nullif(btrim(arrendador), ''), 'Arrendador'), coalesce(nombre, 'Estacionamiento')
    into v_arr_id, v_arr_nombre, v_est_nombre
    from public.estacionamientos where id = p_estacionamiento_id;

  if not found then raise exception 'Estacionamiento no encontrado'; end if;
  if v_arr_id is null then raise exception 'Este estacionamiento aun no tiene un dueno con quien chatear'; end if;
  if v_arr_id = v_uid then raise exception 'No puedes iniciar un chat contigo mismo'; end if;

  v_cond_nombre := coalesce(
    (select nombre from public.perfiles where id = v_uid),
    (select nombre_completo from public.usuarios where id = v_uid),
    'Conductor'
  );

  select * into v_conv from public.conversaciones
   where estacionamiento_id = p_estacionamiento_id
     and conductor_id = v_uid and arrendador_id = v_arr_id;

  if v_conv.id is null then
    insert into public.conversaciones
      (estacionamiento_id, conductor_id, arrendador_id, conductor_nombre, arrendador_nombre, estacionamiento_nombre)
    values
      (p_estacionamiento_id, v_uid, v_arr_id, v_cond_nombre, v_arr_nombre, v_est_nombre)
    returning * into v_conv;
  end if;

  return v_conv;
end; $function$;

CREATE OR REPLACE FUNCTION public.marcar_leida(p_conversacion_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid();
begin
  update public.conversaciones set
    conductor_unread  = case when conductor_id  = v_uid then 0 else conductor_unread  end,
    arrendador_unread = case when arrendador_id = v_uid then 0 else arrendador_unread end
  where id = p_conversacion_id and v_uid in (conductor_id, arrendador_id);
end; $function$;

CREATE OR REPLACE FUNCTION public.obtener_resenas(p_estacionamiento_id integer)
 RETURNS TABLE(id uuid, calificacion integer, comentario text, review_photo_url text, created_at timestamp with time zone, autor_nombre text, autor_apellido text, autor_avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT r.id, r.calificacion, r.comentario, r.review_photo_url, r.created_at,
         p.nombre, p.apellido, p.avatar_url
  FROM public.reservas r
  LEFT JOIN public.perfiles p ON p.id = r.conductor_id
  WHERE r.estacionamiento_id = p_estacionamiento_id
    AND r.calificacion IS NOT NULL
  ORDER BY r.created_at DESC
  LIMIT 50;
$function$;

CREATE OR REPLACE FUNCTION public.reprogramar_reserva(p_reserva_id uuid, p_fecha_inicio timestamp with time zone, p_fecha_fin timestamp with time zone)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reserva public.reservas%ROWTYPE;
  v_parking public.estacionamientos%ROWTYPE;
  v_solapadas int;
  v_horas numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  IF p_fecha_fin <= p_fecha_inicio THEN RAISE EXCEPTION 'Rango inválido'; END IF;
  IF p_fecha_inicio < now() THEN RAISE EXCEPTION 'No se puede reprogramar al pasado'; END IF;

  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  IF v_reserva.conductor_id <> v_uid THEN
    RAISE EXCEPTION 'Solo el conductor puede reprogramar su reserva';
  END IF;
  IF v_reserva.estado NOT IN ('pendiente','confirmada') THEN
    RAISE EXCEPTION 'Solo se reprograman reservas pendientes o confirmadas';
  END IF;

  SELECT * INTO v_parking FROM public.estacionamientos
    WHERE id = v_reserva.estacionamiento_id FOR UPDATE;

  -- Capacidad en el nuevo rango, excluyendo la propia reserva.
  SELECT count(*) INTO v_solapadas
  FROM public.reservas r
  WHERE r.estacionamiento_id = v_reserva.estacionamiento_id
    AND r.id <> p_reserva_id
    AND r.estado IN ('pendiente','confirmada','activa')
    AND r.fecha_inicio < p_fecha_fin
    AND r.fecha_fin   > p_fecha_inicio;

  IF v_solapadas >= v_parking.total_spots THEN
    RAISE EXCEPTION 'Estacionamiento lleno para el nuevo horario';
  END IF;

  v_horas := EXTRACT(EPOCH FROM (p_fecha_fin - p_fecha_inicio)) / 3600.0;

  UPDATE public.reservas
    SET fecha_inicio = p_fecha_inicio,
        fecha_fin = p_fecha_fin,
        precio_total = ROUND(v_horas * COALESCE(v_parking.precio_hora, 0)),
        estado = 'pendiente'  -- una reprogramación vuelve a requerir confirmación
    WHERE id = p_reserva_id
    RETURNING * INTO v_reserva;
  RETURN v_reserva;
END; $function$;

CREATE OR REPLACE FUNCTION public.reservar_estacionamiento(p_estacionamiento_id integer)
 RETURNS reservas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_parking public.estacionamientos%ROWTYPE;
  v_reserva public.reservas%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;

  -- Bloqueo de fila para evitar doble reserva concurrente
  SELECT * INTO v_parking
  FROM public.estacionamientos
  WHERE id = p_estacionamiento_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estacionamiento no encontrado';
  END IF;

  IF v_parking.occupied_spots >= v_parking.total_spots THEN
    RAISE EXCEPTION 'Estacionamiento lleno';
  END IF;

  INSERT INTO public.reservas (estacionamiento_id, conductor_id, estado)
  VALUES (p_estacionamiento_id, v_uid, 'activa')
  RETURNING * INTO v_reserva;

  UPDATE public.estacionamientos
  SET occupied_spots = occupied_spots + 1
  WHERE id = p_estacionamiento_id;

  RETURN v_reserva;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_coordenadas()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.lat IS NOT NULL AND NEW.lng IS NOT NULL THEN
    NEW.coordenadas := ST_SetSRID(ST_MakePoint(NEW.lng, NEW.lat), 4326);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$;

REVOKE EXECUTE ON FUNCTION public.auto_confirm_user() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.calificar_reserva(uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cancelar_reserva(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cancelar_reserva_pro(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.completar_reserva(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.confirmar_reserva(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crear_reserva_pro(integer, timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enviar_mensaje(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.iniciar_conversacion(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.marcar_leida(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.obtener_resenas(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reprogramar_reserva(uuid, timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reservar_estacionamiento(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_confirm_user() TO service_role;
GRANT EXECUTE ON FUNCTION public.buscar_estacionamientos_cercanos(double precision, double precision, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.buscar_estacionamientos_radio(double precision, double precision, double precision, text, text, boolean, integer, boolean) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.calificar_reserva(uuid, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancelar_reserva(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancelar_reserva_pro(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.completar_reserva(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirmar_reserva(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crear_reserva_pro(integer, timestamp with time zone, timestamp with time zone) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enviar_mensaje(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.handle_updated_at() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.iniciar_conversacion(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.marcar_leida(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.obtener_resenas(integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reprogramar_reserva(uuid, timestamp with time zone, timestamp with time zone) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reservar_estacionamiento(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_coordenadas() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.touch_updated_at() TO anon, authenticated, service_role;


-- ── Disparadores ────────────────────────────────────────────────────────────────────────

CREATE TRIGGER auto_confirm_email
  BEFORE INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.auto_confirm_user();
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER on_perfiles_updated
  BEFORE UPDATE ON public.perfiles FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_reservas_updated_at
  BEFORE UPDATE ON public.reservas FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER trg_sync_coordenadas
  BEFORE INSERT OR UPDATE OF lat, lng ON public.estacionamientos FOR EACH ROW EXECUTE FUNCTION public.sync_coordenadas();


-- ── Permisos y políticas ────────────────────────────────────────────────────────────────

GRANT ALL ON
  public.estacionamientos, public.perfiles, public.usuarios, public.vehiculos,
  public.favoritos, public.reservas, public.payments, public.spot_locks, public.conversaciones,
  public.mensajes
  TO anon, authenticated, service_role;
GRANT ALL ON SEQUENCE public.estacionamientos_id_seq TO anon, authenticated, service_role;

ALTER TABLE public.estacionamientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favoritos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spot_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mensajes ENABLE ROW LEVEL SECURITY;

CREATE POLICY conversaciones_select ON public.conversaciones FOR SELECT
  USING ((auth.uid() = conductor_id) OR (auth.uid() = arrendador_id));
CREATE POLICY estacionamientos_delete_owner ON public.estacionamientos FOR DELETE
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY estacionamientos_insert_arrendador ON public.estacionamientos FOR INSERT
  WITH CHECK ((auth.uid() = user_id) AND (EXISTS (SELECT 1 FROM public.perfiles WHERE ((perfiles.id = auth.uid()) AND (perfiles.rol = 'arrendador')))));
CREATE POLICY estacionamientos_insert_owner ON public.estacionamientos FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY estacionamientos_select_all ON public.estacionamientos FOR SELECT
  USING (true);
CREATE POLICY estacionamientos_update_owner ON public.estacionamientos FOR UPDATE
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY favoritos_delete_own ON public.favoritos FOR DELETE
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY favoritos_insert_own ON public.favoritos FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY favoritos_select_own ON public.favoritos FOR SELECT
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY mensajes_select ON public.mensajes FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.conversaciones c WHERE ((c.id = mensajes.conversacion_id) AND ((auth.uid() = c.conductor_id) OR (auth.uid() = c.arrendador_id)))));
CREATE POLICY payments_insert_own ON public.payments FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY payments_own ON public.payments FOR ALL
  USING (auth.uid() = user_id);
CREATE POLICY payments_select_own ON public.payments FOR SELECT
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY perfiles_delete_own ON public.perfiles FOR DELETE
  USING (auth.uid() = id);
CREATE POLICY perfiles_insert_own ON public.perfiles FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = id);
CREATE POLICY perfiles_select_own ON public.perfiles FOR SELECT
  USING ((SELECT auth.uid()) = id);
CREATE POLICY perfiles_update_own ON public.perfiles FOR UPDATE
  USING ((SELECT auth.uid()) = id);
CREATE POLICY "Conductores ven sus reservas" ON public.reservas FOR SELECT
  USING (auth.uid() = conductor_id);
CREATE POLICY "Usuarios crean sus reservas" ON public.reservas FOR INSERT
  WITH CHECK (auth.uid() = conductor_id);
CREATE POLICY reservas_delete_conductor ON public.reservas FOR DELETE
  USING ((SELECT auth.uid()) = conductor_id);
CREATE POLICY reservas_insert_conductor ON public.reservas FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = conductor_id);
CREATE POLICY reservas_select_arrendador ON public.reservas FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.estacionamientos e WHERE ((e.id = reservas.estacionamiento_id) AND (e.user_id = auth.uid()))));
CREATE POLICY reservas_select_parties ON public.reservas FOR SELECT
  USING (((SELECT auth.uid()) = conductor_id) OR ((SELECT auth.uid()) IN (SELECT estacionamientos.user_id FROM public.estacionamientos WHERE (estacionamientos.id = reservas.estacionamiento_id))));
CREATE POLICY reservas_update_anfitrion ON public.reservas FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.estacionamientos e WHERE ((e.id = reservas.estacionamiento_id) AND (e.user_id = auth.uid()))));
CREATE POLICY reservas_update_conductor ON public.reservas FOR UPDATE
  USING (auth.uid() = conductor_id)
  WITH CHECK (auth.uid() = conductor_id);
CREATE POLICY reservas_update_parties ON public.reservas FOR UPDATE
  USING (((SELECT auth.uid()) = conductor_id) OR ((SELECT auth.uid()) IN (SELECT estacionamientos.user_id FROM public.estacionamientos WHERE (estacionamientos.id = reservas.estacionamiento_id))));
CREATE POLICY spot_locks_delete_own ON public.spot_locks FOR DELETE
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY spot_locks_insert_own ON public.spot_locks FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY spot_locks_select_all ON public.spot_locks FOR SELECT
  USING (true);
CREATE POLICY spot_locks_select_own ON public.spot_locks FOR SELECT
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY usuarios_select_own ON public.usuarios FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);
CREATE POLICY usuarios_update_own ON public.usuarios FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);
CREATE POLICY vehiculos_delete_own ON public.vehiculos FOR DELETE
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY vehiculos_insert_own ON public.vehiculos FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY vehiculos_select_own ON public.vehiculos FOR SELECT
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY vehiculos_update_own ON public.vehiculos FOR UPDATE
  USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Usuarios gestionan su propio avatar" ON storage.objects FOR ALL
  USING ((bucket_id = 'avatars') AND ((auth.uid())::text = (storage.foldername(name))[1]));
CREATE POLICY parking_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = 'parking-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)));
CREATE POLICY parking_photos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'parking-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)));
CREATE POLICY parking_photos_update ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'parking-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)))
  WITH CHECK ((bucket_id = 'parking-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)));
CREATE POLICY review_photos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'review-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)));
CREATE POLICY review_photos_update ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'review-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)))
  WITH CHECK ((bucket_id = 'review-photos') AND ((storage.foldername(name))[1] = (SELECT auth.uid()::text)));


-- ── Depósitos de fotos ──────────────────────────────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('avatars', 'avatars', true, NULL, NULL),
  ('parking-photos', 'parking-photos', true, 5242880, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('review-photos', 'review-photos', true, 3145728, ARRAY['image/jpeg','image/jpg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;


-- ── Cambios en vivo ─────────────────────────────────────────────────────────────────────

ALTER PUBLICATION supabase_realtime ADD TABLE
  public.conversaciones, public.estacionamientos, public.mensajes, public.perfiles, public.reservas, public.usuarios;

COMMIT;
