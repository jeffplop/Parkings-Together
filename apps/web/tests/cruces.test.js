// Lo que pasa cuando dos personas, o dos pestañas, hacen algo en el mismo instante, o cuando el
// servidor se corta a la mitad. Se recorren todos los órdenes en que se pueden mezclar los dos
// pedidos, y todos los puntos en que se puede cortar uno. Siempre tiene que cumplirse:
//   · Lo cobrado paga la reserva por lo que vale, o se devuelve.
//   · Una plaza no queda para dos personas.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  return {
    __m: m,
    get supabase() { return m.bd.como(null); },
    getSupabaseWithToken: (token) => m.bd.como(token),
    getServiceSupabase: () => m.bd.servicio(),
  };
});

import crypto from 'node:crypto';
import { __m } from '@parkings/supabase-db';
import { estadoDePago } from '../src/lib/cobros.js';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { RELOJ, cortar, cruzar, paso } from './apoyo/cruces.js';
import { llamar } from './apoyo/llamar.js';
import { crearTransbank } from './apoyo/transbankFalso.js';
import { POST as reservar } from '../app/api/reservas/reserve/route.js';
import { GET as listar, PATCH as gestionar } from '../app/api/reservas/manage/route.js';
import { POST as pagar } from '../app/api/pagos/route.js';
import { POST as iniciarWebpay } from '../app/api/pagos/webpay/init/route.js';
import { GET as volverDeWebpay } from '../app/api/pagos/webpay/return/route.js';

const ANA = 'ana'; // conductora
const BETO = 'beto'; // otro conductor
const HUGO = 'hugo'; // anfitrión
const VERSIONES = [['con sql/017', false], ['antes de sql/017', true]];

let bd;
let tbk;
let creados = 0;

const enMinutos = (minutos) => new Date(Date.now() + minutos * 60_000).toISOString();
const horario = (minutos, horas) => ({ fecha_inicio: enMinutos(minutos), fecha_fin: enMinutos(minutos + horas * 60) });
const reservaDe = (quien) => bd.tablas.reservas.find((r) => r.conductor_id === quien);
const pedir = (como, plaza, cuando) => llamar(reservar, { como, cuerpo: { parking_id: 1, spot_label: plaza, ...cuando } });
const accion = (como, action, extra) =>
  llamar(gestionar, { como, metodo: 'PATCH', cuerpo: { action, reserva_id: (reservaDe(como) ?? reservaDe(ANA)).id, ...extra } });

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://bd.test';
  delete process.env.TBK_ENV;
  jest.useFakeTimers({ doNotFake: RELOJ });
  jest.spyOn(crypto, 'randomUUID').mockImplementation(() => `id-${(creados += 1)}`);
  for (const nivel of ['error', 'warn', 'info']) jest.spyOn(console, nivel).mockImplementation(() => {});
  bd = crearBd({
    estacionamientos: [{ id: 1, nombre: 'Casa de Hugo', user_id: HUGO, total_spots: 4, occupied_spots: 0, precio_hora: 1000, activo: true }],
    perfiles: [ANA, BETO, HUGO].map((id) => ({ id, plan: 'free' })),
  });
  __m.bd = bd;
  bd.paso = paso;
  tbk = crearTransbank();
  global.fetch = (...pedido) => paso(() => tbk.fetch(...pedido));
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const datos = () => ({ tablas: bd.tablas, transacciones: [...tbk.transacciones] });

/** Devuelve una función que deja todo como está ahora. */
function comoAhora() {
  const foto = structuredClone(datos());
  return () => {
    creados = 100;
    const { tablas, transacciones } = structuredClone(foto);
    Object.assign(bd.tablas, tablas);
    tbk.transacciones.clear();
    for (const [token, t] of transacciones) tbk.transacciones.set(token, t);
  };
}

