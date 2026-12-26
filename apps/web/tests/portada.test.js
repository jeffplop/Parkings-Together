// Lo que lee un buscador o un asistente tiene que coincidir con lo que hace el sitio.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  return { __m: m, get supabase() { return m.bd.como(null); }, getServiceSupabase: () => m.bd.servicio() };
});

import { readFileSync } from 'node:fs';
import { __m } from '@parkings/supabase-db';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { llamar } from './apoyo/llamar.js';
import { GET as resenas } from '../app/api/resenas/route.js';
import manifest from '../app/manifest.js';
import robots from '../app/robots.js';
import sitemap from '../app/sitemap.js';
import { PREGUNTAS } from '../src/lib/preguntas.js';
import { CONTACTO, SITIO } from '../src/lib/sitio.js';

const archivo = (ruta) => readFileSync(new URL(`../${ruta}`, `file://${__dirname}/`));

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  const opinion = (id, extra) => ({ id, estacionamiento_id: 1, conductor_id: 'ana', calificacion: 5, comentario: `Opinión ${id}`, calificada_at: `2026-12-0${id}`, ...extra });
  __m.bd = crearBd({
    perfiles: [{ id: 'ana', nombre: 'Ana', apellido: 'Pérez Soto' }],
    estacionamientos: [{ id: 1, nombre: 'Patio', activo: true, direccion: 'Calle Falsa 1' }, { id: 2, nombre: 'Retirado', activo: false }],
    reservas: [opinion(1, { calificacion: 2 }), opinion(2), opinion(3, { comentario: '  ' }), opinion(4, { estacionamiento_id: 2 }), opinion(5), opinion(6, { calificacion: null })],
  });
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('llms.txt dice lo mismo que la portada', () => {
  const texto = archivo('public/llms.txt').toString();
  for (const { q, a } of PREGUNTAS) expect(texto).toContain(`### ${q}\n${a}\n`);
  expect(texto).toContain(CONTACTO);
});

test('las últimas opiniones incluyen las malas y no muestran el apellido', async () => {
  const { status, datos } = await llamar(resenas, { metodo: 'GET' });
  expect(status).toBe(200);
  expect(datos.data.map((o) => [o.comentario, o.calificacion])).toEqual([['Opinión 5', 5], ['Opinión 2', 5], ['Opinión 1', 2]]);
  expect(datos.data[0]).toEqual({ id: expect.stringMatching(/^[0-9a-f]{32}$/), calificacion: 5, comentario: 'Opinión 5', autor: 'Ana P.', lugar: { id: 1, nombre: 'Patio' } });
});

test('el mapa del sitio lista las fichas publicadas y sale aunque falle la base', async () => {
  const rutas = async () => (await sitemap()).map((p) => p.url.replace(SITIO, ''));
  expect(await rutas()).toEqual(expect.arrayContaining(['', '/mapa', '/estacionamiento/1']));
  expect(await rutas()).not.toContain('/estacionamiento/2');
  __m.bd.fallas.push({ tabla: 'estacionamientos', accion: 'select', error: { message: 'dormida' } });
  expect(await rutas()).toEqual(['', '/mapa', '/ranking', '/premium', '/terminos', '/privacidad']);
});

test('los buscadores pueden leer los datos del mapa y nada más de la API', () => {
  expect(robots().rules).toMatchObject({ allow: expect.arrayContaining(['/api/mapas/search']), disallow: '/api/' });
});

test('los íconos de la aplicación existen y miden lo que dicen', () => {
  for (const { src, sizes } of manifest().icons) {
    const png = archivo(`public${src}`);
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
});
