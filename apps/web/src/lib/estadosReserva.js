// Cómo se muestra cada estado de una reserva y de su pago.

import { tiempoAproximado } from './formato';
import { ESTADOS_ACTIVOS, estadoVisible } from './reservas';

export const ESTADOS = Object.freeze({
  pendiente: { texto: 'Por confirmar', color: '#fbbf24', icono: 'fa-clock' },
  confirmada: { texto: 'Confirmada', color: '#60a5fa', icono: 'fa-circle-check' },
  activa: { texto: 'En curso', color: '#34d399', icono: 'fa-square-parking' },
  completada: { texto: 'Terminada', color: '#2dd4bf', icono: 'fa-flag-checkered' },
  cancelada: { texto: 'Cancelada', color: '#f87171', icono: 'fa-ban' },
  vencida: { texto: 'Vencida', color: '#94a3b8', icono: 'fa-hourglass-end' },
});

export const estadoReserva = (estado) => ESTADOS[estado] ?? ESTADOS.vencida;

/** Separa lo que viene (lo más próximo primero) de lo que ya pasó. */
export function separarReservas(reservas, ahora) {
  const vigentes = [];
  const historial = [];
  for (const r of reservas) (ESTADOS_ACTIVOS.includes(estadoVisible(r, ahora)) ? vigentes : historial).push(r);
  vigentes.sort((a, b) => Date.parse(a.fecha_inicio) - Date.parse(b.fecha_inicio));
  return { vigentes, historial };
}

/** El anfitrión tiene que aceptarla o rechazarla: ya está pagada, o se paga al llegar. */
export const esperaConfirmacion = (reserva, ahora) =>
  estadoVisible(reserva, ahora) === 'pendiente' && Boolean(reserva.pago || !(Number(reserva.precio_total) > 0));

/** Texto del pago. `pago` y `medio` vienen de la API (ver `conEstadoDePago`). */
export function textoPago({ pago, medio, precio_total }) {
  if (pago === 'pagada') return medio === 'efectivo' ? 'Pagada en efectivo' : 'Pagada';
  if (pago === 'efectivo') return 'Se paga al llegar';
  if (pago === 'devuelta') return 'Dinero devuelto';
  if (pago === 'por_devolver') return 'Devolución pendiente';
  return Number(precio_total) > 0 ? 'Sin pagar' : 'Gratis';
}

/** Lo próximo que pasa en una reserva vigente: "Empieza en 2 h", "Quedan 35 min". */
export function momento({ estado, fecha_inicio, fecha_fin }, ahora = Date.now()) {
  if (!ESTADOS_ACTIVOS.includes(estado)) return null;
  const inicio = Date.parse(fecha_inicio);
  const fin = Date.parse(fecha_fin);
  if (ahora < inicio) return `Empieza en ${tiempoAproximado(inicio - ahora)}`;
  return ahora < fin ? `Quedan ${tiempoAproximado(fin - ahora)}` : null;
}
