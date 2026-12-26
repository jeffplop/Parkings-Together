// Archivo: apps/web/app/api/mapas/geocodificar/route.js
//
//  - GET ?q=            lugares de Chile que coinciden (para "¿a dónde vas?").
//  - GET ?lat=&lng=     dirección de un punto (para publicar una plaza).

import { NextResponse } from 'next/server';
import { buscarLugar, direccionDe } from '../../../../src/lib/geocodificador';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  if (!rateLimit(`geocodificar:${clientIp(request)}`, { max: 15, windowMs: 60_000 }).ok) {
    return fallo(429, 'Hiciste muchas búsquedas seguidas. Espera un minuto.');
  }
  const params = new URL(request.url).searchParams;
  const texto = params.get('q')?.trim();
  const lat = Number(params.get('lat') ?? Number.NaN);
  const lng = Number(params.get('lng') ?? Number.NaN);
  const esPunto = Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!esPunto && !(texto?.length >= 3 && texto.length <= 120)) return fallo(400, 'Escribe al menos 3 letras.');

  try {
    const data = esPunto ? await direccionDe(lat, lng) : await buscarLugar(texto);
    // Las direcciones no cambian de un día para otro: la CDN responde las repetidas.
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=604800' } });
  } catch (err) {
    console.error('[api:geocodificar]', err.message);
    return fallo(503, err.saturado ? 'Hay muchas búsquedas en curso. Prueba en unos segundos.' : 'El buscador de direcciones no responde. Prueba en unos minutos.');
  }
}
