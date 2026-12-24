// Transbank en memoria: reemplaza a `fetch` y recuerda el estado de cada transacción.
// `pagar(token)` hace lo que haría la persona en el formulario de Webpay.

export function crearTransbank() {
  const transacciones = new Map();
  const llamadas = [];
  const responder = (cuerpo, status = 200) => ({
    ok: status < 400,
    status,
    json: async () => cuerpo,
    text: async () => JSON.stringify(cuerpo),
  });
  const ver = (t) => ({ buy_order: t.buy_order, amount: t.amount, status: t.status, response_code: t.response_code, authorization_code: '1213' });

  const tbk = {
    transacciones,
    llamadas,
    /** Nombre de las operaciones que deben fallar por red: 'create' | 'commit' | 'status' | 'refund'. */
    caidas: new Set(),
    pagar(token, { rechazada = false } = {}) {
      transacciones.get(token).formulario = rechazada ? 'rechazada' : 'aprobada';
    },
    async fetch(url, { method, body }) {
      const [, token, extra] = new URL(url).pathname.match(/transactions(?:\/([^/]+))?(\/refunds)?$/);
      const operacion = extra ? 'refund' : { POST: 'create', PUT: 'commit', GET: 'status' }[method];
      llamadas.push(operacion);
      if (tbk.caidas.has(operacion)) throw new TypeError('fetch failed');

      if (operacion === 'create') {
        const datos = JSON.parse(body);
        const nuevo = `tok${transacciones.size + 1}`;
        transacciones.set(nuevo, { ...datos, status: 'INITIALIZED', formulario: null });
        return responder({ token: nuevo, url: 'https://webpay3gint.transbank.cl/webpayserver/initTransaction' });
      }
      const t = transacciones.get(token);
      if (!t) return responder({ error_message: 'Invalid token' }, 422);
      if (operacion === 'commit') {
        if (t.status !== 'INITIALIZED' || !t.formulario) return responder({ error_message: 'Transaction already locked by another process' }, 422);
        Object.assign(t, t.formulario === 'aprobada' ? { status: 'AUTHORIZED', response_code: 0 } : { status: 'FAILED', response_code: -1 });
      }
      if (operacion === 'refund') {
        if (t.status !== 'AUTHORIZED') return responder({ error_message: 'Invalid status' }, 422);
        t.status = 'REVERSED';
        t.devuelto = JSON.parse(body).amount;
        return responder({ type: 'REVERSED' });
      }
      return responder(ver(t));
    },
  };
  return tbk;
}
