// Archivo: apps/web/app/api/pagos/route.js
//
//  - POST { reserva_id, amount?, provider? }  registra cómo se paga una reserva:
//      · efectivo → queda pendiente hasta que el anfitrión complete la reserva.
//      · mock     → pago simulado para demos; no existe si Webpay está en producción.
//    El pago con tarjeta necesita redirección y va por /api/pagos/webpay/init.
//  - GET ?id=<pago>  estado de un pago propio, y por qué si no se hizo. Si quedó sin
//    confirmar, se le vuelve a preguntar a Transbank.
//
// Las validaciones (de quién es la reserva, cuánto se debe) están en src/lib/cobros.js.

import { NextResponse } from 'next/server';
import { createCharge, isValidProvider } from '../../../src/lib/payments';
import { estadoDePago, pagoVigente, registrarPago, revisarPago, validarCobro } from '../../../src/lib/cobros';
import { rateLimit, clientIp } from '../../../src/lib/rateLimit';
import { logSecurityEvent, serverError } from '../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../src/lib/sesion';
import { webpayIsProduction } from '../../../src/lib/webpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function POST(request) {
  try {
    if (!rateLimit(`pagos:${clientIp(request)}`, { max: 30, windowMs: 60_000 }).ok) {
      logSecurityEvent(request, 'rate_limit', { bucket: 'pagos' });
      return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
    }

    const sesion = await getSesion(request);
    if (!sesion) {
      logSecurityEvent(request, 'unauthenticated', { bucket: 'pagos' });
      return fallo(401, 'No autenticado.');
    }

    const body = await request.json().catch(() => null);
    if (!body) return fallo(400, 'Cuerpo de la petición inválido.');
    const { provider = 'efectivo' } = body;

    if (!isValidProvider(provider)) return fallo(400, 'Proveedor de pago no soportado.');
    if (provider === 'webpay') return fallo(400, 'El pago con tarjeta se inicia en /api/pagos/webpay/init.');
    if (provider === 'mock' && webpayIsProduction()) {
      logSecurityEvent(request, 'forbidden', { bucket: 'pagos', reason: 'mock_en_produccion', user: sesion.user.id });
      return fallo(403, 'El pago simulado solo existe en el ambiente de prueba.');
    }

    const cobro = await validarCobro(sesion, body);
    if (!cobro.ok) {
      if (cobro.motivo) logSecurityEvent(request, 'access_denied', { bucket: 'pagos', reason: cobro.motivo, user: sesion.user.id });
      return fallo(cobro.status, cobro.error);
    }

    const bd = clienteConfiable(sesion.db);
    const previo = await pagoVigente(bd, cobro.reserva.id);
    if (previo && (previo.status === 'completed' || provider === 'efectivo')) {
      const { id, transaction_id, status } = previo;
      return NextResponse.json({ success: true, payment: { id, transaction_id, status }, idempotent: true });
    }

    const cargo = await createCharge(provider, { amount: cobro.monto });
    const { pago, repetido } = await registrarPago(bd, cobro, {
      provider,
      status: cargo.status,
      transaction_id: cargo.transactionId,
      metadata: cargo.raw,
    });
    return NextResponse.json({ success: true, payment: pago, ...(repetido && { idempotent: true }) }, { status: repetido ? 200 : 201 });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');

    const id = new URL(request.url).searchParams.get('id');
    if (!id) return fallo(400, 'Falta el id del pago.');

    const { data: pago, error } = await sesion.db
      .from('payments')
      .select('id, user_id, reserva_id, amount, status, provider, transaction_id, metadata, created_at')
      .eq('id', id)
      .eq('user_id', sesion.user.id)
      .maybeSingle();
    if (error || !pago) return fallo(404, 'Pago no encontrado.');

    const final = await revisarPago(clienteConfiable(sesion.db), pago);
    return NextResponse.json({
      success: true,
      data: {
        estado: estadoDePago(final),
        motivo: final.metadata?.motivo ?? null,
        monto: Number(pago.amount),
        proveedor: pago.provider,
        reserva_id: pago.reserva_id,
      },
    });
  } catch (err) {
    return serverError(request, err);
  }
}