/** Recorre todos los órdenes a partir de cómo está todo ahora. Falla si `revisar` encuentra algo. */
async function siempreBien(pedidos, revisar) {
  const restaurar = comoAhora();
  const { finales, fallas } = await cruzar(pedidos, restaurar, datos, (respuestas) => [
    ...Object.entries(respuestas).filter(([, r]) => !(r.status < 500)).map(([quien, r]) => `${quien} falla: ${r.message ?? r.status}`),
    ...revisar(respuestas),
  ]);
  expect(fallas).toEqual([]);
  expect(finales).toBeGreaterThan(1);
}

describe('el dinero de una reserva', () => {
  const volver = (token = 'tok1') => llamar(volverDeWebpay, { metodo: 'GET', query: `?token_ws=${token}` });
  const PEDIDOS = {
    'volver de Webpay': () => volver(),
    'volver del otro pago': () => volver('tok2'),
    'recargar la vuelta': () => volver(),
    alargar: () => accion(ANA, 'reprogramar', horario(60, 5)),
    'mover la hora': () => accion(ANA, 'reprogramar', horario(180, 2)),
    'moverla a otra hora': () => accion(ANA, 'reprogramar', horario(240, 2)),
    'cancelar (conductora)': () => accion(ANA, 'cancelar'),
    'cancelar (anfitrión)': () => accion(HUGO, 'cancelar'),
    'recibir el efectivo': () => accion(HUGO, 'cobrado'),
    'pagar de nuevo': () => llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reservaDe(ANA).id } }),
    'ver mis reservas': () => llamar(listar, { como: ANA, metodo: 'GET' }),
    'ver el panel': () => llamar(listar, { como: HUGO, metodo: 'GET', query: '?scope=arrendador' }),
  };

  /** Lo que se le puede decir a la persona sobre un pago que no quedó, según con qué se cruzó. */
  const MOTIVOS = {
    alargar: ['monto_cambiado'],
    'cancelar (conductora)': ['reserva_no_vigente', 'reserva_cancelada', undefined],
    'cancelar (anfitrión)': ['reserva_no_vigente', 'reserva_cancelada', undefined],
    'volver del otro pago': ['reserva_ya_pagada'],
    'recibir el efectivo': ['reserva_ya_pagada'],
    'ver el panel': ['vencido', 'cerrado_antes', 'reserva_no_vigente'], // con un pago de hace 21 minutos
  };

  /** Todo lo que está mal en cómo quedaron la reserva, sus pagos y Transbank. */
  function revisar(respuestas) {
    const { estado, precio_total, fecha_inicio, fecha_fin } = reservaDe(ANA);
    const horas = (Date.parse(fecha_fin) - Date.parse(fecha_inicio)) / 3_600_000;
    const tarifa = bd.tablas.estacionamientos[0].precio_hora;
    const mal = [];
    const motivos = Object.keys(respuestas).flatMap((quien) => MOTIVOS[quien] ?? []);
    if (tarifa !== 1000) motivos.push('monto_cambiado'); // al moverla sin pagar toma la tarifa nueva
    const valen = bd.tablas.payments.filter((p) => estadoDePago(p) === 'completed');
    const justo = valen.some((p) => p.amount === precio_total);
    if (valen.length > 1) mal.push('quedan dos pagos');
    if (estado === 'cancelada' && valen.length) mal.push('cancelada, y el pago sigue');
    if (['confirmada', 'activa'].includes(estado) && !justo) mal.push(`${estado} sin pagar`);
    if (estado === 'pendiente' && justo) mal.push('pagada sin confirmar');
    if (![horas * 1000, horas * tarifa].includes(precio_total)) mal.push(`${horas} horas por ${precio_total}`);
    if (valen.length && !justo) mal.push('pagó otro precio');
    for (const p of bd.tablas.payments) {
      const como = estadoDePago(p);
      if (['failed', 'expired', 'refunded'].includes(como) && !motivos.includes(p.metadata.motivo)) mal.push(`${como} por ${p.metadata.motivo}`);
      if (p.provider === 'efectivo') {
        if (estado === 'cancelada' && como === 'pending') mal.push('cancelada, y el efectivo por cobrar');
        continue;
      }
      const { status, yaCerrado } = tbk.transacciones.get(p.transaction_id);
      if (yaCerrado && !motivos.includes('cerrado_antes')) mal.push('se cobró un pago que ya estaba cerrado');
      if (status === 'AUTHORIZED' && como !== 'completed') mal.push(`se cobró y quedó ${como}`);
      if (status === 'REVERSED' && como !== 'refunded') mal.push(`se devolvió y quedó ${como}`);
      if (status === 'INITIALIZED' && ['completed', 'refunded'].includes(como)) mal.push(`no se cobró y quedó ${como}`);
    }
    const { alargar } = respuestas;
    if (alargar && !respuestas['mover la hora'] && (alargar.status === 200) !== (precio_total === 5000)) mal.push(`alargar contesta ${alargar.status} y la reserva vale ${precio_total}`);
    return mal;
  }

  /** Una reserva de dos horas ($2.000) y los pagos que se le hayan empezado, justo antes del cruce. */
  async function preparar({ pagos = ['webpay'], ids = [], estado, edad, pagada, tarifa }) {
    await pedir(ANA, 'A1', horario(60, 2));
    const cuerpo = { reserva_id: reservaDe(ANA).id };
    for (const medio of pagos) {
      if (medio === 'efectivo') await llamar(pagar, { como: ANA, cuerpo });
      else tbk.pagar((await llamar(iniciarWebpay, { como: ANA, cuerpo })).datos.token);
    }
    if (pagada) await volver();
    ids.forEach((id, i) => { bd.tablas.payments[i].id = id; });
    if (estado) reservaDe(ANA).estado = estado;
    if (tarifa) bd.tablas.estacionamientos[0].precio_hora = tarifa; // el anfitrión la subió después
    if (edad) for (const fila of [reservaDe(ANA), ...bd.tablas.payments]) fila.created_at = enMinutos(-edad);
  }

  beforeEach(() => {
    tbk.antes.commit = (token) => {
      const transaccion = tbk.transacciones.get(token);
      const pago = bd.tablas.payments.find((p) => p.transaction_id === token);
      if (transaccion.status === 'INITIALIZED' && estadoDePago(pago) !== 'pending') transaccion.yaCerrado = true;
    };
  });

  async function probar(uno, otro, caso = {}) {
    await preparar(caso);
    await siempreBien({ [uno]: PEDIDOS[uno], [otro]: PEDIDOS[otro] }, revisar);
  }

  const DOS_TARJETAS = { pagos: ['webpay', 'webpay'], ids: ['z', 'a'] };
  describe.each(VERSIONES)('%s', (_version, antesDe017) => {
    beforeEach(() => { bd.antesDe017 = antesDe017; });

    test.each([
      ['volver de Webpay', 'alargar', {}],
      ['volver de Webpay', 'mover la hora', {}],
      ['volver de Webpay', 'cancelar (conductora)', {}],
      ['volver de Webpay', 'cancelar (anfitrión)', {}],
      ['volver de Webpay', 'volver del otro pago', DOS_TARJETAS],
      ['volver de Webpay', 'volver del otro pago', { ...DOS_TARJETAS, estado: 'activa' }],
      ['volver de Webpay', 'recibir el efectivo', { pagos: ['webpay', 'efectivo'] }],
      ['recibir el efectivo', 'alargar', { pagos: ['efectivo'] }],
      ['recibir el efectivo', 'cancelar (conductora)', { pagos: ['efectivo'] }],
      ['pagar de nuevo', 'cancelar (conductora)', {}],
      ['mover la hora', 'cancelar (anfitrión)', { pagada: true }],
      ['volver de Webpay', 'mover la hora', { tarifa: 1500 }],
      ['recibir el efectivo', 'mover la hora', { pagos: ['efectivo'], tarifa: 1500 }],
      ['mover la hora', 'moverla a otra hora', { pagada: true, tarifa: 1500 }],
      ['mover la hora', 'alargar', { pagos: [] }],
      ['cancelar (conductora)', 'cancelar (anfitrión)', { pagada: true }],
      ['cancelar (anfitrión)', 'ver mis reservas', { pagada: true }],
    ])('%s + %s %j', probar, 60_000);

    test('cancelar tarde no se devuelve, aunque en ese instante pida pagar de nuevo', async () => {
      await preparar({ pagada: true, estado: 'activa' });
      reservaDe(ANA).fecha_inicio = enMinutos(-20);
      const pedidos = { cancelar: PEDIDOS['cancelar (conductora)'], pagar: PEDIDOS['pagar de nuevo'] };
      await siempreBien(pedidos, () => (estadoDePago(bd.tablas.payments[0]) === 'completed' ? [] : ['se devolvió']));
    });

    // Si se corta el servidor en cualquier punto, queda bien al abrir la lista.
    test.each([
      ['volver de Webpay', {}],
      ['volver del otro pago', { ...DOS_TARJETAS, pagada: true }],
      ['recibir el efectivo', { pagos: ['efectivo'] }],
      ['alargar', {}],
      ['mover la hora', { pagada: true, tarifa: 1500 }],
      ['cancelar (conductora)', { pagada: true }],
      ['cancelar (anfitrión)', { pagada: true }],
    ])('si se corta: %s %j', async (quien, caso) => {
      await preparar(caso);
      const abrirListas = async () => { await PEDIDOS['ver mis reservas'](); await PEDIDOS['ver el panel'](); };
      const { cortes, fallas } = await cortar(PEDIDOS[quien], comoAhora(), abrirListas, () => revisar({ [quien]: quien === 'alargar' ? null : {} }));
      expect(fallas).toEqual([]);
      expect(cortes).toBeGreaterThan(3);
    });
  });

  // Estos no usan nada que cambie con sql/017.
  test.each([
    ['volver de Webpay', 'recargar la vuelta', {}],
    ['volver de Webpay', 'ver mis reservas', {}],
    ['volver de Webpay', 'pagar de nuevo', {}],
    ['volver de Webpay', 'ver el panel', { edad: 21 }],
  ])('%s + %s %j', probar, 60_000);
});

