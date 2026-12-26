// Flujo de reserva y pago a través de las rutas reales, con la base y Transbank en
// memoria. Cada prueba mira cómo quedan las tablas, no solo la respuesta.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null, usuarioDe: (token) => token };
  return {
    __m: m,
    get supabase() { return m.bd.como(null); },
    getSupabaseWithToken: (token) => m.bd.como(token),
    getServiceSupabase: () => m.bd.servicio(),
  };
});

import { __m } from '@parkings/supabase-db';
import { conciliar, estadoDePago } from '../src/lib/cobros.js';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { crearTransbank } from './apoyo/transbankFalso.js';
import { GET as cupos, POST as reservar } from '../app/api/reservas/reserve/route.js';
import { GET as listar, PATCH as gestionar } from '../app/api/reservas/manage/route.js';
import { GET as plazas } from '../app/api/reservas/plazas/route.js';
import { GET as verificar } from '../app/api/reservas/verificar/route.js';
import { GET as verPago, POST as pagar } from '../app/api/pagos/route.js';
import { POST as iniciarWebpay } from '../app/api/pagos/webpay/init/route.js';
import { GET as volverDeWebpay } from '../app/api/pagos/webpay/return/route.js';
import { GET as verPlan, POST as cambiarPlan } from '../app/api/premium/route.js';
import { DELETE as soltar, GET as retenidas, POST as retener } from '../app/api/mapas/locks/route.js';

const ANA = 'ana'; // conductora
const BETO = 'beto'; // otro conductor
const HUGO = 'hugo'; // anfitrión
const MINUTO = 60_000;

let bd;
let tbk;
let ip = 0;

/** Llama a una ruta como lo haría el navegador. Cada llamada usa otra IP (límite de uso). */
async function llamar(ruta, { como, metodo = 'POST', cuerpo, query = '' } = {}) {
  const headers = { 'x-forwarded-for': `10.0.0.${++ip}` };
  if (como) headers.authorization = `Bearer ${como}`;
  const res = await ruta(new Request(`https://parkings.test/api${query}`, { method: metodo, headers, body: cuerpo && JSON.stringify(cuerpo) }));
  const datos = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  return { status: res.status, datos, destino: res.headers.get('location') };
}
const accion = (como, cuerpo) => llamar(gestionar, { como, metodo: 'PATCH', cuerpo });

/** Horario que empieza en `minutos` y dura `horas`. */
const horario = (minutos = 60, horas = 2) => {
  const inicio = Date.now() + minutos * MINUTO;
  return { fecha_inicio: new Date(inicio).toISOString(), fecha_fin: new Date(inicio + horas * 60 * MINUTO).toISOString() };
};

async function reservaDeAna(extra = {}) {
  const r = await llamar(reservar, { como: ANA, cuerpo: { parking_id: 1, spot_label: 'A1', ...horario(), ...extra } });
  expect(r.status).toBe(201);
  return r.datos.reserva;
}

/** Ana va a Webpay, paga (o no) y vuelve. */
async function irAWebpay(reserva, opciones) {
  const inicio = await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reserva.id, amount: reserva.precio_total } });
  if (inicio.datos.token) tbk.pagar(inicio.datos.token, opciones);
  return inicio;
}
const volver = (query) => llamar(volverDeWebpay, { metodo: 'GET', query });

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://bd.test';
  delete process.env.TBK_ENV;
  bd = crearBd({
    estacionamientos: [
      { id: 1, nombre: 'Casa de Hugo', user_id: HUGO, total_spots: 4, occupied_spots: 0, es_pmr: true, precio_hora: 1000, price_per_day: 6000, price_per_minute: null, activo: true },
      { id: 2, nombre: 'Demo', user_id: null, total_spots: 2, occupied_spots: 0, es_pmr: false, precio_hora: 500, activo: true },
      { id: 3, nombre: 'Pausado', user_id: HUGO, total_spots: 2, occupied_spots: 0, precio_hora: 500, activo: false },
    ],
    perfiles: [{ id: ANA, plan: 'free' }, { id: HUGO, plan: 'plus' }],
  });
  __m.bd = bd;
  tbk = crearTransbank();
  global.fetch = tbk.fetch;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('reservar', () => {
  test('guarda la plaza elegida y cobra la tarifa por día que vio la persona', async () => {
    const reserva = await reservaDeAna({ ...horario(60, 26) });
    expect(reserva).toMatchObject({ spot_label: 'A1', estado: 'pendiente', precio_total: 6000 + 2 * 1000 });
    expect(bd.tablas.reservas[0]).toMatchObject({ conductor_id: ANA, precio_total: 8000 });
  });

  test('la misma plaza no se reserva dos veces en horarios que se cruzan', async () => {
    await reservaDeAna();
    const cruce = await llamar(reservar, { como: BETO, cuerpo: { parking_id: 1, spot_label: 'A1', ...horario(120, 2) } });
    expect(cruce.status).toBe(409);
    const despues = await llamar(reservar, { como: BETO, cuerpo: { parking_id: 1, spot_label: 'A1', ...horario(200, 2) } });
    expect(despues.status).toBe(201);
  });

  test('si dos personas pasan la revisión a la vez, la segunda retira su reserva', async () => {
    const [a, b] = await Promise.all([ANA, BETO].map((como) => llamar(reservar, { como, cuerpo: { parking_id: 1, spot_label: 'A2', ...horario() } })));
    const vigentes = bd.tablas.reservas.filter((r) => r.estado === 'pendiente' && r.spot_label === 'A2');
    expect(vigentes.length).toBeLessThanOrEqual(1);
    expect([a.status, b.status]).toContain(409);
  });

  test('sin plaza pedida asigna una común, nunca una accesible', async () => {
    const usadas = [];
    for (const como of [ANA, BETO]) {
      const r = await llamar(reservar, { como, cuerpo: { parking_id: 1, ...horario() } });
      usadas.push(r.datos.reserva.spot_label);
    }
    expect(usadas).toEqual(['A1', 'A2']); // A3 y A4 son accesibles
    const tercero = await llamar(reservar, { como: 'carla', cuerpo: { parking_id: 1, ...horario() } });
    expect(tercero.status).toBe(409);
  });

  test('repetir el pedido devuelve la reserva que ya se creó', async () => {
    const primera = await reservaDeAna();
    const { fecha_inicio, fecha_fin } = primera;
    const segunda = await llamar(reservar, { como: ANA, cuerpo: { parking_id: 1, spot_label: 'A1', fecha_inicio, fecha_fin } });
    expect(segunda.datos.reserva.id).toBe(primera.id);
    expect(bd.tablas.reservas).toHaveLength(1);
  });

  test('nadie acapara plazas: cinco por confirmar como máximo', async () => {
    for (let i = 0; i < 5; i += 1) await reservaDeAna(horario(60 + i * 180));
    const sexta = await llamar(reservar, { como: ANA, cuerpo: { parking_id: 1, spot_label: 'A1', ...horario(60 + 5 * 180) } });
    expect(sexta).toMatchObject({ status: 409, datos: { error: expect.stringContaining('5 reservas por confirmar') } });
  });

  test('guarda la patente sin guiones ni espacios', async () => {
    await reservaDeAna({ patente: 'ab-cd 12' });
    expect(bd.tablas.reservas[0].patente_registrada).toBe('ABCD12');
  });

  test('los cupos que informa el anfitrión son públicos', async () => {
    const r = await llamar(cupos, { metodo: 'GET', query: '?parkingId=1' });
    expect(r.datos).toMatchObject({ available: true, spots_left: 4 });
  });

  test('un lugar sin anfitrión se confirma solo', async () => {
    const r = await llamar(reservar, { como: ANA, cuerpo: { parking_id: 2, ...horario() } });
    expect(r.datos.reserva.estado).toBe('confirmada');
  });

  test.each([
    ['sin sesión', { como: null, cuerpo: { parking_id: 1 } }, 401],
    ['la propia plaza', { como: HUGO, cuerpo: { parking_id: 1 } }, 403],
    ['un lugar pausado', { como: ANA, cuerpo: { parking_id: 3 } }, 409],
    ['un lugar que no existe', { como: ANA, cuerpo: { parking_id: 99 } }, 404],
    ['una plaza que no existe', { como: ANA, cuerpo: { parking_id: 1, spot_label: 'Z9' } }, 400],
    ['una duración que no es un número', { como: ANA, cuerpo: { parking_id: 1, duration_hours: 'mucho' } }, 400],
    ['una duración negativa', { como: ANA, cuerpo: { parking_id: 1, duration_hours: -2 } }, 400],
    ['más de 31 días', { como: ANA, cuerpo: { parking_id: 1, duration_hours: 24 * 40 } }, 400],
    ['con más anticipación de la que da el plan', { como: ANA, cuerpo: { parking_id: 1, ...horario(8 * 24 * 60) } }, 400],
    ['una patente que no lo parece', { como: ANA, cuerpo: { parking_id: 1, patente: 'X1' } }, 400],
  ])('rechaza %s', async (_caso, pedido, status) => {
    expect((await llamar(reservar, pedido)).status).toBe(status);
    expect(bd.tablas.reservas).toHaveLength(0);
  });
});

