// Archivo: apps/web/app/api/reservas/reserve/route.js
//
//  - GET ?parkingId=  cupos informados por el anfitrión (lectura pública).
//  - POST             crea una reserva para un horario y una plaza concretos.
//
// La RPC `crear_reserva_pro` decide dentro de una transacción si queda cupo. Esta ruta
// valida lo que la RPC no sabe: la plaza elegida, las tarifas por día y por minuto, y
// quién puede reservar.

import { NextResponse } from 'next/server';
import { supabase } from '@parkings/supabase-db';
import { liberarImpagas, plazasEnHorario } from '../../../../src/lib/disponibilidad';
import { diasDeAnticipacion } from '../../../../src/lib/planes';
import { rateLimit, clientIp } from '../../../../src/lib/rateLimit';
import {
  ESTADOS_ACTIVOS,
  MAX_SIN_CONFIRMAR,
  leerPatente,
  precioReserva,
  validarAnticipacion,
  validarVentanaReserva,
} from '../../../../src/lib/reservas';
import { errorDeRpc, logSecurityEvent, serverError } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CAMPOS =
  'id, estado, fecha_inicio, fecha_fin, precio_total, spot_label, duration_hours, estacionamiento_id, created_at';

const DEL_LUGAR = 'id, user_id, activo, es_pmr, total_spots, occupied_spots, precio_hora, price_per_minute, price_per_day';

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

export async function GET(request) {
  try {
    const parkingId = Number(new URL(request.url).searchParams.get('parkingId'));
    if (!Number.isInteger(parkingId) || parkingId <= 0) return fallo(400, 'Falta parkingId.');

    const { data, error } = await supabase
      .from('estacionamientos')
      .select('occupied_spots, total_spots, nombre, id')
      .eq('id', parkingId)
      .maybeSingle();
    if (error) return serverError(request, error);
    if (!data) return fallo(404, 'Estacionamiento no encontrado.');

    return NextResponse.json({
      success: true,
      available: data.occupied_spots < data.total_spots,
      spots_left: data.total_spots - data.occupied_spots,
      data,
    });
  } catch (err) {
    return serverError(request, err);
  }
}

/**
 * Horario pedido. Se puede mandar la ventana completa o solo la duración; sin fecha de
 * inicio, empieza ahora (30 s de margen por el desfase de reloj con la base).
 */
function leerHorario({ fecha_inicio, fecha_fin, duration_hours = 1 }) {
  const desde = fecha_inicio ? new Date(fecha_inicio) : new Date(Date.now() + 30_000);
  const hasta = fecha_fin ? new Date(fecha_fin) : new Date(desde.getTime() + Number(duration_hours) * 3_600_000);
  if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) {
    return { ok: false, error: 'La fecha o la duración de la reserva no es válida.' };
  }
  const inicio = desde.toISOString();
  const fin = hasta.toISOString();
  return { ...validarVentanaReserva(inicio, fin), inicio, fin };
}

const MOTIVO = {
  reservada: 'Esa plaza ya está reservada en ese horario.',
  retenida: 'Otra persona está eligiendo esa plaza.',
  no_disponible: 'Esa plaza está ocupada en este momento.',
};

