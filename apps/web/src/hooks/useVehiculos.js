import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@parkings/supabase-db';

const SIN_CONEXION = 'No pudimos guardar el cambio. Revisa tu conexión e inténtalo de nuevo.';

/**
 * Vehículos de la persona, con el principal primero. `vehiculos` es null hasta la primera
 * respuesta. Las acciones devuelven el mensaje de error, o null si quedaron hechas.
 */
export function useVehiculos(usuarioId) {
  const [estado, setEstado] = useState({ vehiculos: null, fallo: false });

  const recargar = useCallback(
    () =>
      supabase
        .from('vehiculos')
        .select('id, patente, marca, modelo, color, es_principal')
        .eq('user_id', usuarioId)
        .order('es_principal', { ascending: false })
        .order('created_at', { ascending: true })
        .then(({ data, error }) => setEstado((previo) => (error ? { ...previo, fallo: true } : { vehiculos: data, fallo: false }))),
    [usuarioId],
  );

  useEffect(() => {
    if (usuarioId) recargar();
  }, [usuarioId, recargar]);

  const hacer = async (consulta) => {
    const { error } = await consulta;
    await recargar();
    return error ? SIN_CONEXION : null;
  };
  const tabla = () => supabase.from('vehiculos');

  return {
    ...estado,
    recargar,
    agregar: (datos) => hacer(tabla().insert({ user_id: usuarioId, es_principal: estado.vehiculos.length === 0, ...datos })),
    quitar: (id) => hacer(tabla().delete().eq('id', id)),
    /** Solo puede haber un principal: primero se desmarca el anterior. */
    hacerPrincipal: async (id) =>
      (await hacer(tabla().update({ es_principal: false }).eq('user_id', usuarioId).eq('es_principal', true)))
      ?? hacer(tabla().update({ es_principal: true }).eq('id', id)),
  };
}
