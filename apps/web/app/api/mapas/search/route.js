// Archivo: apps/web/app/api/mapas/search/route.js
//
// Estacionamientos: búsqueda pública (GET) y gestión por parte de su anfitrión
// (POST, PATCH, DELETE).
//
// Qué se publica de cada uno lo decide src/lib/lugaresPublicos.js.
// Una persona no puede escribir esta tabla por su cuenta (sql/017): lo hace el servidor, y
// cada escritura se limita a las filas de quien tiene la sesión.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { regionDe } from '../../../../src/lib/comunas-chile';
import { leerEstacionamiento } from '../../../../src/lib/estacionamientos';
import { nombreCorto } from '../../../../src/lib/formato';
import { publico } from '../../../../src/lib/lugares';
import { buscarCerca, leerLugar, prepararLugares } from '../../../../src/lib/lugaresPublicos';
import { maximoPublicados } from '../../../../src/lib/planes';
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

/** Número de la URL, o null si no viene o no es un número. */
function numero(params, nombre) {
  const valor = params.get(nombre);
  const n = Number(valor);
  return valor === null || valor.trim() === '' || !Number.isFinite(n) ? null : n;
}

async function porId(request, id) {
  try {
    const lugar = await leerLugar(id);
    if (!lugar) return fallo(404, 'Estacionamiento no encontrado.', { data: null });
    if (lugar.activo === false) return fallo(404, 'Este estacionamiento ya no está publicado.', { data: null });
    return exito(lugar, CACHE_PUBLICA);
  } catch (error) {
    return serverError(request, error, { data: null });
  }
}

/** Todos los de un anfitrión. Los desactivados y la ubicación exacta, solo si es quien pregunta. */
async function deAnfitrion(request, userId) {
  const sesion = await getSesion(request);
  const esSuyo = sesion?.user.id === userId;
  let consulta = clienteConfiable(sesion?.db ?? supabase).from('estacionamientos').select('*').eq('user_id', userId);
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

    let lista;
    if (cerca) {
      const { filas, error } = await buscarCerca(lat, lng, km, {
        texto,
        comuna,
        pmr: soloPmr || null,
        precioMax: precioMax === null ? null : Math.round(precioMax),
      });
      if (error) return lecturaDegradada(error);
      lista = precioMin === null ? filas : filas.filter((p) => p.precio_hora === null || p.precio_hora >= precioMin);
    } else {
      let consulta = clienteConfiable(supabase).from('estacionamientos').select('*').eq('activo', true);
      if (texto) consulta = consulta.ilike('nombre', `%${texto.replace(/[\\%_]/g, '\\$&')}%`);
      if (comuna) consulta = consulta.ilike('comuna', comuna);
      if (soloPmr) consulta = consulta.eq('es_pmr', true);
      if (precioMin !== null) consulta = consulta.gte('precio_hora', precioMin);
      if (precioMax !== null) consulta = consulta.lte('precio_hora', precioMax);
      const { data, error } = await consulta;
      if (error) return lecturaDegradada(error);
      lista = data ?? [];
    }
    if (region) lista = lista.filter((p) => regionDe(p)?.id === region);
    lista = await prepararLugares(lista);
    if (params.get('disponible') === 'true') lista = lista.filter((p) => p.libres !== 0);

    return exito(lista, CACHE_PUBLICA);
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

/** Respuesta de una escritura. Si el estacionamiento es de otra persona, no hay fila. */
function respuesta(request, { data, error }, extra) {
  if (error?.code === '23514') return fallo(400, 'Hay más plazas ocupadas que plazas en total.');
  if (error) return serverError(request, error);
  if (!data) return fallo(404, 'Estacionamiento no encontrado, o no es tuyo.');
  return NextResponse.json({ success: true, data, ...extra }, { status: 200 });
}

/**
 * Aviso si el plan de la persona no permite publicar otro estacionamiento; null si puede.
 * Solo se revisa al publicar o reactivar: bajar de plan no oculta los que ya estaban.
 */
async function sobreElLimite(db, usuarioId, plan) {
  const maximo = maximoPublicados(plan);
  if (maximo === Infinity) return null;
  const { data, error } = await db.from('estacionamientos').select('id').eq('user_id', usuarioId).eq('activo', true);
  if (error) throw error;
  return data.length < maximo ? null : fallo(403, `Tu plan permite ${maximo} estacionamientos publicados a la vez. Desactiva uno o cambia de plan.`);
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

    const { data: perfil } = await db.from('perfiles').select('nombre, plan, rol').eq('id', user.id).maybeSingle();
    const limite = await sobreElLimite(db, user.id, perfil?.plan);
    if (limite) return limite;

    const { data, error } = await clienteConfiable(db)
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
      .select('*')
      .single();
    if (error) return serverError(request, error);
    // Quien publica pasa a ser anfitrión: su panel y sus planes son los de anfitrión.
    if (perfil && perfil.rol !== 'arrendador') await db.from('perfiles').update({ rol: 'arrendador' }).eq('id', user.id);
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
      clienteConfiable(db).from('estacionamientos').update(cambios).eq('id', id).eq('user_id', user.id).select('*').maybeSingle();

    if (body.action === 'toggleActivo') {
      const { data: actual } = await db.from('estacionamientos').select('activo').eq('id', id).maybeSingle();
      const activo = !(actual?.activo ?? true);
      if (activo) {
        const { data: perfil } = await db.from('perfiles').select('plan').eq('id', user.id).maybeSingle();
        const limite = await sobreElLimite(db, user.id, perfil?.plan);
        if (limite) return limite;
      }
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

/** Las fotos de un lugar que ya no existe no pueden seguir públicas. Si falla, queda registrado. */
async function borrarFotosDe(bd, usuarioId, lugares) {
  const suyas = lugares.flatMap((p) => p.photos ?? []).filter((f) => f.startsWith(`${CARPETA_FOTOS}${usuarioId}/`));
  if (suyas.length === 0) return;
  const { error } = await bd.storage.from('parking-photos').remove(suyas.map((f) => f.slice(CARPETA_FOTOS.length)));
  if (error) console.error('[mapas] fotos sin borrar:', error.message);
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

    const { data: propios, error } = await db.from('estacionamientos').select('id, photos').eq('user_id', user.id).in('id', pedidos);
    if (error) return serverError(request, error);
    const ids = propios.map((p) => p.id);
    if (ids.length === 0) return fallo(404, 'Estacionamiento no encontrado, o no es tuyo.');

    const { data: reservas, error: errorReservas } = await db.from('reservas').select('estacionamiento_id').in('estacionamiento_id', ids);
    if (errorReservas) return serverError(request, errorReservas);
    const conReservas = new Set(reservas.map((r) => r.estacionamiento_id));
    const softDelete = ids.filter((id) => conReservas.has(id));
    const hardDelete = ids.filter((id) => !conReservas.has(id));

    const bd = clienteConfiable(db);
    if (softDelete.length > 0) {
      const { error: e } = await bd.from('estacionamientos').update({ activo: false }).in('id', softDelete);
      if (e) return serverError(request, e);
    }
    if (hardDelete.length > 0) {
      const { error: e } = await bd.from('estacionamientos').delete().in('id', hardDelete);
      if (e) return serverError(request, e);
      await borrarFotosDe(bd, user.id, propios.filter((p) => hardDelete.includes(p.id)));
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
