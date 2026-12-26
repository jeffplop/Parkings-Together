-- 017 · Reglas que hace cumplir la base
--
-- La clave pública de Supabase viaja en la web, así que cualquiera puede hablar con la base
-- sin pasar por ella. Por eso las reglas tienen que estar también aquí:
--
--   · Por su cuenta, una persona solo cambia su perfil (menos el plan), sus vehículos y sus
--     favoritos. Lo demás lo escribe el servidor web, o una función que revisa quién pide.
--   · La ubicación exacta de un estacionamiento solo la lee el servidor web.
--   · Dos reservas no pueden compartir plaza y horario, ni una reserva tener dos pagos.
--
-- CUÁNDO    Después de publicar la versión de la web que trae este archivo: la anterior
--           escribía directo en la base y dejaría de funcionar.
-- CÓMO      Supabase → SQL Editor → pega todo → Run. Se aplica completo o no se aplica, y se
--           puede repetir. No borra datos.
-- ANTES     sql/017_antes.sql dice si algún dato lo haría fallar.
-- DESPUÉS   Muestra una lista de reglas: todas deben decir «sí».
-- DESHACER  sql/017_revertir.sql
-- PRUEBAS   npm run test:sql

BEGIN;

-- ── 1. Datos de antes que no cumplirían las reglas ──────────────────────────────────────

-- Reservas de días pasados que seguían abiertas.
UPDATE public.reservas r
SET estado = CASE
  WHEN r.estado = 'pendiente' AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.reserva_id = r.id AND p.status = 'completed')
  THEN 'cancelada' ELSE 'completada' END
WHERE r.estado IN ('pendiente', 'confirmada', 'activa') AND r.fecha_fin < now();

-- «abcd-12» y «ABCD12» son la misma patente.
UPDATE public.vehiculos SET patente = upper(regexp_replace(patente, '[^A-Za-z0-9]', '', 'g'))
WHERE patente <> upper(regexp_replace(patente, '[^A-Za-z0-9]', '', 'g'));

-- Un lugar sin plazas o con una tarifa negativa deja de publicarse hasta que lo corrijan.
UPDATE public.estacionamientos
SET activo = false, total_spots = greatest(total_spots, 1), precio_hora = greatest(precio_hora, 0),
    price_per_day = greatest(price_per_day, 0), price_per_minute = greatest(price_per_minute, 0)
WHERE total_spots < 1 OR least(precio_hora, price_per_day, price_per_minute) < 0;

-- Un lugar nuevo nacía con 4,5 estrellas y 10 reseñas que nadie escribió.
ALTER TABLE public.estacionamientos ALTER rating SET DEFAULT 0, ALTER reviews_count SET DEFAULT 0;
UPDATE public.estacionamientos e SET rating = verdad.nota, reviews_count = verdad.total
FROM (
  SELECT l.id, coalesce(round(avg(r.calificacion), 2), 0)::real AS nota, count(r.calificacion)::integer AS total
  FROM public.estacionamientos l LEFT JOIN public.reservas r ON r.estacionamiento_id = l.id
  GROUP BY l.id
) AS verdad
WHERE verdad.id = e.id AND (e.rating, e.reviews_count) IS DISTINCT FROM (verdad.nota, verdad.total);


-- ── 2. Lo que los datos no pueden contradecir ───────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- Dos reservas vigentes no comparten plaza y horario, aunque se pidan en el mismo instante.
ALTER TABLE public.reservas
  DROP CONSTRAINT IF EXISTS reservas_sin_choques,
  ADD CONSTRAINT reservas_sin_choques EXCLUDE USING gist (
    estacionamiento_id WITH =, spot_label WITH =, tstzrange(fecha_inicio, fecha_fin) WITH &&
  ) WHERE (estado IN ('pendiente', 'confirmada', 'activa'));

-- Una reserva se paga una sola vez, y no se puede borrar si tiene pagos.
CREATE UNIQUE INDEX IF NOT EXISTS payments_un_completed_por_reserva
  ON public.payments (reserva_id) WHERE status = 'completed' AND reserva_id IS NOT NULL;
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_reserva_id_fkey,
  ADD CONSTRAINT payments_reserva_id_fkey FOREIGN KEY (reserva_id) REFERENCES public.reservas (id) NOT VALID;

