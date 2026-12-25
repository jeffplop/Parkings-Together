// Reseñas públicas de un estacionamiento. Solo existen las de reservas terminadas: lo exige
// la base al calificar. Se leen con la función `obtener_resenas`, que no necesita la clave
// de servicio.

import { supabase } from '@parkings/supabase-db';
import { nombreCorto } from './formato';

export const SIN_RESENAS = Object.freeze({ total: 0, promedio: 0, distribucion: Object.freeze({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }) });

/** Lanza el error si la base no responde: "no hay reseñas" y "falló" son cosas distintas. */
export async function leerResenas(estacionamientoId) {
  const { data: filas, error } = await supabase.rpc('obtener_resenas', { p_estacionamiento_id: estacionamientoId });
  if (error) throw error;

  const resenas = (filas ?? []).map((r) => ({
    id: r.id,
    calificacion: r.calificacion,
    comentario: r.comentario,
    review_photo_url: r.review_photo_url,
    created_at: r.created_at,
    autor: nombreCorto(r.autor_nombre, r.autor_apellido),
    avatar_url: r.autor_avatar_url,
  }));
  const resumen = { ...SIN_RESENAS, distribucion: { ...SIN_RESENAS.distribucion } };
  for (const { calificacion } of resenas) {
    resumen.total += 1;
    resumen.promedio += calificacion;
    resumen.distribucion[calificacion] += 1;
  }
  if (resumen.total) resumen.promedio /= resumen.total;
  return { resenas, resumen };
}

/**
 * Reemplaza la nota guardada de cada estacionamiento por la que sale de sus reseñas. Los
 * datos de ejemplo traen notas inventadas; sin reseñas, la nota es 0 y no se muestra.
 * @param {object} bd  Cliente confiable: hay que leer reservas de otras personas.
 */
export async function conNotaReal(bd, lista) {
  const notas = new Map();
  const { data, error } = await bd
    .from('reservas')
    .select('estacionamiento_id, calificacion')
    .in('estacionamiento_id', lista.map((p) => p.id))
    .gt('calificacion', 0);
  if (error) console.error('[resenas] sin notas:', error.message);
  for (const { estacionamiento_id: id, calificacion } of data ?? []) notas.set(id, [...(notas.get(id) ?? []), calificacion]);
  return lista.map((p) => {
    const suyas = notas.get(p.id) ?? [];
    const promedio = suyas.reduce((suma, n) => suma + n, 0) / (suyas.length || 1);
    return { ...p, rating: Math.round(promedio * 10) / 10, reviews_count: suyas.length };
  });
}
