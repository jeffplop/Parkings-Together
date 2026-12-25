-- 017 · Deshacer
--
-- Devuelve los permisos que necesitan las versiones de la web anteriores a
-- 017_reglas_en_la_base.sql, por si hay que volver a publicar una de ellas.
--
-- Con estos permisos vuelven también los problemas: cualquiera puede leer las direcciones y
-- anotarse pagos. Úsalo solo mientras arreglas lo que falló y después ejecuta 017 otra vez,
-- que los quita de nuevo.
--
-- Se quedan las restricciones, los índices y las funciones, que sirven igual con la web
-- anterior. Las funciones que había antes están en 000_esquema_base.sql.
--
-- CÓMO  Supabase → SQL Editor → pega todo → Run. Se puede repetir.

BEGIN;

GRANT ALL ON
  public.estacionamientos, public.perfiles, public.reservas, public.payments, public.spot_locks,
  public.vehiculos, public.favoritos
  TO anon, authenticated;
GRANT ALL ON SEQUENCE public.estacionamientos_id_seq TO anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.buscar_estacionamientos_radio(float8, float8, float8, text, text, boolean, integer, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reservar_estacionamiento(integer) TO authenticated;

DROP POLICY IF EXISTS anterior_ver ON public.estacionamientos;
CREATE POLICY anterior_ver ON public.estacionamientos FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS anterior_escribir ON public.estacionamientos;
CREATE POLICY anterior_escribir ON public.estacionamientos FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS anterior_escribir ON public.perfiles;
CREATE POLICY anterior_escribir ON public.perfiles FOR ALL TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS anterior_escribir ON public.payments;
CREATE POLICY anterior_escribir ON public.payments FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS anterior_escribir ON public.spot_locks;
CREATE POLICY anterior_escribir ON public.spot_locks FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS anterior_ver ON public.spot_locks;
CREATE POLICY anterior_ver ON public.spot_locks FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS anterior_escribir ON public.reservas;
CREATE POLICY anterior_escribir ON public.reservas FOR ALL TO authenticated
  USING (
    conductor_id = (SELECT auth.uid())
    OR estacionamiento_id IN (SELECT e.id FROM public.estacionamientos e WHERE e.user_id = (SELECT auth.uid()))
  );

COMMIT;
