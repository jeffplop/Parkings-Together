// Qué plazas están tomadas en un horario.
//
// Hay que ver las reservas de otras personas, así que estas funciones reciben el cliente
// confiable (`clienteConfiable`). Por eso devuelven solo nombres de plazas.

import { COLUMNAS_PAGO, estadoDePago, revisarPago } from './cobros';
import { ESTADOS_ACTIVOS, MINUTOS_PARA_PAGAR, plazasDe } from './reservas';

const MINUTO = 60_000;

/** Una reserva que empieza dentro de la próxima hora encuentra el lugar como está hoy. */
const llegaAhora = (inicio) => Date.parse(inicio) - Date.now() < 60 * MINUTO;

/**
 * Plazas de un estacionamiento con su estado en el horario pedido.
 * @param {object} bd               Cliente confiable.
 * @param {object} estacionamiento  Con id, total_spots, occupied_spots y es_pmr.
 * @param {{ inicio:string, fin:string, usuario?:string, excepto?:string }} pedido
 *        `usuario`: su propia retención no le bloquea la plaza.
 *        `excepto`: reserva que se está moviendo de horario.
 */
export async function plazasEnHorario(bd, estacionamiento, { inicio, fin, usuario, excepto }) {
  const [reservas, retenciones] = await Promise.all([
    bd
      .from('reservas')
      .select('id, spot_label')
      .eq('estacionamiento_id', estacionamiento.id)
      .in('estado', ESTADOS_ACTIVOS)
      .lt('fecha_inicio', fin)
      .gt('fecha_fin', inicio),
    bd
      .from('spot_locks')
      .select('spot_label, user_id')
      .eq('estacionamiento_id', estacionamiento.id)
      .gt('expires_at', new Date().toISOString()),
  ]);
  const error = reservas.error || retenciones.error;
  if (error) throw error;

  const otras = reservas.data.filter((r) => r.id !== excepto);
  const plazas = plazasDe(estacionamiento, {
    reservadas: new Set(otras.map((r) => r.spot_label)),
    retenidas: new Set(retenciones.data.filter((l) => l.user_id !== usuario).map((l) => l.spot_label)),
    llegaAhora: llegaAhora(inicio),
  });
  // Una reserva sin plaza asignada también ocupa cupo: si no alcanza para ella, no queda ninguna.
  const sinPlaza = otras.filter((r) => !r.spot_label).length;
  const libres = plazas.filter((p) => p.estado === 'libre').length;
  return libres > sinPlaza ? plazas : plazas.map((p) => (p.estado === 'libre' ? { ...p, estado: 'reservada' } : p));
}

/**
 * Agrega `libres` a cada estacionamiento: plazas disponibles ahora mismo, contando las que
 * el anfitrión marcó como ocupadas y las que están reservadas. Es null si no informó
 * cuántas tiene. Si no se pueden leer las reservas, usa solo lo que informó.
 */
export async function conCuposLibres(bd, lista) {
  const reservadas = new Map();
  try {
    const { data } = await bd
      .from('reservas')
      .select('estacionamiento_id, spot_label')
      .in('estacionamiento_id', lista.map((p) => p.id))
      .in('estado', ESTADOS_ACTIVOS)
      .lt('fecha_inicio', new Date(Date.now() + MINUTO).toISOString())
      .gt('fecha_fin', new Date().toISOString());
    for (const r of data ?? []) {
      reservadas.set(r.estacionamiento_id, (reservadas.get(r.estacionamiento_id) ?? new Set()).add(r.spot_label));
    }
  } catch (err) {
    console.error('[disponibilidad] sin reservas vigentes:', err?.message);
  }
  return lista.map((p) => ({
    ...p,
    libres: Number(p.total_spots) > 0 ? plazasDe(p, { reservadas: reservadas.get(p.id) }).filter((x) => x.estado === 'libre').length : null,
  }));
}

/**
 * Cancela las reservas que nadie pagó a tiempo, para que no bloqueen la plaza gratis.
 * No toca las que el anfitrión ya confirmó, las gratuitas, las que se pagan en efectivo
 * ni las que tienen un pago con tarjeta en curso o del que no se sabe cómo terminó.
 * @param {'estacionamiento_id'|'conductor_id'} columna
 * @param {Array} valores
 */
export async function liberarImpagas(bd, columna, valores) {
  const limite = new Date(Date.now() - MINUTOS_PARA_PAGAR * MINUTO).toISOString();
  const { data: vencidas, error } = await bd
    .from('reservas')
    .select('id')
    .in(columna, valores)
    .eq('estado', 'pendiente')
    .gt('precio_total', 0)
    .lt('created_at', limite)
    .gt('fecha_fin', new Date().toISOString()); // las que ya pasaron no bloquean nada
  if (error || !vencidas?.length) return 0;

  const ids = vencidas.map((r) => r.id);
  const { data: pagos, error: errorPagos } = await bd
    .from('payments')
    .select(COLUMNAS_PAGO)
    .in('reserva_id', ids)
    .in('status', ['completed', 'pending']);
  if (errorPagos) return 0; // sin saber si están pagadas, no se cancela ninguna

  const enPie = new Set();
  await Promise.all(
    pagos.map(async (p) => {
      const enCurso = p.provider === 'efectivo' || p.created_at > limite;
      // Un pago con tarjeta que quedó sin cerrar pudo cobrarse: se averigua antes de soltar la plaza.
      const final = enCurso ? p : await revisarPago(bd, p).catch(() => p);
      if (['completed', 'pending'].includes(estadoDePago(final))) enPie.add(p.reserva_id);
    }),
  );
  const liberar = ids.filter((id) => !enPie.has(id));
  if (liberar.length) {
    await bd.from('reservas').update({ estado: 'cancelada' }).in('id', liberar).eq('estado', 'pendiente');
  }
  return liberar.length;
}

/**
 * Da por terminadas las reservas confirmadas cuya hora ya pasó. Así el conductor puede
 * calificar aunque el anfitrión no haya vuelto a entrar. Mismos parámetros que
 * `liberarImpagas`.
 */
export async function cerrarTerminadas(bd, columna, valores) {
  await bd
    .from('reservas')
    .update({ estado: 'completada' })
    .in(columna, valores)
    .in('estado', ['confirmada', 'activa'])
    .lt('fecha_fin', new Date().toISOString());
}
