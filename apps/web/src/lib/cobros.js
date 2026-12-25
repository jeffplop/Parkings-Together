// Reglas de cobro de una reserva: cuánto se cobra, a quién, y qué pasa con el pago
// después. Las comparten todas las rutas de pago, para que ningún camino se salte una
// validación.
//
// `bd` es siempre el cliente confiable: el usuario no puede escribir sus propios pagos.

import { randomUUID } from 'node:crypto';
import { feeMetadata } from './fees';
import { ESTADOS_ACTIVOS } from './reservas';
import { webpayAprobado, webpayConfirmar, webpayRefund, webpayStatus } from './webpay';

export const MONTO_MAXIMO = 10_000_000; // tope de seguridad (CLP)

/** El formulario de Webpay dura 10 minutos como máximo (4 en producción). */
const WEBPAY_VENCE_MS = 15 * 60_000;

const COLUMNAS_PAGO = 'id, reserva_id, amount, status, provider, transaction_id, metadata, created_at';
const DUPLICADO = '23505'; // ya hay un pago completado para esa reserva (sql/017)

const rechazo = (status, error, motivo) => ({ ok: false, status, error, motivo });

/**
 * Comprueba que `user` puede pagar la reserva y cuánto debe.
 *
 * El monto sale SIEMPRE de la reserva. El que manda la pantalla solo sirve para
 * detectar que mostraba un precio distinto y no cobrar algo que la persona no vio.
 *
 * @param {{ db: object, user: {id:string} }} sesion  Cliente con RLS del usuario.
 * @param {{ reserva_id?: string, amount?: number }} pedido
 */
export async function validarCobro({ db, user }, { reserva_id: reservaId, amount } = {}) {
  if (!reservaId) return rechazo(400, 'Falta la reserva que quieres pagar.');

  const { data: reserva, error } = await db
    .from('reservas')
    .select('id, conductor_id, precio_total, estado, estacionamiento_id')
    .eq('id', reservaId)
    .maybeSingle();

  // RLS oculta las reservas ajenas. Si no se ve, no se sigue: antes se continuaba sin
  // validar y se podía registrar un pago por cualquier monto sobre la reserva de otro.
  if (error || !reserva) return rechazo(404, 'Reserva no encontrada o sin acceso.', 'reserva_no_visible');

  // El dueño de la plaza sí puede ver la reserva, pero no es quien la paga.
  if (reserva.conductor_id !== user.id) {
    return rechazo(403, 'No puedes pagar una reserva que no es tuya.', 'reserva_ajena');
  }
  if (!ESTADOS_ACTIVOS.includes(reserva.estado)) {
    return rechazo(409, `Esta reserva está ${reserva.estado} y ya no se puede pagar.`);
  }

  const monto = Math.round(Number(reserva.precio_total));
  if (!Number.isFinite(monto) || monto <= 0) return rechazo(409, 'Esta reserva no tiene un monto por pagar.');
  if (monto > MONTO_MAXIMO) return rechazo(400, 'Monto fuera de rango.');
  if (amount != null && Math.round(Number(amount)) !== monto) {
    return rechazo(409, `El precio de esta reserva es $${monto.toLocaleString('es-CL')}. Revísalo antes de pagar.`, 'monto_distinto');
  }
  return { ok: true, reserva, monto };
}

/** Pago vigente de una reserva: el completado o, si no hay, el efectivo pendiente. */
export async function pagoVigente(bd, reservaId) {
  const { data, error } = await bd
    .from('payments')
    .select(COLUMNAS_PAGO)
    .eq('reserva_id', reservaId)
    .in('status', ['completed', 'pending']);
  if (error) throw error;
  return data.find((p) => p.status === 'completed') ?? data.find((p) => p.provider === 'efectivo') ?? null;
}

/** Comisión y monto para el anfitrión, según el plan que tiene al momento del cobro. */
async function reparto(bd, { reserva, monto }) {
  const { data: lugar } = await bd.from('estacionamientos').select('user_id').eq('id', reserva.estacionamiento_id).maybeSingle();
  const { data: perfil } = lugar?.user_id
    ? await bd.from('perfiles').select('plan').eq('id', lugar.user_id).maybeSingle()
    : { data: null };
  return feeMetadata(monto, perfil?.plan);
}

/**
 * Una reserva pagada queda confirmada al instante: quien ya pagó no puede llegar sin saber
 * si tiene lugar. El anfitrión todavía puede cancelarla, y entonces se devuelve todo.
 */
async function confirmarPagada(bd, reservaId) {
  const { error } = await bd.from('reservas').update({ estado: 'confirmada' }).eq('id', reservaId).eq('estado', 'pendiente');
  if (error) console.error('[pagos] pagada sin confirmar', reservaId, error.message);
}

