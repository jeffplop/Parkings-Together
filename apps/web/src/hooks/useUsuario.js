import { useEffect, useState } from 'react';
import { supabase } from '@parkings/supabase-db';

/**
 * Persona con sesión iniciada: undefined mientras se averigua, null si no hay sesión.
 *
 * Supabase avisa cada vez que renueva el token o se vuelve a la pestaña. Se conserva el
 * mismo objeto si es la misma persona, para no repetir todas las consultas de la página.
 * Aquí no se expone el token: `api` lo lee fresco en cada llamada.
 */
export function useUsuario() {
  const [usuario, setUsuario] = useState(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      setUsuario((actual) => (actual && actual.id === sesion?.user.id ? actual : sesion?.user ?? null));
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return usuario;
}
