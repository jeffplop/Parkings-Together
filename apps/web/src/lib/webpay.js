// Cliente REST de Webpay Plus (Transbank), sin dependencias.
//
// Flujo: se crea la transacción → la persona paga en el sitio de Transbank → vuelve a
// return_url → se confirma (commit). Referencia oficial:
// https://www.transbankdevelopers.cl/referencia/webpay
//
// Por defecto usa el ambiente de INTEGRACIÓN con las credenciales públicas de prueba
// (tarjetas de prueba, sin dinero real). Para cobrar de verdad se definen TBK_ENV=production,
// TBK_COMMERCE_CODE y TBK_API_KEY con los datos del comercio.

const INTEGRACION = {
  base: 'https://webpay3gint.transbank.cl',
  codigo: '597055555532',
  clave: '579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C',
};
const PRODUCCION = 'https://webpay3g.transbank.cl';
const RUTA = '/rswebpaytransaction/api/webpay/v1.2/transactions';
const ESPERA_MS = 12_000;
const ESPERA_ESTADO_MS = 6_000; // solo es una consulta, y a veces hay alguien mirando la pantalla

export function webpayIsProduction() {
  return process.env.TBK_ENV === 'production';
}

function configuracion() {
  // TRANSBANK_* son los nombres antiguos; se siguen aceptando.
  const codigo = process.env.TBK_COMMERCE_CODE || process.env.TRANSBANK_COMMERCE_CODE;
  const clave = process.env.TBK_API_KEY || process.env.TRANSBANK_API_KEY;
  if (webpayIsProduction()) {
    if (!codigo || !clave) throw new Error('Webpay en producción necesita TBK_COMMERCE_CODE y TBK_API_KEY.');
    return { base: PRODUCCION, codigo, clave };
  }
  return { base: INTEGRACION.base, codigo: codigo || INTEGRACION.codigo, clave: clave || INTEGRACION.clave };
}

async function llamar(operacion, metodo, sufijo = '', cuerpo) {
  const { base, codigo, clave } = configuracion();
  const res = await fetch(`${base}${RUTA}${sufijo}`, {
    method: metodo,
    headers: {
      'Tbk-Api-Key-Id': codigo,
      'Tbk-Api-Key-Secret': clave,
      'Content-Type': 'application/json',
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(operacion === 'status' ? ESPERA_ESTADO_MS : ESPERA_MS),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => '');
    const e = new Error(`Webpay ${operacion} ${res.status}: ${detalle.slice(0, 300)}`);
    e.status = res.status;
    throw e;
  }
  return res.json();
}

/**
 * Crea una transacción. Devuelve { token, url }: el navegador debe enviar un formulario
 * POST con token_ws=token a esa url.
 */
export function webpayCreate({ buyOrder, sessionId, amount, returnUrl }) {
  return llamar('create', 'POST', '', {
    buy_order: String(buyOrder).slice(0, 26),
    session_id: String(sessionId).slice(0, 61),
    amount: Math.round(Number(amount)),
    return_url: returnUrl,
  });
}

/** Confirma la transacción. Es el paso que cierra el pago: sin él no queda aprobado. */
export function webpayCommit(token) {
  return llamar('commit', 'PUT', `/${encodeURIComponent(token)}`);
}

/** Estado de una transacción, sin modificarla. Transbank lo guarda 7 días. */
export function webpayStatus(token) {
  return llamar('status', 'GET', `/${encodeURIComponent(token)}`);
}

/** Pide devolver el dinero de una transacción confirmada. Ver `webpayDevolver`. */
export function webpayRefund(token, amount) {
  return llamar('refund', 'POST', `/${encodeURIComponent(token)}/refunds`, { amount: Math.round(Number(amount)) });
}

/** El dinero ya volvió a la tarjeta. */
export const webpayDevuelto = (resultado) => ['REVERSED', 'NULLIFIED'].includes(resultado?.status);

/**
 * Devuelve el dinero y dice cómo: 'REVERSED' o 'NULLIFIED'. Falla si no se pudo. Se puede
 * repetir sin devolver de más: si ya estaba devuelto, lo reconoce.
 */
export async function webpayDevolver(token, amount) {
  try {
    const { type, response_code: codigo } = await webpayRefund(token, amount);
    // Una anulación puede contestar 200 y no haberse hecho: lo dice su código.
    if (type === 'REVERSED' || (type === 'NULLIFIED' && codigo === 0)) return type;
    throw new Error(`Webpay refund ${type}: código ${codigo}`);
  } catch (err) {
    // Pudo perderse la respuesta, o alguien la devolvió desde el portal: manda el estado.
    const estado = await webpayStatus(token).catch(() => null);
    if (webpayDevuelto(estado)) return estado.status;
    throw err;
  }
}

/** Transbank exige las dos condiciones para dar por aprobado un pago. */
export function webpayAprobado(resultado) {
  return resultado?.response_code === 0 && resultado?.status === 'AUTHORIZED';
}

/**
 * Confirma y devuelve el resultado, o null si no se pudo saber. Si la confirmación falla
 * (se cortó la red, o ya estaba confirmada) pregunta el estado antes de rendirse: dar por
 * rechazado un pago que sí se cobró es el peor error posible aquí.
 */
export async function webpayConfirmar(token) {
  try {
    return await webpayCommit(token);
  } catch (err) {
    console.error('[webpay] commit:', err.message);
  }
  try {
    const estado = await webpayStatus(token);
    // INITIALIZED = todavía sin confirmar: no se sabe cómo terminó.
    return estado?.status === 'INITIALIZED' ? null : estado;
  } catch (err) {
    console.error('[webpay] status:', err.message);
    return null;
  }
}

/**
 * Interpreta los parámetros con que Transbank devuelve a la persona:
 *   token_ws                                  terminó el formulario (aprobado o rechazado)
 *   TBK_TOKEN + TBK_ORDEN_COMPRA              apretó "Anular"
 *   token_ws + TBK_TOKEN + TBK_ORDEN_COMPRA   error en el formulario
 *   TBK_ORDEN_COMPRA                          se acabó el tiempo
 * Solo el primero se confirma.
 * @returns {{ tipo:'pagado'|'anulado'|'vencido'|'desconocido', token:string|null, orden:string|null }}
 */
export function interpretarRetorno({ token_ws: tokenWs, TBK_TOKEN: tbkToken, TBK_ORDEN_COMPRA: orden } = {}) {
  if (tbkToken) return { tipo: 'anulado', token: tbkToken, orden: orden || null };
  if (tokenWs) return { tipo: 'pagado', token: tokenWs, orden: null };
  if (orden) return { tipo: 'vencido', token: null, orden };
  return { tipo: 'desconocido', token: null, orden: null };
}