describe('plazas en un horario', () => {
  const consultar = (h, como) => llamar(plazas, { como, metodo: 'GET', query: `?${new URLSearchParams({ parkingId: 1, inicio: h.fecha_inicio, fin: h.fecha_fin })}` });

  test('muestra lo reservado de verdad, sin decir quién reservó', async () => {
    await reservaDeAna();
    const { datos } = await consultar(horario());
    expect(datos).toMatchObject({ libres: 3, total: 4 });
    expect(datos.plazas[0]).toEqual({ etiqueta: 'A1', pmr: false, estado: 'reservada' });
    expect((await consultar(horario(300))).datos.libres).toBe(4);
  });

  test('las plazas que el anfitrión marca ocupadas solo cuentan para quien llega ahora', async () => {
    bd.tablas.estacionamientos[0].occupied_spots = 1;
    expect((await consultar(horario(5))).datos.plazas.map((p) => p.estado)).toEqual(['libre', 'no_disponible', 'libre', 'libre']);
    expect((await consultar(horario(600))).datos.libres).toBe(4);
  });

  test('una reserva sin pagar deja libre la plaza a los 20 minutos', async () => {
    await reservaDeAna();
    bd.tablas.reservas[0].created_at = new Date(Date.now() - 21 * MINUTO).toISOString();
    expect((await consultar(horario())).datos.libres).toBe(4);
    expect(bd.tablas.reservas[0].estado).toBe('cancelada');
  });

  test('tampoco la retiene un formulario de Webpay abandonado, y se puede ver sin ser quien reservó', async () => {
    await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: (await reservaDeAna()).id } });
    for (const fila of [bd.tablas.reservas[0], bd.tablas.payments[0]]) fila.created_at = new Date(Date.now() - 25 * MINUTO).toISOString();
    expect((await consultar(horario(), BETO)).datos.libres).toBe(4);
    expect([bd.tablas.reservas[0].estado, bd.tablas.payments[0].status]).toEqual(['cancelada', 'expired']);
  });

  test('no la suelta si el anfitrión la confirma en ese instante', async () => {
    await reservaDeAna();
    bd.tablas.reservas[0].created_at = new Date(Date.now() - 25 * MINUTO).toISOString();
    bd.antesDeGuardar = (tabla, { estado }) => { if (estado === 'cancelada') bd.tablas.reservas[0].estado = 'confirmada'; };
    expect((await consultar(horario())).datos.libres).toBe(3);
    expect(bd.tablas.reservas[0].estado).toBe('confirmada');
  });

  test('no libera una reserva con pago en efectivo, ni una ya confirmada', async () => {
    const reserva = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id, provider: 'efectivo' } });
    bd.tablas.reservas[0].created_at = new Date(Date.now() - 60 * MINUTO).toISOString();
    expect((await consultar(horario())).datos.libres).toBe(3);
    bd.tablas.payments = [];
    bd.tablas.reservas[0].estado = 'confirmada';
    expect((await consultar(horario())).datos.libres).toBe(3);
  });
});

describe('retener una plaza mientras se elige', () => {
  const retenerA1 = (como) => llamar(retener, { como, cuerpo: { estacionamiento_id: 1, spot_label: 'A1' } });

  test('la ven los demás, pero no saben quién la tomó', async () => {
    expect((await retenerA1(ANA)).status).toBe(201);
    expect((await retenerA1(BETO)).status).toBe(409);
    const { datos } = await llamar(retenidas, { metodo: 'GET', query: '?estacionamientoId=1' });
    expect(datos.data[0].spot_label).toBe('A1');
  });

  test('una retención vencida de otra persona no bloquea la plaza', async () => {
    await retenerA1(ANA);
    bd.tablas.spot_locks[0].expires_at = new Date(Date.now() - MINUTO).toISOString();
    expect((await retenerA1(BETO)).status).toBe(201);
  });

  test('cada persona retiene una sola plaza', async () => {
    await retenerA1(ANA);
    await llamar(retener, { como: ANA, cuerpo: { estacionamiento_id: 1, spot_label: 'A2' } });
    expect(bd.tablas.spot_locks.map((l) => l.spot_label)).toEqual(['A2']);
  });

  test('nadie suelta la retención de otra persona', async () => {
    const { datos } = await retenerA1(ANA);
    await llamar(soltar, { como: BETO, metodo: 'DELETE', query: `?lockId=${datos.lockId}` });
    expect(bd.tablas.spot_locks).toHaveLength(1);
  });
});

