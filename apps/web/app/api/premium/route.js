// Archivo: apps/web/app/api/premium/route.js
//
//  - GET   plan actual del usuario.
//  - POST { plan, ciclo }  cambia de plan. Todavía no hay cobro de suscripciones: la
//    activación es una demostración y deja de estar disponible cuando Webpay pasa a
//    producción, para que nadie obtenga gratis un plan de pago.

import { NextResponse } from 'next/server';
import { PLANES } from '../../../src/lib/planes';
import { serverError } from '../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../src/lib/sesion';
import { webpayIsProduction } from '../../../src/lib/webpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PLANES_VALIDOS = new Set(Object.values(PLANES).flat().map((p) => p.id));
const CICLOS_VALIDOS = ['mensual', 'anual'];
const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');

    const { data, error } = await sesion.db
      .from('perfiles')
      .select('plan, plan_ciclo, plan_desde, rol')
      .eq('id', sesion.user.id)
      .maybeSingle();
    if (error) return serverError(request, error);
    return NextResponse.json({ success: true, data: data ?? { plan: 'free' } });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function POST(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');

    const { plan, ciclo } = (await request.json().catch(() => null)) ?? {};
    if (!PLANES_VALIDOS.has(plan)) return fallo(400, 'Plan inválido.');
    if (plan !== 'free' && webpayIsProduction()) return fallo(409, 'Los planes de pago todavía no están a la venta.');
    const cicloFinal = CICLOS_VALIDOS.includes(ciclo) ? ciclo : 'mensual';

    // El plan no lo puede escribir el propio usuario: define su comisión.
    const { error } = await clienteConfiable(sesion.db)
      .from('perfiles')
      .update({ plan, plan_ciclo: cicloFinal, plan_desde: plan === 'free' ? null : new Date().toISOString() })
      .eq('id', sesion.user.id);
    if (error) return serverError(request, error);

    return NextResponse.json({
      success: true,
      data: { plan, ciclo: cicloFinal },
      message: plan === 'free' ? 'Plan cancelado. Volviste al plan gratuito.' : 'Plan activado (demostración, sin cobro).',
    });
  } catch (err) {
    return serverError(request, err);
  }
}
