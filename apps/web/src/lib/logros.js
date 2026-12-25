// Nivel e insignias del conductor. Salen de sus reservas; no se guardan en ninguna parte.

import { BADGES, NIVELES_CONDUCTOR } from './planes';

/** @returns {{ actual: object, siguiente: object|null, faltan: number }} */
export function nivelDe(terminadas) {
  const siguiente = NIVELES_CONDUCTOR.find((n) => n.min > terminadas) ?? null;
  const actual = NIVELES_CONDUCTOR.findLast((n) => n.min <= terminadas);
  return { actual, siguiente, faltan: siguiente ? siguiente.min - terminadas : 0 };
}

/** Terminadas desde la última cancelación, mirando de la más nueva a la más antigua. */
function rachaSinCancelar(reservas) {
  const cerradas = reservas
    .filter((r) => r.estado === 'completada' || r.estado === 'cancelada')
    .sort((a, b) => new Date(b.fecha_inicio) - new Date(a.fecha_inicio));
  const corte = cerradas.findIndex((r) => r.estado === 'cancelada');
  return corte === -1 ? cerradas.length : corte;
}

/** Nivel e insignias a partir de la lista de reservas como la entrega /api/reservas/manage. */
export function logrosDe(reservas) {
  const terminadas = reservas.filter((r) => r.estado === 'completada');
  const comunas = new Set(terminadas.map((r) => r.estacionamiento?.comuna).filter(Boolean));
  const GANADA = {
    primera_reserva: terminadas.length >= 1,
    reserva_10: terminadas.length >= 10,
    reserva_50: terminadas.length >= 50,
    puntual: rachaSinCancelar(reservas) >= 5,
    reseniador: terminadas.filter((r) => r.calificacion > 0).length >= 5,
    explorador: comunas.size >= 3,
  };
  return { ...nivelDe(terminadas.length), insignias: BADGES.map((b) => ({ ...b, ganada: GANADA[b.id] })) };
}
