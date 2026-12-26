import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/** Reseñas de un estacionamiento: { cargando, error, resenas, resumen, reintentar }. */
export function useResenas(id) {
  const [respuesta, setRespuesta] = useState({ id: null });
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    void api.mapas.resenas(id).then((res) => {
      if (vigente) setRespuesta({ id, ...res });
    });
    return () => { vigente = false; };
  }, [id, intento]);

  const cargando = respuesta.id !== id;
  return {
    cargando,
    error: !cargando && !respuesta.success,
    resenas: cargando ? [] : respuesta.data,
    resumen: cargando ? null : respuesta.resumen,
    reintentar: () => {
      setRespuesta({ id: null });
      setIntento((n) => n + 1);
    },
  };
}
