// Archivo: apps/web/app/api/auth/signup/route.js
//
//  - POST  crea una cuenta. Después el navegador inicia sesión por su cuenta: la contraseña
//    y la sesión no vuelven a pasar por aquí.
//
// Usa la clave de servicio porque Supabase limita los registros directos cuando no hay un
// servidor de correo propio. Los datos se validan con las mismas reglas que el formulario.

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@parkings/supabase-db';
import { leerRegistro, TIPOS_DE_VEHICULO, mensajeDeAcceso } from '../../../../src/lib/acceso';
import { clientIp, rateLimit } from '../../../../src/lib/rateLimit';
import { logSecurityEvent, serverError } from '../../../../src/lib/security';

export const runtime = 'nodejs';

const POR_HORA = { max: 10, windowMs: 60 * 60 * 1000 };
const fallo = (status, error, extra) => NextResponse.json({ success: false, error, ...extra }, { status });

export async function POST(request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[signup] falta SUPABASE_SERVICE_ROLE_KEY');
    return fallo(503, 'No podemos crear cuentas en este momento. Inténtalo más tarde.');
  }
  try {
    if (!rateLimit(`signup:${clientIp(request)}`, POR_HORA).ok) {
      logSecurityEvent(request, 'rate_limit', { accion: 'signup' });
      return fallo(429, 'Se crearon muchas cuentas desde tu conexión. Espera una hora.');
    }

    const { datos, errores } = leerRegistro(await request.json().catch(() => null));
    if (Object.keys(errores).length > 0) return fallo(400, Object.values(errores)[0], { errores });

    const { email, password, nombre, apellido, rol, telefono, empresa, tipo_vehiculo, patente } = datos;
    const admin = getServiceSupabase();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // sin servidor de correo no hay cómo confirmarlo: ver docs/SEGURIDAD.md
      user_metadata: { nombre, apellido, rol, terminos_aceptados: new Date().toISOString() },
    });
    if (error?.code === 'weak_password') return fallo(400, mensajeDeAcceso(error));
    if (error) {
      // No se dice si el correo ya tenía cuenta.
      console.error('[signup] createUser:', error.code, error.message);
      return fallo(400, 'No pudimos crear la cuenta con ese correo. Si ya tienes una, ingresa o recupera tu contraseña.');
    }

    const user_id = data.user.id;
    const perfil = { id: user_id, nombre: `${nombre} ${apellido}`, apellido, rol, telefono, tipo_vehiculo, empresa };
    const { error: sinPerfil } = await admin.from('perfiles').upsert(perfil, { onConflict: 'id' });
    if (sinPerfil) console.error('[signup] perfil:', sinPerfil.message);

    if (patente) {
      const vehiculo = { user_id, patente, marca: TIPOS_DE_VEHICULO[tipo_vehiculo] ?? 'Vehículo', modelo: '', color: '', es_principal: true };
      const { error: sinVehiculo } = await admin.from('vehiculos').insert(vehiculo);
      if (sinVehiculo) console.error('[signup] vehículo:', sinVehiculo.message);
    }
    return NextResponse.json({ success: true, user: { id: user_id, email, nombre, rol } }, { status: 201 });
  } catch (err) {
    return serverError(request, err);
  }
}
