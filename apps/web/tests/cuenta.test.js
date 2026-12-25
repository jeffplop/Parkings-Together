// Descargar los datos propios y cerrar la cuenta.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  // El token de estas pruebas es un JWT sin firmar: la persona va en `sub`.
  const persona = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub;
  return { __m: m, getSupabaseWithToken: (token) => m.bd.como(persona(token)), getServiceSupabase: () => m.bd.servicio() };
});

import { __m } from '@parkings/supabase-db';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { llamar } from './apoyo/llamar.js';
import { DELETE as cerrar, GET as descargar } from '../app/api/cuenta/route.js';
import { ingresoReciente } from '../src/lib/cuenta.js';

const en = (min) => new Date(Date.now() + min * 60_000).toISOString();
const token = (persona, haceMinutos = 1, method = 'password') =>
  `x.${Buffer.from(JSON.stringify({ sub: persona, amr: [{ method, timestamp: Date.now() / 1000 - haceMinutos * 60 }] })).toString('base64url')}.x`;
const reserva = (id, lugar, conductor, estado, fin) => ({
  id, estacionamiento_id: lugar, conductor_id: conductor, estado, patente_registrada: 'ABCD12', review_photo_url: 'x.jpg', calificacion: 5, comentario: 'Bien',
  fecha_inicio: en(fin - 60), fecha_fin: en(fin),
});

let bd;
let n = 0;
let ana;
let hugo;
beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  n += 1; // otra persona en cada prueba: el límite de intentos es por persona
  ana = `ana${n}`;
  hugo = `hugo${n}`;
  bd = crearBd({
    perfiles: [{ id: ana, nombre: 'Ana Pérez', telefono: '+56 9 1111 1111', avatar_url: 'a.jpg' }, { id: hugo, nombre: 'Hugo Rojas' }],
    vehiculos: [{ id: 'v1', user_id: ana, patente: 'ABCD12' }, { id: 'v2', user_id: hugo, patente: 'ZZZZ99' }],
    estacionamientos: [
      { id: 1, user_id: ana, nombre: 'Casa de Ana', direccion: 'Los Aromos 1234', lat: -33.426312, lng: -70.617145, activo: true, photos: ['f.jpg'], total_spots: 2 },
      { id: 2, user_id: hugo, nombre: 'Casa de Hugo', activo: true, total_spots: 2 },
    ],
    reservas: [reserva('r1', 2, ana, 'completada', -100), reserva('r2', 1, hugo, 'completada', -100), reserva('r3', 2, 'eva', 'confirmada', 100)],
    conversaciones: [{ id: 'c1', conductor_id: ana, conductor_nombre: 'Ana Pérez', arrendador_id: hugo, arrendador_nombre: 'Hugo Rojas', estacionamiento_nombre: 'Casa de Hugo' }],
    mensajes: [{ id: 'm1', conversacion_id: 'c1', sender_id: ana, body: 'Hola' }, { id: 'm2', conversacion_id: 'c1', sender_id: hugo, body: 'Qué tal' }],
  });
  bd.fotos = new Set([`avatars/${ana}/a.jpg`, `parking-photos/${ana}/f.jpg`, `parking-photos/${hugo}/h.jpg`]);
  __m.bd = bd;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const cerrarComo = (t) => llamar(cerrar, { como: t, metodo: 'DELETE' });

test('la descarga trae lo propio y nada de los demás', async () => {
  const { status, datos } = await llamar(descargar, { como: token(ana), metodo: 'GET' });
  expect(status).toBe(200);
  expect(datos.data).toMatchObject({ perfil: { nombre: 'Ana Pérez' }, vehiculos: [{ patente: 'ABCD12' }], mensajes_enviados: [{ body: 'Hola' }] });
  expect(datos.data.reservas.map((r) => r.id)).toEqual(['r1']);
  expect(JSON.stringify(datos)).not.toMatch(/ZZZZ99|Qué tal|Casa de Hugo/);
  expect((await llamar(descargar, { metodo: 'GET' })).status).toBe(401);
});

test('cerrar borra lo personal y conserva sin nombre lo que también es de otros', async () => {
  expect((await cerrarComo(token(ana))).status).toBe(200);
  expect(bd.cerradas).toEqual([{ id: ana, soloVaciar: true }]);
  expect(bd.tablas.perfiles[0]).toMatchObject({ nombre: 'Cuenta cerrada', telefono: null, avatar_url: null });
  expect(bd.tablas.estacionamientos[0]).toMatchObject({ activo: false, direccion: null, photos: null, lat: -33.43, lng: -70.62, nombre: 'Estacionamiento retirado' });
  expect(bd.tablas.reservas[0]).toMatchObject({ id: 'r1', patente_registrada: null, review_photo_url: null, calificacion: 5 });
  expect(bd.tablas.conversaciones[0]).toMatchObject({ conductor_nombre: 'Cuenta cerrada', arrendador_nombre: 'Hugo Rojas' });
  expect([...bd.fotos]).toEqual([`parking-photos/${hugo}/h.jpg`]);

  // Quien cierra la cuenta también pudo ser el anfitrión: el título del anuncio puede nombrarlo.
  expect((await cerrarComo(token(hugo))).status).toBe(409); // tiene una reserva por recibir
  bd.tablas.reservas[2].estado = 'cancelada';
  expect((await cerrarComo(token(hugo))).status).toBe(200);
  expect(bd.tablas.conversaciones[0]).toMatchObject({ arrendador_nombre: 'Cuenta cerrada', estacionamiento_nombre: 'Estacionamiento retirado' });
});

test('cerrar no cambia nada de los demás', async () => {
  await cerrarComo(token(ana));
  expect(bd.tablas.vehiculos.map((v) => v.patente)).toEqual(['ZZZZ99']);
  expect(bd.tablas.perfiles[1].nombre).toBe('Hugo Rojas');
  expect(bd.tablas.reservas[1].patente_registrada).toBe('ABCD12');
});

test.each([
  ['hechas', () => reserva('r9', 2, ana, 'pendiente', 90)],
  ['recibidas', () => reserva('r9', 1, 'eva', 'confirmada', 90)],
])('con reservas %s sin terminar no cambia nada', async (_, pendiente) => {
  bd.tablas.reservas.push(pendiente());
  const antes = structuredClone(bd.tablas);
  expect(await cerrarComo(token(ana))).toMatchObject({ status: 409, datos: { error: expect.stringMatching(/reservas sin terminar/) } });
  expect(bd.tablas).toEqual(antes);
  expect(bd.cerradas).toEqual([]);
});

test('exige haber escrito la contraseña hace poco', async () => {
  for (const t of [token(ana, 6), token(ana, 1, 'recovery')]) expect((await cerrarComo(t)).status).toBe(403);
  expect(ingresoReciente('no-es-un-token')).toBe(false);
  expect(bd.cerradas).toEqual([]);
});

test('si un paso falla no quita el acceso, y se puede repetir', async () => {
  bd.fallas.push({ tabla: 'vehiculos', accion: 'delete', error: { message: 'dormida' } });
  expect((await cerrarComo(token(ana))).status).toBe(500);
  expect(bd.cerradas).toEqual([]);
  bd.fallas.length = 0;
  expect((await cerrarComo(token(ana))).status).toBe(200);
  expect(bd.cerradas).toHaveLength(1);
});

test('sin la clave de servicio explica cómo pedirlo', async () => {
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  expect(await cerrarComo(token(ana))).toMatchObject({ status: 503, datos: { error: expect.stringContaining('@') } });
});
