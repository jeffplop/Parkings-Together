import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';

/** Estacionamientos del anfitrión, también los ocultos. `lugares` es null hasta la primera respuesta. */
export function useMisLugares(usuarioId) {
  const [estado, setEstado] = useState({ lugares: null, fallo: false });

  const recargar = useCallback(
    () =>
      api.mapas.getMisEstacionamientos(usuarioId).then((res) => {
        const leidos = res.success && !res.degraded;
        setEstado((previo) => (leidos ? { lugares: res.data, fallo: false } : { ...previo, fallo: true }));
      }),
    [usuarioId],
  );

  useEffect(() => {
    recargar();
  }, [recargar]);

  /** Aplica cambios a uno en pantalla. Con null lo quita de la lista. */
  const cambiar = useCallback((id, cambios) => {
    setEstado((previo) => ({
      ...previo,
      lugares: previo.lugares.flatMap((l) => (l.id !== id ? l : cambios === null ? [] : { ...l, ...cambios })),
    }));
  }, []);

  return { ...estado, recargar, cambiar };
}
