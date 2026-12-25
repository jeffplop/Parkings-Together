// Cómo se escriben montos, fechas, distancias y estados, y las reglas pequeñas que
// comparten la pantalla y el servidor. Las horas se arman en la zona local del equipo.

import { crearIcs } from '../src/lib/calendario.js';
import { nombreDeComuna, regionDe } from '../src/lib/comunas-chile.js';
import { minutosAPie, textoDistancia } from '../src/lib/distancia.js';
import { esperaConfirmacion, momento, separarReservas, textoPago } from '../src/lib/estadosReserva.js';
import { CUENTA_CERRADA, duracion, nombreCorto, paraCampoFecha, pesos, rango, rangoEnElLugar, tarifa, tiempoAproximado } from '../src/lib/formato.js';
import { estadoVisible, etiquetaPlaza, leerPatente, limiteDePago } from '../src/lib/reservas.js';
import { nombresDeVehiculos } from '../src/lib/vehiculos.js';

const MINUTO = 60_000;
const AHORA = Date.parse('2026-12-25T15:00:00Z');
const en = (minutos) => new Date(AHORA + minutos * MINUTO).toISOString();
const diciembre = (dia, hora, minuto = 0) => new Date(2026, 11, dia, hora, minuto);

test('montos y tarifas en pesos chilenos', () => {
  expect([pesos(3500), pesos(1499.6), pesos(null)]).toEqual(['$3.500', '$1.500', '$0']);
  expect(tarifa({ precio_hora: 1500, price_per_day: 8000 })).toBe('$1.500/h');
  expect(tarifa({ price_per_day: 8000 })).toBe('$8.000/día');
  expect(tarifa({ price_per_minute: 25 })).toBe('$25/min');
  expect(tarifa()).toBe('Gratis');
});

test('un horario repite el día solo si termina en otro', () => {
  expect(rango(diciembre(25, 15, 30), diciembre(25, 17, 30))).toBe('vie, 25 dic, 15:30 a 17:30');
  expect(rango(diciembre(25, 22), diciembre(26, 2))).toBe('vie, 25 dic, 22:00 a sáb, 26 dic, 02:00');
  expect(paraCampoFecha(diciembre(25, 9, 5))).toBe('2026-12-25T09:05');
});

test('el horario con el reloj del estacionamiento, solo si no es el del dispositivo', () => {
  const [inicio, fin] = ['2027-07-05T13:00:00Z', '2027-07-05T15:00:00Z'];
  const santiago = { lat: -33.43, lng: -70.61 };
  const puntaArenas = { lat: -53.16, lng: -70.91 };
  const pascua = { lat: -27.15, lng: -109.43 };
  // Donde sea que corran las pruebas: null quiere decir que ya es la hora del dispositivo.
  const alla = (lugar) => rangoEnElLugar(inicio, fin, lugar) ?? rango(inicio, fin);
  expect([santiago, puntaArenas, pascua].map(alla)).toEqual(['lun, 5 jul, 09:00 a 11:00', 'lun, 5 jul, 10:00 a 12:00', 'lun, 5 jul, 07:00 a 09:00']);
  expect([santiago, puntaArenas, pascua].filter((l) => rangoEnElLugar(inicio, fin, l) === null).length).toBeLessThanOrEqual(1);
});

test('duraciones', () => {
  expect([1530, 2880, 45, 0, -5].map(duracion)).toEqual(['1 día 1 h 30 min', '2 días', '45 min', '0 min', '0 min']);
  expect([0.2, 190, 2000].map((min) => tiempoAproximado(min * MINUTO))).toEqual(['1 min', '3 h 10 min', '1 día']);
});

test('nunca se publica el apellido completo', () => {
  expect(nombreCorto('Juan Pérez', 'Soto')).toBe('Juan P.');
  expect(nombreCorto('Ana', 'de la Fuente')).toBe('Ana D.');
  expect(nombreCorto(' ', null)).toBe('Usuario');
  expect(nombreCorto(CUENTA_CERRADA)).toBe('Cuenta cerrada');
});

test('distancias y minutos a pie', () => {
  expect([0.354, 0.996, 2.41].map(textoDistancia)).toEqual(['350 m', '1 km', '2,4 km']);
  expect([0, 0.4].map(minutosAPie)).toEqual([1, 7]);
});

test('reconoce una comuna escrita de cualquier forma', () => {
  expect(['nunoa', ' LAS CONDES ', 'Springfield', null].map(nombreDeComuna)).toEqual(['Ñuñoa', 'Las Condes', null, null]);
  expect(regionDe({ comuna: 'ñuñoa' }).id).toBe('rm');
  expect(regionDe({ comuna: 'Barrio sin comuna', lat: -33.04, lng: -71.62 }).id).toBe('valpo');
  expect(regionDe({ lat: null, lng: null })).toBeNull();
});

