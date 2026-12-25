// Archivo: apps/web/app/api/cuenta/route.js
//
//  - GET     todos los datos de la persona, para descargarlos
//  - DELETE  cierra la cuenta. Exige haber escrito la contraseña hace menos de 5 minutos.

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@parkings/supabase-db';
import { cerrarCuenta, datosDe, ingresoReciente } from '../../../src/lib/cuenta';
import { rateLimit } from '../../../src/lib/rateLimit';
import { logSecurityEvent, serverError } from '../../../src/lib/security';
import { clienteConfiable, getSesion, getToken } from '../../../src/lib/sesion';
import { CONTACTO } from '../../../src/lib/sitio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POR_HORA = { max: 10, windowMs: 60 * 60 * 1000 };
const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

/** Sesión de quien pide, o la respuesta de error. */
async function entrar(request) {
  const sesion = await getSesion(request);
  if (!sesion) return { rechazo: fallo(401, 'No autenticado.') };
  if (!rateLimit(`cuenta:${sesion.user.id}`, POR_HORA).ok) return { rechazo: fallo(429, 'Hiciste muchos intentos seguidos. Prueba en una hora.') };
  return sesion;
}

export async function GET(request) {
  try {
    const { rechazo, db, user } = await entrar(request);
    if (rechazo) return rechazo;
    return NextResponse.json({ success: true, data: await datosDe(clienteConfiable(db), user) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return serverError(request, error);
  }
}

export async function DELETE(request) {
  try {
    const { rechazo, user } = await entrar(request);
    if (rechazo) return rechazo;
    if (!ingresoReciente(getToken(request))) return fallo(403, 'Escribe tu contraseña otra vez para cerrar la cuenta.');
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fallo(503, `Ahora no podemos cerrarla desde aquí. Escríbenos a ${CONTACTO}.`);

    const { vigentes } = await cerrarCuenta(getServiceSupabase(), user.id);
    if (vigentes > 0) return fallo(409, 'Tienes reservas sin terminar. Cancélalas o espera a que terminen para cerrar tu cuenta.');
    logSecurityEvent(request, 'cuenta_cerrada', { usuario: user.id });
    return NextResponse.json({ success: true });
  } catch (error) {
    return serverError(request, error);
  }
}
