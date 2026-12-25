// GET /api/avisos → { nombre, mensajes, reservas }
//
// Lo que muestra la barra de navegación, que se pide en todas las páginas: el nombre de la
// persona, sus mensajes sin leer y las reservas recibidas que esperan confirmación. RLS
// limita las filas a las suyas.

import { NextResponse } from 'next/server';
import { serverError } from '../../../src/lib/security';
import { getSesion } from '../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return NextResponse.json({ success: false, error: 'No autenticado.' }, { status: 401 });
    const { db, user } = sesion;

    const [perfil, chats, lugares] = await Promise.all([
      db.from('perfiles').select('nombre').eq('id', user.id).maybeSingle(),
      db.from('conversaciones').select('conductor_id, conductor_unread, arrendador_unread'),
      db.from('estacionamientos').select('id').eq('user_id', user.id),
    ]);
    if (chats.error || lugares.error) return serverError(request, chats.error ?? lugares.error);

    let reservas = 0;
    if (lugares.data.length) {
      const { data, error } = await db
        .from('reservas')
        .select('id')
        .in('estacionamiento_id', lugares.data.map((l) => l.id))
        .eq('estado', 'pendiente')
        .gt('fecha_fin', new Date().toISOString());
      if (error) return serverError(request, error);
      reservas = data.length;
    }
    const mensajes = chats.data.reduce((suma, c) => suma + (c.conductor_id === user.id ? c.conductor_unread : c.arrendador_unread), 0);
    return NextResponse.json({ success: true, data: { nombre: perfil.data?.nombre ?? null, mensajes, reservas } });
  } catch (error) {
    return serverError(request, error);
  }
}
