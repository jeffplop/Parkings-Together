// Archivo: apps/web/app/api/chat/mensajes/route.js
//
//  - GET  ?conversacion_id=            últimos mensajes, y los marca como leídos
//  - POST { conversacion_id, body }    envía uno
//
// RLS y las RPC comprueban que la persona participa en la conversación.

import { NextResponse } from 'next/server';
import { rateLimit } from '../../../../src/lib/rateLimit';
import { errorDeRpc, logSecurityEvent, serverError } from '../../../../src/lib/security';
import { getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ULTIMOS = 200;
const LARGO_MAXIMO = 2000;
const POR_MINUTO = { max: 20, windowMs: 60_000 };
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const id = new URL(request.url).searchParams.get('conversacion_id') ?? '';
    if (!UUID.test(id)) return fallo(400, 'Conversación no válida.');

    const { data, error } = await sesion.db
      .from('mensajes')
      .select('id, sender_id, body, created_at')
      .eq('conversacion_id', id)
      .order('created_at', { ascending: false })
      .limit(ULTIMOS);
    if (error) return serverError(request, error);

    const { error: sinMarcar } = await sesion.db.rpc('marcar_leida', { p_conversacion_id: id });
    if (sinMarcar) console.error('[chat] no se marcó como leída:', sinMarcar.message);
    return NextResponse.json({ success: true, data: data.reverse(), me: sesion.user.id });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function POST(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const cuerpo = await request.json().catch(() => null);
    const texto = String(cuerpo?.body ?? '').trim();
    if (!UUID.test(cuerpo?.conversacion_id ?? '')) return fallo(400, 'Conversación no válida.');
    if (!texto || texto.length > LARGO_MAXIMO) return fallo(400, `El mensaje debe tener entre 1 y ${LARGO_MAXIMO} caracteres.`);
    if (!rateLimit(`chat:${sesion.user.id}`, POR_MINUTO).ok) {
      logSecurityEvent(request, 'rate_limit', { accion: 'chat' });
      return fallo(429, 'Estás enviando mensajes muy rápido. Espera un minuto.');
    }

    const { data, error } = await sesion.db.rpc('enviar_mensaje', { p_conversacion_id: cuerpo.conversacion_id, p_body: texto });
    if (error) return errorDeRpc(request, error);
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    return serverError(request, err);
  }
}
