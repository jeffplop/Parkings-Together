// Archivo: apps/web/app/api/mapas/search/route.js
//
// Route Handler de MISMO ORIGEN para estacionamientos.
// Sustituye la dependencia en runtime del microservicio externo `ms-mapas`.
// Al correr dentro de apps/web (lado servidor en Vercel), no requiere CORS ni
// que exista localhost:3002 en producción: este fue el origen del bug de
// "estacionamientos no se muestran en Vercel".
//
// - Lecturas (GET): cliente anónimo. La política RLS `estacionamientos_select_all
//   USING (true)` permite lectura pública.
// - Escrituras (POST/PATCH/DELETE): cliente con el JWT del usuario reenviado en
//   la cabecera Authorization, de modo que RLS evalúa auth.uid() = usuario real.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { leerEstacionamiento } from '../../../../src/lib/estacionamientos';
import { serverError, logSecurityEvent } from '../../../../src/lib/security';
import { getSesion } from '../../../../src/lib/sesion';

// Forzamos runtime Node (no Edge) para máxima compatibilidad con supabase-js.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error, extra) => NextResponse.json({ success: false, error, ...extra }, { status });

// Distancia Haversine en km.
function distanciaKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Respuesta de LECTURA degradada (corrección DEF-01 — "manejo seguro de errores").
// Ante una caída transitoria de la base de datos (p. ej. el proyecto Supabase del
// plan gratuito en cold-start), las rutas de lectura devuelven HTTP 200 con una
// lista vacía y la marca `degraded`, en lugar de un HTTP 500. Así el mapa y la
// búsqueda nunca se rompen de cara al usuario; el error real se registra en el
// servidor para su auditoría y jamás se expone el detalle interno al cliente.
function lecturaDegradada(err) {
  try { console.error('[api:mapas/search] lectura degradada:', err?.message || err); } catch { /* el log jamás rompe la respuesta */ }
  return NextResponse.json({ success: true, degraded: true, data: [] }, { status: 200 });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    // Detalle de un estacionamiento puntual por id (para la página de perfil).
    const id = searchParams.get('id');
    if (id) {
      const { data, error } = await supabase.from('estacionamientos').select('*').eq('id', Number(id) || 0).maybeSingle();
      if (error) return serverError(request, error, { data: null });
      if (!data) return fallo(404, 'Estacionamiento no encontrado.', { data: null });
      return NextResponse.json({ success: true, data }, { status: 200 });
    }

    const userId = searchParams.get('userId');
    const lat = parseFloat(searchParams.get('lat'));
    const lng = parseFloat(searchParams.get('lng'));
    const radius = parseFloat(searchParams.get('radius'));

    const q = searchParams.get('q') || null;
    const comuna = searchParams.get('comuna') || null;
    const pmr = searchParams.get('pmr');
    const disponible = searchParams.get('disponible');
    const precioMin = parseFloat(searchParams.get('precioMin'));
    const precioMax = parseFloat(searchParams.get('precioMax'));

    const hasGeo = !Number.isNaN(lat) && !Number.isNaN(lng) && !Number.isNaN(radius) && radius > 0 && radius < 9999;

    if (hasGeo && !userId) {
      // Use PostGIS spatial RPC — O(log n) via GIST index
      const { data, error } = await supabase.rpc('buscar_estacionamientos_radio', {
        p_lat: lat,
        p_lng: lng,
        p_radio_km: radius,
        p_q: q,
        p_comuna: comuna,
        p_pmr: pmr === 'true' ? true : null,
        p_precio_max: !Number.isNaN(precioMax) ? Math.round(precioMax) : null,
        p_disponible: disponible === 'true' ? true : null,
      });

      if (error) {
        return lecturaDegradada(error);
      }
      // El radio se vuelve a aplicar aquí: hasta sql/017 la RPC compara grados con metros
      // y devuelve todo el país. precioMin no existe como parámetro de la RPC.
      const filtered = (data || [])
        .map((p) => ({ p, km: distanciaKm(lat, lng, Number(p.lat), Number(p.lng)) }))
        .filter(({ p, km }) => km <= radius && (Number.isNaN(precioMin) || p.precio_hora == null || p.precio_hora >= precioMin))
        .sort((a, b) => a.km - b.km)
        .map(({ p }) => p);
      return NextResponse.json({ success: true, data: filtered }, {
        status: 200,
        headers: { 'Cache-Control': 'public, max-age=20, stale-while-revalidate=60' },
      });
    }

    // Fallback: non-spatial query (userId filter, or no geo params = fetch all)
    let query = supabase.from('estacionamientos').select('*');
    if (userId) query = query.eq('user_id', userId);
    else        query = query.eq('activo', true); // hide inactive spots from public search
    if (q) {
      const escaped = q.replace(/%/g, '\\%').replace(/_/g, '\\_');
      query = query.ilike('nombre', `%${escaped}%`);
    }
    if (comuna) query = query.ilike('comuna', comuna);
    if (pmr === 'true') query = query.eq('es_pmr', true);
    if (!Number.isNaN(precioMin)) query = query.gte('precio_hora', precioMin);
    if (!Number.isNaN(precioMax)) query = query.lte('precio_hora', precioMax);

    const { data, error } = await query;
    if (error) {
      return lecturaDegradada(error);
    }

    let result = data || [];

    if (disponible === 'true') {
      result = result.filter(
        (p) => p.total_spots == null || Number(p.occupied_spots ?? 0) < Number(p.total_spots)
      );
    }

    // In-memory geo filter only for fallback path (e.g. userId + geo)
    if (hasGeo) {
      result = result.filter(
        (p) => distanciaKm(lat, lng, Number(p.lat), Number(p.lng)) <= radius
      );
    }

    return NextResponse.json({ success: true, data: result }, { status: 200 });
  } catch (err) {
    return lecturaDegradada(err);
  }
}

