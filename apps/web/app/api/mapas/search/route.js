// Archivo: apps/web/app/api/mapas/search/route.js
//
// Estacionamientos: búsqueda pública (GET) y gestión por parte de su anfitrión
// (POST, PATCH, DELETE).
//
// La búsqueda nunca entrega la dirección ni el apellido del anfitrión: son casas de
// particulares. La dirección la ve quien reservó, en /api/reservas/manage.
// Las escrituras usan el JWT del usuario, para que RLS compruebe que es el dueño.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { regionDe } from '../../../../src/lib/comunas-chile';
import { conCuposLibres } from '../../../../src/lib/disponibilidad';
import { distanciaKm } from '../../../../src/lib/distancia';
import { leerEstacionamiento } from '../../../../src/lib/estacionamientos';
import { nombreCorto } from '../../../../src/lib/formato';
import { serverError, logSecurityEvent } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RADIO_MAXIMO_KM = 100;
/** La lista cambia poco: la CDN la guarda 20 s y la renueva sin hacer esperar a nadie. */
const CACHE_PUBLICA = 'public, max-age=0, s-maxage=20, stale-while-revalidate=300';

const fallo = (status, error, extra) => NextResponse.json({ success: false, error, ...extra }, { status });
const exito = (data, cache) => NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': cache } });

/**
 * Corrección DEF-01: si la base no responde (el plan gratuito de Supabase la duerme), la
 * búsqueda contesta 200 con una lista vacía y la marca `degraded`, y la pantalla ofrece
 * reintentar. El error real queda en el registro del servidor.
 */
function lecturaDegradada(err) {
  console.error('[api:mapas/search] lectura degradada:', err?.message || err);
  return NextResponse.json({ success: true, degraded: true, data: [] }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Lo que puede ver cualquiera de un estacionamiento. */
function publico(fila) {
  const p = { ...fila };
  delete p.direccion;
  if (p.user_id) p.arrendador = nombreCorto(p.arrendador);
  return p;
}

/** Número de la URL, o null si no viene o no es un número. */
function numero(params, nombre) {
  const valor = params.get(nombre);
  const n = Number(valor);
  return valor === null || valor.trim() === '' || !Number.isFinite(n) ? null : n;
}

async function porId(request, id) {
  const { data, error } = await supabase.from('estacionamientos').select('*').eq('id', Number(id) || 0).maybeSingle();
  if (error) return serverError(request, error, { data: null });
  if (!data) return fallo(404, 'Estacionamiento no encontrado.', { data: null });
  if (data.activo === false) return fallo(404, 'Este estacionamiento ya no está publicado.', { data: null });
  const [conCupos] = await conCuposLibres(clienteConfiable(supabase), [data]);
  return exito(publico(conCupos), CACHE_PUBLICA);
}

/** Todos los de un anfitrión. Los desactivados y la dirección, solo si es quien pregunta. */
async function deAnfitrion(request, userId) {
  const sesion = await getSesion(request);
  const esSuyo = sesion?.user.id === userId;
  let consulta = (esSuyo ? sesion.db : supabase).from('estacionamientos').select('*').eq('user_id', userId);
  if (!esSuyo) consulta = consulta.eq('activo', true);
  const { data, error } = await consulta;
  if (error) return lecturaDegradada(error);
  return exito(esSuyo ? data : data.map(publico), 'private, no-store');
}

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.get('id')) return await porId(request, params.get('id'));
    if (params.get('userId')) return await deAnfitrion(request, params.get('userId'));

    const [lat, lng, radio] = [numero(params, 'lat'), numero(params, 'lng'), numero(params, 'radius')];
    const cerca = lat !== null && lng !== null && radio > 0;
    const km = Math.min(radio, RADIO_MAXIMO_KM);
    const texto = params.get('q')?.trim() || null;
    const comuna = params.get('comuna') || null;
    const region = params.get('region') || null;
    const [precioMin, precioMax] = [numero(params, 'precioMin'), numero(params, 'precioMax')];
    const soloPmr = params.get('pmr') === 'true';

    let consulta;
    if (cerca) {
      consulta = supabase.rpc('buscar_estacionamientos_radio', {
        p_lat: lat,
        p_lng: lng,
        p_radio_km: km,
        p_q: texto,
        p_comuna: comuna,
        p_pmr: soloPmr || null,
        p_precio_max: precioMax === null ? null : Math.round(precioMax),
        p_disponible: null, // se filtra más abajo, contando también las reservas
      });
    } else {
      consulta = supabase.from('estacionamientos').select('*').eq('activo', true);
      if (texto) consulta = consulta.ilike('nombre', `%${texto.replace(/[\\%_]/g, '\\$&')}%`);
      if (comuna) consulta = consulta.ilike('comuna', comuna);
      if (soloPmr) consulta = consulta.eq('es_pmr', true);
      if (precioMin !== null) consulta = consulta.gte('precio_hora', precioMin);
      if (precioMax !== null) consulta = consulta.lte('precio_hora', precioMax);
    }
    const { data, error } = await consulta;
    if (error) return lecturaDegradada(error);

    let lista = data ?? [];
    if (cerca) {
      // El radio se vuelve a aplicar aquí: hasta sql/017 la RPC compara grados con metros
      // y devuelve todo el país. precioMin no existe como parámetro de la RPC.
      lista = lista
        .map((p) => ({ ...p, km: distanciaKm(lat, lng, Number(p.lat), Number(p.lng)) }))
        .filter((p) => p.km <= km && (precioMin === null || p.precio_hora === null || p.precio_hora >= precioMin))
        .sort((a, b) => a.km - b.km);
    }
    if (region) lista = lista.filter((p) => regionDe(p)?.id === region);
    lista = await conCuposLibres(clienteConfiable(supabase), lista);
    if (params.get('disponible') === 'true') lista = lista.filter((p) => p.libres !== 0);

    return exito(lista.map(publico), CACHE_PUBLICA);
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
        arrendador: nombreCorto(perfil?.nombre || 'Anfitrión'),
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
