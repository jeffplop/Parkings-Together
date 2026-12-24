// apps/web/app/api/pagos/webpay/return/route.js
//
// A esta URL vuelve la persona desde Webpay (por GET o POST, según el ambiente).
// Confirma el pago y la lleva a la pantalla de resultado, que consulta el estado real:
// en la URL solo va el identificador del pago, nunca "pagado" ni el monto.

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@parkings/supabase-db';
import { abandonarPago, buscarPago, confirmarPago } from '../../../../../src/lib/cobros';
import { origenDe } from '../../../../../src/lib/sesion';
import { interpretarRetorno } from '../../../../../src/lib/webpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function leerParametros(request) {
  const parametros = Object.fromEntries(new URL(request.url).searchParams);
  if (request.method === 'POST') {
    const form = await request.formData().catch(() => null);
    if (form) Object.assign(parametros, Object.fromEntries(form));
  }
  return parametros;
}

async function volver(request) {
  const retorno = interpretarRetorno(await leerParametros(request));
  let pago = null;

  if (retorno.tipo !== 'desconocido') {
    try {
      const bd = getServiceSupabase();
      pago = await buscarPago(bd, retorno);
      if (!pago) console.error('[webpay/return] pago no registrado:', retorno.tipo);
      else if (retorno.tipo === 'pagado') await confirmarPago(bd, pago);
      else await abandonarPago(bd, pago, retorno.tipo);
    } catch (err) {
      // El pago sigue pendiente; la pantalla de resultado vuelve a preguntar por él.
      console.error('[webpay/return]', err.message);
    }
  }

  const destino = new URL('/pago/resultado', origenDe(request));
  if (pago) destino.searchParams.set('pago', pago.id);
  return NextResponse.redirect(destino, 303);
}

export const GET = volver;
export const POST = volver;
