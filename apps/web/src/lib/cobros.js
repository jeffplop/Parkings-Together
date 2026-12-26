// Reglas de cobro de una reserva: cuánto se cobra, a quién, y qué pasa con el pago
// después. Las comparten todas las rutas de pago, para que ningún camino se salte una
// validación.
//
// Con la tarjeta se cumple siempre que:
//   · Se cobra solo si la reserva sigue en pie y vale lo mismo que al empezar a pagar.
//   · Un pago no se da por perdido sin preguntarle antes a Transbank.
//   · Lo que se cobró y la reserva ya no acepta, se devuelve. La deuda se anota antes de
//     pedir la devolución: si algo se corta en medio, queda a la vista y se reintenta.
//   · Una deuda anotada es definitiva: solo `reembolsar` vuelve a tocar ese pago.
//   · Cuál pago vale lo decide `conciliar`, que se llama después de guardar cualquier cambio. Si
//     el servidor se corta antes, `terminarPendientes` lo retoma al abrir la lista de reservas.
//
// `bd` es siempre el cliente confiable: el usuario no puede escribir sus propios pagos.

import { randomUUID } from 'node:crypto';
import { feeMetadata } from './fees';
import { ESTADOS_ACTIVOS, correspondeDevolucion } from './reservas';
import { webpayAprobado, webpayConfirmar, webpayDevolver, webpayDevuelto, webpayStatus } from './webpay';

export const MONTO_MAXIMO = 10_000_000; // tope de seguridad (CLP)

/** El formulario de Webpay dura 10 minutos como máximo (4 en producción). */
const WEBPAY_VENCE_MS = 15 * 60_000;
const vencio = (pago) => Date.now() - Date.parse(pago.created_at) > WEBPAY_VENCE_MS;

export const COLUMNAS_PAGO = 'id, reserva_id, amount, status, provider, transaction_id, metadata, created_at';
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

/** Pagos de una reserva que cuentan: los hechos y los que falta cerrar. */
async function pagosAbiertos(bd, reservaId) {
  const { data, error } = await bd
    .from('payments')
    .select(COLUMNAS_PAGO)
    .eq('reserva_id', reservaId)
    .in('status', ['completed', 'pending'])
    .order('id');
  if (error) throw error;
  return data;
}

/** Pago vigente de una reserva: el completado o, si no hay, el efectivo pendiente. */
export async function pagoVigente(bd, reservaId) {
  const pagos = await pagosAbiertos(bd, reservaId);
  return pagos.find((p) => p.status === 'completed') ?? pagos.find((p) => p.provider === 'efectivo') ?? null;
}

/** Comisión y monto para el anfitrión, según el plan que tiene al momento del cobro. */
async function reparto(bd, { reserva, monto }) {
  const { data: lugar } = await bd.from('estacionamientos').select('user_id').eq('id', reserva.estacionamiento_id).maybeSingle();
  const { data: perfil } = lugar?.user_id
    ? await bd.from('perfiles').select('plan').eq('id', lugar.user_id).maybeSingle()
    : { data: null };
  return feeMetadata(monto, perfil?.plan);
}

/** Una reserva que terminó mientras se pagaba también acepta el pago: la plaza se usó. */
const ACEPTAN_PAGO = [...ESTADOS_ACTIVOS, 'completada'];

