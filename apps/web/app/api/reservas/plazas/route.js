// Archivo: apps/web/app/api/reservas/plazas/route.js
//
// GET ?parkingId=&inicio=&fin=  → plazas del estacionamiento y cuáles están libres en
// ese horario. Es público, como el mapa: solo devuelve nombres de plazas, nunca quién
// las reservó.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { liberarImpagas, plazasEnHorario } from '../../../../src/lib/disponibilidad';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';
import { validarVentanaReserva } from '../../../../src/lib/reservas';
import { serverError } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  try {
    if (!rateLimit(`plazas:${clientIp(request)}`, { max: 60, windowMs: 60_000 }).ok) {
      return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
    }
    const params = new URL(request.url).searchParams;
    const id = Number(params.get('parkingId'));
    const inicio = params.get('inicio');
    const fin = params.get('fin');
    if (!Number.isInteger(id) || id <= 0) return fallo(400, 'Falta parkingId.');
    const ventana = validarVentanaReserva(inicio, fin);
    if (!ventana.ok) return fallo(400, ventana.error);

    const { data: estacionamiento, error } = await supabase
      .from('estacionamientos')
      .select('id, total_spots, occupied_spots, es_pmr')
      .eq('id', id)
      .maybeSingle();
    if (error) return serverError(request, error);
    if (!estacionamiento) return fallo(404, 'Estacionamiento no encontrado.');

    const bd = clienteConfiable(supabase);
    const [sesion] = await Promise.all([getSesion(request), liberarImpagas(bd, { estacionamiento_id: id })]);
    const plazas = await plazasEnHorario(bd, estacionamiento, { inicio, fin, usuario: sesion?.user.id });

    return NextResponse.json({
      success: true,
      plazas,
      libres: plazas.filter((p) => p.estado === 'libre').length,
      total: plazas.length,
    });
  } catch (err) {
    return serverError(request, err);
  }
}