test('vehículos que acepta un lugar', () => {
  expect(nombresDeVehiculos(['car', 'bicycle'])).toBe('Auto, Bicicleta');
  expect(nombresDeVehiculos(null)).toBe('Auto');
});

test('patentes y nombres de plaza', () => {
  expect(['ab-cd 12', '', undefined].map(leerPatente)).toEqual(['ABCD12', null, null]);
  expect(['abc', '123456789'].map(leerPatente)).toEqual([undefined, undefined]);
  expect([0, 5, 6, 155, 156].map(etiquetaPlaza)).toEqual(['A1', 'A6', 'B1', 'Z6', 'AA1']);
});

describe('estado de una reserva', () => {
  const reserva = (estado, desde, hasta, extra) => ({ estado, fecha_inicio: en(desde), fecha_fin: en(hasta), ...extra });

  test('pasada su hora deja de verse como vigente, aunque la base no la haya cerrado', () => {
    expect(estadoVisible(reserva('pendiente', -120, -60), AHORA)).toBe('vencida');
    expect(estadoVisible(reserva('confirmada', -120, -60), AHORA)).toBe('completada');
    expect(estadoVisible(reserva('cancelada', -120, -60), AHORA)).toBe('cancelada');
    expect(estadoVisible(reserva('activa', -60, 60), AHORA)).toBe('activa');
  });

  test('separa lo que viene, lo más próximo primero, de lo que ya pasó', () => {
    const [lejos, cerca, pasada] = [reserva('confirmada', 600, 700), reserva('pendiente', 30, 90), reserva('confirmada', -90, -30)];
    expect(separarReservas([lejos, pasada, cerca], AHORA)).toEqual({ vigentes: [cerca, lejos], historial: [pasada] });
  });

  test('dice qué es lo próximo que pasa', () => {
    expect(momento(reserva('confirmada', 120, 240), AHORA)).toBe('Empieza en 2 h');
    expect(momento(reserva('activa', -60, 35), AHORA)).toBe('Quedan 35 min');
    expect(momento(reserva('activa', -60, -1), AHORA)).toBeNull();
    expect(momento(reserva('cancelada', 120, 240), AHORA)).toBeNull();
  });

  test('describe el pago', () => {
    const casos = [
      [{ pago: 'pagada', medio: 'webpay' }, 'Pagada'],
      [{ pago: 'pagada', medio: 'efectivo' }, 'Pagada en efectivo'],
      [{ pago: 'efectivo' }, 'Se paga al llegar'],
      [{ pago: 'devuelta' }, 'Dinero devuelto'],
      [{ pago: 'por_devolver' }, 'Devolución pendiente'],
      [{ pago: null, precio_total: 3000 }, 'Sin pagar'],
      [{ pago: null, precio_total: 0 }, 'Gratis'],
    ];
    for (const [datos, texto] of casos) expect(textoPago(datos)).toBe(texto);
  });

  test('el anfitrión solo confirma lo que está pagado, se paga al llegar o es gratis', () => {
    const pendiente = (extra) => reserva('pendiente', 60, 120, extra);
    expect(esperaConfirmacion(pendiente({ precio_total: 3000 }), AHORA)).toBe(false);
    expect(esperaConfirmacion(pendiente({ precio_total: 3000, pago: 'efectivo' }), AHORA)).toBe(true);
    expect(esperaConfirmacion(pendiente({ precio_total: 0 }), AHORA)).toBe(true);
  });

  test('una reserva sin pagar se libera a los 20 minutos', () => {
    const sinPagar = { estado: 'pendiente', precio_total: 3000, created_at: en(0) };
    expect(limiteDePago(sinPagar).toISOString()).toBe(en(20));
    expect(limiteDePago({ ...sinPagar, pago: 'efectivo' })).toBeNull();
    expect(limiteDePago({ ...sinPagar, estado: 'confirmada' })).toBeNull();
  });
});

test('el evento para el calendario respeta el formato', () => {
  const ics = crearIcs({
    id: 'r1',
    inicio: '2026-12-25T18:30:00.000Z',
    fin: '2026-12-25T20:30:00Z',
    titulo: 'Estacionar en Casa, Ñuñoa',
    lugar: 'Los Aromos 123',
    detalle: 'Plaza A1; portón negro.\nAvísale a Begoña cuando llegues a la esquina, que el timbre está detrás del árbol más grande.',
  });
  expect(ics.split('\r\n').every((linea) => Buffer.byteLength(linea) <= 75)).toBe(true);
  const completo = ics.replaceAll('\r\n ', '');
  expect(completo).toContain('DTSTART:20261225T183000Z\r\nDTEND:20261225T203000Z\r\n');
  expect(completo).toContain('SUMMARY:Estacionar en Casa\\, Ñuñoa\r\n');
  expect(completo).toContain('DESCRIPTION:Plaza A1\\; portón negro.\\nAvísale a Begoña cuando llegues a la esquina\\, que el timbre está detrás del árbol más grande.\r\n');
});
