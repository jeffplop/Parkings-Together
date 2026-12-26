// Fachada del navegador hacia las rutas de /api.
//
// Las rutas viven en este mismo despliegue y consultan Supabase desde el servidor, así
// que no hay direcciones que configurar. Ninguna llamada lanza excepciones: siempre
// devuelven un objeto con `success`, y `mensajeDeError` lo convierte en texto. Por eso
// `void api.x()` es seguro donde no hace falta esperar.

import { supabase } from '@parkings/supabase-db';

const LECTURA_MS = 8_000;
const ESCRITURA_MS = 20_000;

const LATENCIA = 'El servicio está experimentando latencia o no está disponible.';
/** El navegador dejó de esperar, pero el servidor puede haber terminado el trabajo. */
const SIN_CONFIRMAR = 'No recibimos respuesta a tiempo. Revisa si la operación quedó hecha antes de repetirla.';

/** JWT de la sesión, para que la base sepa quién hace la petición (RLS). */
async function cabeceras() {
  const base = { 'Content-Type': 'application/json' };
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) base.Authorization = `Bearer ${data.session.access_token}`;
  } catch {
    // Sin sesión legible se consulta como visitante.
  }
  return base;
}

/**
 * Hace la petición con un límite de tiempo que incluye leer la sesión.
 * Si falla, conserva lo que respondió el servidor y agrega el código en `status`.
 *
 * Las lecturas públicas van sin la sesión: con ella, la CDN no puede reutilizar respuestas.
 */
