// Ejecuta las migraciones en un PostgreSQL de verdad y comprueba dos cosas: que nadie pueda
// saltarse la web, y que la web siga funcionando. Se corre con `npm run test:sql`.

import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { distanciaKm, radioEnLaBase } from '../../apps/web/src/lib/distancia.js';
import { nombreCorto } from '../../apps/web/src/lib/formato.js';
import { calcTotal } from '../../apps/web/src/lib/pricing.js';
import { como, consigue, copiar, crearBase, ejecutar, servidor } from './base.mjs';
import { ANA, CASA, CERRADO, DATOS, DEMO, EN_CURSO, EVA, LUIS, PAGADA, PATIO, PENDIENTE, TERMINADA } from './datos.mjs';

const reservar = (lugar, desde, hasta) => `SELECT * FROM crear_reserva_pro(${lugar}, now() + interval '${desde}', now() + interval '${hasta}')`;

let antes; // solo el esquema de producción
let ahora; // con las reglas de 017
before(async () => {
  antes = await crearBase();
  await antes.exec(DATOS);
  ahora = await copiar(antes);
  await ejecutar(ahora, '017_reglas_en_la_base.sql');
});

const ATAQUES = [
  ['anotarse un pago', LUIS, `INSERT INTO payments (reserva_id, user_id, amount, status) VALUES ('${PENDIENTE}', '${LUIS}', 1, 'completed') RETURNING id`],
  ['cambiar el precio de su reserva', LUIS, `UPDATE reservas SET precio_total = 1 WHERE id = '${PENDIENTE}' RETURNING id`],
  ['confirmar su propia reserva', LUIS, `UPDATE reservas SET estado = 'confirmada' WHERE id = '${PENDIENTE}' RETURNING id`],
  ['crear una reserva sin que se revise el cupo', LUIS, `INSERT INTO reservas (estacionamiento_id, conductor_id, estado) VALUES (${CASA}, '${LUIS}', 'activa') RETURNING id`],
  ['borrar una reserva', LUIS, `DELETE FROM reservas WHERE id = '${TERMINADA}' RETURNING id`],
  ['ponerse el plan Premium', LUIS, `UPDATE perfiles SET plan = 'premium' WHERE id = '${LUIS}' RETURNING id`],
  ['borrar su perfil para crearlo con otro plan', LUIS, `DELETE FROM perfiles WHERE id = '${LUIS}' RETURNING id`],
  ['hacerse pasar por la empresa', LUIS, `UPDATE perfiles SET nombre = 'Soporte', apellido = 'Parkings Together' WHERE id = '${LUIS}' RETURNING id`],
  ['escribir un libro en su nombre', LUIS, `UPDATE perfiles SET nombre = repeat('a', 5000) WHERE id = '${LUIS}' RETURNING id`],
  ['ponerse cinco estrellas', ANA, `UPDATE estacionamientos SET rating = 5, reviews_count = 900 WHERE id = ${CASA} RETURNING id`],
  ['publicar más de lo que permite su plan', ANA, `INSERT INTO estacionamientos (nombre, lat, lng, user_id) VALUES ('Otro', 0, 0, '${ANA}') RETURNING id`],
  ['leer direcciones sin tener cuenta', null, 'SELECT direccion, lat, lng FROM estacionamientos WHERE user_id IS NOT NULL'],
  ['leer direcciones con una cuenta', EVA, 'SELECT coordenadas FROM estacionamientos WHERE user_id IS NOT NULL'],
  ['leer direcciones con la búsqueda', null, 'SELECT direccion FROM buscar_estacionamientos_radio(-33.42, -70.61, 10)'],
  ['ver un lugar que no está publicado', EVA, `SELECT nombre FROM estacionamientos WHERE id = ${CERRADO}`],
  ['dar con una reserva a partir de su reseña', null, `SELECT 1 FROM obtener_resenas(${CASA}) WHERE id = '${TERMINADA}'`],
  ['saber el apellido de quien dejó una reseña', null, `SELECT 1 FROM obtener_resenas(${CASA}) WHERE autor_nombre ~ 'Pérez'`],
  ['ver qué plaza está eligiendo otra persona', EVA, 'SELECT user_id FROM spot_locks'],
  ['reservar su propio estacionamiento', ANA, reservar(CASA, '1 hour', '2 hours')],
  ['reservar gratis un lugar que cobra por día', LUIS, `SELECT 1 FROM (${reservar(PATIO, '1 hour', '2 days')}) r WHERE precio_total = 0`],
  ['reservar un lugar que no recibe reservas', LUIS, reservar(CERRADO, '1 hour', '2 hours')],
  ['ocupar un lugar por un año', LUIS, reservar(DEMO, '1 hour', '365 days')],
  ['reservar unos segundos, que se redondean a gratis', LUIS, reservar(DEMO, '1 hour', '1 hour 20 seconds')],
  ['ocupar un lugar sin decir hasta cuándo', LUIS, `SELECT * FROM reservar_estacionamiento(${CASA})`],
  ['terminar una reserva antes de ir', LUIS, `SELECT * FROM completar_reserva('${PAGADA}')`],
  ['terminar una reserva pagada antes de que empiece', ANA, `SELECT * FROM completar_reserva('${PAGADA}')`],
  ['mover una reserva que ya empezó, para cancelarla después', LUIS, `SELECT * FROM reprogramar_reserva('${EN_CURSO}', now() + interval '7 days', now() + interval '7 days 2 hours')`],
  ['alargar una reserva ya pagada', LUIS, `SELECT * FROM reprogramar_reserva('${PAGADA}', now() + interval '7 days', now() + interval '9 days')`],
];