describe('la misma plaza a la misma hora', () => {
  const TARDE = 300;
  const pide = (quien, plaza) => () => pedir(quien, plaza, horario(TARDE, 2));
  const mueve = (quien) => () => accion(quien, 'reprogramar', horario(TARDE, 2));

  /** Con `sinNadie`, se acepta que las dos se retiren: al menos ninguna cree que la tiene. */
  const revisar = (sinNadie) => (respuestas) => {
    const vigentes = bd.tablas.reservas.filter((r) => r.estado !== 'cancelada' && r.fecha_inicio === enMinutos(TARDE));
    const mal = [];
    if (new Set(vigentes.map((r) => r.spot_label)).size < vigentes.length) mal.push('queda para dos personas');
    if (!vigentes.length && !sinNadie) mal.push('no queda para nadie');
    for (const [quien, r] of Object.entries(respuestas)) {
      if (r.status < 300 && !vigentes.some((v) => v.id === r.datos.reserva.id)) mal.push(`a ${quien} se le dijo que sí`);
    }
    return mal;
  };

  test.each(VERSIONES)('la piden dos personas, %s', async (_version, antesDe017) => {
    bd.antesDe017 = antesDe017;
    await siempreBien({ [ANA]: pide(ANA, 'A1'), [BETO]: pide(BETO, 'A1') }, revisar(antesDe017));
  }, 60_000);

  test('una la elige y a la otra le toca', async () => {
    await siempreBien({ [ANA]: pide(ANA, 'A1'), [BETO]: pide(BETO) }, revisar());
  }, 60_000);

  // Al mover, lo que lo impide es sql/017.
  test('una mueve su reserva y la otra la pide', async () => {
    await pedir(ANA, 'A1', horario(60, 2));
    await siempreBien({ [ANA]: mueve(ANA), [BETO]: pide(BETO, 'A1') }, revisar());
  }, 60_000);

  test('las dos mueven la suya', async () => {
    await pedir(ANA, 'A1', horario(60, 2));
    await pedir(BETO, 'A1', horario(600, 2));
    await siempreBien({ [ANA]: mueve(ANA), [BETO]: mueve(BETO) }, revisar());
  }, 60_000);
});