export async function POST(request) {
  try {
    if (!rateLimit(`reservas:${clientIp(request)}`, { max: 20, windowMs: 60_000 }).ok) {
      logSecurityEvent(request, 'rate_limit', { bucket: 'reservas' });
      return fallo(429, 'Demasiadas solicitudes. Intenta en un momento.');
    }
    const sesion = await getSesion(request);
    if (!sesion) {
      logSecurityEvent(request, 'unauthenticated', { bucket: 'reservas' });
      return fallo(401, 'No autenticado.');
    }
    const { db, user } = sesion;

    const body = await request.json().catch(() => null);
    const parkingId = Number(body?.parking_id);
    if (!Number.isInteger(parkingId) || parkingId <= 0) return fallo(400, 'Falta parking_id.');
    const horario = leerHorario(body);
    if (!horario.ok) return fallo(400, horario.error);
    const { inicio, fin } = horario;
    const patente = leerPatente(body.patente);
    if (patente === undefined) return fallo(400, 'La patente no es válida.');

    const { data: lugar, error: errorLugar } = await db.from('estacionamientos').select(DEL_LUGAR).eq('id', parkingId).maybeSingle();
    if (errorLugar) return serverError(request, errorLugar);
    if (!lugar) return fallo(404, 'Estacionamiento no encontrado.');
    if (lugar.activo === false) return fallo(409, 'Este estacionamiento no está recibiendo reservas.');
    // Reservarse a sí mismo permitiría completar la reserva y ponerse cinco estrellas.
    if (lugar.user_id === user.id) return fallo(403, 'No puedes reservar tu propio estacionamiento.');

    const { data: perfil } = await db.from('perfiles').select('plan').eq('id', user.id).maybeSingle();
    const anticipacion = validarAnticipacion(inicio, diasDeAnticipacion(perfil?.plan));
    if (!anticipacion.ok) return fallo(400, anticipacion.error);

    const bd = clienteConfiable(db);
    await liberarImpagas(bd, 'estacionamiento_id', [parkingId]);

    const { data: mias, error: errorMias } = await db
      .from('reservas')
      .select(CAMPOS)
      .eq('conductor_id', user.id)
      .eq('estado', 'pendiente')
      .gt('fecha_fin', new Date().toISOString());
    if (errorMias) return serverError(request, errorMias);
    // Si se cortó la red y la persona repite el pedido, recibe la reserva que ya se creó.
    const repetida = mias.find(
      (r) =>
        r.estacionamiento_id === parkingId &&
        r.spot_label === body.spot_label &&
        Date.parse(r.created_at) > Date.now() - 2 * 60_000 &&
        Math.abs(Date.parse(r.fecha_inicio) - Date.parse(inicio)) < 2 * 60_000,
    );
    if (repetida) return NextResponse.json({ success: true, reserva: repetida });
    if (mias.length >= MAX_SIN_CONFIRMAR) {
      return fallo(409, `Tienes ${mias.length} reservas por confirmar. Cancela alguna o espera la respuesta del anfitrión.`);
    }

    const plazas = await plazasEnHorario(bd, lugar, { inicio, fin, usuario: user.id });
    // Sin plaza pedida se asigna la primera común: las accesibles hay que elegirlas.
    const plaza = body.spot_label
      ? plazas.find((p) => p.etiqueta === body.spot_label)
      : plazas.find((p) => p.estado === 'libre' && !p.pmr);
    if (body.spot_label && !plaza) return fallo(400, 'Esa plaza no existe.');
    if (!plaza) return fallo(409, 'No quedan plazas libres en ese horario.');
    if (plaza.estado !== 'libre') return fallo(409, MOTIVO[plaza.estado]);

    const { data: creada, error } = await db.rpc('crear_reserva_pro', {
      p_estacionamiento_id: parkingId,
      p_fecha_inicio: inicio,
      p_fecha_fin: fin,
    });
    if (error) return errorDeRpc(request, error);

    const { data: reserva, error: errorPlaza } = await bd
      .from('reservas')
      .update({
        spot_label: plaza.etiqueta,
        duration_hours: (Date.parse(fin) - Date.parse(inicio)) / 3_600_000,
        precio_total: precioReserva(inicio, fin, lugar),
        patente_registrada: patente,
        // Los lugares de demostración no tienen anfitrión: nadie podría confirmarlas.
        ...(!lugar.user_id && { estado: 'confirmada' }),
      })
      .eq('id', creada.id)
      .select(CAMPOS)
      .single();

    // Dos personas pueden pasar la revisión anterior al mismo tiempo. Con sql/017 la base
    // rechaza a la segunda; sin él, quien ve otra reserva en su plaza retira la suya.
    const { data: choques } = await bd
      .from('reservas')
      .select('id')
      .eq('estacionamiento_id', parkingId)
      .eq('spot_label', plaza.etiqueta)
      .in('estado', ESTADOS_ACTIVOS)
      .lt('fecha_inicio', fin)
      .gt('fecha_fin', inicio);
    if (errorPlaza || choques?.some((r) => r.id !== creada.id)) {
      await bd.from('reservas').update({ estado: 'cancelada' }).eq('id', creada.id);
      return errorPlaza ? errorDeRpc(request, errorPlaza) : fallo(409, 'Otra persona acaba de tomar esa plaza en ese horario.');
    }

    await bd.from('spot_locks').delete().eq('user_id', user.id);
    return NextResponse.json({ success: true, reserva }, { status: 201 });
  } catch (err) {
    return serverError(request, err);
  }
}
