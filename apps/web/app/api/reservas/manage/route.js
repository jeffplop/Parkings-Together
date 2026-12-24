// Archivo: apps/web/app/api/reservas/manage/route.js
//
// Gestión de reservas profesionales (mismo origen, runtime Node).
//  - GET   ?scope=conductor   → reservas del conductor autenticado.
//          ?scope=arrendador  → reservas recibidas en los estacionamientos del
//                               arrendador autenticado.
//          Cada una trae `pago`: 'pagada' | 'efectivo' | 'devuelta' | null.
//  - PATCH { action, reserva_id, … }
//          action ∈ confirmar | llegada | cobrado | completar | cancelar | reprogramar |
//                   calificar
//
// Los permisos los validan las RPC (SECURITY DEFINER) y RLS con el JWT del usuario. El
// cliente confiable solo se usa después, para lo que la persona no puede escribir.

import { NextResponse } from 'next/server';
import { conEstadoDePago, devolverPago, pagoVigente } from '../../../../src/lib/cobros';
import { liberarImpagas, plazasEnHorario } from '../../../../src/lib/disponibilidad';
import { correspondeDevolucion, precioReserva, puedeCalificar, validarVentanaReserva } from '../../../../src/lib/reservas';
import { errorDeRpc, serverError } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const { db, user } = sesion;
    const bd = clienteConfiable(db);

    const scope = new URL(request.url).searchParams.get('scope') || 'conductor';
    let query = db
      .from('reservas')
      .select('*, estacionamiento:estacionamientos(id, nombre, comuna, precio_hora, lat, lng)')
      .order('fecha_inicio', { ascending: false, nullsFirst: false });

    if (scope === 'conductor') {
      await liberarImpagas(bd, { conductor_id: user.id });
      query = query.eq('conductor_id', user.id);
    } else if (scope === 'arrendador') {
      const { data: mis } = await db.from('estacionamientos').select('id').eq('user_id', user.id);
      const ids = (mis || []).map(p => p.id);
      if (ids.length === 0) return NextResponse.json({ success: true, scope, data: [] }, { status: 200 });
      query = query.in('estacionamiento_id', ids);
    }

    const { data, error } = await query;
    if (error) return serverError(request, error, { data: [] });

    return NextResponse.json({ success: true, scope, data: await conEstadoDePago(bd, data || []) }, { status: 200 });
  } catch (err) {
    return serverError(request, err, { data: [] });
  }
}

// ── Acciones ────────────────────────────────────────────────────────────────
// Cada una devuelve una respuesta de error, o { data, … } con la reserva resultante.

/** Reserva recibida por este anfitrión, o la respuesta de error. */
async function comoAnfitrion({ db, user, reserva_id }) {
  const { data } = await db
    .from('reservas')
    .select('*, estacionamiento:estacionamientos(user_id)')
    .eq('id', reserva_id)
    .maybeSingle();
  if (!data) return fallo(404, 'Reserva no encontrada.');
  return data.estacionamiento?.user_id === user.id ? data : fallo(403, 'Solo el anfitrión puede hacer esto.');
}

/** El vehículo llegó. */
async function llegada(ctx) {
  const reserva = await comoAnfitrion(ctx);
  if (reserva instanceof Response) return reserva;
  if (reserva.estado !== 'confirmada') return fallo(409, 'Solo se registra la llegada de una reserva confirmada.');
  return ctx.bd.from('reservas').update({ estado: 'activa' }).eq('id', reserva.id).select('*').single();
}

/** El anfitrión recibió el efectivo. */
async function cobrado(ctx) {
  const reserva = await comoAnfitrion(ctx);
  if (reserva instanceof Response) return reserva;
  const { data, error } = await ctx.bd
    .from('payments')
    .update({ status: 'completed' })
    .eq('reserva_id', reserva.id)
    .eq('provider', 'efectivo')
    .eq('status', 'pending')
    .select('id');
  if (error) return { error };
  return data.length ? { data: reserva } : fallo(409, 'Esta reserva no tiene un pago en efectivo por cobrar.');
}

async function cancelar({ db, bd, user, reserva_id }) {
  const { data, error } = await db.rpc('cancelar_reserva_pro', { p_reserva_id: reserva_id });
  if (error) return { error };
  const corresponde = correspondeDevolucion(data, { cancelaElConductor: data.conductor_id === user.id });
  return { data, devolucion: await devolverPago(bd, reserva_id, corresponde) };
}

