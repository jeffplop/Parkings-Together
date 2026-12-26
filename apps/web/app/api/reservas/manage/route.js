// Archivo: apps/web/app/api/reservas/manage/route.js
//
// Gestión de reservas profesionales (mismo origen, runtime Node).
//  - GET   ?scope=conductor   → reservas que hizo la persona. La dirección exacta viene
//                               solo si la reserva está confirmada.
//          ?scope=arrendador  → reservas recibidas en sus estacionamientos, con el nombre
//                               corto del conductor. `estacionamientos` dice cuántos tiene.
//          Cada una trae `pago` y `medio` (ver `conEstadoDePago` en src/lib/cobros.js).
//  - PATCH { action, reserva_id, … }
//          action ∈ confirmar | llegada | cobrado | completar | cancelar | reprogramar |
//                   calificar
//
// Los permisos los validan las RPC (SECURITY DEFINER) y RLS con el JWT del usuario. El
// cliente confiable solo se usa después, para lo que la persona no puede escribir.

import { NextResponse } from 'next/server';
import {
  conEstadoDePago,
  devolverPago,
  intentarConciliar,
  leerPagos,
  pagoVigente,
  recibirEfectivo,
  revisarSinRespuesta,
  terminarPendientes,
  yaEstaPagada,
} from '../../../../src/lib/cobros';
import { cerrarTerminadas, liberarImpagas, plazasEnHorario } from '../../../../src/lib/disponibilidad';
import { puntoAproximado } from '../../../../src/lib/distancia';
import { nombreCorto, pesos } from '../../../../src/lib/formato';
import { diasDeAnticipacion } from '../../../../src/lib/planes';
import {
  correspondeDevolucion,
  impedimentoParaMover,
  impedimentoParaTerminar,
  leerFecha,
  limiteDePago,
  precioReserva,
  puedeCalificar,
  puedeLlegar,
  validarAnticipacion,
  validarVentanaReserva,
} from '../../../../src/lib/reservas';
import { errorDeRpc, serverError } from '../../../../src/lib/security';
import { clienteConfiable, getSesion } from '../../../../src/lib/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CAMPOS =
  'id, estado, fecha_inicio, fecha_fin, duration_hours, precio_total, spot_label, patente_registrada, calificacion, ' +
  'comentario, review_photo_url, created_at, updated_at, conductor_id, estacionamiento_id, ' +
  'estacionamiento:estacionamientos(id, nombre, comuna, direccion, lat, lng, user_id, arrendador, precio_hora, price_per_day, price_per_minute)';

const DEL_LUGAR = 'id, user_id, activo, es_pmr, total_spots, occupied_spots, precio_hora, price_per_minute, price_per_day';

const PARA_MOVER = 'conductor_id, estado, spot_label, precio_total, fecha_inicio, fecha_fin, estacionamiento_id, created_at, updated_at';

const fallo = (status, error) => NextResponse.json({ success: false, error }, { status });

/** El conductor conoce la ubicación exacta cuando la reserva ya está confirmada. */
function paraConductor({ conductor_id: _, estacionamiento, ...reserva }) {
  if (!estacionamiento) return { ...reserva, estacionamiento: null };
  const { user_id: anfitrionId, arrendador, direccion, ...lugar } = estacionamiento;
  const exacta = !anfitrionId || ['confirmada', 'activa', 'completada'].includes(reserva.estado);
  return {
    ...reserva,
    estacionamiento: {
      ...lugar,
      ...(!exacta && puntoAproximado(lugar)),
      anfitrion: anfitrionId ? nombreCorto(arrendador) : null,
      direccion: exacta ? direccion : null,
    },
  };
}

/** Agrega el nombre corto de quien reservó. No está si la base no deja leer su perfil. */
async function paraAnfitrion(bd, reservas) {
  const ids = [...new Set(reservas.map((r) => r.conductor_id))];
  const { data } = await bd.from('perfiles').select('id, nombre, apellido').in('id', ids);
  const nombres = new Map(data?.map((p) => [p.id, nombreCorto(p.nombre, p.apellido)]));
  return reservas.map(({ conductor_id: id, ...reserva }) => ({ ...reserva, conductor: nombres.get(id) ?? null }));
}

