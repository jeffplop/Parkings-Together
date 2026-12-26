// Derechos de la persona sobre sus datos: llevárselos y cerrar su cuenta.

import { CUENTA_CERRADA } from './formato';
import { ESTADOS_ACTIVOS } from './reservas';

const DEPOSITOS = ['avatars', 'parking-photos', 'review-photos'];
const FOTOS_POR_LOTE = 100;
const RETIRADO = 'Estacionamiento retirado';

/** Resultado de una consulta. Lanza si falló, para detener el cierre antes del paso final. */
async function hecho(consulta) {
  const { data, error } = await consulta;
  if (error) throw error;
  return data;
}

/**
 * Todo lo que la plataforma guarda de la persona.
 * @param {object} bd  Cliente confiable: cada consulta se limita aquí a las filas de `id`.
 */
export async function datosDe(bd, { id, email, created_at, user_metadata }) {
  const filas = (tabla, columna) => hecho(bd.from(tabla).select('*').eq(columna, id));
  const [perfil, vehiculos, favoritos, estacionamientos, reservas, pagos, mensajes] = await Promise.all([
    filas('perfiles', 'id'),
    filas('vehiculos', 'user_id'),
    filas('favoritos', 'user_id'),
    filas('estacionamientos', 'user_id'),
    filas('reservas', 'conductor_id'),
    filas('payments', 'user_id'),
    filas('mensajes', 'sender_id'),
  ]);
  const cuenta = { id, email, creada: created_at, terminos_aceptados: user_metadata?.terminos_aceptados ?? null };
  return { generado: new Date().toISOString(), cuenta, perfil: perfil[0] ?? null, vehiculos, favoritos, estacionamientos, reservas, pagos, mensajes_enviados: mensajes };
}

/** Reservas sin terminar, hechas o recibidas: hay alguien esperando esa plaza. */
async function reservasVigentes(bd, id, lugares) {
  const vigentes = (columna, valores) =>
    hecho(bd.from('reservas').select('id').in(columna, valores).in('estado', ESTADOS_ACTIVOS).gt('fecha_fin', new Date().toISOString()));
  const [hechas, recibidas] = await Promise.all([vigentes('conductor_id', [id]), lugares.length ? vigentes('estacionamiento_id', lugares) : []]);
  return hechas.length + recibidas.length;
}

async function borrarCarpeta(deposito, carpeta) {
  for (;;) {
    const fotos = await hecho(deposito.list(carpeta, { limit: FOTOS_POR_LOTE }));
    if (fotos.length === 0) return;
    await hecho(deposito.remove(fotos.map((f) => `${carpeta}/${f.name}`)));
    if (fotos.length < FOTOS_POR_LOTE) return;
  }
}

/** Dos decimales de latitud son cerca de un kilómetro: queda el sector, no la casa. */
const sector = (coordenada) => Math.round(Number(coordenada) * 100) / 100;

/**
 * Cierra una cuenta. Borra o vuelve anónimo lo que identifica a la persona y conserva lo que
 * también es de otros: las reservas, los pagos y las conversaciones, sin su nombre.
 *
 * Quitar el acceso es lo último y todos los pasos se pueden repetir: si uno falla, la
 * persona sigue pudiendo entrar y lo intenta de nuevo.
 *
 * @param {object} bd  Cliente con la clave de servicio.
 * @returns {Promise<{ vigentes: number }>}  Si hay reservas vigentes no cambia nada.
 */
export async function cerrarCuenta(bd, id) {
  const lugares = await hecho(bd.from('estacionamientos').select('id, lat, lng').eq('user_id', id));
  const vigentes = await reservasVigentes(bd, id, lugares.map((l) => l.id));
  if (vigentes > 0) return { vigentes };

  for (const { id: lugar, lat, lng } of lugares) {
    const anonimo = { activo: false, nombre: RETIRADO, arrendador: CUENTA_CERRADA, direccion: null, descripcion: null, photos: null, lat: sector(lat), lng: sector(lng) };
    await hecho(bd.from('estacionamientos').update(anonimo).eq('id', lugar));
  }
  await Promise.all([
    ...DEPOSITOS.map((nombre) => borrarCarpeta(bd.storage.from(nombre), id)),
    ...['vehiculos', 'favoritos', 'spot_locks'].map((tabla) => hecho(bd.from(tabla).delete().eq('user_id', id))),
    hecho(bd.from('reservas').update({ patente_registrada: null, review_photo_url: null }).eq('conductor_id', id)),
    hecho(bd.from('conversaciones').update({ conductor_nombre: CUENTA_CERRADA }).eq('conductor_id', id)),
    hecho(bd.from('conversaciones').update({ arrendador_nombre: CUENTA_CERRADA, estacionamiento_nombre: RETIRADO }).eq('arrendador_id', id)),
    hecho(bd.from('perfiles').update({ nombre: CUENTA_CERRADA, apellido: null, telefono: null, avatar_url: null, empresa: null, tipo_vehiculo: null, requiere_pmr: false }).eq('id', id)),
  ]);
  // Borrado lógico: Supabase elimina el correo, la contraseña y las sesiones, y deja la fila
  // vacía porque las reservas todavía apuntan a ella.
  await hecho(bd.auth.admin.deleteUser(id, true));
  return { vigentes: 0 };
}

/**
 * ¿La persona escribió su contraseña hace poco? Lo dice el propio token (`amr`), que ya
 * validó `getSesion`. Evita que alguien cierre la cuenta desde un teléfono prestado.
 */
export function ingresoReciente(token, minutos = 5) {
  try {
    const { amr = [] } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return amr.some((m) => m.method === 'password' && Date.now() / 1000 - m.timestamp < minutos * 60);
  } catch {
    return false;
  }
}
