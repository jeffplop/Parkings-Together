// Cómo se muestra cada estado de una reserva y de su pago.

export const ESTADOS = Object.freeze({
  pendiente: { texto: 'Por confirmar', color: '#fbbf24', icono: 'fa-clock' },
  confirmada: { texto: 'Confirmada', color: '#60a5fa', icono: 'fa-circle-check' },
  activa: { texto: 'En curso', color: '#34d399', icono: 'fa-square-parking' },
  completada: { texto: 'Terminada', color: '#2dd4bf', icono: 'fa-flag-checkered' },
  cancelada: { texto: 'Cancelada', color: '#f87171', icono: 'fa-ban' },
  vencida: { texto: 'Vencida', color: '#94a3b8', icono: 'fa-hourglass-end' },
});

export const estadoReserva = (estado) => ESTADOS[estado] ?? ESTADOS.vencida;

/** Texto del pago. `pago` viene de la API: 'pagada' | 'efectivo' | 'devuelta' | null. */
export function textoPago({ pago, precio_total }) {
  if (pago === 'pagada') return 'Pagada';
  if (pago === 'efectivo') return 'Se paga al llegar';
  if (pago === 'devuelta') return 'Dinero devuelto';
  return Number(precio_total) > 0 ? 'Sin pagar' : 'Gratis';
}
