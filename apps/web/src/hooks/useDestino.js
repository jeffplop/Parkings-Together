import { useCallback, useState } from 'react';
import { api, mensajeDeError } from '../lib/api';

/**
 * Buscador "¿A dónde vas?". Si hay una sola coincidencia va directo; si hay varias, las
 * ofrece. Solo consulta al enviar el formulario: así lo piden las reglas de Nominatim.
 */
export function useDestino(onElegir) {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState({ buscando: false, opciones: [], error: null });

  const elegir = useCallback(
    (lugar) => {
      setTexto(lugar.nombre);
      setEstado({ buscando: false, opciones: [], error: null });
      onElegir(lugar);
    },
    [onElegir],
  );

  const buscar = useCallback(
    async (consulta) => {
      const limpia = consulta.trim();
      setTexto(consulta);
      if (limpia.length < 3) return setEstado({ buscando: false, opciones: [], error: 'Escribe al menos 3 letras.' });
      setEstado({ buscando: true, opciones: [], error: null });
      const res = await api.mapas.buscarDireccion(limpia);
      if (!res.success) return setEstado({ buscando: false, opciones: [], error: mensajeDeError(res, 'No pudimos buscar esa dirección. Inténtalo de nuevo.') });
      if (res.data.length === 0) return setEstado({ buscando: false, opciones: [], error: 'No encontramos ese lugar. Prueba con la calle y la comuna.' });
      if (res.data.length === 1) return elegir(res.data[0]);
      return setEstado({ buscando: false, opciones: res.data, error: null });
    },
    [elegir],
  );

  return { texto, setTexto, ...estado, buscar, elegir };
}
