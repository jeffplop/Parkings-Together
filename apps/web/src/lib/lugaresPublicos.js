// Lo que cualquiera puede ver de un estacionamiento. Solo para el servidor: lee con el
// cliente confiable (sql/018 oculta la ubicación a los demás) y entrega filas `publico`.

import { supabase } from '@parkings/supabase-db';
import { conCuposLibres } from './disponibilidad';
import { distanciaKm } from './distancia';
import { publico } from './lugares';
import { conNotaReal } from './resenas';
import { clienteConfiable } from './sesion';

/** Holgura para buscar en la base: el punto que se publica puede quedar a 100 m del real. */
const HOLGURA_KM = 0.1;

/** Filas listas para mostrar: sin datos privados, con cupos de ahora y su nota real. */
export async function prepararLugares(filas) {
  const bd = clienteConfiable(supabase);
  const [conCupos, conNota] = await Promise.all([conCuposLibres(bd, filas), conNotaReal(bd, filas)]);
  return conCupos.map((fila, i) => ({ ...publico(fila), rating: conNota[i].rating, reviews_count: conNota[i].reviews_count }));
}

/** Un estacionamiento, aunque esté desactivado; null si no existe. Lanza si falla la base. */
export async function leerLugar(id) {
  if (!/^\d{1,9}$/.test(String(id))) return null;
  const { data, error } = await clienteConfiable(supabase).from('estacionamientos').select('*').eq('id', Number(id)).maybeSingle();
  if (error) throw error;
  return data && (await prepararLugares([data]))[0];
}

/**
 * Filas publicadas a menos de `km` de un punto, de la más cercana a la más lejana.
 * @returns {Promise<{ filas: Array, error: object|null }>}
 */
export async function buscarCerca(lat, lng, km, { texto = null, comuna = null, pmr = null, precioMax = null } = {}) {
  const { data, error } = await clienteConfiable(supabase).rpc('buscar_estacionamientos_radio', {
    p_lat: lat,
    p_lng: lng,
    p_radio_km: km + HOLGURA_KM,
    p_q: texto,
    p_comuna: comuna,
    p_pmr: pmr,
    p_precio_max: precioMax,
    p_disponible: null, // los cupos se calculan después, contando también las reservas
  });
  // El radio se vuelve a aplicar aquí. Hasta sql/017 la función compara grados con metros y
  // devuelve todo el país; y medir desde el punto real permitiría deducirlo.
  const filas = (data ?? [])
    .map(publico)
    .map((p) => ({ ...p, km: distanciaKm(lat, lng, Number(p.lat), Number(p.lng)) }))
    .filter((p) => p.km <= km)
    .sort((a, b) => a.km - b.km);
  return { filas, error };
}