describe('pagar con Webpay', () => {
  test('el pago queda ligado a la reserva, con la comisión del plan del anfitrión', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    const vuelta = await volver(`?token_ws=${datos.token}`);

    const [pago] = bd.tablas.payments;
    expect(vuelta.destino).toBe(`https://parkings.test/pago/resultado?pago=${pago.id}`);
    expect(pago).toMatchObject({ reserva_id: reserva.id, user_id: ANA, amount: 2000, status: 'completed', provider: 'webpay' });
    expect(pago.metadata).toMatchObject({ fee_pct: 8, platform_fee: 160, owner_payout: 1840, authorization_code: '1213' });
    expect((await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pago.id}` })).datos.data).toMatchObject({ estado: 'completed', monto: 2000 });
  });

  test('pagar confirma la reserva al instante; sin pago la confirma el anfitrión', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    expect(bd.tablas.reservas[0].estado).toBe('pendiente');
    await volver(`?token_ws=${datos.token}`);
    expect(bd.tablas.reservas[0].estado).toBe('confirmada');
  });

  test('a Transbank no se le manda el identificador de la persona', async () => {
    await irAWebpay(await reservaDeAna());
    const { session_id, buy_order } = tbk.transacciones.get('tok1');
    expect(session_id).not.toContain(ANA);
    expect(buy_order).toHaveLength(26);
  });

  test('recargar la página de vuelta no cobra ni cambia nada', async () => {
    const { datos } = await irAWebpay(await reservaDeAna());
    await volver(`?token_ws=${datos.token}`);
    await volver(`?token_ws=${datos.token}`);
    expect(tbk.llamadas.filter((x) => x === 'commit')).toHaveLength(1);
    expect(bd.tablas.payments[0].status).toBe('completed');
  });

  test('un pago rechazado se guarda como fallido y se puede reintentar', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva, { rechazada: true });
    await volver(`?token_ws=${datos.token}`);
    expect(bd.tablas.payments[0].status).toBe('failed');
    expect((await irAWebpay(reserva)).status).toBe(200);
  });

  test('anular en Webpay o dejar vencer el formulario cierra el pago', async () => {
    const reserva = await reservaDeAna();
    const uno = await irAWebpay(reserva);
    await volver(`?TBK_TOKEN=${uno.datos.token}&TBK_ORDEN_COMPRA=x`);
    await irAWebpay(reserva);
    await volver(`?TBK_ORDEN_COMPRA=${bd.tablas.payments[1].metadata.buy_order}&TBK_ID_SESION=x`);
    expect(bd.tablas.payments.map((p) => p.status)).toEqual(['failed', 'expired']);
    expect(tbk.llamadas).not.toContain('commit');
  });

  test('si se corta la red al confirmar, no dice "rechazado": después averigua que se pagó', async () => {
    const { datos } = await irAWebpay(await reservaDeAna());
    tbk.caidas = new Set(['commit', 'status']);
    await volver(`?token_ws=${datos.token}`);
    const [pago] = bd.tablas.payments;
    expect(pago.status).toBe('pending');

    tbk.caidas.clear();
    const { datos: estado } = await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pago.id}` });
    expect(estado.data.estado).toBe('completed');
    expect(bd.tablas.payments[0].status).toBe('completed');
  });

  test('si la confirmación llegó pero se perdió la respuesta, consulta el estado', async () => {
    const { datos } = await irAWebpay(await reservaDeAna());
    Object.assign(tbk.transacciones.get(datos.token), { status: 'AUTHORIZED', response_code: 0 });
    await volver(`?token_ws=${datos.token}`);
    expect(bd.tablas.payments[0].status).toBe('completed');
  });

  test('no cobra si la reserva se canceló mientras la persona pagaba', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    bd.tablas.reservas[0].estado = 'cancelada';
    await volver(`?token_ws=${datos.token}`);
    expect(tbk.llamadas).not.toContain('commit');
    expect(bd.tablas.payments[0]).toMatchObject({ status: 'failed', metadata: { motivo: 'reserva_no_vigente' } });
  });

  test('con dos pestañas abiertas solo se cobra una vez', async () => {
    const reserva = await reservaDeAna();
    const uno = await irAWebpay(reserva);
    const dos = await irAWebpay(reserva);
    await volver(`?token_ws=${uno.datos.token}`);
    await volver(`?token_ws=${dos.datos.token}`);
    expect(bd.tablas.payments.map((p) => p.status)).toEqual(['completed', 'failed']);
    expect(tbk.transacciones.get(dos.datos.token).status).toBe('INITIALIZED');
    expect((await irAWebpay(reserva)).datos).toMatchObject({ success: false, pagada: true });
  });

  test('si las dos se confirman a la vez, devuelve el segundo cobro', async () => {
    const reserva = await reservaDeAna();
    const uno = await irAWebpay(reserva);
    const dos = await irAWebpay(reserva);
    await Promise.all([volver(`?token_ws=${uno.datos.token}`), volver(`?token_ws=${dos.datos.token}`)]);
    expect(bd.tablas.payments.map((p) => p.status).sort()).toEqual(['completed', 'refunded']);
    expect([...tbk.transacciones.values()].filter((t) => t.devuelto === 2000)).toHaveLength(1);
  });

  describe('antes de sql/017, que impide dos pagos de la misma reserva', () => {
    beforeEach(() => { bd.antesDe017 = true; });
    const pagos = () => bd.tablas.payments.map((p) => p.status).sort();

    test('si dos pestañas confirman a la vez, una se devuelve', async () => {
      const reserva = await reservaDeAna();
      const [una, otra] = [await irAWebpay(reserva), await irAWebpay(reserva)];
      await Promise.all([volver(`?token_ws=${una.datos.token}`), volver(`?token_ws=${otra.datos.token}`)]);
      expect(pagos()).toEqual(['completed', 'refunded']);
      expect([...tbk.transacciones.values()].filter((t) => t.devuelto)).toHaveLength(1);
    });

    test('si el anfitrión recibió el efectivo en ese instante, se devuelve la tarjeta', async () => {
      const reserva = await reservaDeAna();
      await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } });
      const { datos } = await irAWebpay(reserva);
      Object.assign(bd.tablas.payments[0], { id: 'z' }); // aunque sea el último por identificador
      bd.alGuardar = (tabla, { status }) => {
        if (tabla === 'payments' && status === 'completed') bd.tablas.payments[0].status = 'completed';
      };
      await volver(`?token_ws=${datos.token}`);
      expect(bd.tablas.payments.map((p) => [p.provider, p.status])).toEqual([['efectivo', 'completed'], ['webpay', 'refunded']]);
    });

    test('queda el mismo pago aunque la base los entregue en otro orden', async () => {
      const reserva = await reservaDeAna();
      const quedaCon = async (ids) => {
        bd.tablas.payments = ids.map((id) => ({ id, reserva_id: reserva.id, status: 'completed', provider: 'mock', amount: 2000, metadata: {} }));
        return (await conciliar(bd.servicio(), reserva.id)).vigente.id;
      };
      expect(await quedaCon(['a', 'z'])).toBe(await quedaCon(['z', 'a']));
    });

    test('cancelar devuelve todo lo que se haya cobrado', async () => {
      const reserva = await reservaDeAna();
      for (let i = 0; i < 2; i += 1) {
        const { datos } = await irAWebpay(reserva);
        await volver(`?token_ws=${datos.token}`);
        bd.tablas.payments[i].reserva_id = `aparte${i}`; // para que el segundo no se note repetido
      }
      for (const p of bd.tablas.payments) p.reserva_id = reserva.id;
      expect(pagos()).toEqual(['completed', 'completed']);
      expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('devuelta');
      expect(pagos()).toEqual(['refunded', 'refunded']);
    });
  });

  test('volver dos veces a la vez del mismo pago cobra una sola vez y no devuelve nada', async () => {
    const { datos } = await irAWebpay(await reservaDeAna());
    await Promise.all([1, 2].map(() => volver(`?token_ws=${datos.token}`)));
    expect(bd.tablas.payments[0].status).toBe('completed');
    expect(bd.tablas.reservas[0].estado).toBe('confirmada');
    expect(tbk.llamadas).not.toContain('refund');
  });

  test('no entrega el token si el pago no quedó registrado', async () => {
    const reserva = await reservaDeAna();
    bd.fallas.push({ tabla: 'payments', accion: 'insert', error: { code: '08006', message: 'secreto interno' } });
    const { status, datos } = await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    expect(status).toBe(500);
    expect(JSON.stringify(datos)).not.toMatch(/tok1|secreto/);
  });

  test('si Webpay no responde, la reserva sigue en pie y se puede pagar en efectivo', async () => {
    const reserva = await reservaDeAna();
    tbk.caidas.add('create');
    expect((await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reserva.id } })).status).toBe(502);
    expect(bd.tablas.payments).toHaveLength(0);
    expect((await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } })).datos.payment.status).toBe('pending');
  });

  test('un token desconocido no se confirma', async () => {
    const { destino } = await volver('?token_ws=inventado');
    expect(destino).toBe('https://parkings.test/pago/resultado');
    expect(tbk.llamadas).toHaveLength(0);
  });
});

