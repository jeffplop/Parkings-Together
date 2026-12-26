// Reseñas públicas de un estacionamiento. Solo existen las de reservas terminadas: lo exige
// la base al calificar. Se leen con la función `obtener_resenas`, que no necesita la clave
// de servicio.

import { createHash } from 'node:crypto';
import { supabase } from '@parkings/supabase-db';
import { nombreCorto } from './formato';
import { clienteConfiable } from './sesion';

const ULTIMAS = 3;

export const SIN_RESENAS = Object.freeze({ total: 0, promedio: 0, distribucion: Object.freeze({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }) });

/** El id de la reserva abre su comprobante (es lo que lleva el QR): hacia afuera va otro. */
const idPublico = (reservaId) => createHash('sha256').update(String(reservaId)).digest('hex').slice(0, 32);

/** Lanza el error si la base no responde: "no hay reseñas" y "falló" son cosas distintas. */
export async function leerResenas(estacionamientoId) {
  const { data: filas, error } = await supabase.rpc('obtener_resenas', { p_estacionamiento_id: estacionamientoId });
  if (error) throw error;

  const resenas = (filas ?? []).map((r) => ({
    id: idPublico(r.id),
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

/** Las opiniones con comentario más recientes. Sin la clave de servicio RLS no deja leerlas: devuelve []. */
export async function leerUltimas() {
  const bd = clienteConfiable(supabase);
  const { data, error } = await bd
    .from('reservas')
    .select('id, calificacion, comentario, conductor_id, estacionamiento:estacionamientos(id, nombre, activo)')
    .gt('calificacion', 0)
    .order('calificada_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  const ultimas = data.filter((r) => r.comentario?.trim() && r.estacionamiento?.activo).slice(0, ULTIMAS);
  const { data: autores } = await bd.from('perfiles').select('id, nombre, apellido').in('id', ultimas.map((r) => r.conductor_id));
  return ultimas.map(({ id, calificacion, comentario, conductor_id: autor, estacionamiento: lugar }) => {
    const { nombre, apellido } = autores?.find((p) => p.id === autor) ?? {};
    return { id: idPublico(id), calificacion, comentario, autor: nombreCorto(nombre, apellido), lugar: { id: lugar.id, nombre: lugar.nombre } };
  });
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
