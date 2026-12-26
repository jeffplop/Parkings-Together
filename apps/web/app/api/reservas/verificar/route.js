// Archivo: apps/web/app/api/reservas/verificar/route.js
//
// GET ?r=<id de la reserva>  → lo que necesita ver quien recibe el vehículo.
//
// Es la página a la que apunta el QR del comprobante. Quien tiene el id (un UUID al azar)
// ve si la reserva vale, para cuándo y en qué plaza; nunca datos de la persona. Al
// anfitrión con sesión iniciada se le agregan la patente y qué puede hacer.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { conEstadoDePago, leerPagos } from '../../../../src/lib/cobros';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';
import { estadoVisible } from '../../../../src/lib/reservas';
import { serverError } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  try {
    if (!rateLimit(`verificar:${clientIp(request)}`, { max: 30, windowMs: 60_000 }).ok) {
      return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
    }
    const id = new URL(request.url).searchParams.get('r') || '';
    if (!UUID.test(id)) return fallo(404, 'Este código no corresponde a ninguna reserva.');

    const sesion = await getSesion(request);
    const bd = clienteConfiable(sesion?.db ?? supabase);
    const { data, error } = await bd
      .from('reservas')
      .select('id, estado, fecha_inicio, fecha_fin, spot_label, precio_total, patente_registrada, estacionamiento:estacionamientos(nombre, comuna, user_id)')
      .eq('id', id)
      .maybeSingle();
    if (error) return serverError(request, error);
    if (!data) return fallo(404, 'Este código no corresponde a ninguna reserva.');

    const [{ pago, medio }] = conEstadoDePago([data], await leerPagos(bd, [data]));
    const anfitrion = Boolean(sesion) && data.estacionamiento?.user_id === sesion.user.id;
    return NextResponse.json({
      success: true,
      data: {
        codigo: data.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
        estado: estadoVisible(data),
        inicio: data.fecha_inicio,
        fin: data.fecha_fin,
        plaza: data.spot_label,
        estacionamiento: data.estacionamiento?.nombre ?? null,
        comuna: data.estacionamiento?.comuna ?? null,
        precio_total: data.precio_total,
        pago,
        medio,
        anfitrion,
        ...(anfitrion && { patente: data.patente_registrada }),
      },
    });
  } catch (err) {
    return serverError(request, err);
  }
}
