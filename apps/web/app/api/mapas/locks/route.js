// Archivo: apps/web/app/api/mapas/locks/route.js
//
// Retención de una plaza por 5 minutos mientras la persona elige y paga, para que dos
// conductores no completen el formulario por el mismo lugar. Es una cortesía: lo que
// impide la doble reserva es la validación al crearla.
//
//  - GET ?estacionamientoId=  plazas retenidas ahora (solo el nombre, no por quién).
//  - POST { estacionamiento_id, spot_label }  retiene una plaza. Cada persona tiene una
//    sola a la vez: al elegir otra se suelta la anterior.
//  - DELETE ?lockId=  la suelta.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';
import { plazasDe } from '../../../../src/lib/reservas';
import { serverError } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RETENCION_MS = 5 * 60_000;
const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });
const enteroPositivo = (valor) => (Number.isInteger(Number(valor)) && Number(valor) > 0 ? Number(valor) : null);

export async function GET(request) {
  try {
    const id = enteroPositivo(new URL(request.url).searchParams.get('estacionamientoId'));
    if (!id) return fallo(400, 'Falta estacionamientoId');

    const { data, error } = await clienteConfiable(supabase)
      .from('spot_locks')
      .select('spot_label, expires_at')
      .eq('estacionamiento_id', id)
      .gt('expires_at', new Date().toISOString());
    if (error) return serverError(request, error);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function POST(request) {
  try {
    if (!rateLimit(`locks:${clientIp(request)}`, { max: 40, windowMs: 60_000 }).ok) {
      return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
    }
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');

    const { estacionamiento_id, spot_label } = (await request.json().catch(() => null)) ?? {};
    const id = enteroPositivo(estacionamiento_id);
    if (!id || !spot_label) return fallo(400, 'Faltan campos.');

    const { data: estacionamiento } = await sesion.db
      .from('estacionamientos')
      .select('total_spots, es_pmr')
      .eq('id', id)
      .maybeSingle();
    if (!estacionamiento) return fallo(404, 'Estacionamiento no encontrado.');
    if (!plazasDe(estacionamiento).some((p) => p.etiqueta === spot_label)) return fallo(400, 'Esa plaza no existe.');

    // Hay que borrar retenciones vencidas de otras personas: con el cliente del usuario
    // RLS lo impedía y una plaza podía quedar bloqueada para siempre.
    const bd = clienteConfiable(sesion.db);
    const ahora = new Date();
    await bd.from('spot_locks').delete().eq('estacionamiento_id', id).eq('spot_label', spot_label).lt('expires_at', ahora.toISOString());
    await bd.from('spot_locks').delete().eq('user_id', sesion.user.id);

    const { data: retencion, error } = await bd
      .from('spot_locks')
      .insert({
        estacionamiento_id: id,
        spot_label,
        user_id: sesion.user.id,
        expires_at: new Date(ahora.getTime() + RETENCION_MS).toISOString(),
      })
      .select('id')
      .single();
    if (error?.code === '23505') return fallo(409, 'Otra persona está eligiendo esta plaza.');
    if (error) return serverError(request, error);
    return NextResponse.json({ success: true, lockId: retencion.id }, { status: 201 });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function DELETE(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const lockId = new URL(request.url).searchParams.get('lockId');
    if (!lockId) return fallo(400, 'Falta lockId.');

    const { error } = await clienteConfiable(sesion.db).from('spot_locks').delete().eq('id', lockId).eq('user_id', sesion.user.id);
    if (error) return serverError(request, error);
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverError(request, err);
  }
}
