// Reglas puras del dominio de reservas.
//
// Sin dependencias de red ni de React, para probarlas aisladas con Jest (mismo
// criterio que `pricing.js`). Las usan las rutas BFF (`/api/reservas/*`) como primera
// línea de validación, antes de invocar las RPC de PostgreSQL, y las pantallas.

import { calcTotal } from './pricing';

/** Estados en que una reserva ocupa su plaza. */
export const ESTADOS_ACTIVOS = Object.freeze(['pendiente', 'confirmada', 'activa']);

/** Pasado este tiempo, una reserva sin pagar deja libre la plaza. */
export const MINUTOS_PARA_PAGAR = 20;

/** Hasta cuándo puede cancelar el conductor y recuperar todo, contado desde el inicio. */
export const MINUTOS_DE_GRACIA = 15;

export const POLITICA_CANCELACION =
  `Puedes cancelar y recuperar el 100 % hasta ${MINUTOS_DE_GRACIA} minutos después de la hora de llegada. ` +
  'Si cancela el anfitrión, siempre se te devuelve todo.';

export const DIAS_MAXIMOS = 31;

/** Reservas por confirmar que puede tener una persona a la vez, para que no acapare plazas. */
export const MAX_SIN_CONFIRMAR = 5;

const MINUTO = 60_000;

/**
 * Valida la ventana temporal de una reserva / reprogramación.
 * Corrección DEF-03: la ruta aceptaba una ventana con término anterior al inicio.
 * @param {string} inicio  Fecha-hora ISO de inicio.
 * @param {string} fin     Fecha-hora ISO de término.
 * @param {number} [ahora] Marca de tiempo de referencia (ms). Por defecto, Date.now().
 * @returns {{ok:boolean, error?:string}}
 */
export function validarVentanaReserva(inicio, fin, ahora = Date.now()) {
  const ini = Date.parse(inicio);
  const f = Date.parse(fin);
  if (Number.isNaN(ini) || Number.isNaN(f)) {
    return { ok: false, error: 'Fechas de reserva inválidas.' };
  }
  if (f <= ini) {
    return { ok: false, error: 'La fecha de término debe ser posterior a la de inicio.' };
  }
  // Menos que eso se redondea a cero minutos, y saldría gratis.
  if (f - ini < MINUTO) return { ok: false, error: 'Una reserva dura al menos un minuto.' };
  // Tolerancia de 60 s por desfase de reloj cliente/servidor.
  if (ini < ahora - MINUTO) {
    return { ok: false, error: 'La reserva no puede comenzar en el pasado.' };
  }
  if (f - ini > DIAS_MAXIMOS * 24 * 60 * MINUTO) {
    return { ok: false, error: `Una reserva puede durar ${DIAS_MAXIMOS} días como máximo.` };
  }
  return { ok: true };
}

/**
 * Por qué quien reservó no puede mover su reserva a ese horario, o null si puede.
 * @param {{ fecha_inicio: string, fecha_fin: string, pagada: boolean }} pedido
 */
export function impedimentoParaMover(reserva, { fecha_inicio, fecha_fin, pagada }, ahora = Date.now()) {
  if (!['pendiente', 'confirmada'].includes(reserva.estado)) return 'Solo se puede mover una reserva pendiente o confirmada.';
  // Moverla cuando ya empezó permitiría usar la plaza y después cancelar con devolución.
  if (Date.parse(reserva.fecha_inicio) <= ahora) return 'Solo se puede mover una reserva que no ha empezado.';
  const mismaDuracion = duracionEnMinutos(fecha_inicio, fecha_fin) === duracionEnMinutos(reserva.fecha_inicio, reserva.fecha_fin);
  return pagada && !mismaDuracion
    ? 'Esta reserva ya está pagada: puedes cambiar la hora, pero no la duración. Para eso, cancélala y reserva de nuevo.'
    : null;
}

/**
 * Determina si una reserva puede ser calificada por el conductor.
 * Corrección DEF-04: la ruta permitía calificar una reserva aún no completada.
 * Regla de negocio: solo se califica una reserva COMPLETADA y no calificada antes,
 * salvo que el conductor pida expresamente editar su reseña.
 * @param {{estado?:string, calificacion?:number|null}|null} reserva
 * @param {{editar?:boolean}} [opciones]
 * @returns {{ok:boolean, error?:string}}
 */
export function puedeCalificar(reserva, { editar = false } = {}) {
  if (!reserva) {
    return { ok: false, error: 'Reserva no encontrada.' };
  }
  if (reserva.estado !== 'completada') {
    return { ok: false, error: 'Solo se puede calificar una reserva completada.' };
  }
  if (reserva.calificacion != null && !editar) {
    return { ok: false, error: 'Esta reserva ya fue calificada.' };
  }
  return { ok: true };
}

/**
 * Estado que se le muestra a la persona. La base no cambia sola una reserva cuando pasa su
 * hora: seguiría diciendo "pendiente" o "confirmada" para siempre.
 */
export function estadoVisible({ estado, fecha_fin }, ahora = Date.now()) {
  if (!ESTADOS_ACTIVOS.includes(estado) || !(Date.parse(fecha_fin) < ahora)) return estado;
  return estado === 'pendiente' ? 'vencida' : 'completada';
}

/** ¿Se puede reservar con tanta anticipación? `dias` sale de `diasDeAnticipacion(plan)`. */
export function validarAnticipacion(inicio, dias, ahora = Date.now()) {
  if (Date.parse(inicio) <= ahora + dias * 24 * 60 * MINUTO) return { ok: true };
  return { ok: false, error: `Con tu plan puedes reservar hasta con ${dias} días de anticipación.` };
}

