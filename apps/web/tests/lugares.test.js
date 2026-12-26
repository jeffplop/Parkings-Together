// Qué se publica de cada estacionamiento, quién puede cambiarlo y en qué orden se muestra.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  return {
    __m: m,
    get supabase() { return m.bd.como(null); },
    getSupabaseWithToken: (token) => m.bd.como(token),
    getServiceSupabase: () => m.bd.servicio(),
  };
});

import { __m } from '@parkings/supabase-db';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { llamar } from './apoyo/llamar.js';
import { GET as sugerencia } from '../app/api/precios/sugerencia/route.js';
import { GET as resenas } from '../app/api/resenas/route.js';
import { GET as verificar } from '../app/api/reservas/verificar/route.js';
import { DELETE as borrar, GET as buscar, PATCH as editar, POST as publicar } from '../app/api/mapas/search/route.js';
import { distanciaKm } from '../src/lib/distancia.js';
import { aplicarCambio, cuposLibres, disponibilidad, filtrarLugares, FILTROS_VACIOS, mejorEvaluados, ordenarLugares } from '../src/lib/lugares.js';

const [HUGO, ANA] = ['hugo', 'ana'];
const en = (min) => new Date(Date.now() + min * 60_000).toISOString();
const lugar = (id, extra) => ({
  id, nombre: `Lugar ${id}`, user_id: null, arrendador: 'Demo', direccion: `Calle Falsa ${id}`, comuna: 'Providencia', lat: -33.43, lng: -70.61,
  total_spots: 4, occupied_spots: 1, es_pmr: false, precio_hora: 1000, activo: true, rating: 4.9, reviews_count: 80, allowed_vehicle_types: ['car'], ...extra,
});
const consultar = (query = '', como) => llamar(buscar, { metodo: 'GET', query, como });

let bd;
beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  bd = crearBd({
    estacionamientos: [
      lugar(1, { user_id: HUGO, arrendador: 'Hugo Rojas Díaz' }),
      lugar(2, { comuna: 'Rancagua', lat: -34.17, lng: -70.74, precio_hora: 500, es_pmr: true }),
      lugar(3, { user_id: HUGO, activo: false }),
    ],
    reservas: [
      { id: 'r1', estacionamiento_id: 1, conductor_id: ANA, estado: 'confirmada', spot_label: 'A1', fecha_inicio: en(-10), fecha_fin: en(60) },
      { id: 'r2', estacionamiento_id: 1, conductor_id: ANA, estado: 'completada', calificacion: 5, comentario: 'Bien', fecha_inicio: en(-900), fecha_fin: en(-800) },
      { id: 'r3', estacionamiento_id: 1, conductor_id: 'beto', estado: 'completada', calificacion: 4, comentario: null, fecha_inicio: en(-700), fecha_fin: en(-600) },
    ],
    perfiles: [{ id: HUGO, nombre: 'Hugo Rojas Díaz', plan: 'free' }, { id: ANA, nombre: 'Ana Pérez', plan: 'free' }],
  });
  __m.bd = bd;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('búsqueda pública', () => {
  test('nunca publica la dirección ni el apellido del anfitrión', async () => {
    for (const query of ['', '?id=1', '?lat=-33.43&lng=-70.61&radius=5', `?userId=${HUGO}`]) {
      const { datos } = await consultar(query);
      const texto = JSON.stringify(datos);
      expect(texto).toContain('Hugo');
      expect(texto).not.toMatch(/Calle Falsa|Rojas|direccion/);
    }
  });

  test('de una casa particular publica un punto aproximado; a su anfitrión le da el exacto', async () => {
    Object.assign(bd.tablas.estacionamientos[0], { lat: -33.426312, lng: -70.617145, coordenadas: '0101000020E6' });
    for (const query of ['?id=1', '?lat=-33.43&lng=-70.61&radius=5', `?userId=${HUGO}`]) {
      const { datos } = await consultar(query);
      const visto = [datos.data].flat()[0];
      expect(visto).toMatchObject({ id: 1, lat: -33.426, lng: -70.617 });
      expect(visto).not.toHaveProperty('coordenadas');
      // La distancia sale del punto publicado: con la real se podría deducir dónde queda.
      if (visto.km) expect(visto.km).toBeCloseTo(distanciaKm(-33.43, -70.61, -33.426, -70.617), 9);
    }
    const { datos } = await consultar(`?userId=${HUGO}`, HUGO);
    expect(datos.data[0]).toMatchObject({ lat: -33.426312, lng: -70.617145, direccion: 'Calle Falsa 1' });
  });

  test('de un recinto sin anfitrión publica el punto exacto', async () => {
    Object.assign(bd.tablas.estacionamientos[1], { lat: -34.170512, lng: -70.740123 });
    expect((await consultar('?id=2')).datos.data).toMatchObject({ lat: -34.170512, lng: -70.740123 });
  });

  test('la nota y la cantidad de reseñas salen de las reseñas, no de lo guardado', async () => {
    const { datos } = await consultar();
    expect(datos.data.map((p) => [p.id, p.rating, p.reviews_count])).toEqual([[1, 4.5, 2], [2, 0, 0]]);
  });

  test('descuenta de los cupos las reservas que están en curso', async () => {
    const { datos } = await consultar('?id=1');
    expect(datos.data).toMatchObject({ total_spots: 4, occupied_spots: 1, libres: 2 });
  });

  test('por cercanía deja fuera lo que está lejos, aunque la base lo devuelva', async () => {
    const { datos } = await consultar('?lat=-33.43&lng=-70.61&radius=5');
    expect(datos.data.map((p) => p.id)).toEqual([1]);
    expect(datos.data[0].km).toBeCloseTo(0, 1);
  });

  test.each([
    ['?region=ohiggins', [2]],
    ['?comuna=providencia', [1]],
    ['?q=lugar 2', [2]],
    ['?q=%25', []],
    ['?pmr=true', [2]],
    ['?precioMax=700', [2]],
    ['?precioMin=700', [1]],
    ['?precioMax=abc', [1, 2]],
  ])('filtra con %s', async (query, ids) => {
    expect((await consultar(query)).datos.data.map((p) => p.id)).toEqual(ids);
  });

  test('un lugar desactivado o inexistente responde 404', async () => {
    for (const id of [3, 99, 'abc']) expect((await consultar(`?id=${id}`)).status).toBe(404);
  });

  test('el anfitrión ve los suyos completos; los demás, solo los publicados', async () => {
    const suyos = (await consultar(`?userId=${HUGO}`, HUGO)).datos.data;
    expect(suyos.map((p) => p.id)).toEqual([1, 3]);
    expect(suyos[0].direccion).toBe('Calle Falsa 1');
    expect((await consultar(`?userId=${HUGO}`, ANA)).datos.data.map((p) => p.id)).toEqual([1]);
  });

  test('si la base falla, lo marca en vez de decir que no hay nada, y no lo guarda en caché', async () => {
    bd.fallas.push({ tabla: 'estacionamientos', accion: 'select', error: { message: 'dormida' } });
    const r = await consultar();
    expect(r.datos).toEqual({ success: true, degraded: true, data: [] });
    expect(r.cabeceras.get('cache-control')).toBe('no-store');
  });
});