const CARPETA_FOTOS = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/parking-photos/`;

/** Sesión de quien publica o edita, o la respuesta 401. */
async function exigirSesion(request) {
  const sesion = await getSesion(request);
  if (!sesion) logSecurityEvent(request, 'unauthenticated', { bucket: 'mapas' });
  return sesion;
}

/**
 * Respuesta de una escritura. RLS no da error si el estacionamiento es de otra persona:
 * simplemente no actualiza ninguna fila.
 */
function respuesta(request, { data, error }, extra) {
  if (error?.code === '23514') return fallo(400, 'Hay más plazas ocupadas que plazas en total.');
  if (error) return serverError(request, error);
  if (!data) return fallo(404, 'Estacionamiento no encontrado, o no es tuyo.');
  return NextResponse.json({ success: true, data, ...extra }, { status: 200 });
}

export async function POST(request) {
  try {
    const sesion = await exigirSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const { db, user } = sesion;

    const body = (await request.json().catch(() => null)) ?? {};
    if (!body.nombre || body.lat === undefined || body.lng === undefined) {
      return fallo(400, 'Faltan campos obligatorios: nombre, lat, lng.');
    }
    const { datos, error: invalido } = leerEstacionamiento(body, { carpetaFotos: CARPETA_FOTOS });
    if (invalido) return fallo(400, invalido);

    const { data: perfil } = await db.from('perfiles').select('nombre').eq('id', user.id).maybeSingle();

    const { data, error } = await db
      .from('estacionamientos')
      .insert({
        total_spots: 1,
        precio_hora: 1500,
        allowed_vehicle_types: ['car'],
        ...datos,
        arrendador: perfil?.nombre || 'Anfitrión',
        occupied_spots: 0,
        // Las plazas nuevas parten sin reseñas: el rating sale solo de las reservas.
        rating: 0,
        reviews_count: 0,
        user_id: user.id,
      })
      .select()
      .single();
    if (error) return serverError(request, error);
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    return serverError(request, err);
  }
}

export async function PATCH(request) {
  try {
    const sesion = await exigirSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const { db, user } = sesion;

    const body = (await request.json().catch(() => null)) ?? {};
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return fallo(400, 'Se requiere id.');

    const guardar = (cambios) =>
      db.from('estacionamientos').update(cambios).eq('id', id).eq('user_id', user.id).select().maybeSingle();

    if (body.action === 'toggleActivo') {
      const { data: actual } = await db.from('estacionamientos').select('activo').eq('id', id).maybeSingle();
      const activo = !(actual?.activo ?? true);
      return respuesta(request, await guardar({ activo }), { activo });
    }

    if (body.action === 'updateFull') {
      const { datos, error } = leerEstacionamiento(body, { carpetaFotos: CARPETA_FOTOS });
      if (error) return fallo(400, error);
      return respuesta(request, await guardar(datos));
    }

    const ocupadas = Number(body.occupied_spots);
    if (body.occupied_spots == null || !Number.isInteger(ocupadas) || ocupadas < 0) {
      return fallo(400, 'Se requiere occupied_spots (>= 0).');
    }
    return respuesta(request, await guardar({ occupied_spots: ocupadas }));
  } catch (err) {
    return serverError(request, err);
  }
}

/**
 * Elimina estacionamientos propios. Los que tienen reservas, aunque sean antiguas, solo
 * se desactivan: borrarlos dejaría a los conductores sin su historial ni sus comprobantes.
 */
export async function DELETE(request) {
  try {
    const sesion = await exigirSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const { db, user } = sesion;

    const body = (await request.json().catch(() => null)) ?? {};
    const pedidos = Array.isArray(body.ids) ? body.ids.map(Number).filter((id) => Number.isInteger(id) && id > 0) : [];
    if (pedidos.length === 0 || pedidos.length > 100) return fallo(400, 'Se requiere un array de IDs.');

    const { data: propios, error } = await db.from('estacionamientos').select('id').eq('user_id', user.id).in('id', pedidos);
    if (error) return serverError(request, error);
    const ids = propios.map((p) => p.id);
    if (ids.length === 0) return fallo(404, 'Estacionamiento no encontrado, o no es tuyo.');

    const { data: reservas, error: errorReservas } = await db.from('reservas').select('estacionamiento_id').in('estacionamiento_id', ids);
    if (errorReservas) return serverError(request, errorReservas);
    const conReservas = new Set(reservas.map((r) => r.estacionamiento_id));
    const softDelete = ids.filter((id) => conReservas.has(id));
    const hardDelete = ids.filter((id) => !conReservas.has(id));

    if (softDelete.length > 0) {
      const { error: e } = await db.from('estacionamientos').update({ activo: false }).in('id', softDelete);
      if (e) return serverError(request, e);
    }
    if (hardDelete.length > 0) {
      const { error: e } = await db.from('estacionamientos').delete().in('id', hardDelete);
      if (e) return serverError(request, e);
    }

    return NextResponse.json({
      success: true,
      hardDeleted: hardDelete.length,
      softDeleted: softDelete.length,
      hardDeletedIds: hardDelete,
      softDeletedIds: softDelete,
    }, { status: 200 });
  } catch (err) {
    return serverError(request, err);
  }
}
