import { logrosDe, nivelDe } from '../src/lib/logros.js';
import { maximoPublicados, nombreDePlan, PLANES } from '../src/lib/planes.js';

let n = 0;
const reserva = (estado, extra) => ({ estado, fecha_inicio: new Date(2026, 0, (n += 1)).toISOString(), estacionamiento: { comuna: 'Maipú' }, ...extra });
const ganadas = (reservas) => logrosDe(reservas).insignias.filter((i) => i.ganada).map((i) => i.id);

test('el nivel depende de las reservas terminadas y dice cuántas faltan', () => {
  expect(nivelDe(0)).toMatchObject({ actual: { id: 'novato' }, siguiente: { id: 'regular' }, faltan: 5 });
  expect(nivelDe(5)).toMatchObject({ actual: { id: 'regular' }, faltan: 15 });
  expect(nivelDe(80)).toMatchObject({ actual: { id: 'elite' }, siguiente: null, faltan: 0 });
});

test('sin reservas no hay insignias', () => {
  expect(ganadas([])).toEqual([]);
  expect(ganadas([reserva('cancelada'), reserva('pendiente')])).toEqual([]);
});

test('cancelar corta la racha, y cinco terminadas después la recuperan', () => {
  const cinco = Array.from({ length: 5 }, () => reserva('completada'));
  expect(ganadas(cinco)).toEqual(['primera_reserva', 'puntual']);
  const cortada = [...cinco, reserva('cancelada')];
  expect(ganadas(cortada)).toEqual(['primera_reserva']);
  expect(ganadas([...cortada, ...Array.from({ length: 5 }, () => reserva('completada'))])).toContain('puntual');
});

test('reseñas y comunas distintas', () => {
  const comunas = ['Maipú', 'Ñuñoa', 'Las Condes', 'Maipú', 'Maipú'].map((comuna) => reserva('completada', { estacionamiento: { comuna }, calificacion: 5 }));
  expect(ganadas(comunas)).toEqual(expect.arrayContaining(['reseniador', 'explorador']));
  expect(ganadas(comunas.slice(3))).toEqual(['primera_reserva']);
});

test('lo que un plan todavía no hace está marcado como próximo', () => {
  for (const { txt, ok, note } of Object.values(PLANES).flat().flatMap((p) => p.beneficios)) {
    expect([txt, note]).toEqual([txt, ok ? undefined : 'Próximamente']);
  }
  expect([maximoPublicados('free'), maximoPublicados('plus'), maximoPublicados(undefined)]).toEqual([3, 10, 3]);
  expect([nombreDePlan('plus'), nombreDePlan('free'), nombreDePlan(null)]).toEqual(['Arrendador Plus', 'Plan gratuito', 'Plan gratuito']);
});