describe('ya nadie puede', () => {
  for (const [que, quien, sql] of ATAQUES) {
    test(que, async () => {
      assert.equal(await consigue(antes, quien, sql), true, 'el ataque tiene que funcionar sin 017: si no, no prueba nada');
      assert.equal(await consigue(ahora, quien, sql), false);
    });
  }

  test('dejar a los demás sin mensajes: hay un máximo por minuto', async () => {
    const [{ id }] = await como(ahora, EVA, `SELECT id FROM iniciar_conversacion(${CASA})`);
    const enviar = () => como(ahora, EVA, "SELECT id FROM enviar_mensaje($1, 'hola')", [id]);
    for (let i = 0; i < 20; i += 1) await enviar();
    await assert.rejects(enviar, /muy rápido/);
  });
});

describe('la web sigue funcionando', () => {
  test('el mapa es público', async () => {
    const lugares = await como(ahora, null, 'SELECT id, nombre, precio_hora, comuna, photos, user_id FROM estacionamientos WHERE activo');
    assert.equal(lugares.length, 3);
  });

  test('cada persona cambia su perfil, sus vehículos y sus favoritos, y nada de los demás', async () => {
    const mio = await como(ahora, LUIS, `UPDATE perfiles SET telefono = '+56 9 1234 5678' WHERE true RETURNING id`);
    assert.deepEqual(mio, [{ id: LUIS }]);
    const auto = (duenio) => como(ahora, LUIS, "INSERT INTO vehiculos (user_id, patente, modelo, color) VALUES ($1, 'ABCD12', '', '') RETURNING id", [duenio]);
    assert.equal((await auto(LUIS)).length, 1);
    await assert.rejects(auto(EVA), /row-level security/);
    // Marcar dos veces el mismo favorito, como hace la ruta.
    const guardar = `INSERT INTO favoritos (user_id, estacionamiento_id) VALUES ('${LUIS}', ${CASA}) ON CONFLICT (user_id, estacionamiento_id) DO NOTHING`;
    await como(ahora, LUIS, guardar);
    await como(ahora, LUIS, guardar);
    assert.equal((await como(ahora, LUIS, 'SELECT id FROM favoritos')).length, 1);
    assert.equal((await como(ahora, EVA, 'SELECT id FROM favoritos')).length, 0);
    const [{ id: oculto }] = await servidor(ahora, "SELECT id FROM estacionamientos WHERE nombre = 'Cerrado'");
    await assert.rejects(como(ahora, EVA, `INSERT INTO favoritos (user_id, estacionamiento_id) VALUES ('${EVA}', ${oculto})`), { code: '42501' });
  });

  test('una cuenta nueva recibe su perfil', async () => {
    await ahora.transaction(async (tx) => {
      await tx.exec('SET LOCAL ROLE supabase_auth_admin');
      await tx.exec(`INSERT INTO auth.users (email, raw_user_meta_data) VALUES ('nueva@prueba.cl', '{"nombre": "Nueva"}')`);
    });
    const [perfil] = await servidor(ahora, "SELECT p.nombre, p.plan FROM perfiles p JOIN auth.users u USING (id) WHERE u.email = 'nueva@prueba.cl'");
    assert.deepEqual(perfil, { nombre: 'Nueva', plan: 'free' });
  });

  test('reservar, confirmar, terminar y opinar', async () => {
    const [reserva] = await como(ahora, LUIS, reservar(CASA, '1 hour', '3 hours 30 minutes'));
    assert.deepEqual([reserva.estado, Number(reserva.precio_total), Number(reserva.duration_hours)], ['pendiente', 3750, 2.5]);
    const { id } = reserva;

    await assert.rejects(como(ahora, LUIS, 'SELECT confirmar_reserva($1)', [id]), /Solo el arrendador/);
    await como(ahora, ANA, 'SELECT confirmar_reserva($1)', [id]);
    assert.equal((await como(ahora, ANA, 'SELECT id FROM reservas WHERE id = $1', [id])).length, 1, 'la anfitriona ve la reserva que recibió');
    assert.equal((await como(ahora, EVA, 'SELECT id FROM reservas')).length, 0);

    await servidor(ahora, "UPDATE reservas SET fecha_inicio = now() - interval '2 hours', fecha_fin = now() - interval '1 minute' WHERE id = $1", [id]);
    await como(ahora, LUIS, 'SELECT completar_reserva($1)', [id]);
    await como(ahora, LUIS, "SELECT calificar_reserva($1, 5, '  Todo bien  ')", [id]);
    const resenas = await como(ahora, null, `SELECT calificacion, comentario, autor_nombre, autor_apellido FROM obtener_resenas(${CASA})`);
    assert.deepEqual(resenas[0], { calificacion: 5, comentario: 'Todo bien', autor_nombre: 'Luis P.', autor_apellido: null });
    const [nota] = await como(ahora, null, `SELECT rating, reviews_count FROM estacionamientos WHERE id = ${CASA}`);
    assert.deepEqual(nota, { rating: 4.5, reviews_count: 2 });
  });

  test('la anfitriona puede terminar una reserva cuando el auto se va antes', async () => {
    assert.equal(await consigue(ahora, ANA, `SELECT * FROM completar_reserva('${EN_CURSO}')`), true);
  });

  test('y no puede mientras todavía se pueda cancelar con devolución, aunque el auto ya haya llegado', async () => {
    const poner = (estado, inicio) => servidor(ahora, "UPDATE reservas SET estado = $2, fecha_inicio = now() + $3::interval WHERE id = $1", [EN_CURSO, estado, inicio]);
    for (const [inicio, puede] of [['10 minutes', false], ['-14 minutes', false], ['-16 minutes', true]]) {
      await poner('activa', inicio);
      assert.equal(await consigue(ahora, ANA, `SELECT * FROM completar_reserva('${EN_CURSO}')`), puede, inicio);
    }
    await poner('confirmada', '-1 hour');
  });

  test('un lugar sin anfitrión confirma solo', async () => {
    const [{ estado }] = await como(ahora, EVA, reservar(DEMO, '1 hour', '2 hours'));
    assert.equal(estado, 'confirmada');
  });

  test('no se aceptan más reservas que plazas, ni más de cinco por confirmar', async () => {
    const enPatio = () => como(ahora, EVA, reservar(PATIO, '10 days', '11 days'));
    await enPatio();
    await assert.rejects(enPatio, /lleno/);
    for (let i = 0; i < 4; i += 1) await como(ahora, EVA, reservar(CASA, `${12 + i} days`, `${12 + i} days 1 hour`));
    await assert.rejects(como(ahora, EVA, reservar(CASA, '20 days', '20 days 1 hour')), /Tienes 5 reservas/);
  });

  test('dos reservas cortas en la misma plaza no le cierran la otra a una larga', async () => {
    const enA1 = async (desde, hasta) => {
      const [{ id }] = await como(ahora, LUIS, reservar(CASA, desde, hasta));
      await servidor(ahora, "UPDATE reservas SET spot_label = 'A1' WHERE id = $1", [id]);
    };
    await enA1('25 days', '25 days 1 hour');
    await enA1('25 days 3 hours', '25 days 4 hours');
    const todoElRato = reservar(CASA, '25 days', '25 days 4 hours');
    await servidor(ahora, "UPDATE reservas SET estado = 'cancelada' WHERE conductor_id = $1 AND estado = 'pendiente'", [EVA]);
    await como(ahora, EVA, todoElRato);
    await assert.rejects(como(ahora, EVA, todoElRato), /lleno/);
  });

  test('dos reservas no comparten plaza y horario, aunque se pidan a la vez', async () => {
    const mover = (inicio, fin) =>
      servidor(ahora, `UPDATE reservas SET fecha_inicio = now() + interval '${inicio}', fecha_fin = now() + interval '${fin}' WHERE id = '${PENDIENTE}'`);
    await assert.rejects(mover('6 days 1 hour', '6 days 3 hours'), { code: '23P01' });
    await mover('6 days 3 hours', '6 days 4 hours');
  });

  test('una reserva se paga una sola vez', async () => {
    const pagar = (estado) =>
      servidor(ahora, `INSERT INTO payments (reserva_id, user_id, amount, status) VALUES ('${PAGADA}', '${LUIS}', 3000, '${estado}')`);
    await pagar('pending');
    await assert.rejects(pagar('completed'), { code: '23505' });
    assert.equal((await como(ahora, LUIS, 'SELECT id FROM payments')).length, 2);
    assert.equal((await como(ahora, ANA, 'SELECT id FROM payments')).length, 0);
  });

  test('cambiar la hora: vuelve a quedar por confirmar, salvo que ya esté pagada', async () => {
    const mover = (id, inicio, fin) =>
      como(ahora, LUIS, `SELECT * FROM reprogramar_reserva('${id}', now() + interval '${inicio}', now() + interval '${fin}')`);
    await servidor(ahora, `UPDATE estacionamientos SET precio_hora = 1800 WHERE id = ${CASA}`);
    const [pagada] = await mover(PAGADA, '8 days', '8 days 2 hours');
    assert.deepEqual([pagada.estado, Number(pagada.precio_total)], ['confirmada', 3000], 'la tarifa nueva no toca lo que ya pagó');
    await servidor(ahora, `UPDATE estacionamientos SET precio_hora = 1500 WHERE id = ${CASA}`);
    await como(ahora, ANA, `SELECT confirmar_reserva('${PENDIENTE}')`);
    const [sinPagar] = await mover(PENDIENTE, '9 days', '9 days 3 hours');
    assert.deepEqual([sinPagar.estado, Number(sinPagar.precio_total)], ['pendiente', 4500]);
  });

  test('al cancelar, lo que se debe devolver queda anotado', async () => {
    const debe = async (id) =>
      (await servidor(ahora, "SELECT metadata ? 'devolucion_pendiente' AS debe FROM payments WHERE reserva_id = $1 AND status = 'completed'", [id]))[0]?.debe;
    const pagada = async (inicio) => {
      const [{ id }] = await servidor(
        ahora,
        `INSERT INTO reservas (estacionamiento_id, conductor_id, estado, precio_total, fecha_inicio, fecha_fin)
         VALUES (${DEMO}, '${LUIS}', 'confirmada', 1000, now() + $1::interval, now() + interval '1 day') RETURNING id`,
        [inicio],
      );
      await servidor(ahora, `INSERT INTO payments (reserva_id, user_id, amount, status) VALUES ($1, '${LUIS}', 1000, 'completed')`, [id]);
      return id;
    };
    const aTiempo = await pagada('-10 minutes');
    const tarde = await pagada('-20 minutes');
    await assert.rejects(como(ahora, EVA, 'SELECT cancelar_reserva_pro($1)', [aTiempo]), /No autorizado/);
    await como(ahora, LUIS, 'SELECT cancelar_reserva_pro($1)', [aTiempo]);
    await como(ahora, LUIS, 'SELECT cancelar_reserva_pro($1)', [tarde]);
    await como(ahora, ANA, 'SELECT cancelar_reserva_pro($1)', [PAGADA]);
    assert.deepEqual([await debe(aTiempo), await debe(tarde), await debe(PAGADA)], [true, null, true]);
  });

  test('conversar: cada parte ve lo suyo y nadie más', async () => {
    const [conv] = await como(ahora, LUIS, `SELECT * FROM iniciar_conversacion(${CASA})`);
    assert.deepEqual([conv.conductor_nombre, conv.arrendador_nombre], ['Luis P.', 'Ana R.']);
    assert.equal((await como(ahora, LUIS, `SELECT id FROM iniciar_conversacion(${CASA})`))[0].id, conv.id, 'abrirla otra vez no la repite');
    await como(ahora, LUIS, "SELECT enviar_mensaje($1, ' ¿Está techado? ')", [conv.id]);
    const deAna = await como(ahora, ANA, 'SELECT last_message, arrendador_unread FROM conversaciones WHERE id = $1', [conv.id]);
    assert.deepEqual(deAna, [{ last_message: '¿Está techado?', arrendador_unread: 1 }]);
    await como(ahora, ANA, 'SELECT marcar_leida($1)', [conv.id]);
    assert.equal((await como(ahora, ANA, 'SELECT arrendador_unread n FROM conversaciones WHERE id = $1', [conv.id]))[0].n, 0);
    assert.equal((await como(ahora, EVA, 'SELECT id FROM mensajes WHERE conversacion_id = $1', [conv.id])).length, 0);
    await assert.rejects(como(ahora, EVA, "SELECT enviar_mensaje($1, 'hola')", [conv.id]), /No autorizado/);
    await assert.rejects(como(ahora, LUIS, `SELECT iniciar_conversacion(${DEMO})`), /no tiene un anfitrión/);
  });

  test('quitar una foto del anuncio la borra de verdad', async () => {
    const borrar = "DELETE FROM storage.objects WHERE bucket_id = 'parking-photos' RETURNING name";
    assert.equal(await consigue(antes, ANA, borrar), false);
    assert.equal(await consigue(ahora, EVA, borrar), false);
    assert.equal(await consigue(ahora, ANA, borrar), true);
  });

  test('buscar cerca devuelve solo lo que está cerca, ordenado', async () => {
    const buscar = (db, filtros = '') => servidor(db, `SELECT nombre FROM buscar_estacionamientos_radio(-33.4263, -70.6171, 5 ${filtros})`);
    assert.equal((await buscar(antes)).length, 3, 'antes devolvía todo el país');
    assert.deepEqual((await buscar(ahora)).map((l) => l.nombre), ['Casa de Ana', 'Patio por día']);
    const enTodas = (texto) => servidor(ahora, 'SELECT nombre FROM buscar_estacionamientos_radio(-33.2, -71, 500, $1)', [texto]);
    assert.deepEqual((await enTodas('50%')).map((l) => l.nombre), ['Recinto 50% techado']);
    assert.equal((await enTodas('_')).length, 0);
  });

  test('las notas salen solo de reseñas reales', async () => {
    const notas = "SELECT rating, reviews_count FROM estacionamientos WHERE nombre = 'Recinto 50% techado'";
    assert.deepEqual(await como(antes, null, notas), [{ rating: 4.5, reviews_count: 10 }]);
    assert.deepEqual(await como(ahora, null, notas), [{ rating: 0, reviews_count: 0 }]);
  });
});

