// Base de datos en memoria con la parte de supabase-js que usan las rutas.
//
// Permite probar un flujo completo (reservar → pagar → cancelar) sin red y mirar cómo
// quedan las tablas. Imita lo que importa de la base real: qué filas deja ver RLS a cada
// usuario, las restricciones únicas y las RPC de reservas.

import { randomUUID } from 'node:crypto';

const ACTIVAS = ['pendiente', 'confirmada', 'activa'];
const seCruzan = (a, b) => a.fecha_inicio < b.fecha_fin && a.fecha_fin > b.fecha_inicio;
const excepcion = (message) => ({ data: null, error: { code: 'P0001', message } });

export function crearBd(inicial = {}) {
  const tablas = { reservas: [], payments: [], estacionamientos: [], perfiles: [], spot_locks: [], ...structuredClone(inicial) };
  const duenio = (estacionamientoId) => tablas.estacionamientos.find((e) => e.id === estacionamientoId)?.user_id ?? null;

  // Qué filas ve cada usuario (políticas de producción).
  const visible = {
    reservas: (uid) => (r) => r.conductor_id === uid || duenio(r.estacionamiento_id) === uid,
    payments: (uid) => (p) => p.user_id === uid,
    perfiles: (uid) => (p) => p.id === uid,
    spot_locks: (uid) => (l) => l.user_id === uid,
    estacionamientos: () => () => true,
  };

  /** Error que devolvería la base si se guardara `fila`, o null. */
  function conflicto(tabla, fila) {
    const otras = tablas[tabla].filter((f) => f.id !== fila.id);
    if (tabla === 'payments' && fila.status === 'completed' && otras.some((p) => p.reserva_id === fila.reserva_id && p.status === 'completed')) {
      return { code: '23505', message: 'payments_un_completed_por_reserva' };
    }
    if (tabla === 'spot_locks' && otras.some((l) => l.estacionamiento_id === fila.estacionamiento_id && l.spot_label === fila.spot_label)) {
      return { code: '23505', message: 'spot_locks_estacionamiento_id_spot_label_key' };
    }
    return null;
  }

  function cliente(uid) {
    const puedeVer = (tabla) => (uid === undefined ? () => true : visible[tabla](uid));

    function from(tabla) {
      const filtros = [puedeVer(tabla)];
      let accion = 'select';
      let valores;
      let orden;
      const leer = (fila, columna) => {
        const [base, clave] = columna.split('->>');
        return clave ? fila[base]?.[clave] : fila[base];
      };
      const filtrar = (prueba) => (columna, valor) => {
        filtros.push((f) => prueba(leer(f, columna), valor));
        return consulta;
      };

      function ejecutar() {
        const fallaForzada = bd.fallas.find((x) => x.tabla === tabla && x.accion === accion);
        if (fallaForzada) return { data: null, error: fallaForzada.error };

        if (accion === 'insert') {
          const filas = [].concat(valores).map((v) => ({ id: randomUUID(), created_at: new Date().toISOString(), ...v }));
          for (const fila of filas) {
            const error = conflicto(tabla, fila);
            if (error) return { data: null, error };
            tablas[tabla].push(fila);
          }
          return { data: structuredClone(filas), error: null };
        }
        const filas = tablas[tabla].filter((f) => filtros.every((pasa) => pasa(f)));
        if (accion === 'delete') tablas[tabla] = tablas[tabla].filter((f) => !filas.includes(f));
        if (accion === 'update') {
          for (const fila of filas) {
            const error = conflicto(tabla, { ...fila, ...valores });
            if (error) return { data: null, error };
            Object.assign(fila, valores);
          }
        }
        if (orden) filas.sort((a, b) => (a[orden.columna] < b[orden.columna] ? -1 : 1) * (orden.ascending ? 1 : -1));
        const conRelacion = filas.map((f) =>
          'estacionamiento_id' in f ? { ...f, estacionamiento: tablas.estacionamientos.find((e) => e.id === f.estacionamiento_id) ?? null } : f,
        );
        return { data: structuredClone(conRelacion), error: null };
      }
      const una = (obligatoria) => {
        const { data, error } = ejecutar();
        if (error) return { data: null, error };
        if (!data.length && obligatoria) return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
        return { data: data[0] ?? null, error: null };
      };

      const consulta = {
        select: () => consulta,
        insert: (v) => { accion = 'insert'; valores = v; return consulta; },
        update: (v) => { accion = 'update'; valores = v; return consulta; },
        delete: () => { accion = 'delete'; return consulta; },
        eq: filtrar((a, b) => a === b),
        in: filtrar((a, b) => b.includes(a)),
        lt: filtrar((a, b) => a < b),
        gt: filtrar((a, b) => a > b),
        order: (columna, { ascending = true } = {}) => { orden = { columna, ascending }; return consulta; },
        single: async () => una(true),
        maybeSingle: async () => una(false),
        then: (bien, mal) => Promise.resolve().then(ejecutar).then(bien, mal),
      };
      return consulta;
    }

    const RPC = {
      crear_reserva_pro({ p_estacionamiento_id: id, p_fecha_inicio, p_fecha_fin }) {
        const lugar = tablas.estacionamientos.find((e) => e.id === id);
        const pedida = { fecha_inicio: p_fecha_inicio, fecha_fin: p_fecha_fin };
        const cruzadas = tablas.reservas.filter((r) => r.estacionamiento_id === id && ACTIVAS.includes(r.estado) && seCruzan(r, pedida));
        if (cruzadas.length >= lugar.total_spots) return excepcion('Estacionamiento lleno para el horario solicitado');
        const horas = (Date.parse(p_fecha_fin) - Date.parse(p_fecha_inicio)) / 3_600_000;
        const reserva = {
          id: randomUUID(), estacionamiento_id: id, conductor_id: uid, estado: 'pendiente', ...pedida,
          precio_total: Math.round(horas * (lugar.precio_hora ?? 0)), spot_label: null, calificacion: null,
          created_at: new Date().toISOString(),
        };
        tablas.reservas.push(reserva);
        return { data: { ...reserva }, error: null };
      },
      confirmar_reserva: ({ p_reserva_id }) => transicion(p_reserva_id, ['pendiente'], 'confirmada', (r) => duenio(r.estacionamiento_id) === uid),
      completar_reserva: ({ p_reserva_id }) => transicion(p_reserva_id, ['confirmada', 'activa'], 'completada'),
      cancelar_reserva_pro: ({ p_reserva_id }) => transicion(p_reserva_id, ACTIVAS, 'cancelada'),
      calificar_reserva: ({ p_reserva_id, p_calificacion, p_comentario }) => {
        const r = tablas.reservas.find((x) => x.id === p_reserva_id && x.conductor_id === uid);
        if (!r) return excepcion('Reserva no encontrada');
        return { data: { ...Object.assign(r, { calificacion: p_calificacion, comentario: p_comentario }) }, error: null };
      },
      reprogramar_reserva: ({ p_reserva_id, p_fecha_inicio, p_fecha_fin }) => {
        const r = tablas.reservas.find((x) => x.id === p_reserva_id);
        if (r?.conductor_id !== uid) return excepcion('Solo el conductor puede reprogramar su reserva');
        return { data: { ...Object.assign(r, { fecha_inicio: p_fecha_inicio, fecha_fin: p_fecha_fin, estado: 'pendiente' }) }, error: null };
      },
    };
    function transicion(id, desde, hasta, autorizado = (r) => r.conductor_id === uid || duenio(r.estacionamiento_id) === uid) {
      const r = tablas.reservas.find((x) => x.id === id);
      if (!r) return excepcion('Reserva no encontrada');
      if (!autorizado(r)) return excepcion('No autorizado');
      if (!desde.includes(r.estado)) return excepcion('La reserva no está en un estado válido para esto');
      return { data: { ...Object.assign(r, { estado: hasta }) }, error: null };
    }

    return {
      from,
      rpc: async (nombre, args) => RPC[nombre](args),
      auth: { getUser: async () => ({ data: { user: uid ? { id: uid } : null } }) },
    };
  }

  const bd = {
    tablas,
    /** Fallas a provocar: { tabla, accion, error }. */
    fallas: [],
    /** Cliente con RLS: `null` es una visita sin sesión. */
    como: (uid) => cliente(uid),
    /** Cliente con la clave de servicio: ve y escribe todo. */
    servicio: () => cliente(undefined),
  };
  return bd;
}
