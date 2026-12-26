// Archivo: apps/web/app/api/resenas/route.js
//
// Reseñas públicas:
//  - GET ?estacionamiento_id=  las de un estacionamiento, con su resumen
//  - GET                       las últimas de todo el sitio, para la portada
//
// La carpeta se llama `resenas`, sin ñ, a propósito: con caracteres no ASCII, Vercel
// seguía sirviendo la versión anterior de la ruta después de desplegar.

import { NextResponse } from 'next/server';
import { leerResenas, leerUltimas, SIN_RESENAS } from '../../../src/lib/resenas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE = { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' } };

const fallo = (status, error) => NextResponse.json({ success: false, error, data: [], resumen: SIN_RESENAS }, { status });

export async function GET(request) {
  const pedido = new URL(request.url).searchParams.get('estacionamiento_id');
  const id = Number(pedido);
  if (pedido !== null && (!Number.isInteger(id) || id <= 0)) return fallo(400, 'Ese estacionamiento no existe.');
  try {
    if (pedido === null) return NextResponse.json({ success: true, data: await leerUltimas() }, CACHE);
    const { resenas, resumen } = await leerResenas(id);
    return NextResponse.json({ success: true, data: resenas, resumen }, CACHE);
  } catch (err) {
    console.error('[api:resenas]', err?.message || err);
    return fallo(503, 'No pudimos cargar las reseñas.');
  }
}