/**
 * Guarda un pago nuevo. Si la reserva ya estaba pagada, devuelve ese pago.
 * @param {object} bd
 * @param {{ reserva:object, monto:number }} cobro  Lo que devolvió `validarCobro`.
 * @param {{ provider:string, status:string, transaction_id:string, metadata?:object }} detalle
 */
export async function registrarPago(bd, cobro, { metadata, ...detalle }) {
  const { data, error } = await bd
    .from('payments')
    .insert({
      ...detalle,
      reserva_id: cobro.reserva.id,
      user_id: cobro.reserva.conductor_id,
      amount: cobro.monto,
      metadata: { ...metadata, ...(await reparto(bd, cobro)) },
    })
    .select('id, transaction_id, status')
    .single();
  if (error?.code === DUPLICADO) {
    const { id, transaction_id, status } = await pagoVigente(bd, cobro.reserva.id);
    return { pago: { id, transaction_id, status }, repetido: true };
  }
  if (error) throw error;
  if (data.status === 'completed') await confirmarPagada(bd, cobro.reserva.id);
  return { pago: data, repetido: false };
}

/** Cierra un pago pendiente. Si otro proceso ya lo cerró, no cambia nada. */
async function cerrar(bd, pago, status, detalle) {
  const { error } = await bd
    .from('payments')
    .update({ status, metadata: { ...pago.metadata, ...detalle } })
    .eq('id', pago.id)
    .eq('status', 'pending');
  if (error) throw error;
  return status;
}

async function guardarResultado(bd, pago, resultado) {
  const detalle = {
    authorization_code: resultado.authorization_code,
    payment_type_code: resultado.payment_type_code,
    response_code: resultado.response_code,
    card_last4: resultado.card_detail?.card_number,
  };
  if (!webpayAprobado(resultado)) return cerrar(bd, pago, 'failed', detalle);
  try {
    await cerrar(bd, pago, 'completed', detalle);
    await confirmarPagada(bd, pago.reserva_id);
    return 'completed';
  } catch (err) {
    if (err.code !== DUPLICADO) throw err;
    // Pagó dos veces, en dos pestañas a la vez. Se devuelve el segundo cobro.
    await webpayRefund(pago.transaction_id, pago.amount);
    return cerrar(bd, pago, 'refunded', { ...detalle, motivo: 'pago_duplicado' });
  }
}

/**
 * Confirma un pago con tarjeta cuando la persona vuelve de Webpay.
 *
 * Antes de cobrar comprueba que siga teniendo sentido: si mientras tanto la reserva se
 * canceló o se pagó por otra vía, no confirma y no hay cobro.
 *
 * @returns {Promise<string>} Estado del pago. 'pending' = no se pudo saber el resultado.
 */
export async function confirmarPago(bd, pago) {
  if (pago.status !== 'pending') return pago.status; // recargó la página

  const { data: reserva, error } = await bd.from('reservas').select('estado').eq('id', pago.reserva_id).maybeSingle();
  if (error) throw error;
  if (!ESTADOS_ACTIVOS.includes(reserva?.estado)) return cerrar(bd, pago, 'failed', { motivo: 'reserva_no_vigente' });
  if ((await pagoVigente(bd, pago.reserva_id))?.status === 'completed') {
    return cerrar(bd, pago, 'failed', { motivo: 'reserva_ya_pagada' });
  }

  const resultado = await webpayConfirmar(pago.transaction_id);
  if (resultado) return guardarResultado(bd, pago, resultado);

  // Volvió de Webpay pero no se supo cómo terminó: `revisarPago` lo intenta de nuevo.
  await bd.from('payments').update({ metadata: { ...pago.metadata, volvio: true } }).eq('id', pago.id);
  return 'pending';
}

/** La persona anuló el pago en Webpay, o se le acabó el tiempo. */
export function abandonarPago(bd, pago, motivo) {
  return pago.status === 'pending'
    ? cerrar(bd, pago, motivo === 'vencido' ? 'expired' : 'failed', { motivo })
    : pago.status;
}

/** Pregunta a Transbank por un pago con tarjeta que quedó pendiente. */
export async function revisarPago(bd, pago) {
  if (pago.status !== 'pending' || pago.provider !== 'webpay') return pago.status;
  if (pago.metadata?.volvio) return confirmarPago(bd, pago);

  const estado = await webpayStatus(pago.transaction_id).catch(() => null);
  if (estado && estado.status !== 'INITIALIZED') return guardarResultado(bd, pago, estado);
  if (Date.now() - Date.parse(pago.created_at) > WEBPAY_VENCE_MS) return abandonarPago(bd, pago, 'vencido');
  return 'pending';
}

