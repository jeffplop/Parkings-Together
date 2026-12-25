// Qué estacionamientos se muestran, en qué orden y con qué color. Funciones puras: las
// usan el mapa, la lista, el ranking y las pruebas.

import { puntoAproximado } from './distancia';
import { nombreCorto } from './formato';
import { calcTotal } from './pricing';

/**
 * Fila sin lo que identifica a la persona ni su casa: sin dirección ni apellido, y con un
 * punto aproximado. Los exactos los recibe quien tiene una reserva confirmada, en
 * /api/reservas/manage. Los lugares sin anfitrión son recintos públicos y van tal cual.
 */
export function publico({ direccion: _d, coordenadas: _c, ...lugar }) {
  return lugar.user_id ? { ...lugar, ...puntoAproximado(lugar), arrendador: nombreCorto(lugar.arrendador) } : lugar;
}

/** Plazas libres ahora. El servidor manda `libres`; si no viene, lo informado por el anfitrión. */
export function cuposLibres({ libres, total_spots, occupied_spots } = {}) {
  if (libres !== undefined) return libres;
  return Number(total_spots) > 0 ? Math.max(0, total_spots - (occupied_spots || 0)) : null;
}

/** Semáforo según qué parte del lugar está ocupada. */
export function disponibilidad(lugar) {
  const libres = cuposLibres(lugar);
  if (libres === null) return { nivel: 'sin-datos', color: '#94a3b8', texto: 'Cupos sin informar' };
  if (libres === 0) return { nivel: 'lleno', color: '#ef4444', texto: 'Sin cupos ahora' };
  const texto = libres === 1 ? '1 plaza libre' : `${libres} plazas libres`;
  const ocupacion = 1 - libres / lugar.total_spots;
  if (ocupacion >= 0.9) return { nivel: 'casi-lleno', color: '#ef4444', texto };
  if (ocupacion >= 0.6) return { nivel: 'medio', color: '#facc15', texto };
  return { nivel: 'libre', color: '#22c55e', texto };
}

export const FILTROS_VACIOS = Object.freeze({ pmr: false, conAnfitrion: false, disponible: false, vehiculo: null, precioMax: null });

export function filtrarLugares(lugares, filtros) {
  return lugares.filter((p) => {
    if (filtros.pmr && !p.es_pmr) return false;
    if (filtros.conAnfitrion && !p.user_id) return false;
    if (filtros.disponible && cuposLibres(p) === 0) return false;
    if (filtros.precioMax !== null && Number(p.precio_hora) > filtros.precioMax) return false;
    // Los anuncios antiguos no dicen qué vehículos aceptan: no se descartan.
    return !filtros.vehiculo || !p.allowed_vehicle_types?.length || p.allowed_vehicle_types.includes(filtros.vehiculo);
  });
}

/** Estadías que se ofrecen para comparar precios, en minutos. */
export const ESTADIAS = Object.freeze([60, 120, 240, 480, 1440]);

/** Lo que cuesta quedarse `minutos`, con las tarifas del lugar. */
export const costoEstadia = (lugar, minutos) => calcTotal(0, 0, minutos, lugar);

const ORDENES = {
  cercania: () => (a, b) => (a.km ?? Infinity) - (b.km ?? Infinity),
  precio: (minutos) => (a, b) => costoEstadia(a, minutos) - costoEstadia(b, minutos),
};

/** Cuántas reseñas hacen falta para que la nota propia pese lo mismo que el promedio general. */
const PESO_PROMEDIO = 3;

/**
 * Los que tienen reseñas, del mejor al peor. Con pocas reseñas la nota se acerca al promedio
 * general: así un único 5 no le gana a un 4,8 puesto por cuarenta personas.
 */
export function mejorEvaluados(lugares) {
  const conNota = lugares.filter((p) => p.reviews_count > 0);
  const total = conNota.reduce((suma, p) => suma + p.reviews_count, 0);
  const promedio = conNota.reduce((suma, p) => suma + p.rating * p.reviews_count, 0) / total;
  const puntaje = (p) => (p.rating * p.reviews_count + promedio * PESO_PROMEDIO) / (p.reviews_count + PESO_PROMEDIO);
  return conNota.sort((a, b) => puntaje(b) - puntaje(a) || b.reviews_count - a.reviews_count);
}

export function ordenarLugares(lugares, orden, minutos = 60) {
  if (orden === 'nota') return [...mejorEvaluados(lugares), ...lugares.filter((p) => !(p.reviews_count > 0))];
  return [...lugares].sort((ORDENES[orden] ?? ORDENES.cercania)(minutos));
}

/**
 * Mezcla un cambio que llegó en vivo desde la base. Esa fila no trae `libres`, así que se
 * recalcula manteniendo las plazas que ya estaban tomadas por reservas.
 */
export function aplicarCambio(lugar, fila) {
  if (lugar.id !== fila.id) return lugar;
  const nuevo = { ...lugar, ...publico({ ...lugar, ...fila }), arrendador: lugar.arrendador };
  if (typeof lugar.libres === 'number') {
    const reservadas = Math.max(0, lugar.total_spots - (lugar.occupied_spots || 0) - lugar.libres);
    nuevo.libres = Math.max(0, fila.total_spots - (fila.occupied_spots || 0) - reservadas);
  }
  return nuevo;
}
