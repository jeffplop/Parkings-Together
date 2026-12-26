// apps/web/app/api/pagos/webpay/init/route.js
//
// Inicia el pago de una reserva con Webpay Plus (Transbank): crea la transacción, la
// registra como pendiente y devuelve la URL + token para que el navegador vaya a pagar.
// La confirmación ocurre al volver, en /api/pagos/webpay/return.

import { NextResponse } from 'next/server';
import { nuevaOrden, registrarPago, validarCobro, yaEstaPagada } from '../../../../../src/lib/cobros';
import { rateLimit, clientIp } from '../../../../../src/lib/rateLimit';
import { logSecurityEvent, serverError } from '../../../../../src/lib/security';
import { clienteConfiable, getSesion, origenDe } from '../../../../../src/lib/sesion';
import { webpayCreate } from '../../../../../src/lib/webpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error, extra) => NextResponse.json({ success: false, error, ...extra }, { status });

export async function POST(request) {
  try {
    if (!rateLimit(`webpay:${clientIp(request)}`, { max: 15, windowMs: 60_000 }).ok) {
      logSecurityEvent(request, 'rate_limit', { bucket: 'webpay' });
      return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
    }

    const sesion = await getSesion(request);
    if (!sesion) {
      logSecurityEvent(request, 'unauthenticated', { bucket: 'webpay' });
      return fallo(401, 'No autenticado.');
    }

    const body = await request.json().catch(() => null);
    if (!body) return fallo(400, 'Cuerpo de la petición inválido.');

    const cobro = await validarCobro(sesion, body);
    if (!cobro.ok) {
      if (cobro.motivo) logSecurityEvent(request, 'access_denied', { bucket: 'webpay', reason: cobro.motivo, user: sesion.user.id });
      return fallo(cobro.status, cobro.error);
    }

    const bd = clienteConfiable(sesion.db);
    if (await yaEstaPagada(bd, cobro.reserva.id)) return fallo(409, 'Esta reserva ya está pagada.', { pagada: true });

    const orden = nuevaOrden();
    let tbk;
    try {
      tbk = await webpayCreate({
        buyOrder: orden,
        sessionId: orden, // a Transbank no se le manda nada que identifique a la persona
        amount: cobro.monto,
        returnUrl: `${origenDe(request)}/api/pagos/webpay/return`,
      });
    } catch (err) {
      console.error('[webpay/init]', err.message);
      return fallo(502, 'Webpay no está respondiendo. Tu plaza sigue reservada: intenta de nuevo o paga en efectivo.');
    }

    // Si esto falla no se entrega el token: nadie paga algo que no quedó registrado.
    await registrarPago(bd, cobro, {
      provider: 'webpay',
      status: 'pending',
      transaction_id: tbk.token,
      metadata: { buy_order: orden },
    });

    return NextResponse.json({ success: true, url: tbk.url, token: tbk.token });
  } catch (err) {
    return serverError(request, err);
  }
}
