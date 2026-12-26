-- Antes de 017 · ¿Algún dato lo haría fallar?
--
-- 017 corrige casi todo lo antiguo. Estos dos casos no, porque alguien tiene que decidir qué
-- reserva vale o qué pago sobra. Si no salen filas, se puede ejecutar 017.
--
-- CÓMO      Supabase → SQL Editor → pega todo → Run. Solo lee.
-- SI SALE   «Comparten plaza y horario»: cancela una de las dos desde el sitio.
--           «Tiene dos pagos»: devuelve uno y márcalo como en docs/PAGOS.md.

WITH vigentes AS (
  SELECT id, estacionamiento_id, spot_label, tstzrange(fecha_inicio, fecha_fin) AS horario
  FROM public.reservas
  WHERE estado IN ('pendiente', 'confirmada', 'activa') AND (fecha_fin < now()) IS NOT TRUE
)
SELECT 'Comparten plaza y horario' AS problema, a.id AS reserva, b.id AS otra_reserva
FROM vigentes a
JOIN vigentes b ON b.id > a.id AND b.estacionamiento_id = a.estacionamiento_id AND b.spot_label = a.spot_label AND b.horario && a.horario
UNION ALL
SELECT 'Tiene dos pagos', reserva_id, NULL
FROM public.payments
WHERE status = 'completed' AND reserva_id IS NOT NULL
GROUP BY reserva_id
HAVING count(*) > 1;
