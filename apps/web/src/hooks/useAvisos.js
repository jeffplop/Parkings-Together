import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '@parkings/supabase-db';
import { api } from '../lib/api';

const NADA = { nombre: null, mensajes: 0, reservas: 0 };

/**
 * El nombre de la persona y lo que espera su respuesta: mensajes sin leer y reservas
 * recibidas por confirmar. Se actualiza al cambiar de página y cuando algo cambia en la base.
 */
export function useAvisos(usuarioId) {
  const ruta = usePathname();
  const [avisos, setAvisos] = useState(NADA);

  const leer = useCallback(() => api.avisos().then((res) => { if (res.success) setAvisos(res.data); }), []);

  useEffect(() => {
    if (usuarioId) leer();
  }, [usuarioId, ruta, leer]);

  useEffect(() => {
    if (!usuarioId) return undefined;
    let espera;
    const pronto = () => {
      clearTimeout(espera);
      espera = setTimeout(leer, 800); // un mensaje o una reserva cambian varias filas seguidas
    };
    const canal = supabase
      .channel('avisos')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversaciones' }, pronto)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas' }, pronto)
      .subscribe();
    return () => {
      clearTimeout(espera);
      supabase.removeChannel(canal);
    };
  }, [usuarioId, leer]);

  return usuarioId ? avisos : NADA;
}