describe('si algo cambia mientras se paga', () => {
  const alargar = (reserva) => accion(ANA, { action: 'reprogramar', reserva_id: reserva.id, ...horario(60, 5) });
  const listarDeAna = async () => (await llamar(listar, { como: ANA, metodo: 'GET' })).datos.data[0];
  const pagoDe = () => bd.tablas.payments[0];
  const hace = (minutos) => new Date(Date.now() - minutos * MINUTO).toISOString();
  /** Vuelve de Webpay, pero no se sabe si se cobró. */
  async function volverSinRespuesta(cobrado = true) {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    if (cobrado) tbk.sinRespuesta.add('commit');
    else tbk.caidas.add('commit');
    tbk.caidas.add('status');
    await volver(`?token_ws=${datos.token}`);
    expect(pagoDe()).toMatchObject({ status: 'pending', metadata: { volvio: true } });
    return { reserva, transaccion: tbk.transacciones.get(datos.token) };
  }

  /**
   * Vuelve de Webpay habiendo leído la reserva un instante antes de que se cancelara. Transbank
   * cobra, pero nadie alcanza a saberlo.
   */
  async function volverAlFilo(token) {
    const [reserva] = bd.tablas.reservas;
    reserva.estado = 'pendiente';
    tbk.antes.commit = () => { reserva.estado = 'cancelada'; };
    tbk.sinRespuesta.add('commit');
    tbk.caidas.add('status');
    await volver(`?token_ws=${token}`);
    expect(tbk.transacciones.get(token).status).toBe('AUTHORIZED');
  }

  test('alargar la reserva con Webpay abierto no deja pagar el precio de antes', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    expect((await alargar(reserva)).status).toBe(200);
    await volver(`?token_ws=${datos.token}`);
    expect(tbk.llamadas).not.toContain('commit');
    expect(pagoDe()).toMatchObject({ status: 'failed', metadata: { motivo: 'monto_cambiado' } });
    expect((await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pagoDe().id}` })).datos.data).toMatchObject({ estado: 'failed', motivo: 'monto_cambiado' });

    const otra = await irAWebpay({ ...reserva, precio_total: 5000 });
    await volver(`?token_ws=${otra.datos.token}`);
    expect(bd.tablas.payments[1]).toMatchObject({ status: 'completed', amount: 5000 });
  });

  test('si la alarga justo mientras se cobra, ya está pagada y no se alarga', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    let alargada;
    tbk.durante.commit = async () => { alargada = await alargar(reserva); };
    await volver(`?token_ws=${datos.token}`);
    expect([alargada.status, alargada.datos.error]).toEqual([409, expect.stringMatching(/ya está pagada/)]);
    expect(await listarDeAna()).toMatchObject({ estado: 'confirmada', precio_total: 2000, pago: 'pagada' });
  });

  test.each([['quien reservó', ANA], ['el anfitrión', HUGO]])('si cancela %s justo mientras se cobra, se devuelve', async (_quien, como) => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    tbk.durante.commit = () => accion(como, { action: 'cancelar', reserva_id: reserva.id });
    await volver(`?token_ws=${datos.token}`);
    expect(tbk.transacciones.get(datos.token).devuelto).toBe(2000);
    expect(await listarDeAna()).toMatchObject({ estado: 'cancelada', pago: 'devuelta' });
  });

  test.each([
    ['cancela', { estado: 'cancelada' }, 'devuelta'],
    ['alarga', { precio_total: 5000 }, null],
  ])('si %s la reserva entre que se guarda el pago y se confirma, también se devuelve', async (_que, cambio, pago) => {
    const { datos } = await irAWebpay(await reservaDeAna());
    bd.alGuardar = (tabla, { status }) => {
      if (tabla === 'payments' && status === 'completed') Object.assign(bd.tablas.reservas[0], cambio);
    };
    await volver(`?token_ws=${datos.token}`);
    expect(tbk.transacciones.get(datos.token).devuelto).toBe(2000);
    expect(await listarDeAna()).toMatchObject({ ...cambio, pago });
  });

  test('si otro proceso dio por vencido el pago mientras se cobraba, se devuelve', async () => {
    const { datos } = await irAWebpay(await reservaDeAna());
    tbk.durante.commit = () => { pagoDe().status = 'expired'; };
    await volver(`?token_ws=${datos.token}`);
    expect(pagoDe().status).toBe('refunded');
  });

  test('un pago cobrado del que no se supo no pierde la plaza a los 20 minutos', async () => {
    await volverSinRespuesta();
    bd.tablas.reservas[0].created_at = hace(25);
    pagoDe().created_at = hace(22);
    expect((await listarDeAna()).estado).toBe('pendiente'); // Webpay sigue sin contestar

    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ estado: 'confirmada', pago: 'pagada' });
  });

  test('un pago que Transbank nunca confirmó vence, y libera la plaza', async () => {
    await volverSinRespuesta(false);
    tbk.caidas.clear();
    bd.tablas.reservas[0].created_at = hace(25);
    pagoDe().created_at = hace(22);
    expect(await listarDeAna()).toMatchObject({ estado: 'cancelada', pago: null });
    expect(pagoDe().status).toBe('expired');
  });

  test('cancelar pregunta por el pago pendiente: si se cobró, lo devuelve', async () => {
    const { reserva, transaccion } = await volverSinRespuesta();
    tbk.caidas.clear();
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('devuelta');
    expect(transaccion.devuelto).toBe(2000);
  });

  test('si al cancelar Webpay sigue caído, se devuelve la próxima vez que mira sus reservas', async () => {
    const { reserva, transaccion } = await volverSinRespuesta();
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('pendiente');
    expect(pagoDe().status).toBe('pending');
    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ estado: 'cancelada', pago: 'devuelta' });
    expect(transaccion.devuelto).toBe(2000);
  });

  test('un cobro que no corresponde y no se pudo devolver queda a la vista, y se reintenta', async () => {
    const { reserva } = await volverSinRespuesta();
    tbk.caidas = new Set(['refund']);
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('pendiente');
    expect(await listarDeAna()).toMatchObject({ pago: 'por_devolver' });
    expect((await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pagoDe().id}` })).datos.data.estado).toBe('por_devolver');
    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ pago: 'devuelta' });
    expect(pagoDe().metadata).not.toHaveProperty('devolucion_pendiente');
  });

  test('cancelar justo cuando Transbank va a cobrar no da el pago por perdido', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    let cancelacion;
    tbk.sinRespuesta.add('commit');
    tbk.antes.commit = async () => {
      cancelacion = await accion(ANA, { action: 'cancelar', reserva_id: reserva.id }); // Transbank todavía dice INITIALIZED
      tbk.caidas.add('status');
    };
    await volver(`?token_ws=${datos.token}`);
    expect(cancelacion.datos.devolucion).toBe('pendiente');
    expect(pagoDe().status).toBe('pending');
    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ estado: 'cancelada', pago: 'devuelta' });
    expect(tbk.transacciones.get(datos.token).devuelto).toBe(2000);
  });

  test('tampoco si la persona vuelve de Webpay mientras la cancelación pregunta por el pago', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    tbk.durante.status = async () => {
      delete tbk.durante.status;
      await volverAlFilo(datos.token);
    };
    expect((await accion(HUGO, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('pendiente');
    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ pago: 'devuelta' });
    expect(tbk.transacciones.get(datos.token).devuelto).toBe(2000);
  });

  test('la deuda se reintenta aunque la cancelación haya leído el pago antes de que volviera', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    tbk.caidas.add('refund');
    tbk.antes.status = async () => {
      delete tbk.antes.status;
      await volverAlFilo(datos.token);
    };
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('pendiente');
    expect(estadoDePago(pagoDe())).toBe('por_devolver');
    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ pago: 'devuelta' });
  });

  test('una devolución se sigue intentando cuando Transbank ya olvidó el estado del pago', async () => {
    const { reserva, transaccion } = await volverSinRespuesta();
    tbk.caidas = new Set(['refund']);
    await accion(HUGO, { action: 'cancelar', reserva_id: reserva.id });
    const desde = pagoDe().metadata.devolucion_pendiente;
    pagoDe().created_at = hace(8 * 1440);
    tbk.sinEstado = true;
    expect(await listarDeAna()).toMatchObject({ pago: 'por_devolver' });
    expect(pagoDe().metadata.devolucion_pendiente).toBe(desde); // desde la primera vez
    tbk.caidas.clear();
    expect(await listarDeAna()).toMatchObject({ pago: 'devuelta' });
    expect(transaccion.devuelto).toBe(2000);
  });

  test('lo que se decidió devolver no vuelve a pagar la reserva', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    tbk.durante.commit = () => { bd.tablas.reservas[0].precio_total = 5000; };
    tbk.caidas.add('refund');
    await volver(`?token_ws=${datos.token}`);
    expect(estadoDePago(pagoDe())).toBe('por_devolver');

    // Deja la reserva como al principio y recarga la página a la que volvió.
    bd.tablas.reservas[0].precio_total = 2000;
    tbk.caidas.clear();
    await volver(`?token_ws=${datos.token}`);
    expect((await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pagoDe().id}` })).datos.data.estado).toBe('refunded');
    expect(await listarDeAna()).toMatchObject({ estado: 'pendiente', pago: null });
  });

  test('la deuda que otro proceso acaba de anotar no se pisa con el pago', async () => {
    await volverSinRespuesta();
    tbk.caidas = new Set(['refund']);
    tbk.durante.status = () => { pagoDe().metadata.devolucion_pendiente = '2026-01-01T00:00:00Z'; };
    expect(await listarDeAna()).toMatchObject({ estado: 'pendiente', pago: null });
    expect(estadoDePago(pagoDe())).toBe('por_devolver');
  });

  test('un pago devuelto no vuelve a quedar como deuda porque otro proceso lo haya leído antes', async () => {
    const { reserva } = await volverSinRespuesta();
    tbk.caidas = new Set(['refund']);
    bd.antesDeGuardar = (tabla, { metadata }) => {
      if (tabla === 'payments' && metadata?.devolucion_pendiente) Object.assign(pagoDe(), { status: 'refunded', metadata: {} });
    };
    await accion(ANA, { action: 'cancelar', reserva_id: reserva.id });
    expect(pagoDe()).toMatchObject({ status: 'refunded', metadata: {} });
    expect(await listarDeAna()).toMatchObject({ estado: 'cancelada', pago: 'devuelta' });
  });

  test('si alguien ya lo devolvió desde el portal de Transbank, queda como devuelto', async () => {
    const { transaccion } = await volverSinRespuesta();
    transaccion.status = 'NULLIFIED';
    tbk.caidas.clear();
    await listarDeAna();
    expect(pagoDe()).toMatchObject({ status: 'refunded', metadata: { devolucion: 'NULLIFIED' } });
  });

  // Todos los órdenes en que se pueden mezclar dos pedidos los recorre cruces.test.js.
  test('si alguien toca la reserva justo mientras se mueve, no se mueve', async () => {
    const reserva = await reservaDeAna();
    bd.antesDeGuardar = (tabla) => { if (tabla === 'reservas') bd.tablas.reservas[0].updated_at = 'otra'; };
    const movida = await accion(ANA, { action: 'reprogramar', reserva_id: reserva.id, ...horario(180, 2) });
    expect([movida.status, movida.datos.error]).toEqual([409, expect.stringMatching(/cambió justo ahora/)]);
    expect(bd.tablas.reservas[0].fecha_inicio).toBe(reserva.fecha_inicio);
  });

  // El servidor se cortó después de guardar el pago. Lo termina la lista de cualquiera de las dos partes.
  describe.each([['quien reservó', ANA, ''], ['el anfitrión', HUGO, '?scope=arrendador']])('si algo quedó a medias, al abrir su lista %s', (_quien, como, query) => {
    const abrirLista = async () => (await llamar(listar, { como, metodo: 'GET', query })).datos.data[0];
    const pagada = async () => {
      const { datos } = await irAWebpay(await reservaDeAna());
      await volver(`?token_ws=${datos.token}`);
      return tbk.transacciones.get(datos.token);
    };

    test('la reserva pagada queda confirmada', async () => {
      await pagada();
      bd.tablas.reservas[0].estado = 'pendiente';
      expect(await abrirLista()).toMatchObject({ estado: 'confirmada', pago: 'pagada' });
    });

    test('un pago por el precio de antes se devuelve', async () => {
      const transaccion = await pagada();
      bd.tablas.reservas[0].precio_total = 5000;
      expect(await abrirLista()).toMatchObject({ pago: null });
      expect(transaccion.devuelto).toBe(2000);
    });

    test.each([0, -240])('de dos pagos queda uno, aunque la reserva haya terminado (%i minutos)', async (minutos) => {
      bd.antesDe017 = true;
      await pagada();
      if (minutos) Object.assign(bd.tablas.reservas[0], horario(minutos));
      bd.tablas.payments.push({ ...pagoDe(), id: 'zz', provider: 'mock', transaction_id: 'otro' });
      expect(await abrirLista()).toMatchObject({ estado: minutos ? 'completada' : 'confirmada', pago: 'pagada' });
      expect(bd.tablas.payments.map((p) => p.status).sort()).toEqual(['completed', 'refunded']);
    });

    test('el pago de una reserva cancelada a tiempo se devuelve, aunque abra la lista mucho después', async () => {
      const transaccion = await pagada();
      Object.assign(bd.tablas.reservas[0], { estado: 'cancelada', updated_at: hace(240), fecha_inicio: hace(180), fecha_fin: hace(60) });
      expect(await abrirLista()).toMatchObject({ estado: 'cancelada', pago: 'devuelta' });
      expect(transaccion.devuelto).toBe(2000);
    });

    test('si se canceló tarde no se toca: puede que no correspondiera devolver', async () => {
      const transaccion = await pagada();
      Object.assign(bd.tablas.reservas[0], { estado: 'cancelada', fecha_inicio: hace(20) });
      expect(await abrirLista()).toMatchObject({ estado: 'cancelada', pago: 'pagada' });
      expect(transaccion.devuelto).toBeUndefined();
    });

    test('un efectivo por el precio de antes vuelve a quedar por cobrar', async () => {
      const { id } = await reservaDeAna();
      await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } });
      await accion(HUGO, { action: 'cobrado', reserva_id: id });
      Object.assign(bd.tablas.reservas[0], { estado: 'pendiente', precio_total: 5000 });
      expect(await abrirLista()).toMatchObject({ estado: 'pendiente', pago: 'efectivo' });
    });

    test('si no se puede terminar ahora, igual ve su lista', async () => {
      await pagada();
      bd.tablas.reservas[0].estado = 'pendiente';
      bd.fallas.push({ tabla: 'reservas', accion: 'update', error: { code: '57014', message: 'timeout' } });
      expect(await abrirLista()).toMatchObject({ pago: 'pagada' });
    });
  });

  test('si el pago se confirma recién al moverla, se mueve igual', async () => {
    await volverSinRespuesta();
    tbk.caidas.clear();
    const nueva = horario(180, 2);
    const movida = await accion(ANA, { action: 'reprogramar', reserva_id: bd.tablas.reservas[0].id, ...nueva });
    expect([movida.status, movida.datos.reserva]).toEqual([200, expect.objectContaining({ ...nueva, estado: 'confirmada', precio_total: 2000 })]);
  });

  test('si la base no responde, no se mueve a medias', async () => {
    const { id, fecha_inicio } = await reservaDeAna();
    bd.fallas.push({ tabla: 'reservas', accion: 'select', error: { code: '57014', message: 'timeout' } });
    expect((await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(180, 2) })).status).toBe(500);
    expect(bd.tablas.reservas[0].fecha_inicio).toBe(fecha_inicio);
  });

  test('si quedó un pago por el precio de antes, se devuelve y puede pagar el nuevo', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await irAWebpay(reserva);
    await volver(`?token_ws=${datos.token}`);
    Object.assign(bd.tablas.reservas[0], { estado: 'pendiente', precio_total: 5000 });
    expect((await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reserva.id } })).status).toBe(200);
    expect(bd.tablas.payments.map((p) => [p.amount, p.status])).toEqual([[2000, 'refunded'], [5000, 'pending']]);
  });

  test('pagar una reserva ya confirmada se nota en ella, por si la están moviendo', async () => {
    const reserva = await reservaDeAna();
    await accion(HUGO, { action: 'confirmar', reserva_id: reserva.id });
    const { updated_at: antes } = bd.tablas.reservas[0];
    const { datos } = await irAWebpay(reserva);
    await volver(`?token_ws=${datos.token}`);
    expect(bd.tablas.reservas[0]).toMatchObject({ estado: 'confirmada', updated_at: expect.not.stringMatching(antes) });
  });

  test('si el precio cambia mientras el anfitrión recibe el efectivo, se le avisa', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } });
    bd.alGuardar = (tabla) => { if (tabla === 'payments') bd.tablas.reservas[0].precio_total = 5000; };
    const cobrado = await accion(HUGO, { action: 'cobrado', reserva_id: id });
    expect([cobrado.status, cobrado.datos.error]).toEqual([409, expect.stringMatching(/cambió justo ahora/)]);
    expect(pagoDe().status).toBe('pending');
  });

  test('si se cancela mientras el anfitrión recibe el efectivo, se le avisa y queda por devolver', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } });
    bd.alGuardar = (tabla, { status }) => { if (tabla === 'payments' && status === 'completed') bd.tablas.reservas[0].estado = 'cancelada'; };
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: id })).status).toBe(409);
    expect(estadoDePago(pagoDe())).toBe('por_devolver');
  });

  test('el efectivo que ya se anotó no se informa como error si falla lo que sigue', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } });
    bd.alGuardar = (tabla) => { if (tabla === 'payments') bd.fallas.push({ tabla: 'payments', accion: 'select', error: { code: '57014', message: 'timeout' } }); };
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: id })).status).toBe(200);
    expect(pagoDe().status).toBe('completed');
  });

  test('si se pasó la hora mientras pagaba, el pago vale igual', async () => {
    const { datos } = await irAWebpay(await reservaDeAna());
    bd.tablas.reservas[0].estado = 'completada';
    await volver(`?token_ws=${datos.token}`);
    expect(pagoDe().status).toBe('completed');
    expect(bd.tablas.reservas[0].estado).toBe('completada');
  });

  test('un formulario abandonado no llama a la persona a esperar ni se cierra sin preguntar', async () => {
    const reserva = await reservaDeAna();
    await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    pagoDe().created_at = hace(16);
    const estado = async () => (await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pagoDe().id}` })).datos.data.estado;
    tbk.caidas.add('status');
    expect(await estado()).toBe('pending');
    tbk.caidas.clear();
    expect(await estado()).toBe('expired');
  });

  test('cuando Transbank ya no reconoce la transacción, se cierra solo si nunca se confirmó', async () => {
    const reserva = await reservaDeAna();
    await llamar(iniciarWebpay, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    pagoDe().created_at = hace(8 * 1440);
    tbk.transacciones.clear();
    const estado = async () => (await llamar(verPago, { como: ANA, metodo: 'GET', query: `?id=${pagoDe().id}` })).datos.data.estado;
    pagoDe().metadata.volvio = true;
    expect(await estado()).toBe('pending');
    delete pagoDe().metadata.volvio;
    expect(await estado()).toBe('expired');
  });
});