ALTER TABLE public.estacionamientos
  DROP CONSTRAINT IF EXISTS estacionamientos_tarifas_validas,
  ADD CONSTRAINT estacionamientos_tarifas_validas
    CHECK (precio_hora >= 0 AND price_per_day >= 0 AND price_per_minute >= 0 AND total_spots >= 1);

-- NOT VALID: se exige a lo que se escriba desde ahora, sin revisar lo que ya estaba.
ALTER TABLE public.perfiles
  DROP CONSTRAINT IF EXISTS perfiles_largos,
  ADD CONSTRAINT perfiles_largos CHECK (
    length(nombre) <= 130 AND length(apellido) <= 60 AND length(telefono) <= 20 AND length(empresa) <= 120
    AND length(tipo_vehiculo) <= 20 AND length(avatar_url) <= 300
  ) NOT VALID,
  -- Nadie se hace pasar por la empresa en el chat. Es la regla de apps/web/src/lib/acceso.js.
  DROP CONSTRAINT IF EXISTS perfiles_sin_suplantar,
  ADD CONSTRAINT perfiles_sin_suplantar
    CHECK (concat_ws(' ', nombre, apellido) !~* 'soporte|administrador|parkings?\s*together') NOT VALID;
ALTER TABLE public.vehiculos
  DROP CONSTRAINT IF EXISTS vehiculos_validos,
  ADD CONSTRAINT vehiculos_validos CHECK (
    patente ~ '^[A-Z0-9]{4,8}$' AND length(marca) <= 40 AND length(modelo) <= 40 AND length(color) <= 30
  ) NOT VALID;
ALTER TABLE public.reservas
  DROP CONSTRAINT IF EXISTS reservas_comentario_largo,
  ADD CONSTRAINT reservas_comentario_largo CHECK (length(comentario) <= 500) NOT VALID;

CREATE INDEX IF NOT EXISTS idx_payments_reserva ON public.payments (reserva_id);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments (user_id);
CREATE INDEX IF NOT EXISTS idx_payments_transaccion ON public.payments (transaction_id);
CREATE INDEX IF NOT EXISTS idx_payments_orden ON public.payments ((metadata ->> 'buy_order'));
CREATE INDEX IF NOT EXISTS idx_mensajes_autor ON public.mensajes (sender_id, created_at);
-- `geography` va sin esquema: 018_postgis_fuera_de_public.sql cambia dónde está.
CREATE INDEX IF NOT EXISTS idx_estacionamientos_geografia ON public.estacionamientos USING gist ((coordenadas::geography));

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


-- ── 3. Reservas ─────────────────────────────────────────────────────────────────────────

-- Lo mismo que calcula apps/web/src/lib/pricing.js: días completos, después horas y al
-- final minutos. Una fracción se paga en proporción y nunca cuesta más que el bloque entero.
CREATE OR REPLACE FUNCTION public.precio_estadia(minutos integer, por_dia numeric, por_hora numeric, por_minuto numeric)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  largo  constant integer := CASE WHEN por_dia > 0 THEN 1440 WHEN por_hora > 0 THEN 60 ELSE 1 END;
  precio constant numeric := CASE WHEN por_dia > 0 THEN por_dia WHEN por_hora > 0 THEN por_hora ELSE por_minuto END;
  resto  constant integer := minutos % largo;
  sobra  numeric;
BEGIN
  IF minutos <= 0 OR precio <= 0 OR precio IS NULL THEN RETURN 0; END IF;
  sobra := CASE
    WHEN largo = 1440 AND (por_hora > 0 OR por_minuto > 0) THEN public.precio_estadia(resto, NULL, por_hora, por_minuto)
    WHEN largo = 60 AND por_minuto > 0 THEN public.precio_estadia(resto, NULL, NULL, por_minuto)
    ELSE round(resto * precio / largo)
  END;
  RETURN round(minutos / largo * precio) + least(precio, sobra);
END $$;

