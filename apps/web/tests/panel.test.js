// Lo que muestra el panel: ingresos del anfitrión, consejos y orden de las reservas.

import { consejosPara } from '../src/lib/anuncio.js';
import { esperaConfirmacion, separarReservas } from '../src/lib/estadosReserva.js';
import { ingresoDe, ingresosPorMes, planillaDeIngresos } from '../src/lib/ingresos.js';

const reserva = (extra) => ({
  estado: 'completada', pago: 'pagada', medio: 'webpay', precio_total: 10_000,
  fecha_inicio: new Date(2026, 11, 5, 10).toISOString(), fecha_fin: new Date(2026, 11, 5, 12).toISOString(),
  estacionamiento: { nombre: 'Casa' }, spot_label: 'A1', conductor: 'Ana P.', ...extra,
});

describe('ingresos', () => {
  test('descuenta la comisión guardada en el pago; si falta, la del plan; en efectivo, nada', () => {
    expect(ingresoDe(reserva({ comision: 500 }), 'free')).toEqual({ total: 10_000, comision: 500, recibe: 9_500 });
    expect(ingresoDe(reserva({ comision: 0 }), 'free').recibe).toBe(10_000);
    expect(ingresoDe(reserva(), 'plus')).toEqual({ total: 10_000, comision: 800, recibe: 9_200 });
    expect(ingresoDe(reserva({ medio: 'efectivo', comision: 1_500 }), 'free').recibe).toBe(10_000);
  });

  test('suma por mes solo lo pagado, y el mes más reciente va primero', () => {
    const enero = { fecha_inicio: new Date(2027, 0, 1, 0, 30).toISOString() };
    const filas = ingresosPorMes([
      reserva(), reserva({ medio: 'efectivo' }), reserva(enero),
      reserva({ pago: 'efectivo' }), reserva({ pago: null }), reserva({ pago: 'devuelta', estado: 'cancelada' }), reserva({ pago: 'por_devolver', estado: 'cancelada' }),
    ], 'free');
    expect(filas).toEqual([
      { mes: '2027-01', reservas: 1, total: 10_000, comision: 1_500, recibe: 8_500 },
      { mes: '2026-12', reservas: 2, total: 20_000, comision: 1_500, recibe: 18_500 },
    ]);
    expect(ingresosPorMes([], 'free')).toEqual([]);
    // Canceló cuando ya no correspondía devolver: el anfitrión igual recibe ese dinero.
    expect(ingresosPorMes([reserva({ estado: 'cancelada' })], 'free')).toMatchObject([{ reservas: 1, total: 10_000 }]);
  });

  test('la planilla no ejecuta fórmulas escritas en un nombre', () => {
    const [encabezado, fila] = planillaDeIngresos([reserva({ conductor: '=HYPERLINK("http://malo.test")' })], 'free').split('\r\n');
    expect(encabezado.split(';')).toHaveLength(8);
    expect(fila).toContain(`"'=HYPERLINK(""http://malo.test"")"`);
    expect(fila).toMatch(/;"Tarjeta";10000;1500;8500$/);
  });
});

test('los consejos van de lo más a lo menos importante y se acaban', () => {
  expect(consejosPara({})).toHaveLength(4);
  expect(consejosPara({})[0]).toMatch(/foto/);
  expect(consejosPara({ photos: ['x'], direccion: 'Calle 1', descripcion: 'corta', price_per_day: 5000 })).toEqual([expect.stringMatching(/cómo se entra/)]);
  expect(consejosPara({ photos: ['x'], direccion: 'Calle 1', descripcion: 'a'.repeat(40), price_per_day: 5000 })).toEqual([]);
});

test('separa lo que viene de lo que pasó, con lo más próximo primero', () => {
  const ahora = Date.now();
  const en = (id, estado, desde, hasta, extra) => ({ id, estado, precio_total: 1000, created_at: new Date(ahora - 60_000).toISOString(), fecha_inicio: new Date(ahora + desde * 60_000).toISOString(), fecha_fin: new Date(ahora + hasta * 60_000).toISOString(), ...extra });
  const lista = [en('lejos', 'confirmada', 500, 600), en('cerca', 'pendiente', 50, 60, { pago: 'efectivo' }), en('sinPago', 'pendiente', 70, 80, { pago: null }), en('hecha', 'completada', -100, -50), en('cancelada', 'cancelada', 50, 60)];
  const { vigentes, historial } = separarReservas(lista, ahora);
  expect(vigentes.map((r) => r.id)).toEqual(['cerca', 'sinPago', 'lejos']);
  expect(historial.map((r) => r.id)).toEqual(['hecha', 'cancelada']);
  expect(lista.filter((r) => esperaConfirmacion(r, ahora)).map((r) => r.id)).toEqual(['cerca']);
});
