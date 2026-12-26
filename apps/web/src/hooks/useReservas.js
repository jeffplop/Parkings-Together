import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@parkings/supabase-db';
import { api } from '../lib/api';

/**
 * Reservas de la persona. Se vuelven a leer solas cuando alguna cambia en la base.
 * @param {string} [usuarioId]  Sin él no consulta.
 * @param {'conductor'|'arrendador'} scope  Las que hizo, o las que recibió.
 * @returns {{ reservas:Array|null, error:boolean, estacionamientos:number, recargar:Function }}
 *          `reservas` es null hasta la primera respuesta.
 */
export function useReservas(usuarioId, scope) {
  const [datos, setDatos] = useState({ reservas: null, error: false, estacionamientos: 0 });
  const ultimaLectura = useRef(0);

  const recargar = useCallback(async () => {
    const lectura = ++ultimaLectura.current;
    const res = await api.reservas.listar(scope);
    if (lectura !== ultimaLectura.current) return; // ya se pidió otra más nueva
    setDatos((previos) =>
      res.success
        ? { reservas: res.data, error: false, estacionamientos: res.estacionamientos ?? 0 }
        : { ...previos, error: true },
    );
  }, [scope]);

  useEffect(() => {
    if (!usuarioId) return undefined;
    recargar();
    let espera;
    const canal = supabase
      .channel(`reservas-${scope}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, () => {
        clearTimeout(espera);
        espera = setTimeout(recargar, 500); // una acción puede cambiar varias filas
      })
      .subscribe();
    return () => {
      clearTimeout(espera);
      supabase.removeChannel(canal);
    };
  }, [usuarioId, scope, recargar]);

  return { ...datos, recargar };
}