-- Precio de una reserva en un estacionamiento, con sus tarifas de hoy.
CREATE OR REPLACE FUNCTION public.precio_reserva(lugar public.estacionamientos, inicio timestamptz, fin timestamptz)
RETURNS integer
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT public.precio_estadia(
    round(extract(epoch FROM fin - inicio) / 60)::integer, lugar.price_per_day, lugar.precio_hora, lugar.price_per_minute)
$$;

-- Falla si el horario no se puede reservar o si no queda cupo. Hay que tener bloqueada la
-- fila del estacionamiento: así dos pedidos simultáneos se revisan uno después del otro.
CREATE OR REPLACE FUNCTION public.exigir_cupo(lugar public.estacionamientos, inicio timestamptz, fin timestamptz, excepto uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
BEGIN
  IF inicio IS NULL OR fin IS NULL THEN RAISE EXCEPTION 'Faltan las fechas de la reserva'; END IF;
  IF fin <= inicio THEN RAISE EXCEPTION 'La salida tiene que ser después de la llegada'; END IF;
  -- Menos que eso se redondea a cero minutos, y saldría gratis.
  IF fin < inicio + interval '1 minute' THEN RAISE EXCEPTION 'Una reserva dura al menos un minuto'; END IF;
  -- Cinco minutos de margen: el reloj del teléfono puede estar un poco atrasado.
  IF inicio < now() - interval '5 minutes' THEN RAISE EXCEPTION 'La reserva no puede comenzar en el pasado'; END IF;
  IF fin > inicio + interval '31 days' THEN RAISE EXCEPTION 'Una reserva puede durar 31 días como máximo'; END IF;
  IF inicio > now() + interval '31 days' THEN RAISE EXCEPTION 'Puedes reservar hasta con 31 días de anticipación'; END IF;
  IF NOT lugar.activo THEN RAISE EXCEPTION 'Este estacionamiento no está recibiendo reservas'; END IF;

  -- Cuenta las plazas que no están libres todo el rato: dos reservas cortas en la misma
  -- ocupan una. Una reserva que aún no tiene plaza puede terminar en cualquiera.
  IF lugar.total_spots <= (
    SELECT count(DISTINCT r.spot_label) + count(*) FILTER (WHERE r.spot_label IS NULL) FROM public.reservas r
    WHERE r.estacionamiento_id = lugar.id
      AND r.id IS DISTINCT FROM excepto
      AND r.estado IN ('pendiente', 'confirmada', 'activa')
      AND r.fecha_inicio < fin AND r.fecha_fin > inicio
  ) THEN
    RAISE EXCEPTION 'Estacionamiento lleno para el horario solicitado';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.crear_reserva_pro(p_estacionamiento_id integer, p_fecha_inicio timestamptz, p_fecha_fin timestamptz)
RETURNS public.reservas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid     constant uuid := auth.uid();
  v_lugar   public.estacionamientos;
  v_reserva public.reservas;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_lugar FROM public.estacionamientos WHERE id = p_estacionamiento_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Estacionamiento no encontrado'; END IF;
  -- Reservarse a sí mismo permitiría terminar la reserva y ponerse cinco estrellas.
  IF v_lugar.user_id = v_uid THEN RAISE EXCEPTION 'No puedes reservar tu propio estacionamiento'; END IF;
  PERFORM public.exigir_cupo(v_lugar, p_fecha_inicio, p_fecha_fin);

  IF 5 <= (SELECT count(*) FROM public.reservas WHERE conductor_id = v_uid AND estado = 'pendiente' AND fecha_fin > now()) THEN
    RAISE EXCEPTION 'Tienes 5 reservas por confirmar. Cancela alguna o espera la respuesta del anfitrión';
  END IF;

  INSERT INTO public.reservas (estacionamiento_id, conductor_id, estado, fecha_inicio, fecha_fin, duration_hours, precio_total)
  VALUES (
    p_estacionamiento_id, v_uid,
    -- Los lugares de demostración no tienen anfitrión: nadie podría confirmarlas.
    CASE WHEN v_lugar.user_id IS NULL THEN 'confirmada' ELSE 'pendiente' END,
    p_fecha_inicio, p_fecha_fin,
    extract(epoch FROM p_fecha_fin - p_fecha_inicio) / 3600,
    public.precio_reserva(v_lugar, p_fecha_inicio, p_fecha_fin)
  )
  RETURNING * INTO v_reserva;
  RETURN v_reserva;
END $$;

CREATE OR REPLACE FUNCTION public.reprogramar_reserva(p_reserva_id uuid, p_fecha_inicio timestamptz, p_fecha_fin timestamptz)
RETURNS public.reservas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid     constant uuid := auth.uid();
  v_reserva public.reservas;
  v_lugar   public.estacionamientos;
  v_pagada  boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  IF v_reserva.conductor_id <> v_uid THEN RAISE EXCEPTION 'Solo el conductor puede reprogramar su reserva'; END IF;
  IF v_reserva.estado NOT IN ('pendiente', 'confirmada') THEN
    RAISE EXCEPTION 'Solo se reprograman reservas pendientes o confirmadas';
  END IF;
  -- Moverla cuando ya empezó permitiría usar la plaza y después cancelar con devolución.
  IF v_reserva.fecha_inicio <= now() THEN RAISE EXCEPTION 'Solo se puede mover una reserva que no ha empezado'; END IF;
  SELECT * INTO v_lugar FROM public.estacionamientos WHERE id = v_reserva.estacionamiento_id FOR UPDATE;
  PERFORM public.exigir_cupo(v_lugar, p_fecha_inicio, p_fecha_fin, p_reserva_id);

  -- Lo ya pagado no cambia de precio, aunque el anfitrión haya subido la tarifa.
  v_pagada := EXISTS (SELECT 1 FROM public.payments WHERE reserva_id = p_reserva_id AND status = 'completed');
  IF v_pagada AND p_fecha_fin - p_fecha_inicio <> v_reserva.fecha_fin - v_reserva.fecha_inicio THEN
    RAISE EXCEPTION 'Esta reserva ya está pagada: puedes cambiar la hora, pero no la duración. Para eso, cancélala y reserva de nuevo';
  END IF;

  UPDATE public.reservas SET
    fecha_inicio = p_fecha_inicio,
    fecha_fin = p_fecha_fin,
    duration_hours = extract(epoch FROM p_fecha_fin - p_fecha_inicio) / 3600,
    precio_total = CASE WHEN v_pagada THEN precio_total ELSE public.precio_reserva(v_lugar, p_fecha_inicio, p_fecha_fin) END,
    -- El anfitrión tiene que aceptar el horario nuevo, salvo que ya esté pagada o no haya uno.
    estado = CASE WHEN v_pagada OR v_lugar.user_id IS NULL THEN 'confirmada' ELSE 'pendiente' END
  WHERE id = p_reserva_id
  RETURNING * INTO v_reserva;
  RETURN v_reserva;
END $$;

CREATE OR REPLACE FUNCTION public.completar_reserva(p_reserva_id uuid)
RETURNS public.reservas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid       constant uuid := auth.uid();
  v_reserva   public.reservas;
  v_anfitrion uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  SELECT user_id INTO v_anfitrion FROM public.estacionamientos WHERE id = v_reserva.estacionamiento_id;
  IF v_uid IS DISTINCT FROM v_anfitrion AND v_uid <> v_reserva.conductor_id THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF v_reserva.estado NOT IN ('confirmada', 'activa') THEN
    RAISE EXCEPTION 'Solo se completan reservas confirmadas o activas';
  END IF;
  -- El conductor podría terminarla sin haber ido, solo para dejar una reseña.
  IF v_uid IS DISTINCT FROM v_anfitrion AND v_reserva.fecha_fin > now() THEN
    RAISE EXCEPTION 'Podrás darla por terminada cuando pase la hora de salida';
  END IF;
  -- Y el anfitrión, mientras se pueda cancelar con devolución, dejaría a quien pagó sin esa opción.
  IF v_uid IS NOT DISTINCT FROM v_anfitrion AND now() <= v_reserva.fecha_inicio + interval '15 minutes' THEN
    RAISE EXCEPTION 'Podrás darla por terminada desde 15 minutos después de la hora de llegada';
  END IF;

  UPDATE public.reservas SET estado = 'completada' WHERE id = p_reserva_id RETURNING * INTO v_reserva;
  RETURN v_reserva;
END $$;

CREATE OR REPLACE FUNCTION public.cancelar_reserva_pro(p_reserva_id uuid)
RETURNS public.reservas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid       constant uuid := auth.uid();
  v_reserva   public.reservas;
  v_anfitrion uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  SELECT user_id INTO v_anfitrion FROM public.estacionamientos WHERE id = v_reserva.estacionamiento_id;
  IF v_uid IS DISTINCT FROM v_anfitrion AND v_uid <> v_reserva.conductor_id THEN
    RAISE EXCEPTION 'No autorizado para cancelar esta reserva';
  END IF;
  IF v_reserva.estado IN ('completada', 'cancelada') THEN RAISE EXCEPTION 'La reserva ya está finalizada'; END IF;

  UPDATE public.reservas SET estado = 'cancelada' WHERE id = p_reserva_id RETURNING * INTO v_reserva;

  -- Si corresponde devolver el dinero, la deuda queda anotada junto con la cancelación. El
  -- servidor web hace la devolución enseguida; si no alcanza, no se pierde. La regla es la
  -- de `correspondeDevolucion` en apps/web/src/lib/reservas.js.
  IF v_uid <> v_reserva.conductor_id OR now() <= v_reserva.fecha_inicio + interval '15 minutes' THEN
    UPDATE public.payments
    SET metadata = coalesce(metadata, '{}') || jsonb_build_object('devolucion_pendiente', now())
    WHERE reserva_id = p_reserva_id AND status = 'completed';
  END IF;
  RETURN v_reserva;
END $$;


-- ── 4. Reseñas y nombres ────────────────────────────────────────────────────────────────

-- "Juan Pérez Soto" → "Juan P.", igual que `nombreCorto` en apps/web/src/lib/formato.js.
CREATE OR REPLACE FUNCTION public.nombre_corto(nombre text, apellido text DEFAULT NULL)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE
    WHEN nombre = 'Cuenta cerrada' THEN nombre
    WHEN p[1] = '' THEN 'Usuario'
    WHEN p[2] IS NULL THEN p[1]
    ELSE p[1] || ' ' || upper(left(p[2], 1)) || '.'
  END
  FROM regexp_split_to_array(btrim(concat_ws(' ', nombre, apellido)), '\s+') AS p
$$;

UPDATE public.conversaciones
SET conductor_nombre = public.nombre_corto(conductor_nombre), arrendador_nombre = public.nombre_corto(arrendador_nombre)
WHERE conductor_nombre IS DISTINCT FROM public.nombre_corto(conductor_nombre)
   OR arrendador_nombre IS DISTINCT FROM public.nombre_corto(arrendador_nombre);

-- Reseñas públicas. Nunca salen el apellido de quien opina ni el número de su reserva, que
-- es lo que lleva el código QR del comprobante: el id es otro, que solo sirve para ordenar.
CREATE OR REPLACE FUNCTION public.obtener_resenas(p_estacionamiento_id integer)
RETURNS TABLE (
  id uuid, calificacion integer, comentario text, review_photo_url text, created_at timestamptz,
  autor_nombre text, autor_apellido text, autor_avatar_url text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT md5(r.id::text)::uuid, r.calificacion, r.comentario, r.review_photo_url, r.created_at,
         public.nombre_corto(p.nombre, p.apellido), NULL::text, p.avatar_url
  FROM public.reservas r
  LEFT JOIN public.perfiles p ON p.id = r.conductor_id
  WHERE r.estacionamiento_id = p_estacionamiento_id AND r.calificacion IS NOT NULL
  ORDER BY r.created_at DESC
  LIMIT 50
$$;

CREATE OR REPLACE FUNCTION public.calificar_reserva(p_reserva_id uuid, p_calificacion integer, p_comentario text DEFAULT NULL)
RETURNS public.reservas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid     constant uuid := auth.uid();
  v_reserva public.reservas;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  IF p_calificacion IS NULL OR p_calificacion NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'La calificación debe estar entre 1 y 5';
  END IF;
  SELECT * INTO v_reserva FROM public.reservas WHERE id = p_reserva_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reserva no encontrada'; END IF;
  IF v_reserva.conductor_id <> v_uid THEN RAISE EXCEPTION 'Solo el conductor puede calificar su reserva'; END IF;
  IF v_reserva.estado <> 'completada' THEN RAISE EXCEPTION 'Solo se califican reservas completadas'; END IF;

  UPDATE public.reservas
  SET calificacion = p_calificacion, comentario = nullif(btrim(left(p_comentario, 500)), ''), calificada_at = now()
  WHERE id = p_reserva_id
  RETURNING * INTO v_reserva;

  UPDATE public.estacionamientos SET (rating, reviews_count) = (
    SELECT round(avg(calificacion), 2), count(*) FROM public.reservas
    WHERE estacionamiento_id = v_reserva.estacionamiento_id AND calificacion IS NOT NULL
  ) WHERE id = v_reserva.estacionamiento_id;
  RETURN v_reserva;
END $$;


-- ── 5. Mensajes ─────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.iniciar_conversacion(p_estacionamiento_id integer)
RETURNS public.conversaciones
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid   constant uuid := auth.uid();
  v_lugar public.estacionamientos;
  v_conv  public.conversaciones;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO v_lugar FROM public.estacionamientos WHERE id = p_estacionamiento_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Estacionamiento no encontrado'; END IF;
  IF v_lugar.user_id IS NULL THEN RAISE EXCEPTION 'Este estacionamiento no tiene un anfitrión con quien conversar'; END IF;
  IF v_lugar.user_id = v_uid THEN RAISE EXCEPTION 'No puedes iniciar una conversación contigo mismo'; END IF;

  SELECT * INTO v_conv FROM public.conversaciones
  WHERE estacionamiento_id = p_estacionamiento_id AND conductor_id = v_uid AND arrendador_id = v_lugar.user_id;
  IF FOUND THEN RETURN v_conv; END IF;

  IF 20 <= (SELECT count(*) FROM public.conversaciones WHERE conductor_id = v_uid AND created_at > now() - interval '1 hour') THEN
    RAISE EXCEPTION 'Abriste muchas conversaciones seguidas. Espera un rato';
  END IF;

  INSERT INTO public.conversaciones
    (estacionamiento_id, conductor_id, arrendador_id, conductor_nombre, arrendador_nombre, estacionamiento_nombre)
  VALUES (
    p_estacionamiento_id, v_uid, v_lugar.user_id,
    (SELECT public.nombre_corto(nombre, apellido) FROM public.perfiles WHERE id = v_uid),
    public.nombre_corto(v_lugar.arrendador), v_lugar.nombre
  )
  -- Dos toques seguidos al botón abren la misma conversación.
  ON CONFLICT (estacionamiento_id, conductor_id, arrendador_id) DO UPDATE SET estacionamiento_nombre = excluded.estacionamiento_nombre
  RETURNING * INTO v_conv;
  RETURN v_conv;
END $$;

CREATE OR REPLACE FUNCTION public.enviar_mensaje(p_conversacion_id uuid, p_body text)
RETURNS public.mensajes
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid     constant uuid := auth.uid();
  v_texto   constant text := left(btrim(coalesce(p_body, '')), 2000);
  v_conv    public.conversaciones;
  v_mensaje public.mensajes;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  IF v_texto = '' THEN RAISE EXCEPTION 'Mensaje vacío'; END IF;
  SELECT * INTO v_conv FROM public.conversaciones WHERE id = p_conversacion_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Conversación no encontrada'; END IF;
  IF v_uid NOT IN (v_conv.conductor_id, v_conv.arrendador_id) THEN RAISE EXCEPTION 'No autorizado para escribir en esta conversación'; END IF;
  IF 20 <= (SELECT count(*) FROM public.mensajes WHERE sender_id = v_uid AND created_at > now() - interval '1 minute') THEN
    RAISE EXCEPTION 'Estás enviando mensajes muy rápido. Espera un momento';
  END IF;

  INSERT INTO public.mensajes (conversacion_id, sender_id, body) VALUES (p_conversacion_id, v_uid, v_texto)
  RETURNING * INTO v_mensaje;
  UPDATE public.conversaciones SET
    last_message = left(v_texto, 200),
    last_message_at = now(),
    conductor_unread = conductor_unread + (v_uid = arrendador_id)::integer,
    arrendador_unread = arrendador_unread + (v_uid = conductor_id)::integer
  WHERE id = p_conversacion_id;
  RETURN v_mensaje;
END $$;


-- ── 6. Búsqueda por distancia ───────────────────────────────────────────────────────────

-- Antes comparaba grados con metros y devolvía todo el país. Además, no encontraba un
-- nombre con «%» o «_».
CREATE OR REPLACE FUNCTION public.buscar_estacionamientos_radio(
  p_lat float8, p_lng float8, p_radio_km float8 DEFAULT 5, p_q text DEFAULT NULL, p_comuna text DEFAULT NULL,
  p_pmr boolean DEFAULT NULL, p_precio_max integer DEFAULT NULL, p_disponible boolean DEFAULT NULL
)
RETURNS SETOF public.estacionamientos
LANGUAGE sql STABLE SET search_path = 'public', 'extensions'
AS $$
  SELECT e.* FROM estacionamientos e, (SELECT ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography AS punto) AS aqui
  WHERE e.activo
    AND ST_DWithin(e.coordenadas::geography, punto, p_radio_km * 1000)
    AND (p_q IS NULL OR e.nombre ILIKE '%' || regexp_replace(p_q, '([\\%_])', '\\\1', 'g') || '%')
    AND (p_comuna IS NULL OR lower(e.comuna) = lower(p_comuna))
    AND (p_pmr IS NULL OR e.es_pmr = p_pmr)
    AND (p_precio_max IS NULL OR e.precio_hora <= p_precio_max)
    AND (p_disponible IS NOT TRUE OR e.occupied_spots < e.total_spots)
  ORDER BY ST_Distance(e.coordenadas::geography, punto)
$$;


-- ── 7. Quién puede leer y escribir cada cosa ────────────────────────────────────────────

REVOKE ALL ON
  public.estacionamientos, public.perfiles, public.usuarios, public.vehiculos, public.favoritos,
  public.reservas, public.payments, public.spot_locks, public.conversaciones, public.mensajes
  FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.estacionamientos_id_seq FROM anon, authenticated;

-- Lo público. Faltan a propósito: direccion, lat, lng, coordenadas y arrendador.
GRANT SELECT (
  id, nombre, descripcion, comuna, photos, es_pmr, allowed_vehicle_types, activo, destacado,
  precio_hora, price_per_minute, price_per_day, total_spots, occupied_spots, rating, reviews_count,
  user_id, created_at
) ON public.estacionamientos TO anon, authenticated;

-- Lo propio. De cuáles filas se trata lo deciden las políticas de más abajo.
GRANT SELECT ON
  public.perfiles, public.vehiculos, public.favoritos, public.reservas, public.payments, public.spot_locks,
  public.conversaciones, public.mensajes
  TO authenticated;
GRANT UPDATE (nombre, apellido, telefono, avatar_url, requiere_pmr, tipo_vehiculo, empresa, rol) ON public.perfiles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.vehiculos TO authenticated;
GRANT INSERT, DELETE ON public.favoritos TO authenticated;

-- Una política por tabla y acción. Las de antes estaban repetidas y dejaban escribir.
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND tablename IN (
      'estacionamientos', 'perfiles', 'usuarios', 'vehiculos', 'favoritos', 'reservas', 'payments', 'spot_locks',
      'conversaciones', 'mensajes')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

-- El servidor web sí lee los que dejaron de publicarse, para quien ya reservó en ellos.
CREATE POLICY ver_publicados_y_propios ON public.estacionamientos FOR SELECT TO anon, authenticated
  USING (activo OR user_id = (SELECT auth.uid()));
CREATE POLICY ver_el_propio ON public.perfiles FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));
CREATE POLICY cambiar_el_propio ON public.perfiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY los_propios ON public.vehiculos FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
-- Se marca solo lo publicado: el servidor muestra el nombre de un favorito aunque se oculte después.
CREATE POLICY los_propios ON public.favoritos FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND estacionamiento_id IN (SELECT e.id FROM public.estacionamientos e WHERE e.activo));
CREATE POLICY ver_hechas_y_recibidas ON public.reservas FOR SELECT TO authenticated USING (
  conductor_id = (SELECT auth.uid())
  OR estacionamiento_id IN (SELECT e.id FROM public.estacionamientos e WHERE e.user_id = (SELECT auth.uid()))
);
CREATE POLICY ver_los_propios ON public.payments FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY ver_las_propias ON public.spot_locks FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY ver_las_propias ON public.conversaciones FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IN (conductor_id, arrendador_id));
CREATE POLICY ver_si_participa ON public.mensajes FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.conversaciones c
  WHERE c.id = conversacion_id AND (SELECT auth.uid()) IN (c.conductor_id, c.arrendador_id)
));

