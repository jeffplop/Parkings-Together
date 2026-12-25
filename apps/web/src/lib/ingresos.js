// Lo que gana el anfitrión con las reservas que recibe.

import { splitAmount } from './fees';
import { rango } from './formato';

/** Se pagó y no se devolvió. Incluye las que el conductor canceló cuando ya no correspondía. */
export const estaPagada = (r) => r.pago === 'pagada';

/**
 * Reparto de una reserva pagada. El efectivo lo recibe entero, en persona. `comision` viene
 * del pago; si falta, se calcula con el plan actual.
 */
export function ingresoDe({ precio_total, medio, comision }, plan) {
  const total = Number(precio_total) || 0;
  const descuento = medio === 'efectivo' ? 0 : comision ?? splitAmount(total, plan).platformFee;
  return { total, comision: descuento, recibe: total - descuento };
}

const claveDeMes = (fecha) => {
  const d = new Date(fecha);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Una fila por mes con ingresos, del más reciente al más antiguo. `mes` es "2026-12". */
export function ingresosPorMes(reservas, plan) {
  const meses = new Map();
  for (const r of reservas.filter(estaPagada)) {
    const mes = claveDeMes(r.fecha_inicio);
    const fila = meses.get(mes) ?? { mes, reservas: 0, total: 0, comision: 0, recibe: 0 };
    const { total, comision, recibe } = ingresoDe(r, plan);
    meses.set(mes, { mes, reservas: fila.reservas + 1, total: fila.total + total, comision: fila.comision + comision, recibe: fila.recibe + recibe });
  }
  return [...meses.values()].sort((a, b) => b.mes.localeCompare(a.mes));
}

/**
 * Celda de una planilla. Un texto que empieza con = + - @ se ejecuta como fórmula en Excel, y
 * el nombre del conductor lo escribe otra persona: se antepone un apóstrofo.
 */
function celda(valor) {
  if (typeof valor === 'number') return String(valor);
  const texto = String(valor ?? '');
  return `"${(/^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto).replaceAll('"', '""')}"`;
}

/** Detalle de cada reserva pagada, listo para abrir en Excel en español (separado por ;). */
export function planillaDeIngresos(reservas, plan) {
  const filas = reservas.filter(estaPagada).map((r) => {
    const { total, comision, recibe } = ingresoDe(r, plan);
    const medio = r.medio === 'efectivo' ? 'Efectivo' : 'Tarjeta';
    return [rango(r.fecha_inicio, r.fecha_fin), r.estacionamiento?.nombre, r.spot_label, r.conductor, medio, total, comision, recibe];
  });
  const encabezado = ['Cuándo', 'Estacionamiento', 'Plaza', 'Conductor', 'Medio de pago', 'Total', 'Comisión', 'Recibes'];
  return [encabezado, ...filas].map((fila) => fila.map(celda).join(';')).join('\r\n');
}