/** Antes de cobrar de nuevo: ¿alguno de los intentos anteriores sí se pagó? */
export async function yaEstaPagada(bd, reservaId) {
  if ((await pagoVigente(bd, reservaId))?.status === 'completed') return true;
  const { data, error } = await bd
    .from('payments')
    .select(COLUMNAS_PAGO)
    .eq('reserva_id', reservaId)
    .eq('provider', 'webpay')
    .eq('status', 'pending');
  if (error) throw error;
  const estados = await Promise.all(data.map((p) => revisarPago(bd, p)));
  return estados.includes('completed');
}

/** Busca el pago al que se refiere Webpay, por su token o por su orden de compra. */
export async function buscarPago(bd, { token, orden }) {
  const consulta = bd.from('payments').select(COLUMNAS_PAGO);
  const { data, error } = await (token
    ? consulta.eq('transaction_id', token)
    : consulta.eq('metadata->>buy_order', orden)
  ).maybeSingle();
  if (error) throw error;
  return data;
}

/** Orden de compra para Webpay: única, imposible de adivinar y de 26 caracteres. */
export const nuevaOrden = () => `PT${randomUUID().replace(/-/g, '').slice(0, 24)}`;

/**
 * Qué pasa con el pago cuando se cancela la reserva.
 * @returns {Promise<'devuelta'|'pendiente'|'no_corresponde'|null>} null = no había un cobro.
 */
export async function devolverPago(bd, reservaId, corresponde) {
  const pago = await pagoVigente(bd, reservaId);
  if (pago?.status !== 'completed') {
    await bd.from('payments').update({ status: 'expired' }).eq('reserva_id', reservaId).eq('status', 'pending');
    return null;
  }
  if (!corresponde) return 'no_corresponde';

  const anotar = (cambios, detalle) =>
    bd.from('payments').update({ ...cambios, metadata: { ...pago.metadata, ...detalle } }).eq('id', pago.id);
  try {
    if (pago.provider === 'efectivo') throw new Error('el efectivo se devuelve en persona');
    const devolucion = pago.provider === 'webpay' ? await webpayRefund(pago.transaction_id, pago.amount) : null;
    await anotar({ status: 'refunded' }, { devolucion: devolucion?.type ?? 'SIMULADA' });
    return 'devuelta';
  } catch (err) {
    // La reserva ya se canceló: el dinero se debe. Queda anotado para resolverlo a mano.
    console.error('[pagos] devolución pendiente', pago.id, err.message);
    await anotar({}, { devolucion_pendiente: new Date().toISOString() });
    return 'pendiente';
  }
}

const LOTE = 100; // ids por consulta, para no armar una URL demasiado larga

/**
 * Agrega a cada reserva `pago` ('pagada' | 'efectivo' | 'por_devolver' | 'devuelta' | null)
 * y `medio` ('webpay' | 'efectivo' | 'mock' | null).
 * @param {boolean} [conComision]  Agrega `comision`, la que se descontó. Solo para el anfitrión.
 */
export async function conEstadoDePago(bd, reservas, conComision = false) {
  const ids = reservas.map((r) => r.id);
  const lotes = [];
  for (let i = 0; i < ids.length; i += LOTE) lotes.push(ids.slice(i, i + LOTE));

  const respuestas = await Promise.all(
    lotes.map((lote) =>
      bd
        .from('payments')
        .select('reserva_id, status, provider, metadata')
        .in('reserva_id', lote)
        .in('status', ['completed', 'pending', 'refunded']),
    ),
  );
  const estadoDe = ({ status, provider, metadata }) => {
    if (status === 'completed') return metadata?.devolucion_pendiente ? 'por_devolver' : 'pagada';
    if (status === 'refunded') return 'devuelta';
    return provider === 'efectivo' ? 'efectivo' : null;
  };
  const PRIORIDAD = [null, 'efectivo', 'devuelta', 'pagada', 'por_devolver'];
  const mejor = new Map();
  for (const p of respuestas.flatMap((r) => r.data || [])) {
    const pago = estadoDe(p);
    const actual = mejor.get(p.reserva_id)?.pago ?? null;
    if (PRIORIDAD.indexOf(pago) > PRIORIDAD.indexOf(actual)) {
      mejor.set(p.reserva_id, { pago, medio: p.provider, ...(conComision && { comision: p.metadata?.platform_fee }) });
    }
  }
  return reservas.map((r) => ({ ...r, ...(mejor.get(r.id) ?? { pago: null, medio: null }) }));
}
