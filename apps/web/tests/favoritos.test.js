jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  return { __m: m, getSupabaseWithToken: (token) => m.bd.como(token), getServiceSupabase: () => m.bd.servicio() };
});

import { __m } from '@parkings/supabase-db';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { llamar } from './apoyo/llamar.js';
import { DELETE as quitar, GET as listar, POST as agregar } from '../app/api/favoritos/route.js';

const [ANA, EVA] = ['ana', 'eva'];
let bd;

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  bd = crearBd({ estacionamientos: [{ id: 1, nombre: 'Casa', precio_hora: 1500, direccion: 'Calle Falsa 123', activo: true }, { id: 2, nombre: 'Patio', activo: false }] });
  __m.bd = bd;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const marcar = (como, estacionamiento_id) => llamar(agregar, { como, cuerpo: { estacionamiento_id } });
const ver = async (como) => (await llamar(listar, { como, metodo: 'GET' })).datos.data;

test('marcar dos veces guarda uno solo', async () => {
  expect((await marcar(ANA, 1)).status).toBe(201);
  expect((await marcar(ANA, 1)).datos).toEqual({ success: true, data: { estacionamiento_id: 1 } });
  expect(bd.tablas.favoritos).toHaveLength(1);
});

test('cada persona ve y quita solo los suyos, sin la dirección del lugar', async () => {
  await marcar(ANA, 1);
  await marcar(EVA, 1);
  const [favorito] = await ver(ANA);
  expect(favorito).toMatchObject({ estacionamiento_id: 1, estacionamiento: { nombre: 'Casa', precio_hora: 1500 } });
  expect(JSON.stringify(favorito)).not.toMatch(/Calle Falsa/);
  await llamar(quitar, { como: ANA, metodo: 'DELETE', cuerpo: { estacionamiento_id: 1 } });
  expect([await ver(ANA), await ver(EVA)].map((lista) => lista.length)).toEqual([0, 1]);
});

test('un favorito que se dejó de publicar conserva su nombre', async () => {
  await marcar(ANA, 1);
  bd.tablas.estacionamientos[0].activo = false;
  expect(await ver(ANA)).toMatchObject([{ estacionamiento: { nombre: 'Casa', activo: false } }]);
});

test('un lugar oculto no se puede marcar para averiguar su nombre', async () => {
  expect((await marcar(EVA, 2)).status).toBe(404);
  expect(bd.tablas.favoritos).toEqual([]);
});

test('explica qué falta', async () => {
  for (const ruta of [listar, agregar, quitar]) expect((await llamar(ruta, { metodo: ruta === listar ? 'GET' : 'POST', cuerpo: ruta === listar ? undefined : {} })).status).toBe(401);
  for (const id of [undefined, 'uno', -1, 1.5]) expect((await marcar(ANA, id)).status).toBe(400);
  expect((await marcar(ANA, 999)).status).toBe(404);
  bd.fallas.push({ tabla: 'favoritos', accion: 'insert', error: { code: '23503', message: 'foreign key' } });
  expect((await marcar(ANA, 1)).status).toBe(404); // se eliminó en ese instante
});
