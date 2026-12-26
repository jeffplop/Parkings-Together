// Identidad de quien hace la petición, para las rutas del servidor.

import { getServiceSupabase, getSupabaseWithToken } from '@parkings/supabase-db';

/** JWT de la cabecera `Authorization: Bearer …`, o null. */
export function getToken(request) {
  const cabecera = request.headers.get('authorization') || '';
  return cabecera.startsWith('Bearer ') ? cabecera.slice(7) : null;
}

/**
 * Usuario autenticado y un cliente que consulta en su nombre (con RLS activa).
 * Devuelve null si no hay token o si ya no es válido.
 */
export async function getSesion(request) {
  const token = getToken(request);
  if (!token) return null;
  const db = getSupabaseWithToken(token);
  const { data } = await db.auth.getUser();
  return data?.user ? { db, user: data.user } : null;
}

/**
 * Cliente para lo que el usuario no debe poder leer o cambiar por su cuenta: el
 * precio de una reserva, el estado de un pago, qué plazas tomaron otras personas.
 * Usa la clave de servicio, que ignora RLS: valida los permisos ANTES de llamarlo y
 * no devuelvas filas completas.
 *
 * Sin la clave usa el cliente recibido. Con sql/017 aplicado eso no alcanza: el mapa, las
 * reservas y los pagos necesitan la clave, también en desarrollo.
 */
export function clienteConfiable(db) {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? getServiceSupabase() : db;
}

/** Dirección pública de este despliegue (Vercel la informa en las cabeceras). */
export function origenDe(request) {
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  const protocolo = request.headers.get('x-forwarded-proto') || url.protocol.slice(0, -1);
  return `${protocolo}://${host}`;
}