async function leerReserva(bd, id) {
  const { data, error } = await bd.from('reservas').select('estado, precio_total').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

/** Por qué una reserva no acepta un pago de ese monto, o null si lo acepta. */
function noAcepta(reserva, monto) {
  if (!ACEPTAN_PAGO.includes(reserva?.estado)) return 'reserva_no_vigente';
  // Cambió la duración en otra pestaña, con Webpay abierto: pagaría el precio de antes.
  return Math.round(Number(reserva.precio_total)) === Number(monto) ? null : 'monto_cambiado';
}

/** Por qué `pago` ya no corresponde a su reserva, o null si todo sigue como al empezar. */
async function impedimento(bd, pago) {
  const motivo = noAcepta(await leerReserva(bd, pago.reserva_id), pago.amount);
  if (motivo) return motivo;
  const vigente = await pagoVigente(bd, pago.reserva_id);
  return vigente?.status === 'completed' && vigente.id !== pago.id ? 'reserva_ya_pagada' : null;
}

/**
 * Deja un solo pago completo por reserva, y por lo que ella vale ahora. Los demás se devuelven.
 *
 * Pagar, recibir el efectivo y mover la reserva pueden ocurrir a la vez. Cada uno guarda lo
 * suyo y después llama aquí: el último en guardar ve lo de todos y, como la regla es una sola,
 * si coinciden deciden lo mismo.
 * @param {string} [recien]  El pago que se acaba de completar.
 * @returns {Promise<{ vigente: object|null, devueltos: object[] }>}
 */
export async function conciliar(bd, reservaId, recien) {
  let completos = (await pagosAbiertos(bd, reservaId)).filter((p) => estadoDePago(p) === 'completed');
  if (!completos.length) return { vigente: null, devueltos: [] };
  const reserva = await leerReserva(bd, reservaId);
  // Si lo que ya estaba pagado se devuelve al cancelar lo decide `devolverPago`, según cuándo fue.
  if (reserva?.estado === 'cancelada') completos = completos.filter((p) => p.id === recien);
  const sirven = completos.filter((p) => !noAcepta(reserva, p.amount));
  // Se prefiere el efectivo: ya lo tiene el anfitrión, y no se puede devolver desde aquí.
  const vigente = sirven.find((p) => p.provider === 'efectivo') ?? sirven[0] ?? null;
  const devueltos = await Promise.all(
    completos.filter((p) => p !== vigente).map((p) => {
      const motivo = noAcepta(reserva, p.amount) ?? 'reserva_ya_pagada';
      return p.provider === 'efectivo' && motivo === 'monto_cambiado' ? reabrirEfectivo(bd, p) : reembolsar(bd, p, 'pending', { motivo });
    }),
  );
  if (vigente) await confirmarPagada(bd, vigente);
  return { vigente, devueltos };
}

/**
 * Concilia después de guardar algo. Si falla, eso no se pierde ni se informa como un error:
 * lo termina `terminarPendientes`.
 * @returns {Promise<{ vigente: object|null, devueltos: object[] }|null>} null si no se pudo.
 */
export async function intentarConciliar(bd, reservaId, recien) {
  try {
    return await conciliar(bd, reservaId, recien);
  } catch (err) {
    console.error('[pagos] sin conciliar', reservaId, err.message);
    return null;
  }
}

/** El anfitrión recibió el precio de antes: queda otra vez por cobrar, ahora con el nuevo. */
async function reabrirEfectivo(bd, pago) {
  const { error } = await bd.from('payments').update({ status: 'pending' }).eq('id', pago.id).eq('status', 'completed');
  if (error) throw error;
  return { ...pago, status: 'pending' };
}

/**
 * Una reserva pagada queda confirmada al instante: quien ya pagó no puede llegar sin saber
 * si tiene lugar. El anfitrión todavía puede cancelarla, y entonces se devuelve todo.
 */
async function confirmarPagada(bd, pago) {
  const { error } = await bd
    .from('reservas')
    .update({ estado: 'confirmada' })
    .eq('id', pago.reserva_id)
    .in('estado', ['pendiente', 'confirmada']) // aunque ya lo esté: si la están moviendo, tiene que notarse
    .eq('precio_total', Number(pago.amount)); // pudo moverse en este instante
  if (error) console.error('[pagos] pagada sin confirmar', pago.reserva_id, error.message);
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
  if (data.status === 'completed') await intentarConciliar(bd, cobro.reserva.id, data.id);
  return { pago: data, repetido: false };
}

const NADA_POR_COBRAR = 'Esta reserva no tiene un pago en efectivo por cobrar.';

/**
 * El anfitrión recibió el efectivo. Se anota lo que la reserva vale ahora: pudo cambiar de
 * duración después de elegir el medio de pago.
 * @returns {Promise<string|null>} Por qué no se anotó, o null si quedó anotado.
 */
export async function recibirEfectivo(bd, reserva) {
  const pago = await pagoVigente(bd, reserva.id);
  if (pago?.provider !== 'efectivo' || pago.status !== 'pending') return NADA_POR_COBRAR;
  const monto = Math.round(Number(reserva.precio_total));
  const { data, error } = await bd
    .from('payments')
    .update({ status: 'completed', amount: monto, metadata: { ...pago.metadata, ...(await reparto(bd, { reserva, monto })) } })
    .eq('id', pago.id)
    .eq('status', 'pending')
    .select('id');
  if (error?.code === DUPLICADO) return NADA_POR_COBRAR; // se pagó con tarjeta en este instante
  if (error) throw error;
  if (!data.length) return NADA_POR_COBRAR;
  const conciliado = await intentarConciliar(bd, reserva.id, pago.id);
  return conciliado && conciliado.vigente?.id !== pago.id ? 'Esta reserva cambió justo ahora. Revísala antes de recibir el efectivo.' : null;
}

// ── Con tarjeta ─────────────────────────────────────────────
// Estas funciones devuelven el pago como quedó guardado.

/** Se cobró y hay que devolverlo. */
const seDebe = ({ status, metadata }) => status !== 'refunded' && Boolean(metadata?.devolucion_pendiente);

/** Estado de un pago para mostrarlo: distingue un cobro que se debe devolver. */
export const estadoDePago = (pago) => (seDebe(pago) ? 'por_devolver' : pago.status);

/**
 * Guarda cómo va un pago pendiente. Si otro proceso ya lo cerró, o decidió devolverlo, manda
 * lo suyo.
 * @param {boolean} [sinVolver]  Tampoco lo toca si entretanto la persona volvió de Webpay.
 */
async function cerrar(bd, pago, status, detalle, sinVolver = false) {
  const cambio = bd
    .from('payments')
    .update({ status, metadata: { ...pago.metadata, ...detalle } })
    .eq('id', pago.id)
    .eq('status', 'pending')
    .is('metadata->>devolucion_pendiente', null);
  const { data, error } = await (sinVolver ? cambio.is('metadata->>volvio', null) : cambio).select(COLUMNAS_PAGO);
  if (error) throw error;
  if (data.length > 0) return data[0];
  const { data: actual, error: errorActual } = await bd.from('payments').select(COLUMNAS_PAGO).eq('id', pago.id).single();
  if (errorActual) throw errorActual;
  return actual;
}

/**
 * Devuelve el dinero de un cobro. Si no se puede ahora, la deuda queda anotada con la fecha
 * de la primera vez, y `revisarPago` vuelve a intentarlo.
 * @param {'pending'|'completed'} status  Cómo queda mientras se deba. Con 'pending' la
 *        reserva cuenta como no pagada.
 */
async function reembolsar(bd, pago, status, detalle) {
  const { devolucion_pendiente: desde = new Date().toISOString(), ...previa } = pago.metadata ?? {};
  // Si se cobró es que volvió de Webpay, aunque `pago` se haya leído un instante antes.
  const metadata = { ...previa, ...detalle, ...(status === 'pending' && { volvio: true }) };
  const guardar = async (cambios) => {
    const { error } = await bd.from('payments').update(cambios).eq('id', pago.id).neq('status', 'refunded');
    if (error) throw error;
    return { ...pago, ...cambios };
  };
  const conDeuda = await guardar({ status, metadata: { ...metadata, devolucion_pendiente: desde } });
  try {
    if (pago.provider === 'efectivo') throw new Error('el efectivo se devuelve en persona');
    const devolucion = pago.provider === 'webpay' ? await webpayDevolver(pago.transaction_id, pago.amount) : 'SIMULADA';
    return await guardar({ status: 'refunded', metadata: { ...metadata, devolucion } });
  } catch (err) {
    console.error('[pagos] devolución pendiente', pago.id, err.message);
    return conDeuda;
  }
}

async function guardarResultado(bd, pago, resultado) {
  const detalle = {
    authorization_code: resultado.authorization_code,
    payment_type_code: resultado.payment_type_code,
    response_code: resultado.response_code,
    card_last4: resultado.card_detail?.card_number,
  };
  if (webpayDevuelto(resultado)) return cerrar(bd, pago, 'refunded', { ...detalle, devolucion: resultado.status });
  if (!webpayAprobado(resultado)) return cerrar(bd, pago, 'failed', detalle);

  // El banco ya cobró: ese dinero paga la reserva, o se devuelve.
  const devolver = (motivo) => reembolsar(bd, pago, 'pending', { ...detalle, motivo });
  const motivo = await impedimento(bd, pago);
  if (motivo) return devolver(motivo);
  let cerrado;
  try {
    cerrado = await cerrar(bd, pago, 'completed', detalle);
  } catch (err) {
    if (err.code === DUPLICADO) return devolver('reserva_ya_pagada'); // pagó en dos pestañas a la vez
    throw err;
  }
  if (['refunded', 'por_devolver'].includes(estadoDePago(cerrado))) return cerrado; // ya lo decidió otro proceso
  if (cerrado.status !== 'completed') return devolver('cerrado_antes');
  const conciliado = await intentarConciliar(bd, pago.reserva_id, pago.id);
  return conciliado?.devueltos.find((p) => p.id === pago.id) ?? cerrado;
}

/**
 * Cierra un pago que no se hizo, después de comprobarlo en Transbank: dar por perdido uno
 * que sí se cobró es el peor error posible aquí. Si no contesta, sigue pendiente.
 */
async function descartar(bd, pago, status, motivo) {
  const volvio = Boolean(pago.metadata?.volvio);
  try {
    const resultado = await webpayStatus(pago.transaction_id);
    if (webpayAprobado(resultado) || webpayDevuelto(resultado)) return guardarResultado(bd, pago, resultado);
    // Volvió hace poco y sigue sin resolverse: el cobro puede estar haciéndose ahora mismo.
    if (volvio && resultado?.status === 'INITIALIZED' && !vencio(pago)) return pago;
  } catch (err) {
    console.error('[pagos] Webpay no dice cómo terminó', pago.id, err.message);
    // 404 o 422: ya no la reconoce, porque guarda el estado 7 días. Si nunca se confirmó, no
    // hay nada que esperar; si se confirmó, hay que buscarla en el portal de Transbank.
    if (volvio || ![404, 422].includes(err.status)) return pago;
  }
  return cerrar(bd, pago, status, { motivo }, !volvio);
}

/**
 * Confirma un pago con tarjeta cuando la persona vuelve de Webpay.
 *
 * Antes de cobrar comprueba que siga teniendo sentido: si mientras tanto la reserva se
 * canceló, cambió de precio o se pagó por otra vía, no confirma y no hay cobro.
 */
export async function confirmarPago(bd, pago) {
  if (pago.status !== 'pending') return pago; // recargó la página
  const motivo = await impedimento(bd, pago);
  if (motivo) return descartar(bd, pago, 'failed', motivo);

  // Se anota antes de confirmar: desde aquí Transbank puede haber cobrado aunque se corte la
  // red, y `descartar` ya no lo cierra sin su respuesta.
  const anotado = await cerrar(bd, pago, 'pending', { volvio: true });
  if (estadoDePago(anotado) !== 'pending') return anotado;
  const resultado = await webpayConfirmar(pago.transaction_id);
  return resultado ? guardarResultado(bd, anotado, resultado) : anotado;
}

/** La persona anuló el pago en Webpay, o se le acabó el tiempo. */
export async function abandonarPago(bd, pago, motivo) {
  return pago.status === 'pending' ? descartar(bd, pago, motivo === 'vencido' ? 'expired' : 'failed', motivo) : pago;
}

/** Averigua cómo terminó un pago con tarjeta que quedó pendiente, y reintenta su devolución. */
export async function revisarPago(bd, pago) {
  if (pago.provider !== 'webpay') return pago;
  if (seDebe(pago)) return reembolsar(bd, pago, pago.status);
  if (pago.status !== 'pending') return pago;
  if (vencio(pago)) return descartar(bd, pago, 'expired', 'vencido');
  return pago.metadata?.volvio ? confirmarPago(bd, pago) : pago; // si no volvió, sigue en el formulario
}

/** Antes de cobrar o de mover la reserva: ¿alguno de los intentos anteriores la pagó? */
export async function yaEstaPagada(bd, reservaId) {
  await Promise.all((await pagosAbiertos(bd, reservaId)).map((p) => revisarPago(bd, p)));
  return Boolean((await conciliar(bd, reservaId)).vigente);
}

/**
 * Vuelve a preguntar por los pagos de una persona que quedaron sin respuesta, y por las
 * devoluciones que Transbank no alcanzó a hacer. Si vuelve a fallar, será la próxima vez.
 */
export async function revisarSinRespuesta(bd, usuarioId) {
  const suyos = (status) => bd.from('payments').select(COLUMNAS_PAGO).eq('user_id', usuarioId).eq('provider', 'webpay').eq('status', status);
  const respuestas = await Promise.all([
    suyos('pending').eq('metadata->>volvio', 'true'),
    suyos('completed').not('metadata->>devolucion_pendiente', 'is', null),
  ]);
  const revisiones = await Promise.allSettled(respuestas.flatMap((r) => r.data ?? []).map((p) => revisarPago(bd, p)));
  for (const r of revisiones) if (r.status === 'rejected') console.error('[pagos] sin revisar', r.reason?.message);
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
 * Qué pasa con el dinero cuando se cancela la reserva.
 * @param {boolean} corresponde  La política da derecho a la devolución.
 * @returns {Promise<'devuelta'|'pendiente'|'no_corresponde'|null>} null = no había un cobro.
 */
export async function devolverPago(bd, reservaId, corresponde) {
  const motivo = 'reserva_cancelada';
  const cierre = (p) => {
    if (p.status === 'completed') return p;
    return p.provider === 'webpay' ? descartar(bd, p, 'expired', motivo) : cerrar(bd, p, 'expired', { motivo });
  };
  let pagos = await Promise.all((await pagosAbiertos(bd, reservaId)).map(cierre));

  if (!corresponde && pagos.some((p) => p.status === 'completed')) return 'no_corresponde';
  pagos = await Promise.all(pagos.map((p) => (p.status === 'completed' ? reembolsar(bd, p, 'completed') : p)));
  // Se debe, o volvió de Webpay y todavía no se sabe si se cobró.
  if (pagos.some((p) => seDebe(p) || (p.status === 'pending' && p.metadata?.volvio))) return 'pendiente';
  return pagos.some((p) => p.status === 'refunded') ? 'devuelta' : null;
}

const LOTE = 100; // ids por consulta, para no armar una URL demasiado larga

/** Pagos hechos, por cobrar y devueltos de varias reservas. */
export async function leerPagos(bd, reservas) {
  const ids = reservas.map((r) => r.id);
  const lotes = [];
  for (let i = 0; i < ids.length; i += LOTE) lotes.push(ids.slice(i, i + LOTE));
  const respuestas = await Promise.all(
    lotes.map((lote) =>
      bd
        .from('payments')
        .select('id, reserva_id, amount, status, provider, metadata')
        .in('reserva_id', lote)
        .in('status', ['completed', 'pending', 'refunded']),
    ),
  );
  return respuestas.flatMap((r) => r.data || []);
}

/** ¿Se cortó el servidor justo después de guardar un pago, o de cancelar? */
function quedoAMedias(reserva, pagos) {
  const completos = pagos.filter((p) => p.reserva_id === reserva.id && estadoDePago(p) === 'completed');
  if (!completos.length) return false;
  // Cancelada a tiempo se devuelve siempre. Después depende de quién canceló, y eso ya no se sabe.
  if (reserva.estado === 'cancelada') return correspondeDevolucion(reserva, { cancelaElConductor: true }, Date.parse(reserva.updated_at));
  if (completos.length > 1) return true; // aunque ya haya terminado
  return ESTADOS_ACTIVOS.includes(reserva.estado) && (reserva.estado === 'pendiente' || Boolean(noAcepta(reserva, completos[0].amount)));
}

/**
 * Termina lo que quedó a medias en estas reservas.
 * @param {object[]} pagos  Los de `leerPagos`.
 * @returns {Promise<boolean>} true si algo cambió y hay que leer todo de nuevo.
 */
export async function terminarPendientes(bd, reservas, pagos) {
  const intentos = await Promise.allSettled(
    reservas.filter((r) => quedoAMedias(r, pagos)).map((r) => (r.estado === 'cancelada' ? devolverPago(bd, r.id, true) : conciliar(bd, r.id))),
  );
  for (const i of intentos) if (i.status === 'rejected') console.error('[pagos] sin terminar', i.reason?.message);
  return intentos.some((i) => i.status === 'fulfilled');
}

/**
 * Agrega a cada reserva `pago` ('pagada' | 'efectivo' | 'por_devolver' | 'devuelta' | null)
 * y `medio` ('webpay' | 'efectivo' | 'mock' | null).
 * @param {object[]} pagos  Los de `leerPagos`.
 * @param {boolean} [conComision]  Agrega `comision`, la que se descontó. Solo para el anfitrión.
 */
export function conEstadoDePago(reservas, pagos, conComision = false) {
  // Lo devuelto en una reserva que no se canceló fue un cobro que no le correspondía (cambió de
  // precio mientras se pagaba, o se pagó dos veces): no dice nada de cómo se paga ella.
  const canceladas = new Set(reservas.filter((r) => r.estado === 'cancelada').map((r) => r.id));
  const estadoDe = (p) => {
    const estado = estadoDePago(p);
    if (estado === 'completed') return 'pagada';
    if (estado === 'pending') return p.provider === 'efectivo' ? 'efectivo' : null;
    if (!canceladas.has(p.reserva_id)) return null;
    return estado === 'refunded' ? 'devuelta' : 'por_devolver';
  };
  const PRIORIDAD = [null, 'efectivo', 'devuelta', 'pagada', 'por_devolver'];
  const mejor = new Map();
  for (const p of pagos) {
    const pago = estadoDe(p);
    const actual = mejor.get(p.reserva_id)?.pago ?? null;
    if (PRIORIDAD.indexOf(pago) > PRIORIDAD.indexOf(actual)) {
      mejor.set(p.reserva_id, { pago, medio: p.provider, ...(conComision && { comision: p.metadata?.platform_fee }) });
    }
  }
  return reservas.map((r) => ({ ...r, ...(mejor.get(r.id) ?? { pago: null, medio: null }) }));
}
