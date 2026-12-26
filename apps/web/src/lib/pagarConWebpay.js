import { api, mensajeDeError } from './api';

/**
 * Lleva a la persona a Webpay para pagar una reserva. Si resulta, el navegador abandona
 * la página y vuelve por /pago/resultado; si no, devuelve por qué.
 * @returns {Promise<{ ok:boolean, error?:string, pagada?:boolean }>}
 */
export async function pagarConWebpay(reservaId, monto) {
  const res = await api.pagos.iniciarWebpay(reservaId, monto);
  if (!res.success || !res.url || !res.token) {
    return {
      ok: false,
      pagada: Boolean(res.pagada),
      error: mensajeDeError(res, 'No pudimos conectar con Webpay. No se hizo ningún cobro.'),
    };
  }

  // Quien vuelve con «Atrás» encuentra la página como la dejó, esperando a Webpay. Se carga de
  // nuevo para que muestre cómo está la reserva ahora.
  window.addEventListener('pageshow', (e) => { if (e.persisted) window.location.reload(); });

  // Webpay exige llegar con un formulario POST, no con un enlace.
  const formulario = document.createElement('form');
  formulario.method = 'POST';
  formulario.action = res.url;
  const token = document.createElement('input');
  token.type = 'hidden';
  token.name = 'token_ws';
  token.value = res.token;
  formulario.append(token);
  document.body.append(formulario);
  formulario.submit();
  return { ok: true };
}