async function pedir(url, { method = 'GET', body, publica = false, limite = method === 'GET' ? LECTURA_MS : ESCRITURA_MS } = {}) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), limite);
  try {
    const headers = publica ? {} : await cabeceras();
    control.signal.throwIfAborted();
    const respuesta = await fetch(url, {
      method,
      headers,
      signal: control.signal,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const datos = await respuesta.json().catch(() => null);
    if (respuesta.ok) return datos ?? { success: true, data: [] };
    return {
      ...datos,
      success: false,
      status: respuesta.status,
      error: datos?.error || `HTTP Error: ${respuesta.status}`,
      data: [],
    };
  } catch (error) {
    if (process.env.NODE_ENV === 'development') console.error(`[api] ${method} ${url}`, error.message);
    return {
      success: false,
      error: true,
      message: method === 'GET' ? LATENCIA : SIN_CONFIRMAR,
      data: [],
      fallback: true,
    };
  } finally {
    clearTimeout(reloj);
  }
}

/** Texto en español para mostrarle a la persona cuando una llamada falló. */
export function mensajeDeError(res, porDefecto = 'No pudimos completar la operación. Inténtalo de nuevo.') {
  if (typeof res?.error === 'string' && !res.error.startsWith('HTTP Error')) return res.error;
  return res?.message === SIN_CONFIRMAR ? SIN_CONFIRMAR : porDefecto;
}

/** `?a=1&b=2` sin los filtros vacíos. */
function consulta(parametros) {
  const llenos = Object.entries(parametros).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return `?${new URLSearchParams(llenos)}`;
}

const PUBLICA = { publica: true };

const MAPAS = '/api/mapas/search';
const GEOCODIFICAR = '/api/mapas/geocodificar';
const RETENCIONES = '/api/mapas/locks';
const RESERVAS = '/api/reservas';
const GESTION = '/api/reservas/manage';
const PAGOS = '/api/pagos';
const FAVORITOS = '/api/favoritos';
const CONVERSACIONES = '/api/chat/conversaciones';
const MENSAJES = '/api/chat/mensajes';
const PREMIUM = '/api/premium';
const AVISOS = '/api/avisos';

const gestionar = (action, reserva_id, datos) =>
  pedir(GESTION, { method: 'PATCH', body: { action, reserva_id, ...datos } });

export const api = {
  /** Mensajes sin leer y reservas por confirmar: { mensajes, reservas }. */
  avisos: () => pedir(AVISOS),
  mapas: {
    getMisEstacionamientos: (userId) => pedir(`${MAPAS}?userId=${userId}`),
    /** Filtros combinables: q, region, comuna, pmr, disponible, precioMin, precioMax, lat, lng, radius. */
    buscar: (filtros = {}) => pedir(`${MAPAS}${consulta(filtros)}`, PUBLICA),
    /** Lugares de Chile que coinciden con un texto. Consultar solo al enviar el formulario. */
    buscarDireccion: (q) => pedir(`${GEOCODIFICAR}${consulta({ q })}`, { ...PUBLICA, limite: ESCRITURA_MS }),
    direccionDe: (lat, lng) => pedir(`${GEOCODIFICAR}${consulta({ lat, lng })}`, { ...PUBLICA, limite: ESCRITURA_MS }),
    porId: (id) => pedir(`${MAPAS}${consulta({ id })}`, PUBLICA),
    resenas: (estacionamiento_id) => pedir(`/api/resenas${consulta({ estacionamiento_id })}`, PUBLICA),
    /** Las más recientes de todo el sitio, para la portada. */
    ultimasResenas: () => pedir('/api/resenas', PUBLICA),
    crearEstacionamiento: (datos) => pedir(MAPAS, { method: 'POST', body: datos }),
    eliminarEstacionamientos: (ids) => pedir(MAPAS, { method: 'DELETE', body: { ids } }),
    actualizarOcupacion: (id, occupied_spots) => pedir(MAPAS, { method: 'PATCH', body: { id, occupied_spots } }),
    actualizarEstacionamiento: (id, datos) => pedir(MAPAS, { method: 'PATCH', body: { action: 'updateFull', id, ...datos } }),
    toggleActivar: (id) => pedir(MAPAS, { method: 'PATCH', body: { action: 'toggleActivo', id } }),
    /** Precio por hora de los lugares cercanos: { sugerido, min, max, comparables }. */
    sugerirPrecio: (lat, lng) => pedir(`/api/precios/sugerencia${consulta({ lat, lng })}`, PUBLICA),
    /** Aparta una plaza por 5 minutos mientras se termina la reserva. */
    retener: (estacionamiento_id, spot_label) => pedir(RETENCIONES, { method: 'POST', body: { estacionamiento_id, spot_label } }),
    soltar: (lockId) => pedir(`${RETENCIONES}${consulta({ lockId })}`, { method: 'DELETE' }),
  },
  reservas: {
    verificarDisponibilidad: (parkingId) => pedir(`${RESERVAS}/reserve?parkingId=${parkingId}`),
    /** Plazas de un estacionamiento y cuáles están libres en ese horario (fechas ISO). */
    plazas: (parkingId, inicio, fin) => pedir(`${RESERVAS}/plazas${consulta({ parkingId, inicio, fin })}`),
    /** { parking_id, spot_label?, fecha_inicio?, fecha_fin?, duration_hours? } */
    crearReserva: (datos) => pedir(`${RESERVAS}/reserve`, { method: 'POST', body: datos }),
    /** scope: 'conductor' (las que hice) | 'arrendador' (las que recibí). */
    listar: (scope = 'conductor') => pedir(`${GESTION}?scope=${scope}`),
    /** Lo que muestra el código QR del comprobante. */
    verificar: (id) => pedir(`${RESERVAS}/verificar${consulta({ r: id })}`),
    confirmar: (id) => gestionar('confirmar', id),
    llegada: (id) => gestionar('llegada', id),
    /** `monto` es lo que decía el botón: si la reserva ya vale otra cosa, no se anota. */
    cobrado: (id, monto) => gestionar('cobrado', id, { monto }),
    completar: (id) => gestionar('completar', id),
    cancelar: (id) => gestionar('cancelar', id),
    reprogramar: (id, fecha_inicio, fecha_fin) => gestionar('reprogramar', id, { fecha_inicio, fecha_fin }),
    calificar: (id, calificacion, comentario, foto, editar) =>
      gestionar('calificar', id, {
        calificacion,
        comentario,
        ...(foto && { review_photo_url: foto }),
        ...(editar && { editar: true }),
      }),
  },
  pagos: {
    /** Deja la reserva para pagar en efectivo al llegar. */
    efectivo: (reserva_id) => pedir(PAGOS, { method: 'POST', body: { reserva_id, provider: 'efectivo' } }),
    estado: (id) => pedir(`${PAGOS}${consulta({ id })}`),
    /** Devuelve la dirección de Webpay. Para ir a pagar, usa `pagarConWebpay`. */
    iniciarWebpay: (reserva_id, amount) => pedir(`${PAGOS}/webpay/init`, { method: 'POST', body: { reserva_id, amount } }),
  },
  cuenta: {
    crear: (datos) => pedir('/api/auth/signup', { method: 'POST', body: datos }),
    /** Todo lo que se guarda de la persona. */
    datos: () => pedir('/api/cuenta'),
    /** Exige haber escrito la contraseña hace menos de 5 minutos. */
    cerrar: () => pedir('/api/cuenta', { method: 'DELETE' }),
  },
  premium: {
    estado: () => pedir(PREMIUM),
    suscribir: (plan, ciclo = 'mensual') => pedir(PREMIUM, { method: 'POST', body: { plan, ciclo } }),
  },
  favoritos: {
    listar: () => pedir(FAVORITOS),
    agregar: (estacionamiento_id) => pedir(FAVORITOS, { method: 'POST', body: { estacionamiento_id } }),
    quitar: (estacionamiento_id) => pedir(FAVORITOS, { method: 'DELETE', body: { estacionamiento_id } }),
  },
  chat: {
    conversaciones: () => pedir(CONVERSACIONES),
    /** Abre la conversación con el anfitrión de un estacionamiento, o recupera la que había. */
    iniciar: (estacionamiento_id) => pedir(CONVERSACIONES, { method: 'POST', body: { estacionamiento_id } }),
    /** Pedir los mensajes los marca como leídos. */
    mensajes: (conversacion_id) => pedir(`${MENSAJES}?conversacion_id=${conversacion_id}`),
    enviar: (conversacion_id, body) => pedir(MENSAJES, { method: 'POST', body: { conversacion_id, body } }),
  },
};