describe('la base calcula lo mismo que la web', () => {
  test('el precio, con cualquier combinación de tarifas', async () => {
    const casos = [];
    for (let minutos = 1; minutos <= 4400; minutos += 11) {
      for (const price_per_day of [null, 7990, 20000]) {
        for (const precio_hora of [null, 990, 1500]) {
          for (const price_per_minute of [null, 0.29, 16.67, 25]) {
            const tarifas = { price_per_day, precio_hora, price_per_minute };
            casos.push({ minutos, ...tarifas, total: calcTotal(0, 0, minutos, tarifas) });
          }
        }
      }
    }
    const distintos = await ahora.query(
      `SELECT c.*, precio_estadia(minutos, price_per_day, precio_hora, price_per_minute) AS en_la_base
       FROM jsonb_to_recordset($1) AS c (minutos integer, price_per_day numeric, precio_hora numeric, price_per_minute numeric, total integer)
       WHERE precio_estadia(minutos, price_per_day, precio_hora, price_per_minute) <> total LIMIT 3`,
      [JSON.stringify(casos)],
    );
    assert.deepEqual(distintos.rows, []);
  });

  test('la distancia: la base encuentra todo lo que la web muestra dentro del radio', async () => {
    const rad = Math.PI / 180;
    const casos = [];
    for (const lat of [-18.5, -33.4, -53.2]) {
      for (const km of [1, 100]) {
        for (let rumbo = 0; rumbo < 360; rumbo += 45) {
          const [arco, desde] = [(km * 0.9999) / 6371, lat * rad];
          const hasta = Math.asin(Math.sin(desde) * Math.cos(arco) + Math.cos(desde) * Math.sin(arco) * Math.cos(rumbo * rad));
          const giro = Math.atan2(Math.sin(rumbo * rad) * Math.sin(arco) * Math.cos(desde), Math.cos(arco) - Math.sin(desde) * Math.sin(hasta));
          casos.push({ lat, km, rumbo, lat2: hasta / rad, lng2: -70.6 + giro / rad });
        }
      }
    }
    for (const c of casos) assert.ok(distanciaKm(c.lat, -70.6, c.lat2, c.lng2) <= c.km);
    const fuera = async (radio) => (await ahora.query(
      `SELECT lat, km, rumbo FROM jsonb_to_recordset($1) AS c (lat float8, km float8, rumbo int, lat2 float8, lng2 float8, radio float8)
       WHERE NOT ST_DWithin(ST_SetSRID(ST_MakePoint(-70.6, lat), 4326)::geography, ST_SetSRID(ST_MakePoint(lng2, lat2), 4326)::geography, radio * 1000)`,
      [JSON.stringify(casos.map((c) => ({ ...c, radio: radio(c.km) })))],
    )).rows;
    assert.ok((await fuera((km) => km + 0.1)).length > 0, 'una holgura fija no alcanza en radios grandes');
    assert.deepEqual(await fuera(radioEnLaBase), []);
  });

  test('el nombre corto', async () => {
    for (const nombre of ['Luis Pérez Vera', 'Eva', '  Ana   maría ', 'Ana R.', 'Cuenta cerrada', '', null]) {
      const { rows } = await ahora.query('SELECT nombre_corto($1) AS corto', [nombre]);
      assert.equal(rows[0].corto, nombreCorto(nombre), JSON.stringify(nombre));
    }
  });
});