async function calificar({ db, bd, user, reserva_id, calificacion, comentario, review_photo_url, editar }) {
  const cal = parseInt(calificacion);
  if (!Number.isFinite(cal) || cal < 1 || cal > 5) return fallo(400, 'Calificación debe ser entre 1 y 5.');

  // Corrección DEF-04: solo se califica una reserva COMPLETADA y no calificada
  // antes. Se valida en el BFF (defensa en profundidad) para devolver un
  // mensaje claro y no depender únicamente de la RPC de la base de datos.
  const { data: rsv } = await db.from('reservas').select('estado, calificacion').eq('id', reserva_id).single();
  const permiso = puedeCalificar(rsv, { editar: editar === true });
  if (!permiso.ok) return fallo(409, permiso.error);

  // La foto se muestra a otras personas: solo se aceptan las que subió este usuario.
  const carpeta = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/review-photos/${user.id}/`;
  if (review_photo_url && !String(review_photo_url).startsWith(carpeta)) return fallo(400, 'La foto de la reseña no es válida.');

  const resultado = await db.rpc('calificar_reserva', {
    p_reserva_id: reserva_id,
    p_calificacion: cal,
    p_comentario: comentario ? String(comentario).slice(0, 500) : null,
  });
  if (!resultado.error && review_photo_url) {
    await bd.from('reservas').update({ review_photo_url }).eq('id', reserva_id).eq('conductor_id', user.id);
  }
  return resultado;
}

async function reprogramar({ db, bd, user, reserva_id, fecha_inicio, fecha_fin }) {
  if (!fecha_inicio || !fecha_fin) return fallo(400, 'Reprogramar requiere fecha_inicio y fecha_fin.');
  // Corrección DEF-03: validar la ventana temporal (término posterior al
  // inicio y no en el pasado) antes de invocar la RPC de la base de datos.
  const ventana = validarVentanaReserva(fecha_inicio, fecha_fin);
  if (!ventana.ok) return fallo(400, ventana.error);

  const { data: actual } = await db
    .from('reservas')
    .select('id, spot_label, precio_total, estacionamiento:estacionamientos(*)')
    .eq('id', reserva_id)
    .single();
  const lugar = actual?.estacionamiento;
  const precio = lugar ? precioReserva(fecha_inicio, fecha_fin, lugar) : null;

  if (lugar) {
    if (precio !== Number(actual.precio_total) && (await pagoVigente(bd, reserva_id))?.status === 'completed') {
      return fallo(409, 'Esta reserva ya está pagada: puedes cambiar la hora, pero no la duración. Para eso, cancélala y reserva de nuevo.');
    }
    if (actual.spot_label) {
      const plazas = await plazasEnHorario(bd, lugar, { inicio: fecha_inicio, fin: fecha_fin, usuario: user.id, excepto: reserva_id });
      if (plazas.find((p) => p.etiqueta === actual.spot_label)?.estado !== 'libre') {
        return fallo(409, `La plaza ${actual.spot_label} no está libre en ese horario.`);
      }
    }
  }

  const resultado = await db.rpc('reprogramar_reserva', {
    p_reserva_id: reserva_id,
    p_fecha_inicio: fecha_inicio,
    p_fecha_fin: fecha_fin,
  });
  if (resultado.error || !lugar) return resultado;
  return bd
    .from('reservas')
    .update({ precio_total: precio, ...(!lugar.user_id && { estado: 'confirmada' }) })
    .eq('id', reserva_id)
    .select('*')
    .single();
}

const ACCIONES = {
  confirmar: ({ db, reserva_id }) => db.rpc('confirmar_reserva', { p_reserva_id: reserva_id }),
  completar: ({ db, reserva_id }) => db.rpc('completar_reserva', { p_reserva_id: reserva_id }),
  llegada,
  cobrado,
  cancelar,
  reprogramar,
  calificar,
};

export async function PATCH(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');

    const body = (await request.json().catch(() => null)) ?? {};
    if (!body.action || !body.reserva_id) return fallo(400, 'Faltan action o reserva_id.');
    const accion = Object.hasOwn(ACCIONES, body.action) ? ACCIONES[body.action] : null;
    if (!accion) return fallo(400, `Acción no soportada: ${body.action}`);

    const resultado = await accion({ ...body, ...sesion, bd: clienteConfiable(sesion.db) });
    if (resultado instanceof Response) return resultado;
    if (resultado.error) return errorDeRpc(request, resultado.error);

    const { data, devolucion } = resultado;
    return NextResponse.json({ success: true, reserva: data, ...(devolucion && { devolucion }) }, { status: 200 });
  } catch (err) {
    return serverError(request, err);
  }
}
