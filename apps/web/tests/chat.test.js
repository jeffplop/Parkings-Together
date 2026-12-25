// Mensajes entre conductor y anfitrión, y los avisos de la barra de navegación.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  return { __m: m, getSupabaseWithToken: (token) => m.bd.como(token), getServiceSupabase: () => m.bd.servicio() };
});

import { __m } from '@parkings/supabase-db';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { llamar } from './apoyo/llamar.js';
import { GET as avisos } from '../app/api/avisos/route.js';
import { GET as listar, POST as iniciar } from '../app/api/chat/conversaciones/route.js';
import { GET as leer, POST as enviar } from '../app/api/chat/mensajes/route.js';

const [ANA, HUGO, EVA] = ['ana', 'hugo', 'eva'];
const en = (min) => new Date(Date.now() + min * 60_000).toISOString();
let bd;

beforeEach(() => {
  bd = crearBd({
    estacionamientos: [{ id: 1, nombre: 'Casa', user_id: HUGO, activo: true }, { id: 2, nombre: 'Demo', user_id: null, activo: true }],
    perfiles: [{ id: ANA, nombre: 'Ana Pérez Soto' }, { id: HUGO, nombre: 'Hugo Rojas Díaz' }],
  });
  __m.bd = bd;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const abrir = async (como = ANA) => (await llamar(iniciar, { como, cuerpo: { estacionamiento_id: 1 } })).datos.data.id;
const mandar = (como, id, body) => llamar(enviar, { como, cuerpo: { conversacion_id: id, body } });
const mensajes = (como, id) => llamar(leer, { como, metodo: 'GET', query: `?conversacion_id=${id}` });
const ver = async (como) => (await llamar(listar, { como, metodo: 'GET' })).datos;

test('cada uno ve a la otra persona con su nombre corto, y lo que le falta leer', async () => {
  const id = await abrir();
  await mandar(ANA, id, '  Hola  ');
  expect((await ver(HUGO)).data).toEqual([expect.objectContaining({ id, otro_nombre: 'Ana P.', soy: 'arrendador', unread: 1, last_message: 'Hola' })]);
  expect((await ver(ANA)).data[0]).toMatchObject({ otro_nombre: 'Hugo R.', soy: 'conductor', unread: 0, visto: false });
  expect((await llamar(avisos, { como: HUGO, metodo: 'GET' })).datos.data).toEqual({ nombre: 'Hugo Rojas Díaz', mensajes: 1, reservas: 0 });

  const leidos = await mensajes(HUGO, id);
  expect(leidos.datos.data.map((m) => m.body)).toEqual(['Hola']);
  expect((await ver(HUGO)).totalUnread).toBe(0);
  expect((await ver(ANA)).data[0].visto).toBe(true);
});

test('en una conversación larga muestra los últimos mensajes, en orden', async () => {
  const id = await abrir();
  bd.tablas.mensajes = Array.from({ length: 230 }, (_, i) => ({ id: `m${i}`, conversacion_id: id, sender_id: ANA, body: `n${i}`, created_at: en(i - 500) }));
  const { data } = (await mensajes(HUGO, id)).datos;
  expect(data).toHaveLength(200);
  expect([data[0].body, data.at(-1).body]).toEqual(['n30', 'n229']);
});

test('quien no participa no puede leer ni escribir', async () => {
  const id = await abrir();
  await mandar(ANA, id, 'Privado');
  expect((await mensajes(EVA, id)).datos.data).toEqual([]);
  expect((await mandar(EVA, id, 'Hola')).status).toBe(403);
  expect((await ver(EVA)).data).toEqual([]);
  for (const ruta of [listar, leer]) expect((await llamar(ruta, { metodo: 'GET' })).status).toBe(401);
  for (const ruta of [iniciar, enviar]) expect((await llamar(ruta, { cuerpo: {} })).status).toBe(401);
});

test('rechaza mensajes vacíos o demasiado largos, y conversaciones que no existen', async () => {
  const id = await abrir();
  for (const cuerpo of ['', '   ', 'a'.repeat(2001)]) expect((await mandar(ANA, id, cuerpo)).status).toBe(400);
  expect((await mandar(ANA, 'no-es-un-id', 'Hola')).status).toBe(400);
  expect((await llamar(iniciar, { como: ANA, cuerpo: { estacionamiento_id: 2 } })).datos.error).toMatch(/no tiene un anfitrión/);
  expect((await llamar(iniciar, { como: ANA, cuerpo: { estacionamiento_id: 'x' } })).status).toBe(400);
});

test('frena a quien manda mensajes en masa', async () => {
  const id = await abrir('spam');
  const estados = [];
  for (let i = 0; i < 21; i += 1) estados.push((await mandar('spam', id, `n${i}`)).status);
  expect(estados.filter((e) => e === 201)).toHaveLength(20);
  expect(estados.at(-1)).toBe(429);
});

test('el límite de la base también se informa como «demasiados pedidos»', async () => {
  const id = await abrir();
  const frenar = (message) => { __m.bd = { ...bd, como: (uid) => ({ ...bd.como(uid), rpc: async () => ({ data: null, error: { code: 'P0001', message } }) }) }; };
  frenar('Estás enviando mensajes muy rápido. Espera un momento');
  expect((await mandar(ANA, id, 'Hola')).status).toBe(429);
  frenar('Abriste muchas conversaciones seguidas. Espera un rato');
  expect((await llamar(iniciar, { como: ANA, cuerpo: { estacionamiento_id: 1 } })).status).toBe(429);
});

test('un error interno de la base no llega a la pantalla', async () => {
  bd.fallas.push({ tabla: 'conversaciones', accion: 'select', error: { code: '42P01', message: 'relation "conversaciones" does not exist' } });
  const r = await llamar(listar, { como: ANA, metodo: 'GET' });
  expect(r).toMatchObject({ status: 500, datos: { success: false, error: 'Error interno del servidor.' } });
});

test('los avisos cuentan solo reservas por confirmar que no han terminado', async () => {
  const reserva = (id, estado, fin, lugar = 1) => ({ id, estacionamiento_id: lugar, conductor_id: ANA, estado, fecha_inicio: en(-60), fecha_fin: en(fin) });
  bd.tablas.reservas = [reserva('1', 'pendiente', 60), reserva('2', 'pendiente', -5), reserva('3', 'confirmada', 60), reserva('4', 'pendiente', 60, 2)];
  expect((await llamar(avisos, { como: HUGO, metodo: 'GET' })).datos.data.reservas).toBe(1);
  expect((await llamar(avisos, { como: ANA, metodo: 'GET' })).datos.data.reservas).toBe(0);
  expect((await llamar(avisos, { metodo: 'GET' })).status).toBe(401);
});