export async function GET(request) {
  try {
    const sesion = await getSesion(request);
    if (!sesion) return fallo(401, 'No autenticado.');
    const { db, user } = sesion;
    const bd = clienteConfiable(db);

    const scope = new URL(request.url).searchParams.get('scope') || 'conductor';
    if (scope !== 'conductor' && scope !== 'arrendador') return fallo(400, 'scope debe ser conductor o arrendador.');
    const recibidas = scope === 'arrendador';

    let columna = 'conductor_id';
    let valores = [user.id];
    if (recibidas) {
      const { data: mis, error } = await db.from('estacionamientos').select('id').eq('user_id', user.id);
      if (error) return serverError(request, error, { data: [] });
      if (mis.length === 0) return NextResponse.json({ success: true, scope, estacionamientos: 0, data: [] });
      columna = 'estacionamiento_id';
      valores = mis.map((p) => p.id);
    }

    if (!recibidas) await revisarSinRespuesta(bd, user.id);
    await Promise.all([liberarImpagas(bd, columna, valores), cerrarTerminadas(bd, columna, valores)]);
    const leer = async () => {
      const { data, error } = await bd
        .from('reservas')
        .select(CAMPOS)
        .in(columna, valores)
        .order('fecha_inicio', { ascending: false, nullsFirst: false });
      if (error) throw error;
      return [data, await leerPagos(bd, data)];
    };
    let leido = await leer();
    if (await terminarPendientes(bd, ...leido)) leido = await leer();
    const reservas = conEstadoDePago(...leido, recibidas);
    return NextResponse.json({
      success: true,
      scope,
      ...(recibidas && { estacionamientos: valores.length }),
      data: recibidas ? await paraAnfitrion(bd, reservas) : reservas.map(paraConductor),
    });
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
  const cuando = 'La llegada se registra en una reserva confirmada, desde 15 minutos antes de que empiece.';
  if (!puedeLlegar(reserva)) return fallo(409, cuando);
  const { data, error } = await ctx.bd
    .from('reservas')
    .update({ estado: 'activa' })
    .eq('id', reserva.id)
    .eq('estado', 'confirmada') // pudo cancelarse en este instante
    .select('*');
  if (error) return { error };
  return data.length ? { data: data[0] } : fallo(409, cuando);
}

async function completar({ db, user, reserva_id }) {
  const { data: reserva } = await db.from('reservas').select('estado, fecha_inicio, fecha_fin, conductor_id').eq('id', reserva_id).maybeSingle();
  // Solo la ven las dos partes: quien no la reservó es el anfitrión.
  const impedimento = reserva && impedimentoParaTerminar(reserva, { esAnfitrion: reserva.conductor_id !== user.id });
  return impedimento ? fallo(409, impedimento) : db.rpc('completar_reserva', { p_reserva_id: reserva_id });
}

/** El anfitrión recibió el efectivo. */
async function cobrado(ctx) {
  const reserva = await comoAnfitrion(ctx);
  if (reserva instanceof Response) return reserva;
  // El botón decía cuánto recibió. Si quien reservó la alargó entretanto, no es eso lo que vale.
  const vale = Math.round(Number(reserva.precio_total));
  if (ctx.monto !== undefined && Math.round(Number(ctx.monto)) !== vale) return fallo(409, `Esta reserva cambió: ahora vale ${pesos(vale)}.`);
  const error = await recibirEfectivo(ctx.bd, reserva);
  return error ? fallo(409, error) : { data: reserva };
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

/** Por qué la reserva no cabe en ese horario, o null si su plaza está libre. */
async function sinCupo(bd, lugar, reserva, horario) {
  if (lugar.activo === false) return 'Este estacionamiento no está recibiendo reservas.';
  const libres = (await plazasEnHorario(bd, lugar, horario)).filter((p) => p.estado === 'libre').map((p) => p.etiqueta);
  // Las reservas antiguas no tienen plaza: les basta con que quede alguna.
  if (!reserva.spot_label) return libres.length ? null : 'No quedan plazas libres en ese horario.';
  return libres.includes(reserva.spot_label) ? null : `La plaza ${reserva.spot_label} no está libre en ese horario.`;
}

async function reprogramar({ db, bd, user, reserva_id, ...pedido }) {
  // Se leen una sola vez: lo que se valida y se cobra tiene que ser lo que se guarda.
  const fecha_inicio = leerFecha(pedido.fecha_inicio);
  const fecha_fin = leerFecha(pedido.fecha_fin);
  if (!fecha_inicio || !fecha_fin) return fallo(400, 'Reprogramar requiere fecha_inicio y fecha_fin.');
  // Corrección DEF-03: validar la ventana temporal (término posterior al
  // inicio y no en el pasado) antes de tocar la reserva.
  const ventana = validarVentanaReserva(fecha_inicio, fecha_fin);
  if (!ventana.ok) return fallo(400, ventana.error);

  const leer = () => db.from('reservas').select(PARA_MOVER).eq('id', reserva_id).single();
  const { data: suya, error: sinLeer } = await leer();
  if (sinLeer && sinLeer.code !== 'PGRST116') return { error: sinLeer };
  // No la puede ver: la base responde por qué.
  if (!suya) return db.rpc('reprogramar_reserva', { p_reserva_id: reserva_id, p_fecha_inicio: fecha_inicio, p_fecha_fin: fecha_fin });
  if (suya.conductor_id !== user.id) return fallo(403, 'Solo quien reservó puede cambiar la hora.');
  const { data: perfil } = await db.from('perfiles').select('plan').eq('id', user.id).maybeSingle();
  const anticipacion = validarAnticipacion(fecha_inicio, diasDeAnticipacion(perfil?.plan));
  if (!anticipacion.ok) return fallo(400, anticipacion.error);

  // Lo ya pagado no cambia de precio, aunque el anfitrión haya subido la tarifa.
  const pagada = await yaEstaPagada(bd, reserva_id);
  const { data: actual, error: errorActual } = await leer(); // al averiguarlo pudo quedar confirmada
  if (errorActual) return { error: errorActual };
  const impedimento = impedimentoParaMover(actual, { fecha_inicio, fecha_fin, pagada });
  if (impedimento) return fallo(409, impedimento);

  // Con la sesión de la persona no se ve un lugar que el anfitrión dejó de publicar.
  const { data: lugar, error: errorLugar } = await bd.from('estacionamientos').select(DEL_LUGAR).eq('id', actual.estacionamiento_id).single();
  if (errorLugar) return { error: errorLugar };
  await liberarImpagas(bd, 'estacionamiento_id', [lugar.id]);
  const ocupado = await sinCupo(bd, lugar, actual, { inicio: fecha_inicio, fin: fecha_fin, usuario: user.id, excepto: reserva_id });
  if (ocupado) return fallo(409, ocupado);

  const cambios = {
    fecha_inicio,
    fecha_fin,
    precio_total: pagada ? actual.precio_total : precioReserva(fecha_inicio, fecha_fin, lugar),
    duration_hours: (Date.parse(fecha_fin) - Date.parse(fecha_inicio)) / 3_600_000,
    // La confirma de nuevo el anfitrión, salvo que ya esté pagada o que no haya uno.
    estado: pagada || !lugar.user_id ? 'confirmada' : 'pendiente',
  };
  // Por confirmar y sin pago se libera a los 20 minutos de pedida: si ya pasaron, moverla sería perderla.
  const enEfectivo = (await pagoVigente(bd, reserva_id))?.provider === 'efectivo';
  const limite = limiteDePago({ ...cambios, created_at: actual.created_at, pago: enEfectivo });
  if (limite && limite < Date.now()) {
    return fallo(409, 'Esta reserva no está pagada y, al cambiarle la hora, se liberaría. Págala antes, o reserva de nuevo en ese horario.');
  }

  // Se guarda todo junto, y solo si nadie tocó la reserva desde que se leyó: si se paga, se cancela
  // o se mueve en otra pestaña, el precio no puede quedar con el horario de la otra.
  const { data, error } = await bd
    .from('reservas')
    .update(cambios)
    .eq('id', reserva_id)
    .eq('estado', actual.estado)
    .eq('updated_at', actual.updated_at)
    .select('*');
  if (error) return { error };
  if (!data.length) return fallo(409, 'Esta reserva cambió justo ahora. Revísala y vuelve a intentarlo.');

  // Un pago que se completó mientras se movía vale solo si es por el precio nuevo.
  await intentarConciliar(bd, reserva_id);
  return { data: data[0] };
}

const ACCIONES = {
  confirmar: ({ db, reserva_id }) => db.rpc('confirmar_reserva', { p_reserva_id: reserva_id }),
  llegada,
  completar,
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