describe('publicar y editar', () => {
  const nuevo = { nombre: 'Garaje', lat: -33.4, lng: -70.6, totalSpots: 2 };

  test('publica sin reseñas y con el nombre corto', async () => {
    const r = await llamar(publicar, { como: ANA, cuerpo: { ...nuevo, rating: 5, reviews_count: 99, user_id: HUGO, destacado: true } });
    expect(r.status).toBe(201);
    expect(bd.tablas.estacionamientos.at(-1)).toMatchObject({ user_id: ANA, arrendador: 'Ana P.', rating: 0, reviews_count: 0 });
    expect(bd.tablas.estacionamientos.at(-1)).not.toHaveProperty('destacado');
  });

  test('quien publica por primera vez pasa a ser anfitrión', async () => {
    bd.tablas.perfiles[1].rol = 'cliente';
    await llamar(publicar, { como: ANA, cuerpo: nuevo });
    expect(bd.tablas.perfiles[1].rol).toBe('arrendador');
  });

  test('respeta cuántos permite el plan, al publicar y al reactivar', async () => {
    for (const total of [2, 3]) expect((await llamar(publicar, { como: HUGO, cuerpo: { ...nuevo, nombre: `G${total}` } })).status).toBe(201);
    const cuarto = await llamar(publicar, { como: HUGO, cuerpo: nuevo });
    expect(cuarto).toMatchObject({ status: 403, datos: { error: expect.stringContaining('permite 3') } });
    expect((await llamar(editar, { como: HUGO, metodo: 'PATCH', cuerpo: { action: 'toggleActivo', id: 3 } })).status).toBe(403);
    bd.tablas.perfiles[0].plan = 'premium';
    expect((await llamar(editar, { como: HUGO, metodo: 'PATCH', cuerpo: { action: 'toggleActivo', id: 3 } })).datos.activo).toBe(true);
  });

  test('nadie edita ni borra lo de otra persona', async () => {
    const intentos = [
      llamar(editar, { como: ANA, metodo: 'PATCH', cuerpo: { action: 'updateFull', id: 1, nombre: 'Mío' } }),
      llamar(editar, { como: ANA, metodo: 'PATCH', cuerpo: { action: 'toggleActivo', id: 1 } }),
      llamar(editar, { como: ANA, metodo: 'PATCH', cuerpo: { id: 1, occupied_spots: 4 } }),
      llamar(borrar, { como: ANA, metodo: 'DELETE', cuerpo: { ids: [1] } }),
    ];
    for (const r of await Promise.all(intentos)) expect(r.status).toBe(404);
    expect(bd.tablas.estacionamientos[0]).toMatchObject({ nombre: 'Lugar 1', activo: true, occupied_spots: 1 });
  });

  test('sin sesión no se escribe nada', async () => {
    const respuestas = await Promise.all([
      llamar(publicar, { cuerpo: nuevo }),
      llamar(editar, { metodo: 'PATCH', cuerpo: { id: 1, occupied_spots: 0 } }),
      llamar(borrar, { metodo: 'DELETE', cuerpo: { ids: [1] } }),
    ]);
    expect(respuestas.map((r) => r.status)).toEqual([401, 401, 401]);
  });

  test('al borrar un lugar se van sus fotos, y solo las suyas', async () => {
    const carpeta = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/parking-photos/`;
    bd.fotos = new Set(['hugo/entrada.jpg', 'hugo/otra.jpg', 'ana/patio.jpg'].map((f) => `parking-photos/${f}`));
    bd.tablas.estacionamientos[2].photos = [`${carpeta}hugo/entrada.jpg`, `${carpeta}ana/patio.jpg`];
    await llamar(borrar, { como: HUGO, metodo: 'DELETE', cuerpo: { ids: [3] } });
    expect([...bd.fotos]).toEqual(['parking-photos/hugo/otra.jpg', 'parking-photos/ana/patio.jpg']);
  });

  test('borrar uno con reservas solo lo oculta', async () => {
    const r = await llamar(borrar, { como: HUGO, metodo: 'DELETE', cuerpo: { ids: [1, 3, 2] } });
    expect(r.datos).toMatchObject({ softDeletedIds: [1], hardDeletedIds: [3] });
    expect(bd.tablas.estacionamientos.map((p) => [p.id, p.activo])).toEqual([[1, false], [2, true]]);
  });
});

describe('precio sugerido', () => {
  const sugerir = async (lat, lng) => (await llamar(sugerencia, { metodo: 'GET', query: `?${new URLSearchParams({ lat, lng })}` })).datos;

  test('es la mediana de los lugares cercanos que tienen precio', async () => {
    bd.tablas.estacionamientos = [1000, 3000, 1500, null].map((precio_hora, i) => lugar(i + 1, { precio_hora }));
    expect(await sugerir(-33.43, -70.61)).toEqual({ success: true, comparables: 3, sugerido: 1500, min: 1000, max: 3000 });
    expect(await sugerir(-20, -70)).toMatchObject({ comparables: 0, sugerido: 1500 });
    expect(await sugerir('aquí', '')).toMatchObject({ success: false });
  });

  test('no sirve para averiguar dónde queda una casa', async () => {
    const [real, publicado, borde] = [-33.4304, -33.43, 0.02698]; // 3 km, en grados
    bd.tablas.estacionamientos = [lugar(1, { user_id: HUGO, lat: real })];
    // Entre el borde medido desde el punto real y desde el publicado, manda el publicado.
    expect((await sugerir(publicado + borde - 0.0001, -70.61)).comparables).toBe(1);
    expect((await sugerir(publicado - borde - 0.0001, -70.61)).comparables).toBe(0);
  });
});

describe('reseñas', () => {
  const leer = (query = '') => llamar(resenas, { metodo: 'GET', query });

  test('las de un lugar vienen con su resumen y nombres cortos', async () => {
    const { datos } = await leer('?estacionamiento_id=1');
    expect(datos.resumen).toEqual({ total: 2, promedio: 4.5, distribucion: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } });
    expect(datos.data.map((r) => r.autor)).toEqual(['Ana P.', 'Usuario']);
  });

  test('la portada solo muestra las que tienen comentario, de lugares publicados', async () => {
    bd.tablas.reservas.push({ id: 'r4', estacionamiento_id: 3, conductor_id: ANA, estado: 'completada', calificacion: 5, comentario: 'Está pausado' });
    const { datos } = await leer();
    expect(datos.data).toEqual([{ id: expect.stringMatching(/^[0-9a-f]{32}$/), calificacion: 5, comentario: 'Bien', autor: 'Ana P.', lugar: { id: 1, nombre: 'Lugar 1' } }]);
  });

  test('desde una reseña no se llega al comprobante de esa reserva', async () => {
    const reservaId = 'c0000000-0000-4000-8000-000000000001';
    bd.tablas.reservas[1].id = reservaId;
    const comprobante = async (id) => (await llamar(verificar, { metodo: 'GET', query: `?r=${id}` })).status;
    expect(await comprobante(reservaId)).toBe(200);
    for (const query of ['', '?estacionamiento_id=1']) {
      const { datos } = await leer(query);
      expect(JSON.stringify(datos)).not.toContain(reservaId);
      for (const { id } of datos.data) expect(await comprobante(id.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-'))).toBe(404);
    }
  });

  test('una falla de la base no se confunde con «sin reseñas»', async () => {
    bd.fallas.push({ tabla: 'reservas', accion: 'select', error: { message: 'timeout' } });
    expect((await leer()).status).toBe(503);
    expect((await leer('?estacionamiento_id=abc')).status).toBe(400);
  });
});

describe('orden y filtros en pantalla', () => {
  const con = (id, rating, reviews_count, extra) => ({ id, rating, reviews_count, precio_hora: 1000, ...extra });

  test('una sola nota perfecta no le gana a una muy buena con muchas reseñas', () => {
    const lista = [con(1, 5, 1), con(2, 4.8, 40), con(3, 0, 0), con(4, 3, 10)];
    expect(mejorEvaluados(lista).map((p) => p.id)).toEqual([2, 1, 4]);
    expect(ordenarLugares(lista, 'nota').map((p) => p.id)).toEqual([2, 1, 4, 3]);
    expect(mejorEvaluados([])).toEqual([]);
    expect(lista.map((p) => p.id)).toEqual([1, 2, 3, 4]); // no cambia la lista recibida
  });

  test('ordena por cercanía y por lo que cuesta la estadía completa', () => {
    const porHora = con(1, 0, 0, { km: 1, precio_hora: 1000 });
    const porDia = con(2, 0, 0, { km: 2, precio_hora: 1200, price_per_day: 5000 });
    expect(ordenarLugares([porDia, porHora], 'cercania').map((p) => p.id)).toEqual([1, 2]);
    expect(ordenarLugares([porDia, porHora], 'precio', 60).map((p) => p.id)).toEqual([1, 2]);
    expect(ordenarLugares([porHora, porDia], 'precio', 1440).map((p) => p.id)).toEqual([2, 1]);
  });

  test('filtra por accesibilidad, precio, cupos y vehículo', () => {
    const a = { id: 1, es_pmr: true, precio_hora: 500, libres: 0, user_id: 'x', allowed_vehicle_types: ['car'] };
    const b = { id: 2, es_pmr: false, precio_hora: 900, libres: 2, user_id: null, allowed_vehicle_types: null };
    const ids = (filtros) => filtrarLugares([a, b], { ...FILTROS_VACIOS, ...filtros }).map((p) => p.id);
    expect(ids({})).toEqual([1, 2]);
    expect(ids({ pmr: true })).toEqual([1]);
    expect(ids({ conAnfitrion: true })).toEqual([1]);
    expect(ids({ disponible: true })).toEqual([2]);
    expect(ids({ precioMax: 600 })).toEqual([1]);
    expect(ids({ vehiculo: 'bicycle' })).toEqual([2]); // el que no lo informa no se descarta
  });

  test('describe los cupos', () => {
    expect(cuposLibres({ total_spots: 4, occupied_spots: 1 })).toBe(3);
    expect(cuposLibres({})).toBeNull();
    expect(disponibilidad({ libres: 1, total_spots: 10 })).toMatchObject({ nivel: 'casi-lleno', texto: '1 plaza libre' });
    expect(disponibilidad({ libres: 0, total_spots: 10 }).nivel).toBe('lleno');
    expect(disponibilidad({ libres: 3, total_spots: 10 }).nivel).toBe('medio');
  });

  test('un cambio en vivo conserva las plazas que ya estaban reservadas', () => {
    const antes = { id: 1, total_spots: 6, occupied_spots: 1, libres: 3, arrendador: 'Hugo R.' }; // 2 reservadas
    expect(aplicarCambio(antes, { id: 1, total_spots: 6, occupied_spots: 0, arrendador: 'Hugo Rojas' })).toMatchObject({ libres: 4, arrendador: 'Hugo R.' });
    expect(aplicarCambio(antes, { id: 2, total_spots: 1 })).toBe(antes);
    // La fila de la base trae la casa exacta: no llega a la pantalla.
    const privada = { ...antes, user_id: HUGO, lat: -33.426, lng: -70.617 };
    const cambio = aplicarCambio(privada, { id: 1, total_spots: 4, lat: -33.426312, lng: -70.617145, direccion: 'Calle Falsa 1' });
    expect(cambio).toMatchObject({ lat: -33.426, lng: -70.617 });
    expect(cambio).not.toHaveProperty('direccion');
  });
});
