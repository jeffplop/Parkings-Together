import { supabase } from '@parkings/supabase-db';

/**
 * Termina la sesión y vuelve al inicio con una carga completa: así no queda nada de la
 * cuenta en memoria.
 */
export async function salir(opciones) {
  await supabase.auth.signOut(opciones);
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign('/');
}