-- Funciones que no se llaman desde afuera: las internas, las de disparadores y las dos de la
-- primera versión, que ocupaban plazas sin fecha.
REVOKE EXECUTE ON FUNCTION
  public.precio_estadia(integer, numeric, numeric, numeric),
  public.precio_reserva(public.estacionamientos, timestamptz, timestamptz),
  public.exigir_cupo(public.estacionamientos, timestamptz, timestamptz, uuid),
  public.nombre_corto(text, text),
  public.auto_confirm_user(), public.handle_new_user(), public.handle_updated_at(),
  public.touch_updated_at(), public.sync_coordenadas(),
  public.reservar_estacionamiento(integer), public.cancelar_reserva(uuid),
  public.buscar_estacionamientos_cercanos(float8, float8, integer),
  public.buscar_estacionamientos_radio(float8, float8, float8, text, text, boolean, integer, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.buscar_estacionamientos_radio(float8, float8, float8, text, text, boolean, integer, boolean) TO service_role;


-- ── 8. Fotos y cambios en vivo ──────────────────────────────────────────────────────────

UPDATE storage.buckets
SET file_size_limit = 2097152, allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'avatars';

-- Para borrar una foto hay que poder verla. Sin estos permisos, una foto que el anfitrión
-- quitaba de su anuncio seguía publicada.
DROP POLICY IF EXISTS parking_photos_select ON storage.objects;
CREATE POLICY parking_photos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'parking-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text));
DROP POLICY IF EXISTS review_photos_select ON storage.objects;
CREATE POLICY review_photos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'review-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text));
DROP POLICY IF EXISTS review_photos_delete ON storage.objects;
CREATE POLICY review_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'review-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid()::text));

-- La web no escucha cambios en estas dos tablas.
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename IN ('usuarios', 'perfiles')
  LOOP
    EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
  END LOOP;
END $$;

COMMIT;

-- ── Comprobación ────────────────────────────────────────────────────────────────────────

SELECT regla, CASE WHEN cumple THEN 'sí' ELSE 'NO' END AS cumple
FROM (VALUES
  ('Nadie se anota pagos', NOT has_table_privilege('authenticated', 'public.payments', 'INSERT, UPDATE, DELETE')),
  ('Nadie cambia el precio de su reserva', NOT has_table_privilege('authenticated', 'public.reservas', 'INSERT, UPDATE, DELETE')),
  ('Nadie se cambia el plan', NOT has_column_privilege('authenticated', 'public.perfiles', 'plan', 'UPDATE')),
  ('Nadie publica sin pasar por la web', NOT has_table_privilege('authenticated', 'public.estacionamientos', 'INSERT, UPDATE, DELETE')),
  ('La ubicación exacta no es pública', NOT has_column_privilege('anon', 'public.estacionamientos', 'lat', 'SELECT')
    AND NOT has_column_privilege('authenticated', 'public.estacionamientos', 'direccion', 'SELECT')),
  ('El mapa sigue siendo público', has_column_privilege('anon', 'public.estacionamientos', 'nombre', 'SELECT')),
  ('Dos reservas no comparten plaza y horario', EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservas_sin_choques')),
  ('Una reserva se paga una sola vez', to_regclass('public.payments_un_completed_por_reserva') IS NOT NULL)
) AS lista (regla, cumple);
