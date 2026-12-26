// Base de datos en memoria con la parte de supabase-js que usan las rutas.
//
// Permite probar un flujo completo (reservar → pagar → cancelar) sin red y mirar cómo
// quedan las tablas. Imita lo que importa de la base real: qué filas deja ver RLS a cada
// usuario, las restricciones únicas y las RPC de reservas.

import { randomUUID } from 'node:crypto';

const ACTIVAS = ['pendiente', 'confirmada', 'activa'];
const seCruzan = (a, b) => a.fecha_inicio < b.fecha_fin && a.fecha_fin > b.fecha_inicio;
/** Lo que sql/017 deja leer solo al servidor: dónde queda la casa de una persona y su nombre. */
const PRIVADAS = /\b(direccion|lat|lng|coordenadas|arrendador)\b|\*/;
/** Lo único que sql/017 deja escribir a una persona por su cuenta. */
const ESCRITURAS = { perfiles: ['update'], vehiculos: ['insert', 'update', 'delete'], favoritos: ['insert', 'delete'] };
const SIN_PERMISO = { data: null, error: { code: '42501', message: 'permission denied' } };
const excepcion = (message) => ({ data: null, error: { code: 'P0001', message } });
const horasDe = ({ fecha_inicio, fecha_fin }) => (Date.parse(fecha_fin) - Date.parse(fecha_inicio)) / 3_600_000;
/** Solo las columnas pedidas, como la API real: si a una ruta le falta una, la prueba lo nota. */
const elegir = (fila, columnas) => {
  const pedidas = columnas.split(',').map((c) => c.trim()).filter(Boolean);
  return !fila || !pedidas.length || pedidas.includes('*') ? fila : Object.fromEntries(pedidas.map((c) => [c, fila[c]]));
};

