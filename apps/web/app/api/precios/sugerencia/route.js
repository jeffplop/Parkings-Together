// apps/web/app/api/precios/sugerencia/route.js
//
// Sugeridor de precio para arrendadores. Mira los estacionamientos activos
// cercanos (comparables) y propone la mediana de su precio por hora en CLP.
// No usa IA ni servicios externos: es estadística sobre los datos propios.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';
import { serverError } from '../../../../src/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Distancia Haversine en km.
function distanciaKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

export async function GET(request) {
  const { ok } = rateLimit(`precio:${clientIp(request)}`, { max: 30, windowMs: 60_000 });
  if (!ok) {
    return NextResponse.json(
      { success: false, error: 'Demasiadas solicitudes. Intenta en un momento.' },
      { status: 429 },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const lat = parseFloat(searchParams.get('lat'));
    const lng = parseFloat(searchParams.get('lng'));

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return NextResponse.json({ success: false, error: 'Faltan lat/lng.' }, { status: 400 });
    }

    // Comparables: estacionamientos activos con precio, dentro de ~3 km.
    const { data, error } = await supabase
      .from('estacionamientos')
      .select('lat, lng, precio_hora')
      .eq('activo', true);
    if (error) return serverError(request, error);

    const precios = (data || [])
      .filter((p) => p.precio_hora != null && Number(p.precio_hora) > 0)
      .map((p) => ({
        precio: Math.round(Number(p.precio_hora)),
        dist: distanciaKm(lat, lng, Number(p.lat), Number(p.lng)),
      }))
      .filter((p) => p.dist <= 3)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 12)
      .map((p) => p.precio);

    const med = median(precios);

    return NextResponse.json(
      {
        success: true,
        sugerido: med ?? 1500,
        min: precios.length ? Math.min(...precios) : 1000,
        max: precios.length ? Math.max(...precios) : 2500,
        razon: precios.length
          ? `Basado en ${precios.length} estacionamiento(s) cercano(s) (mediana $${med}/h).`
          : 'No hay comparables cercanos; sugerencia base para la zona.',
        comparables: precios.length,
      },
      { status: 200 },
    );
  } catch (err) {
    return serverError(request, err);
  }
}
