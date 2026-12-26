// Archivo: apps/web/app/api/precios/sugerencia/route.js
//
// Precio por hora sugerido para un punto: la mediana de los lugares publicados más cercanos.
// Es estadística sobre los datos propios, sin IA ni servicios externos.

import { NextResponse } from 'next/server';
import { buscarCerca } from '../../../../src/lib/lugaresPublicos';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';
import { serverError } from '../../../../src/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RADIO_KM = 3;
const MAX_COMPARABLES = 12;
/** Punto de partida cuando no hay nada cerca con qué comparar. */
const SIN_COMPARABLES = { sugerido: 1500, min: 1000, max: 2500 };

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

function mediana(numeros) {
  const orden = [...numeros].sort((a, b) => a - b);
  const mitad = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[mitad] : Math.round((orden[mitad - 1] + orden[mitad]) / 2);
}

export async function GET(request) {
  if (!rateLimit(`precio:${clientIp(request)}`, { max: 30, windowMs: 60_000 }).ok) {
    return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
  }
  try {
    const params = new URL(request.url).searchParams;
    const [lat, lng] = [Number.parseFloat(params.get('lat')), Number.parseFloat(params.get('lng'))];
    if (Number.isNaN(lat) || Number.isNaN(lng)) return fallo(400, 'Faltan lat y lng.');

    // `buscarCerca` mide desde el punto aproximado que se publica. Con el real, bastaría mover
    // el punto y mirar cuándo cambia la cuenta para saber dónde queda cada casa.
    const { filas, error } = await buscarCerca(lat, lng, RADIO_KM);
    if (error) return serverError(request, error);
    const precios = filas.map((p) => Math.round(p.precio_hora)).filter((precio) => precio > 0).slice(0, MAX_COMPARABLES);

    return NextResponse.json({
      success: true,
      comparables: precios.length,
      ...(precios.length ? { sugerido: mediana(precios), min: Math.min(...precios), max: Math.max(...precios) } : SIN_COMPARABLES),
    });
  } catch (err) {
    return serverError(request, err);
  }
}