export function crearBd(inicial = {}) {
  const tablas = {
    reservas: [], payments: [], estacionamientos: [], perfiles: [], spot_locks: [], vehiculos: [], favoritos: [], conversaciones: [], mensajes: [],
    ...structuredClone(inicial),
  };
  const duenio = (estacionamientoId) => tablas.estacionamientos.find((e) => e.id === estacionamientoId)?.user_id ?? null;

  const participa = (c, uid) => Boolean(c) && (c.conductor_id === uid || c.arrendador_id === uid);

  // Qué filas ve cada usuario (políticas de producción).
  const visible = {
    reservas: (uid) => (r) => r.conductor_id === uid || duenio(r.estacionamiento_id) === uid,
    payments: (uid) => (p) => p.user_id === uid,
    perfiles: (uid) => (p) => p.id === uid,
    spot_locks: (uid) => (l) => l.user_id === uid,
    estacionamientos: (uid) => (e) => e.activo !== false || e.user_id === uid,
    vehiculos: (uid) => (v) => v.user_id === uid,
    favoritos: (uid) => (f) => f.user_id === uid,
    conversaciones: (uid) => (c) => participa(c, uid),
    mensajes: (uid) => (m) => participa(tablas.conversaciones.find((c) => c.id === m.conversacion_id), uid),
  };
  /** Error que devolvería la base si se guardara `fila`, o null. */
  function conflicto(tabla, fila) {
    const otras = tablas[tabla].filter((f) => f.id !== fila.id);
    if (tabla === 'payments' && !bd.antesDe017 && fila.status === 'completed' && otras.some((p) => p.reserva_id === fila.reserva_id && p.status === 'completed')) {
      return { code: '23505', message: 'payments_un_completed_por_reserva' };
    }
    if (tabla === 'reservas' && !bd.antesDe017 && fila.spot_label && ACTIVAS.includes(fila.estado) && otras.some(
      (r) => r.estacionamiento_id === fila.estacionamiento_id && r.spot_label === fila.spot_label && ACTIVAS.includes(r.estado) && seCruzan(r, fila),
    )) return { code: '23P01', message: 'reservas_sin_choques' };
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
      let maximo = Infinity;
      let columnas = '';
      const leer = (fila, columna) => {
        const [base, clave] = columna.split('->>');
        return clave ? fila[base]?.[clave]?.toString() : fila[base]; // ->> siempre entrega texto
      };
      const filtrar = (prueba) => (columna, valor) => {
        filtros.push((f) => prueba(leer(f, columna), valor));
        return consulta;
      };

      function ejecutar() {
        if (accion === 'update') bd.antesDeGuardar?.(tabla, valores);
        const fallaForzada = bd.fallas.find((x) => x.tabla === tabla && x.accion === accion);
        if (fallaForzada) return { data: null, error: fallaForzada.error };

        const relacion = columnas.match(/estacionamientos\(([^)]*)\)/)?.[1];
        const delLugar = tabla === 'estacionamientos' ? columnas : relacion ?? '';
        if (uid !== undefined && PRIVADAS.test(delLugar)) return SIN_PERMISO;
        if (uid !== undefined && !['select', 'nada', ...(ESCRITURAS[tabla] ?? [])].includes(accion)) return SIN_PERMISO;
        const propias = columnas.replace(/\b\w+:\w+\([^)]*\)/g, '');

        if (accion === 'insert') {
          const filas = [].concat(valores).map((v) => ({ id: randomUUID(), created_at: new Date().toISOString(), ...(tabla === 'estacionamientos' && { activo: true }), ...v }));
          for (const fila of filas) {
            const error = conflicto(tabla, fila);
            if (error) return { data: null, error };
            tablas[tabla].push(fila);
          }
          return { data: structuredClone(filas.map((f) => elegir(f, propias))), error: null };
        }
        const filas = accion === 'nada' ? [] : tablas[tabla].filter((f) => filtros.every((pasa) => pasa(f)));
        if (accion === 'delete') tablas[tabla] = tablas[tabla].filter((f) => !filas.includes(f));
        if (accion === 'update') {
          for (const fila of filas) {
            const error = conflicto(tabla, { ...fila, ...valores });
            if (error) return { data: null, error };
            Object.assign(fila, valores);
          }
          if (filas.length) bd.alGuardar?.(tabla, valores);
        }
        if (orden) filas.sort((a, b) => (a[orden.columna] < b[orden.columna] ? -1 : 1) * (orden.ascending ? 1 : -1));
        const conRelacion = filas.slice(0, maximo).map((f) => ({
          ...elegir(f, propias),
          ...(relacion && { estacionamiento: elegir(tablas.estacionamientos.filter(puedeVer('estacionamientos')).find((e) => e.id === f.estacionamiento_id), relacion) ?? null }),
        }));
        return { data: structuredClone(conRelacion), error: null };
      }
      const una = async (obligatoria) => {
        const { data, error } = await bd.paso(ejecutar);
        if (error) return { data: null, error };
        if (!data.length && obligatoria) return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
        return { data: data[0] ?? null, error: null };
      };

      const consulta = {
        select: (c = '*') => { columnas = c; return consulta; },
        insert: (v) => { accion = 'insert'; valores = v; return consulta; },
        update: (v) => { accion = 'update'; valores = v; return consulta; },
        upsert: (v, { onConflict = 'id', ignoreDuplicates = false } = {}) => {
          const claves = onConflict.split(',');
          const previa = tablas[tabla].find((f) => claves.every((c) => f[c] === v[c]));
          if (previa) filtros.push((f) => f === previa);
          accion = !previa ? 'insert' : ignoreDuplicates ? 'nada' : 'update';
          valores = v;
          return consulta;
        },
        delete: () => { accion = 'delete'; return consulta; },
        eq: filtrar((a, b) => a === b),
        neq: filtrar((a, b) => a !== b),
        in: filtrar((a, b) => b.includes(a)),
        is: filtrar((a, b) => (a ?? null) === b),
        not: (columna, _is, valor) => filtrar((a, b) => (a ?? null) !== b)(columna, valor),
        lt: filtrar((a, b) => a < b),
        gt: filtrar((a, b) => a > b),
        lte: filtrar((a, b) => a <= b),
        gte: filtrar((a, b) => a >= b),
        ilike: filtrar((a, patron) => {
          const literal = patron.replace(/[.*+?^${}()|[\]]/g, '\\$&').replace(/(?<!\\)%/g, '.*');
          return new RegExp(`^${literal}$`, 'i').test(a ?? '');
        }),
        limit: (n) => { maximo = n; return consulta; },
        order: (columna, { ascending = true } = {}) => { orden = { columna, ascending }; return consulta; },
        single: async () => una(true),
        maybeSingle: async () => una(false),
        // Como las consultas de Supabase, se ejecuta al esperarla con await.
        then: (bien, mal) => bd.paso(ejecutar).then(bien, mal), // NOSONAR
      };
      return consulta;
    }

    const conversacion = (id) => tablas.conversaciones.find((c) => c.id === id && participa(c, uid));
    const RPC = {
      // Como en producción: hasta sql/017 devuelve lugares de todo el país.
      buscar_estacionamientos_radio: () => (uid !== undefined ? SIN_PERMISO : { data: structuredClone(tablas.estacionamientos.filter((e) => e.activo)), error: null }),
      obtener_resenas: ({ p_estacionamiento_id }) => ({
        data: tablas.reservas.filter((r) => r.estacionamiento_id === p_estacionamiento_id && r.calificacion).map((r) => {
          const autor = tablas.perfiles.find((p) => p.id === r.conductor_id);
          return { ...r, autor_nombre: autor?.nombre, autor_apellido: autor?.apellido, autor_avatar_url: null };
        }),
        error: null,
      }),
      iniciar_conversacion({ p_estacionamiento_id: id }) {
        const lugar = tablas.estacionamientos.find((e) => e.id === id);
        if (!lugar?.user_id) return excepcion('Este estacionamiento no tiene un anfitrión con quien conversar');
        const previa = tablas.conversaciones.find((c) => c.estacionamiento_id === id && c.conductor_id === uid);
        if (previa) return { data: { ...previa }, error: null };
        const nueva = {
          id: randomUUID(), estacionamiento_id: id, estacionamiento_nombre: lugar.nombre, conductor_id: uid, arrendador_id: lugar.user_id,
          conductor_nombre: tablas.perfiles.find((p) => p.id === uid)?.nombre, arrendador_nombre: tablas.perfiles.find((p) => p.id === lugar.user_id)?.nombre,
          last_message: null, last_message_at: new Date().toISOString(), conductor_unread: 0, arrendador_unread: 0,
        };
        tablas.conversaciones.push(nueva);
        return { data: { ...nueva }, error: null };
      },
      enviar_mensaje({ p_conversacion_id, p_body }) {
        const c = conversacion(p_conversacion_id);
        if (!c) return excepcion('No autorizado');
        const mensaje = { id: randomUUID(), conversacion_id: c.id, sender_id: uid, body: p_body, created_at: new Date(Date.now() + tablas.mensajes.length).toISOString() };
        tablas.mensajes.push(mensaje);
        c[uid === c.conductor_id ? 'arrendador_unread' : 'conductor_unread'] += 1;
        Object.assign(c, { last_message: p_body, last_message_at: mensaje.created_at });
        return { data: { ...mensaje }, error: null };
      },
      marcar_leida({ p_conversacion_id }) {
        const c = conversacion(p_conversacion_id);
        if (c) c[uid === c.conductor_id ? 'conductor_unread' : 'arrendador_unread'] = 0;
        return { data: null, error: null };
      },
      crear_reserva_pro({ p_estacionamiento_id: id, p_fecha_inicio, p_fecha_fin }) {
        const lugar = tablas.estacionamientos.find((e) => e.id === id);
        const pedida = { fecha_inicio: p_fecha_inicio, fecha_fin: p_fecha_fin };
        const cruzadas = tablas.reservas.filter((r) => r.estacionamiento_id === id && ACTIVAS.includes(r.estado) && seCruzan(r, pedida));
        if (cruzadas.length >= lugar.total_spots) return excepcion('Estacionamiento lleno para el horario solicitado');
        const reserva = {
          id: randomUUID(), estacionamiento_id: id, conductor_id: uid, estado: 'pendiente', ...pedida,
          precio_total: Math.round(horasDe(pedida) * (lugar.precio_hora ?? 0)), spot_label: null, calificacion: null,
          created_at: new Date().toISOString(),
        };
        tablas.reservas.push(reserva);
        return { data: { ...reserva }, error: null };
      },
      confirmar_reserva: ({ p_reserva_id }) => transicion(p_reserva_id, ['pendiente'], 'confirmada', (r) => duenio(r.estacionamiento_id) === uid),
      completar_reserva: ({ p_reserva_id }) => transicion(p_reserva_id, ['confirmada', 'activa'], 'completada'),
      cancelar_reserva_pro({ p_reserva_id }) {
        if (bd.antesDe017) return transicion(p_reserva_id, ACTIVAS, 'cancelada');
        const completos = tablas.payments.filter((p) => p.reserva_id === p_reserva_id && p.status === 'completed');
        // Hasta que la función termina nadie ve la cancelación, y ella no ve lo que se complete.
        return bd.paso(() => {
          const resultado = transicion(p_reserva_id, ACTIVAS, 'cancelada');
          const { conductor_id, fecha_inicio } = resultado.data ?? {};
          if (resultado.data && (uid !== conductor_id || Date.now() <= Date.parse(fecha_inicio) + 15 * 60_000)) {
            for (const p of completos) p.metadata = { ...p.metadata, devolucion_pendiente: new Date().toISOString() };
          }
          return resultado;
        });
      },
      calificar_reserva: ({ p_reserva_id, p_calificacion, p_comentario }) => {
        const r = tablas.reservas.find((x) => x.id === p_reserva_id && x.conductor_id === uid);
        if (!r) return excepcion('Reserva no encontrada');
        return { data: { ...Object.assign(r, { calificacion: p_calificacion, comentario: p_comentario }) }, error: null };
      },
      async reprogramar_reserva({ p_reserva_id, p_fecha_inicio, p_fecha_fin }) {
        const r = tablas.reservas.find((x) => x.id === p_reserva_id);
        if (r?.conductor_id !== uid) return excepcion('Solo el conductor puede reprogramar su reserva');
        const pedida = { fecha_inicio: p_fecha_inicio, fecha_fin: p_fecha_fin };
        const pagada = !bd.antesDe017 && tablas.payments.some((p) => p.reserva_id === r.id && p.status === 'completed');
        if (pagada && horasDe(pedida) !== horasDe(r)) return excepcion('Esta reserva ya está pagada: puedes cambiar la hora, pero no la duración. Para eso, cancélala y reserva de nuevo');
        // En este instante se puede completar un pago, y la función ya no lo ve.
        return bd.paso(() => {
          if (!['pendiente', 'confirmada'].includes(r.estado)) return excepcion('Solo se reprograman reservas pendientes o confirmadas');
          const choque = conflicto('reservas', { ...r, ...pedida });
          if (choque) return { data: null, error: choque };
          const lugar = tablas.estacionamientos.find((e) => e.id === r.estacionamiento_id);
          const sigue = pagada || (!bd.antesDe017 && !lugar.user_id);
          Object.assign(r, pedida, { estado: sigue ? 'confirmada' : 'pendiente' }, !pagada && { precio_total: Math.round(horasDe(pedida) * lugar.precio_hora) });
          return { data: { ...r }, error: null };
        });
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
      async rpc(nombre, args) {
        await bd.antesDeRpc[nombre]?.();
        return bd.paso(() => RPC[nombre](args));
      },
      storage: {
        from: (deposito) => ({
          list: async (carpeta, { limit = 100 } = {}) => {
            const inicio = `${deposito}/${carpeta}/`;
            return { data: [...bd.fotos].filter((f) => f.startsWith(inicio)).slice(0, limit).map((f) => ({ name: f.slice(inicio.length) })), error: null };
          },
          remove: async (rutas) => {
            for (const ruta of rutas) bd.fotos.delete(`${deposito}/${ruta}`);
            return { data: [], error: null };
          },
        }),
      },
      auth: {
        getUser: async () => ({ data: { user: uid ? { id: uid } : null } }),
        admin: {
          async createUser({ email, user_metadata }) {
            if (bd.cuentas.some((c) => c.email === email)) return { data: { user: null }, error: { code: 'email_exists', message: 'already registered' } };
            const cuenta = { id: randomUUID(), email, user_metadata };
            bd.cuentas.push(cuenta);
            return { data: { user: cuenta }, error: null };
          },
          async deleteUser(id, soloVaciar) {
            bd.cerradas.push({ id, soloVaciar });
            return { data: {}, error: null };
          },
        },
      },
    };
  }

  const bd = {
    tablas,
    /** Fallas a provocar: { tabla, accion, error }. */
    fallas: [],
    /** Lo que hace otra persona justo antes o justo después de una escritura: (tabla, valores) => {}. */
    antesDeGuardar: null,
    alGuardar: null,
    /** Lo que alcanza a pasar justo antes de una función de la base: { reprogramar_reserva: async () => … }. */
    antesDeRpc: {},
    /** Por aquí pasa cada operación: `cruces.js` la cambia para decidir cuándo ocurre. */
    paso: async (operacion) => operacion(),
    /** Con las funciones de antes, y sin el índice que impide dos pagos completados de una reserva. */
    antesDe017: false,
    /** Cuentas de Supabase Auth, y las que se cerraron. */
    cuentas: [],
    cerradas: [],
    /** Fotos guardadas: "deposito/carpeta/archivo". */
    fotos: new Set(),
    /** Cliente con RLS: `null` es una visita sin sesión. */
    como: (uid) => cliente(uid),
    /** Cliente con la clave de servicio: ve y escribe todo. */
    servicio: () => cliente(undefined),
  };
  return bd;
}