describe('quién puede pagar, y cuánto', () => {
  test.each([
    ['sin sesión', { como: null }, 401],
    ['otra persona', { como: BETO }, 404],
    ['el anfitrión', { como: HUGO }, 403],
    ['un monto distinto al de la reserva', { como: ANA, cuerpo: { amount: 1 } }, 409],
  ])('%s: rechazado en las dos rutas', async (_caso, { como, cuerpo }, status) => {
    const reserva = await reservaDeAna();
    for (const ruta of [pagar, iniciarWebpay]) {
      expect((await llamar(ruta, { como, cuerpo: { reserva_id: reserva.id, ...cuerpo } })).status).toBe(status);
    }
    expect(bd.tablas.payments).toHaveLength(0);
  });

  test('sin reserva no hay pago', async () => {
    expect((await llamar(pagar, { como: ANA, cuerpo: { amount: 5000 } })).status).toBe(400);
  });

  test('el pago simulado confirma la reserva, como el de verdad', async () => {
    const reserva = await reservaDeAna();
    expect((await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id, provider: 'mock' } })).status).toBe(201);
    expect(bd.tablas.reservas[0].estado).toBe('confirmada');
  });

  test('el pago simulado no existe cuando Webpay cobra de verdad', async () => {
    const reserva = await reservaDeAna();
    process.env.TBK_ENV = 'production';
    expect((await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id, provider: 'mock' } })).status).toBe(403);
    expect((await llamar(cambiarPlan, { como: HUGO, cuerpo: { plan: 'premium' } })).status).toBe(409);
    expect(bd.tablas.perfiles[1].plan).toBe('plus');
  });

  test('en demostración se puede cambiar de plan y volver al gratuito', async () => {
    expect((await llamar(cambiarPlan, { como: ANA, cuerpo: { plan: 'pro', ciclo: 'anual' } })).status).toBe(200);
    expect((await llamar(verPlan, { como: ANA, metodo: 'GET' })).datos.data).toMatchObject({ plan: 'pro', plan_ciclo: 'anual' });
    await llamar(cambiarPlan, { como: ANA, cuerpo: { plan: 'free' } });
    expect(bd.tablas.perfiles[0]).toMatchObject({ plan: 'free', plan_desde: null });
  });

  test('no acepta un plan inventado, ni cambios sin sesión', async () => {
    expect((await llamar(cambiarPlan, { como: ANA, cuerpo: { plan: 'gratis-para-siempre' } })).status).toBe(400);
    expect((await llamar(cambiarPlan, { cuerpo: { plan: 'pro' } })).status).toBe(401);
    expect((await llamar(verPlan, { metodo: 'GET' })).status).toBe(401);
  });

  test('un pago con tarjeta no se puede registrar a mano', async () => {
    const reserva = await reservaDeAna();
    expect((await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id, provider: 'webpay' } })).status).toBe(400);
  });

  test('nadie ve el pago de otra persona', async () => {
    const reserva = await reservaDeAna();
    const { datos } = await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    expect((await llamar(verPago, { como: BETO, metodo: 'GET', query: `?id=${datos.payment.id}` })).status).toBe(404);
  });
});