describe('las migraciones', () => {
  test('017 se puede repetir y su comprobación final dice que sí a todo', async () => {
    const resultados = await ejecutar(ahora, '017_reglas_en_la_base.sql');
    const reglas = resultados.at(-1).rows;
    assert.ok(reglas.length >= 8);
    assert.deepEqual(reglas.filter((r) => r.cumple !== 'sí'), []);
  });

  test('017 se aplica aunque queden datos de antes que no cumplen las reglas, y los corrige', async () => {
    const base = await copiar(antes);
    await base.exec(`
      INSERT INTO reservas (estacionamiento_id, conductor_id, estado, spot_label, fecha_inicio, fecha_fin)
        SELECT ${PATIO}, '${LUIS}', estado, 'A1', now() - interval '9 days', now() - interval '8 days'
        FROM unnest(ARRAY['pendiente', 'pendiente', 'confirmada', 'activa']) AS estado;
      INSERT INTO payments (reserva_id, user_id, amount, status) SELECT id, '${LUIS}', 8000, 'completed' FROM reservas WHERE estacionamiento_id = ${PATIO} LIMIT 1;
      INSERT INTO vehiculos (user_id, patente, modelo, color) VALUES ('${LUIS}', 'ab-cd 12', '', '');
      INSERT INTO estacionamientos (nombre, lat, lng, user_id, total_spots, precio_hora) VALUES ('Sin plazas', 0, 0, '${ANA}', 0, -5);
      INSERT INTO payments (reserva_id, user_id, amount, status) VALUES (gen_random_uuid(), '${LUIS}', 1, 'failed');
    `);
    await ejecutar(base, '017_reglas_en_la_base.sql');
    const { rows: cerradas } = await base.query('SELECT estado, count(*)::int AS n FROM reservas WHERE estacionamiento_id = $1 GROUP BY 1 ORDER BY 1', [PATIO]);
    assert.deepEqual(cerradas, [{ estado: 'cancelada', n: 1 }, { estado: 'completada', n: 3 }]);
    assert.deepEqual((await base.query('SELECT patente FROM vehiculos')).rows, [{ patente: 'ABCD12' }]);
    assert.deepEqual((await base.query("SELECT activo, total_spots, precio_hora FROM estacionamientos WHERE nombre = 'Sin plazas'")).rows, [{ activo: false, total_spots: 1, precio_hora: 0 }]);
    assert.equal((await base.query("SELECT estado FROM reservas WHERE id = $1", [EN_CURSO])).rows[0].estado, 'confirmada', 'lo que sigue en curso no se toca');
  });

  test('017_antes encuentra lo que haría fallar a 017', async () => {
    const revisar = async (base) => (await ejecutar(base, '017_antes.sql')).at(-1).rows;
    assert.deepEqual(await revisar(antes), []);

    const cruzadas = await copiar(antes);
    await cruzadas.exec(`UPDATE reservas SET fecha_inicio = now() + '6 days 1 hour', fecha_fin = now() + '6 days 3 hours' WHERE id = '${PENDIENTE}'`);
    assert.deepEqual(await revisar(cruzadas), [{ problema: 'Comparten plaza y horario', reserva: PENDIENTE, otra_reserva: PAGADA }]);
    await assert.rejects(ejecutar(cruzadas, '017_reglas_en_la_base.sql'), /reservas_sin_choques/);

    const pagadaDosVeces = await copiar(antes);
    await pagadaDosVeces.exec(`INSERT INTO payments (reserva_id, user_id, amount, status) VALUES ('${PAGADA}', '${LUIS}', 3000, 'completed')`);
    assert.deepEqual(await revisar(pagadaDosVeces), [{ problema: 'Tiene dos pagos', reserva: PAGADA, otra_reserva: null }]);
    await assert.rejects(ejecutar(pagadaDosVeces, '017_reglas_en_la_base.sql'), /payments_un_completed_por_reserva/);
  });

  test('los archivos antiguos que borran los favoritos se niegan a correr', async () => {
    for (const archivo of ['008_favoritos_resenas.sql', 'APLICAR_TODO.sql']) await assert.rejects(ejecutar(ahora, archivo), /histórico/);
  });

  test('017_revertir devuelve lo que usaba la web anterior, y 017 lo vuelve a quitar', async () => {
    // Lo que impide una restricción, y no un permiso, sigue impedido.
    const DE_LA_WEB_ANTERIOR = ATAQUES.filter(([, , sql]) => /^(INSERT|UPDATE|DELETE)/.test(sql) && !/repeat\(|Soporte/.test(sql));
    assert.ok(DE_LA_WEB_ANTERIOR.length >= 8);
    const base = await copiar(antes);
    const comprobar = async (esperado) => {
      for (const [que, quien, sql] of DE_LA_WEB_ANTERIOR) assert.equal(await consigue(base, quien, sql), esperado, que);
    };
    await ejecutar(base, '017_reglas_en_la_base.sql');
    await ejecutar(base, '017_revertir.sql');
    await comprobar(true);
    assert.equal(await consigue(base, null, `SELECT * FROM estacionamientos WHERE id = ${CERRADO}`), true);
    assert.equal(await consigue(base, null, 'SELECT id FROM buscar_estacionamientos_radio(-33.42, -70.61, 10)'), true);
    await ejecutar(base, '017_reglas_en_la_base.sql');
    await comprobar(false);
  });
});
