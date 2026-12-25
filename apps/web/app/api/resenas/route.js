// Archivo: apps/web/app/api/resenas/route.js
//
// Reseñas públicas de un estacionamiento: GET ?estacionamiento_id=
//
// La carpeta se llama `resenas`, sin ñ, a propósito: con caracteres no ASCII, Vercel
// seguía sirviendo la versión anterior de la ruta después de desplegar.

import { NextResponse } from 'next/server';
import { leerResenas, SIN_RESENAS } from '../../../src/lib/resenas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error) => NextResponse.json({ success: false, error, data: [], resumen: SIN_RESENAS }, { status });

export async function GET(request) {
  const id = Number(new URL(request.url).searchParams.get('estacionamiento_id'));
  if (!Number.isInteger(id) || id <= 0) return fallo(400, 'Falta el estacionamiento.');
  try {
    const { resenas, resumen } = await leerResenas(id);
    return NextResponse.json(
      { success: true, data: resenas, resumen },
      { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' } },
    );
  } catch (err) {
    console.error('[api:resenas]', err?.message || err);
    return fallo(503, 'No pudimos cargar las reseñas.');
  }
}