describe('efectivo', () => {
  test('repetir el pedido no crea otro pago', async () => {
    const reserva = await reservaDeAna();
    for (let i = 0; i < 2; i++) await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id, provider: 'efectivo' } });
    expect(bd.tablas.payments).toHaveLength(1);
  });

  test('solo el anfitrión lo marca como cobrado', async () => {
    const reserva = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    expect((await accion(ANA, { action: 'cobrado', reserva_id: reserva.id })).status).toBe(403);
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: reserva.id })).status).toBe(200);
    expect(bd.tablas.payments[0].status).toBe('completed');
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: reserva.id })).status).toBe(409);
  });

  test('si en ese instante se pagó con tarjeta, no se anota también el efectivo', async () => {
    const reserva = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    bd.fallas.push({ tabla: 'payments', accion: 'update', error: { code: '23505', message: 'payments_un_completed_por_reserva' } });
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: reserva.id })).status).toBe(409);
  });

  test('si la reserva cambió de duración, se anota lo que vale ahora', async () => {
    const reserva = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    await accion(ANA, { action: 'reprogramar', reserva_id: reserva.id, ...horario(60, 5) });
    await accion(HUGO, { action: 'cobrado', reserva_id: reserva.id });
    expect(bd.tablas.payments[0]).toMatchObject({ status: 'completed', amount: 5000, metadata: { platform_fee: 400, owner_payout: 4600 } });
  });
});

describe('cancelar', () => {
  async function pagada(h) {
    const reserva = await reservaDeAna(h);
    const { datos } = await irAWebpay(reserva);
    await volver(`?token_ws=${datos.token}`);
    return { reserva, token: datos.token };
  }

  test('antes de la llegada devuelve todo', async () => {
    const { reserva, token } = await pagada();
    const { datos } = await accion(ANA, { action: 'cancelar', reserva_id: reserva.id });
    expect(datos.devolucion).toBe('devuelta');
    expect(tbk.transacciones.get(token).devuelto).toBe(2000);
    expect(bd.tablas.payments[0].status).toBe('refunded');
  });

  test('pasados 15 minutos no devuelve si cancela el conductor, pero sí si cancela el anfitrión', async () => {
    const { reserva } = await pagada();
    bd.tablas.reservas[0].fecha_inicio = new Date(Date.now() - 16 * MINUTO).toISOString();
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('no_corresponde');
    expect(bd.tablas.payments[0].status).toBe('completed');

    bd.tablas.reservas[0].estado = 'confirmada';
    expect((await accion(HUGO, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('devuelta');
  });

  test('si Transbank no responde, la devolución queda anotada como pendiente', async () => {
    const { reserva } = await pagada();
    tbk.caidas.add('refund');
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('pendiente');
    expect(bd.tablas.payments[0]).toMatchObject({ status: 'completed', metadata: { devolucion_pendiente: expect.any(String) } });
    tbk.caidas.clear();
    const [cancelada] = (await llamar(listar, { como: ANA, metodo: 'GET' })).datos.data;
    expect(cancelada.pago).toBe('devuelta'); // se repite sola
  });

  test('si el servidor se corta después de cancelar, la deuda que anotó la base se paga igual', async () => {
    const { token } = await pagada();
    bd.tablas.reservas[0].estado = 'cancelada';
    bd.tablas.payments[0].metadata.devolucion_pendiente = new Date().toISOString(); // cancelar_reserva_pro
    await llamar(listar, { como: ANA, metodo: 'GET' });
    expect(tbk.transacciones.get(token).devuelto).toBe(2000);
    expect(bd.tablas.payments[0].status).toBe('refunded');
  });

  test('si la devolución se hizo pero se perdió la respuesta, no queda como pendiente', async () => {
    const { reserva, token } = await pagada();
    tbk.sinRespuesta.add('refund');
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('devuelta');
    expect(tbk.transacciones.get(token).devuelto).toBe(2000);
    expect(bd.tablas.payments[0]).toMatchObject({ status: 'refunded', metadata: { devolucion: 'REVERSED' } });
  });

  test('una anulación que Transbank contesta sin haberla hecho cuenta como pendiente', async () => {
    const { reserva } = await pagada();
    tbk.rechazaDevolver = true;
    expect((await accion(ANA, { action: 'cancelar', reserva_id: reserva.id })).datos.devolucion).toBe('pendiente');
    expect(bd.tablas.payments[0].status).toBe('completed');
  });

  test('sin pago no habla de devoluciones y cierra el efectivo pendiente', async () => {
    const reserva = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id } });
    const { datos } = await accion(ANA, { action: 'cancelar', reserva_id: reserva.id });
    expect(datos).not.toHaveProperty('devolucion');
    expect(bd.tablas.payments[0].status).toBe('expired');
  });
});