/** Hasta cuándo puede cancelar quien reservó y recuperar todo. */
const finDeLaGracia = ({ fecha_inicio }) => Date.parse(fecha_inicio) + MINUTOS_DE_GRACIA * MINUTO;

/** ¿Se devuelve el dinero si se cancela ahora? Ver POLITICA_CANCELACION. */
export function correspondeDevolucion(reserva, { cancelaElConductor }, ahora = Date.now()) {
  return !cancelaElConductor || ahora <= finDeLaGracia(reserva);
}

/**
 * ¿Se puede registrar la llegada del auto? Solo de una reserva confirmada, desde 15 minutos antes:
 * con más tiempo se podría usar la plaza y después cancelar con devolución.
 */
export function puedeLlegar({ estado, fecha_inicio }, ahora = Date.now()) {
  return estado === 'confirmada' && Date.parse(fecha_inicio) - ahora <= MINUTOS_DE_GRACIA * MINUTO;
}

/**
 * Por qué todavía no se puede dar por terminada, o null si ya se puede. El anfitrión, mientras se
 * pueda cancelar con devolución, no: dejaría a quien pagó sin esa opción. El conductor, cuando
 * pasa la hora: si no, podría dejar una reseña sin haber ido.
 */
export function impedimentoParaTerminar(reserva, { esAnfitrion }, ahora = Date.now()) {
  if (!esAnfitrion) return Date.parse(reserva.fecha_fin) > ahora ? 'Podrás darla por terminada cuando pase la hora de salida.' : null;
  return ahora <= finDeLaGracia(reserva) ? `Podrás darla por terminada desde ${MINUTOS_DE_GRACIA} minutos después de la hora de llegada.` : null;
}

/** Momento en que se libera una reserva sin pagar, o null si no corresponde. */
export function limiteDePago(reserva) {
  if (reserva.estado !== 'pendiente' || reserva.pago || !(Number(reserva.precio_total) > 0)) return null;
  return new Date(Date.parse(reserva.created_at) + MINUTOS_PARA_PAGAR * MINUTO);
}

/**
 * Una fecha que mandó el navegador, en ISO, o null si no sirve. Solo texto: el número 2027 es un año
 * para `Date.parse` y unos milisegundos para `new Date`.
 */
export const leerFecha = (valor) => (typeof valor === 'string' && !Number.isNaN(Date.parse(valor)) ? new Date(valor).toISOString() : null);

/** Duración en minutos enteros, que es como se cobra. */
export const duracionEnMinutos = (inicio, fin) => Math.round((Date.parse(fin) - Date.parse(inicio)) / MINUTO);

/**
 * Precio de una reserva según las tarifas del estacionamiento. Es el mismo cálculo
 * que ve el conductor antes de pagar: la pantalla y el servidor no pueden diferir.
 */
export function precioReserva(inicio, fin, tarifas) {
  const minutos = duracionEnMinutos(inicio, fin);
  return minutos > 0 ? calcTotal(0, 0, minutos, tarifas) : 0;
}

/**
 * Patente sin guiones ni espacios ("ab-cd 12" → "ABCD12"). Devuelve null si viene vacía y
 * undefined si no parece una patente.
 */
export function leerPatente(texto) {
  const limpia = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!limpia) return null;
  return limpia.length >= 4 && limpia.length <= 8 ? limpia : undefined;
}

/** Nombre de la plaza número `i` (desde 0): A1…A6, B1…B6, … Z6, AA1… */
export function etiquetaPlaza(i) {
  let fila = Math.floor(i / 6);
  let letras = '';
  do {
    letras = String.fromCharCode(65 + (fila % 26)) + letras;
    fila = Math.floor(fila / 26) - 1;
  } while (fila >= 0);
  return `${letras}${(i % 6) + 1}`;
}

/**
 * Plazas de un estacionamiento con su estado: 'libre' | 'reservada' | 'retenida' (otra
 * persona la está eligiendo) | 'no_disponible'.
 *
 * Las dos últimas son accesibles si el lugar es PMR. El anfitrión informa cuántas plazas
 * tiene ocupadas, no cuáles: por convención son las últimas que no son accesibles, y
 * solo cuentan para quien llega ahora.
 *
 * @param {{ total_spots?:number, occupied_spots?:number, es_pmr?:boolean }} estacionamiento
 * @param {{ reservadas?:Set<string>, retenidas?:Set<string>, llegaAhora?:boolean }} [uso]
 */
export function plazasDe(estacionamiento = {}, { reservadas = new Set(), retenidas = new Set(), llegaAhora = true } = {}) {
  const total = Math.max(1, Number(estacionamiento.total_spots) || 1);
  const comunes = estacionamiento.es_pmr ? Math.max(0, total - 2) : total;
  const ocupadas = llegaAhora ? Math.max(0, Number(estacionamiento.occupied_spots) || 0) : 0;

  return Array.from({ length: total }, (_, i) => {
    const etiqueta = etiquetaPlaza(i);
    const pmr = i >= comunes;
    let estado = 'libre';
    if (reservadas.has(etiqueta)) estado = 'reservada';
    else if (!pmr && i >= comunes - ocupadas) estado = 'no_disponible';
    else if (retenidas.has(etiqueta)) estado = 'retenida';
    return { etiqueta, pmr, estado };
  });
}
