import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@parkings/supabase-db';

const COLUMNAS = 'id, nombre, telefono, avatar_url, requiere_pmr, rol, tipo_vehiculo, empresa, plan, plan_ciclo';

/**
 * Perfil de la persona. `perfil` es null hasta la primera respuesta.
 * `guardar(cambios)` devuelve true si quedó guardado.
 */
export function usePerfil(usuarioId) {
  const [estado, setEstado] = useState({ perfil: null, fallo: false });

  const recargar = useCallback(
    () =>
      supabase
        .from('perfiles')
        .select(COLUMNAS)
        .eq('id', usuarioId)
        .maybeSingle()
        .then(({ data, error }) => setEstado((previo) => (error ? { ...previo, fallo: true } : { perfil: data ?? { id: usuarioId }, fallo: false }))),
    [usuarioId],
  );

  useEffect(() => {
    if (usuarioId) recargar();
  }, [usuarioId, recargar]);

  const guardar = useCallback(
    async (cambios) => {
      const { data, error } = await supabase.from('perfiles').update(cambios).eq('id', usuarioId).select(COLUMNAS).maybeSingle();
      if (error || !data) return false;
      setEstado({ perfil: data, fallo: false });
      return true;
    },
    [usuarioId],
  );

  return { ...estado, recargar, guardar };
}