describe('gestionar la reserva', () => {
  test('confirmar → llegada → completar → calificar → editar la reseña', async () => {
    const { id } = await reservaDeAna();
    expect((await accion(ANA, { action: 'llegada', reserva_id: id })).status).toBe(403);
    for (const [action, minutos] of [['confirmar', 60], ['llegada', 10], ['completar', -16]]) {
      Object.assign(bd.tablas.reservas[0], horario(minutos));
      expect((await accion(HUGO, { action, reserva_id: id })).status).toBe(200);
    }
    const nota = (calificacion, extra) => accion(ANA, { action: 'calificar', reserva_id: id, calificacion, ...extra });
    expect((await nota(5)).status).toBe(200);
    expect((await nota(1)).status).toBe(409);
    expect((await nota(4, { editar: true })).status).toBe(200);
    expect(bd.tablas.reservas[0].calificacion).toBe(4);
  });

  test('el anfitrión no la da por terminada mientras se pueda cancelar con devolución, aunque diga que llegó', async () => {
    const { id } = await reservaDeAna(horario(300));
    const hacer = async (como, action) => (await accion(como, { action, reserva_id: id })).status;
    await hacer(HUGO, 'confirmar');
    expect(await hacer(HUGO, 'llegada')).toBe(409);
    expect(await hacer(HUGO, 'completar')).toBe(409);
    Object.assign(bd.tablas.reservas[0], horario(16));
    expect(await hacer(HUGO, 'llegada')).toBe(409);
    Object.assign(bd.tablas.reservas[0], horario(14));
    expect(await hacer(HUGO, 'llegada')).toBe(200);
    expect(await hacer(HUGO, 'completar')).toBe(409);
    Object.assign(bd.tablas.reservas[0], horario(-14));
    expect(await hacer(HUGO, 'completar')).toBe(409);
    Object.assign(bd.tablas.reservas[0], horario(-16));
    expect(await hacer(ANA, 'completar')).toBe(409); // quien estaciona, cuando pasa la hora de salida
    expect(await hacer(HUGO, 'completar')).toBe(200);
  });

  test('registrar la llegada no revive una reserva que se cancela en ese instante', async () => {
    const { id } = await reservaDeAna();
    await accion(HUGO, { action: 'confirmar', reserva_id: id });
    Object.assign(bd.tablas.reservas[0], horario(10));
    bd.antesDeGuardar = () => { bd.tablas.reservas[0].estado = 'cancelada'; };
    expect((await accion(HUGO, { action: 'llegada', reserva_id: id })).status).toBe(409);
    expect(bd.tablas.reservas[0].estado).toBe('cancelada');
  });

  test('solo la mueve quien reservó, y al alargarla cambian juntos el precio y la duración', async () => {
    const { id } = await reservaDeAna();
    const mover = (como) => accion(como, { action: 'reprogramar', reserva_id: id, ...horario(60, 5) });
    expect((await mover(HUGO)).status).toBe(403);
    expect(bd.tablas.reservas[0].precio_total).toBe(2000);
    expect((await mover(ANA)).status).toBe(200);
    expect(bd.tablas.reservas[0]).toMatchObject({ precio_total: 5000, duration_hours: 5 });
  });

  test.each([
    ['un número', /requiere fecha_inicio/, { fecha_inicio: 2027, fecha_fin: '2027-01-01T02:00:00Z' }],
    ['una fecha imposible', /requiere fecha_inicio/, { fecha_inicio: 'mañana', fecha_fin: 'pasado' }],
    ['veinte segundos', /al menos un minuto/, { ...horario(300), fecha_fin: new Date(Date.now() + 300 * MINUTO + 20_000).toISOString() }],
  ])('no la mueve con %s', async (_que, motivo, fechas) => {
    const { id } = await reservaDeAna();
    const antes = { ...bd.tablas.reservas[0] };
    const movida = await accion(ANA, { action: 'reprogramar', reserva_id: id, ...fechas });
    expect([movida.status, movida.datos.error]).toEqual([400, expect.stringMatching(motivo)]);
    expect(bd.tablas.reservas[0]).toEqual(antes);
  });

  test('una confirmada sin pagar no se mueve si al quedar por confirmar se perdería', async () => {
    const { id } = await reservaDeAna();
    await accion(HUGO, { action: 'confirmar', reserva_id: id });
    bd.tablas.reservas[0].created_at = new Date(Date.now() - 21 * MINUTO).toISOString();
    const mover = () => accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300, 2) });
    const movida = await mover();
    expect([movida.status, movida.datos.error]).toEqual([409, expect.stringMatching(/Págala antes/)]);
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } }); // elige pagar al llegar
    expect((await mover()).status).toBe(200);
  });

  test('una reserva sin plaza asignada también ocupa cupo', async () => {
    const { id, estacionamiento_id } = await reservaDeAna();
    const lugar = bd.tablas.estacionamientos.find((e) => e.id === estacionamiento_id);
    bd.tablas.reservas.push({ ...bd.tablas.reservas[0], id: 'otra', conductor_id: 'beto', spot_label: null, ...horario(600, 2) });
    const mover = () => accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(600, 2) });
    lugar.total_spots = 1;
    expect((await mover()).status).toBe(409);
    lugar.total_spots = 2;
    expect((await mover()).status).toBe(200);
  });

  test('si el anfitrión recibió lo que valía antes, no se anota', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } });
    await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(60, 5) });
    const cobrar = (monto) => accion(HUGO, { action: 'cobrado', reserva_id: id, monto });
    const cobrado = await cobrar(2000);
    expect([cobrado.status, cobrado.datos.error]).toEqual([409, expect.stringMatching(/ahora vale \$5\.000/)]);
    expect((await cobrar(5000)).status).toBe(200);
  });

  test('no se mueve en un lugar que ya no recibe reservas', async () => {
    const { id, estacionamiento_id } = await reservaDeAna();
    bd.tablas.estacionamientos.find((e) => e.id === estacionamiento_id).activo = false;
    const movida = await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300) });
    expect([movida.status, movida.datos.error]).toEqual([409, expect.stringMatching(/no está recibiendo reservas/)]);
  });

  test('una reserva antigua, sin plaza, se mueve si queda alguna libre', async () => {
    const { id, estacionamiento_id } = await reservaDeAna();
    const [reserva] = bd.tablas.reservas;
    reserva.spot_label = null;
    const mover = (minutos) => accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(minutos, 2) });
    expect((await mover(300)).status).toBe(200);
    bd.tablas.estacionamientos.find((e) => e.id === estacionamiento_id).total_spots = 1;
    bd.tablas.reservas.push({ ...reserva, id: 'otra', conductor_id: 'beto', spot_label: 'A1', ...horario(600, 2) });
    expect((await mover(600)).datos.error).toMatch(/No quedan plazas libres/);
  });

  test('moverla tampoco la revive', async () => {
    const { id } = await reservaDeAna({ parking_id: 2 }); // sin anfitrión: al moverla queda confirmada
    bd.antesDeGuardar = () => { bd.tablas.reservas[0].estado = 'cancelada'; };
    expect((await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300) })).datos.success).toBe(false);
    expect(bd.tablas.reservas[0].estado).toBe('cancelada');
  });

  test('no se anota efectivo en una reserva que se canceló en ese instante', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id } });
    bd.antesDeGuardar = () => { bd.tablas.payments[0].status = 'expired'; };
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: id })).status).toBe(409);
    expect(bd.tablas.payments[0].status).toBe('expired');
  });

  test('la foto de la reseña tiene que ser del propio usuario', async () => {
    const { id } = await reservaDeAna();
    bd.tablas.reservas[0].estado = 'completada';
    const conFoto = (url) => accion(ANA, { action: 'calificar', reserva_id: id, calificacion: 5, editar: true, review_photo_url: url });
    expect((await conFoto('https://rastreador.test/pixel.png')).status).toBe(400);
    expect((await conFoto('https://bd.test/storage/v1/object/public/review-photos/beto/x.jpg')).status).toBe(400);
    expect((await conFoto('https://bd.test/storage/v1/object/public/review-photos/ana/x.jpg')).status).toBe(200);
  });

  test('al listar, cierra las que ya terminaron y se pueden calificar', async () => {
    const { id } = await reservaDeAna();
    Object.assign(bd.tablas.reservas[0], { estado: 'confirmada', fecha_inicio: horario(-180).fecha_inicio, fecha_fin: horario(-60, 0).fecha_inicio });
    expect((await accion(ANA, { action: 'calificar', reserva_id: id, calificacion: 5 })).status).toBe(409);
    expect((await llamar(listar, { como: ANA, metodo: 'GET' })).datos.data[0].estado).toBe('completada');
    expect((await accion(ANA, { action: 'calificar', reserva_id: id, calificacion: 5 })).status).toBe(200);
  });

  test('la dirección exacta aparece cuando la reserva está confirmada', async () => {
    Object.assign(bd.tablas.estacionamientos[0], { direccion: 'Los Aromos 123', arrendador: 'Hugo Soto Rojas', lat: -33.426312, lng: -70.617145 });
    const { id } = await reservaDeAna();
    const ver = async () => (await llamar(listar, { como: ANA, metodo: 'GET' })).datos.data[0].estacionamiento;
    expect(await ver()).toMatchObject({ direccion: null, lat: -33.426, lng: -70.617, anfitrion: 'Hugo S.' });
    await accion(HUGO, { action: 'confirmar', reserva_id: id });
    expect(await ver()).toMatchObject({ direccion: 'Los Aromos 123', lat: -33.426312, lng: -70.617145 });
  });

  test('el anfitrión ve el nombre corto de quien reservó, no su identificador', async () => {
    Object.assign(bd.tablas.perfiles[0], { nombre: 'Ana', apellido: 'Pérez Díaz' });
    await reservaDeAna();
    const { datos } = await llamar(listar, { como: HUGO, metodo: 'GET', query: '?scope=arrendador' });
    expect(datos).toMatchObject({ estacionamientos: 2, data: [{ conductor: 'Ana P.' }] });
    expect(JSON.stringify(datos)).not.toMatch(/Pérez|"ana"/);
    expect((await llamar(listar, { como: HUGO, metodo: 'GET', query: '?scope=todas' })).status).toBe(400);
  });

  test('mover una reserva pagada no la deja otra vez por confirmar', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id, provider: 'mock' } });
    await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300, 2) });
    expect(bd.tablas.reservas[0].estado).toBe('confirmada');
  });

  test('mover una sin pagar la deja por confirmar, salvo que el lugar no tenga anfitrión', async () => {
    const conAnfitrion = await reservaDeAna();
    const sinAnfitrion = await reservaDeAna({ parking_id: 2, ...horario(600) });
    await accion(HUGO, { action: 'confirmar', reserva_id: conAnfitrion.id });
    for (const { id } of [conAnfitrion, sinAnfitrion]) await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300, 3) });
    expect(bd.tablas.reservas.map((r) => [r.estado, r.precio_total])).toEqual([['pendiente', 3000], ['confirmada', 1500]]);
  });

  test('tampoco se puede mover más allá de la anticipación del plan', async () => {
    const { id } = await reservaDeAna();
    const mover = (dias) => accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(dias * 1440, 2) });
    expect((await mover(8)).status).toBe(400);
    bd.tablas.perfiles[0].plan = 'pro';
    expect((await mover(8)).status).toBe(200);
  });

  test('una reserva pagada cambia de hora, pero no de duración', async () => {
    const reserva = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: reserva.id, provider: 'mock' } });
    const mover = (h) => accion(ANA, { action: 'reprogramar', reserva_id: reserva.id, ...h });
    expect((await mover(horario(300, 5))).status).toBe(409);
    expect((await mover(horario(300, 2))).status).toBe(200);
    expect(bd.tablas.reservas[0].precio_total).toBe(2000);
  });

  test('una reserva que ya empezó no se mueve', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id, provider: 'mock' } });
    Object.assign(bd.tablas.reservas[0], horario(-90));
    expect((await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300) })).status).toBe(409);
  });

  test('una pagada se mueve aunque el anfitrión haya subido la tarifa, al precio que ya pagó', async () => {
    const { id } = await reservaDeAna();
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: id, provider: 'mock' } });
    bd.tablas.estacionamientos[0].precio_hora = 1200;
    expect((await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(300) })).status).toBe(200);
    expect(bd.tablas.reservas[0].precio_total).toBe(2000);
  });

  test('una reserva que nadie pagó a tiempo no impide mover otra a ese horario', async () => {
    const { id } = await reservaDeAna();
    await llamar(reservar, { como: BETO, cuerpo: { parking_id: 1, spot_label: 'A1', ...horario(300) } });
    bd.tablas.reservas[1].created_at = new Date(Date.now() - 60 * MINUTO).toISOString();
    expect((await accion(ANA, { action: 'reprogramar', reserva_id: id, ...horario(310) })).status).toBe(200);
  });

  test('no se mueve a un horario en que la plaza está tomada', async () => {
    await reservaDeAna({ ...horario(300) });
    const beto = await llamar(reservar, { como: BETO, cuerpo: { parking_id: 1, spot_label: 'A1', ...horario(60) } });
    const { status, datos } = await accion(BETO, { action: 'reprogramar', reserva_id: beto.datos.reserva.id, ...horario(310) });
    expect(status).toBe(409);
    expect(datos.error).toContain('A1');
  });

  test('un error interno de la base no se le muestra a la persona', async () => {
    const { id } = await reservaDeAna();
    __m.bd = { ...bd, como: (uid) => ({ ...bd.como(uid), rpc: async () => ({ data: null, error: { code: '42P01', message: 'relation "x" does not exist' } }) }) };
    const { status, datos } = await accion(ANA, { action: 'cancelar', reserva_id: id });
    expect(status).toBe(500);
    expect(datos.error).not.toMatch(/relation/);
  });

  test('una acción inventada no ejecuta nada', async () => {
    for (const action of ['toString', 'constructor', '__proto__', 'borrar']) {
      expect((await accion(ANA, { action, reserva_id: 'x' })).status).toBe(400);
    }
  });

  test('un cobro de más no tapa cómo se pagó la reserva, tampoco cuando ya terminó', async () => {
    const [conTarjeta, enEfectivo] = [await reservaDeAna(), await reservaDeAna({ spot_label: 'A2' })];
    const pago = (reserva_id, provider, status, metadata = {}) => ({ id: `${reserva_id}-${provider}-${status}`, reserva_id, user_id: ANA, provider, status, amount: 2000, metadata });
    bd.tablas.payments.push(
      pago(conTarjeta.id, 'webpay', 'completed'),
      pago(conTarjeta.id, 'webpay', 'pending', { volvio: true, devolucion_pendiente: '2026-01-01' }),
      pago(enEfectivo.id, 'webpay', 'refunded'),
      pago(enEfectivo.id, 'efectivo', 'pending'),
    );
    for (const r of bd.tablas.reservas) r.estado = 'completada';
    const { datos } = await llamar(listar, { como: HUGO, metodo: 'GET', query: '?scope=arrendador' });
    expect(datos.data.map((r) => [r.spot_label, r.pago]).sort()).toEqual([['A1', 'pagada'], ['A2', 'efectivo']]);
    expect((await accion(HUGO, { action: 'cobrado', reserva_id: enEfectivo.id })).status).toBe(200);
  });

  test('la lista dice cómo va el pago de cada reserva', async () => {
    const primera = await reservaDeAna();
    await reservaDeAna({ spot_label: 'A2' });
    await llamar(pagar, { como: ANA, cuerpo: { reserva_id: primera.id, provider: 'mock' } });
    const deAna = await llamar(listar, { como: ANA, metodo: 'GET' });
    expect(deAna.datos.data.map((r) => [r.spot_label, r.pago]).sort()).toEqual([['A1', 'pagada'], ['A2', null]]);
    const deHugo = await llamar(listar, { como: HUGO, metodo: 'GET', query: '?scope=arrendador' });
    expect(deHugo.datos.data).toHaveLength(2);
    expect((await llamar(listar, { como: BETO, metodo: 'GET' })).datos.data).toHaveLength(0);
  });
});

describe('verificar el QR del comprobante', () => {
  const ver = (id, como) => llamar(verificar, { como, metodo: 'GET', query: `?r=${id}` });

  test('un código inventado no aparece como verificado', async () => {
    expect((await ver('abcdefgh')).status).toBe(404);
    expect((await ver('00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  test('muestra si la reserva vale; la patente solo al anfitrión', async () => {
    const { id } = await reservaDeAna();
    bd.tablas.reservas[0].patente_registrada = 'ABCD12';
    const publico = await ver(id);
    expect(publico.datos.data).toMatchObject({ estado: 'pendiente', plaza: 'A1', estacionamiento: 'Casa de Hugo', pago: null, anfitrion: false });
    expect(JSON.stringify(publico.datos)).not.toMatch(/ABCD12|"ana"|"hugo"/);
    expect((await ver(id, HUGO)).datos.data).toMatchObject({ anfitrion: true, patente: 'ABCD12' });
  });
});
