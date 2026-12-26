// Archivo: apps/web/app/api/favoritos/route.js
//
// Favoritos de quien tiene la sesión iniciada. RLS limita lo que escribe a sus propias filas.
//  - GET                              con los datos de cada estacionamiento, también de los
//                                     que dejaron de publicarse: por eso no lee con la sesión
//  - POST   { estacionamiento_id }    agrega (repetirlo no da error)
//  - DELETE { estacionamiento_id }    quita

import { NextResponse } from 'next/server';
import { serverError } from '../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CAMPOS =
  'id, created_at, estacionamiento_id, estacionamiento:estacionamientos(id, nombre, comuna, precio_hora, price_per_minute, price_per_day, es_pmr, rating, reviews_count, activo)';

const fallo = (status, error) => NextResponse.json({ success: false, error, data: [] }, { status });

/** Ejecuta `accion` con la sesión y, si hace falta, el estacionamiento que viene en el cuerpo. */
async function conSesion(request, accion, conCuerpo = true) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'Inicia sesión para usar tus favoritos.');
    if (!conCuerpo) return await accion(sesion);
    const cuerpo = await request.json().catch(() => null);
    const id = Number(cuerpo?.estacionamiento_id);
    if (!Number.isInteger(id) || id <= 0) return fallo(400, 'Falta el estacionamiento.');
    return await accion(sesion, id);
  } catch (err) {
    return serverError(request, err, { data: [] });
  }
}

export async function GET(request) {
  return conSesion(
    request,
    async ({ db, user }) => {
      const { data, error } = await clienteConfiable(db).from('favoritos').select(CAMPOS).eq('user_id', user.id).order('created_at', { ascending: false });
      if (error) return serverError(request, error, { data: [] });
      return NextResponse.json({ success: true, data });
    },
    false,
  );
}

export async function POST(request) {
  return conSesion(request, async ({ db, user }, estacionamiento_id) => {
    // GET muestra el nombre de un lugar oculto a quien ya lo tenía: no basta con marcarlo ahora.
    const { data: lugar, error: errorLugar } = await db.from('estacionamientos').select('id').eq('id', estacionamiento_id).eq('activo', true).maybeSingle();
    if (errorLugar) return serverError(request, errorLugar, { data: [] });
    if (!lugar) return fallo(404, 'Ese estacionamiento ya no está publicado.');
    const { error } = await db
      .from('favoritos')
      .upsert({ user_id: user.id, estacionamiento_id }, { onConflict: 'user_id,estacionamiento_id', ignoreDuplicates: true });
    if (error?.code === '23503') return fallo(404, 'Ese estacionamiento ya no existe.');
    if (error) return serverError(request, error, { data: [] });
    return NextResponse.json({ success: true, data: { estacionamiento_id } }, { status: 201 });
  });
}

export async function DELETE(request) {
  return conSesion(request, async ({ db, user }, estacionamiento_id) => {
    const { error } = await db.from('favoritos').delete().eq('estacionamiento_id', estacionamiento_id).eq('user_id', user.id);
    if (error) return serverError(request, error, { data: [] });
    return NextResponse.json({ success: true });
  });
}
