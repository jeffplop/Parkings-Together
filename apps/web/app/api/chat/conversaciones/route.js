// Archivo: apps/web/app/api/chat/conversaciones/route.js
//
// Chat entre conductor y anfitrión.
//  - GET                           conversaciones de la persona, desde su punto de vista
//  - POST { estacionamiento_id }   abre la conversación con el anfitrión, o la recupera

import { NextResponse } from 'next/server';
import { nombreCorto } from '../../../../src/lib/formato';
import { rateLimit } from '../../../../src/lib/rateLimit';
import { errorDeRpc, logSecurityEvent, serverError } from '../../../../src/lib/security';
import { getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NUEVAS_POR_HORA = { max: 20, windowMs: 60 * 60 * 1000 };
const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

/** La misma fila vista por uno u otro: quién es la otra persona y qué falta leer. */
function vistaPor(usuarioId) {
  return (c) => {
    const conduce = c.conductor_id === usuarioId;
    return {
      id: c.id,
      estacionamiento_id: c.estacionamiento_id,
      estacionamiento_nombre: c.estacionamiento_nombre,
      otro_nombre: nombreCorto(conduce ? c.arrendador_nombre : c.conductor_nombre),
      soy: conduce ? 'conductor' : 'arrendador',
      last_message: c.last_message,
      last_message_at: c.last_message_at,
      unread: (conduce ? c.conductor_unread : c.arrendador_unread) || 0,
      visto: !(conduce ? c.arrendador_unread : c.conductor_unread),
    };
  };
}

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const { data, error } = await sesion.db.from('conversaciones').select('*').order('last_message_at', { ascending: false });
    if (error) return serverError(request, error);
    const lista = data.map(vistaPor(sesion.user.id));
    return NextResponse.json({ success: true, data: lista, totalUnread: lista.reduce((suma, c) => suma + c.unread, 0) });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function POST(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'Inicia sesión para escribir al anfitrión.');
    if (!rateLimit(`chat-nuevo:${sesion.user.id}`, NUEVAS_POR_HORA).ok) {
      logSecurityEvent(request, 'rate_limit', { accion: 'chat-nuevo' });
      return fallo(429, 'Abriste muchas conversaciones seguidas. Espera un rato.');
    }
    const cuerpo = await request.json().catch(() => null);
    const id = Number(cuerpo?.estacionamiento_id);
    if (!Number.isInteger(id) || id <= 0) return fallo(400, 'Falta el estacionamiento.');

    const { data, error } = await sesion.db.rpc('iniciar_conversacion', { p_estacionamiento_id: id });
    if (error) return errorDeRpc(request, error);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return serverError(request, err);
  }
}
