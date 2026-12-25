// Direcciones y coordenadas, con respuestas reales de Nominatim recortadas.

const PROVIDENCIA = {
  name: 'Costanera Center', lat: '-33.4180283', lon: '-70.6067510',
  display_name: 'Costanera Center, Providencia, Provincia de Santiago, Región Metropolitana de Santiago, 7500000, Chile',
  address: { suburb: 'Providencia', city: 'Providencia', county: 'Provincia de Santiago' },
};
const NUNOA = {
  display_name: '3221, Dublé Almeyda, Barrio Plaza Ñuñoa, Ñuñoa, Santiago, Chile',
  address: { house_number: '3221', road: 'Dublé Almeyda', suburb: 'Ñuñoa', city: 'Santiago', county: 'Provincia de Santiago' },
};

let llamar;
let geocodificar;
const pedir = (parametros) => llamar(geocodificar, { metodo: 'GET', query: `?${new URLSearchParams(parametros)}` });
const responder = (cuerpo) => jest.fn(async () => ({ ok: true, json: async () => cuerpo }));

beforeEach(() => {
  jest.resetModules(); // cada prueba parte con la fila de consultas vacía
  llamar = require('./apoyo/llamar.js').llamar;
  geocodificar = require('../app/api/mapas/geocodificar/route.js').GET;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('busca un lugar en Chile', async () => {
  global.fetch = responder([PROVIDENCIA]);
  const { datos } = await pedir({ q: 'costanera center' });
  expect(datos.data).toEqual([
    { nombre: 'Costanera Center', detalle: 'Providencia, Provincia de Santiago, Región Metropolitana de Santiago', comuna: 'Providencia', lat: -33.4180283, lng: -70.606751 },
  ]);
  const [url, opciones] = global.fetch.mock.calls[0];
  expect(new URL(url).searchParams.get('countrycodes')).toBe('cl');
  expect(opciones.headers['User-Agent']).toBeTruthy(); // Nominatim lo exige
});

test.each([
  ['en el Gran Santiago la comuna viene en el barrio', NUNOA, { direccion: 'Dublé Almeyda 3221, Ñuñoa', comuna: 'Ñuñoa' }],
  ['un barrio que se llama como una comuna de otra región no confunde', { address: { road: 'Balmaceda', suburb: 'La Florida', city: 'La Serena' } }, { direccion: 'Balmaceda, La Serena', comuna: 'La Serena' }],
  ['sin calle ni comuna entrega la dirección completa', { display_name: 'Océano Pacífico', address: {} }, { direccion: 'Océano Pacífico', comuna: null }],
])('dirección de un punto: %s', async (_caso, respuesta, esperado) => {
  global.fetch = responder(respuesta);
  expect((await pedir({ lat: -33.45, lng: -70.6 })).datos.data).toEqual(esperado);
});

test('no consulta si faltan datos', async () => {
  global.fetch = responder([]);
  for (const pedido of [{}, { q: 'ab' }, { q: 'x'.repeat(121) }, { lat: 200, lng: 10 }]) expect((await pedir(pedido)).status).toBe(400);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('consulta de a una por segundo, y avisa si la fila es muy larga', async () => {
  jest.useFakeTimers();
  global.fetch = responder([]);
  const pedidos = Array.from({ length: 5 }, (_, i) => pedir({ q: `calle ${i}` }));
  await jest.advanceTimersByTimeAsync(0);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1_100);
  expect(global.fetch).toHaveBeenCalledTimes(2);
  await jest.advanceTimersByTimeAsync(10_000);
  expect((await Promise.all(pedidos)).map((r) => r.status)).toEqual([200, 200, 200, 200, 503]);
});

test('si el servicio falla, lo dice', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, status: 502 }));
  expect(await pedir({ q: 'providencia' })).toMatchObject({ status: 503, datos: { success: false } });
});
