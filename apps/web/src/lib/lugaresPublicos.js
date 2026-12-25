// Lo que cualquiera puede ver de un estacionamiento. Solo para el servidor: cuenta las
// reservas y las notas con el cliente confiable y entrega nada más que los totales.
//
// Nunca sale la dirección ni el apellido del anfitrión: son casas de particulares. La
// dirección la ve quien tiene una reserva confirmada, en /api/reservas/manage.

import { supabase } from '@parkings/supabase-db';
import { conCuposLibres } from './disponibilidad';
import { distanciaKm } from './distancia';
import { nombreCorto } from './formato';
import { conNotaReal } from './resenas';
import { clienteConfiable } from './sesion';

/** Fila sin los datos privados. */
export function publico(fila) {
  const { direccion: _, ...lugar } = fila;
  return lugar.user_id ? { ...lugar, arrendador: nombreCorto(lugar.arrendador) } : lugar;
}

/** Filas listas para mostrar: sin datos privados, con cupos de ahora y su nota real. */
export async function prepararLugares(filas) {
  const bd = clienteConfiable(supabase);
  const [conCupos, conNota] = await Promise.all([conCuposLibres(bd, filas), conNotaReal(bd, filas)]);
  return conCupos.map((fila, i) => ({ ...publico(fila), rating: conNota[i].rating, reviews_count: conNota[i].reviews_count }));
}

/** Un estacionamiento, aunque esté desactivado; null si no existe. Lanza si falla la base. */
export async function leerLugar(id) {
  if (!/^\d{1,9}$/.test(String(id))) return null;
  const { data, error } = await supabase.from('estacionamientos').select('*').eq('id', Number(id)).maybeSingle();
  if (error) throw error;
  return data && (await prepararLugares([data]))[0];
}

/**
 * Filas publicadas a menos de `km` de un punto, de la más cercana a la más lejana.
 * @returns {Promise<{ filas: Array, error: object|null }>}
 */
export async function buscarCerca(lat, lng, km, { texto = null, comuna = null, pmr = null, precioMax = null } = {}) {
  const { data, error } = await supabase.rpc('buscar_estacionamientos_radio', {
    p_lat: lat,
    p_lng: lng,
    p_radio_km: km,
    p_q: texto,
    p_comuna: comuna,
    p_pmr: pmr,
    p_precio_max: precioMax,
    p_disponible: null, // los cupos se calculan después, contando también las reservas
  });
  // El radio se vuelve a aplicar aquí: hasta sql/017 la función compara grados con metros
  // y devuelve todo el país.
  const filas = (data ?? [])
    .map((p) => ({ ...p, km: distanciaKm(lat, lng, Number(p.lat), Number(p.lng)) }))
    .filter((p) => p.km <= km)
    .sort((a, b) => a.km - b.km);
  return { filas, error };
}
