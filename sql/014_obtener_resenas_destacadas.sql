-- HISTÓRICO: ya está incluido en 000_esquema_base.sql. No volver a ejecutarlo (ver README.md).

-- 014_obtener_resenas_destacadas.sql
-- ============================================================================
-- Reseñas destacadas para la landing (prueba social REAL).
--
-- Igual que 013_obtener_resenas, pero en vez de filtrar por un estacionamiento,
-- devuelve las reseñas recientes de TODA la plataforma para mostrarlas como
-- testimonios en la página de inicio. SECURITY DEFINER para que el cliente
-- anónimo pueda leerlas (la RLS de `reservas` solo deja ver las propias) sin
-- depender del SERVICE_ROLE_KEY.
--
-- Solo expone campos públicos: nombre de pila del autor, avatar, nombre y
-- comuna del estacionamiento. No expone apellido, correo ni IDs sensibles.
-- Filtra reseñas con comentario no vacío y calificación >= 4.
--
-- Idempotente. Ejecutar después de 013_obtener_resenas.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.obtener_resenas_destacadas(p_limit integer DEFAULT 6)
RETURNS TABLE (
  id                     uuid,
  calificacion           integer,
  comentario             text,
  created_at             timestamptz,
  autor_nombre           text,
  autor_avatar_url       text,
  estacionamiento_nombre text,
  comuna                 text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.id, r.calificacion, r.comentario, r.created_at,
         p.nombre, p.avatar_url,
         e.nombre, e.comuna
  FROM public.reservas r
  LEFT JOIN public.perfiles p        ON p.id = r.conductor_id
  LEFT JOIN public.estacionamientos e ON e.id = r.estacionamiento_id
  WHERE r.calificacion IS NOT NULL
    AND r.calificacion >= 4
    AND r.comentario IS NOT NULL
    AND length(trim(r.comentario)) > 0
  ORDER BY r.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 6), 20));
$$;

REVOKE ALL ON FUNCTION public.obtener_resenas_destacadas(integer) FROM public;
GRANT EXECUTE ON FUNCTION public.obtener_resenas_destacadas(integer) TO anon, authenticated;
