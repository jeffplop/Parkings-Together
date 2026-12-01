// Validaciones puras del dominio de reservas.
//
// Se extraen como funciones puras (sin dependencias de red ni de React) para
// poder probarlas de forma aislada con Jest, siguiendo el mismo criterio que
// `pricing.js`. Las rutas BFF (`/api/reservas/*`) las usan como primera línea de
// validación (defensa en profundidad) antes de invocar las RPC de PostgreSQL,
// devolviendo un mensaje de error claro al usuario en lugar de propagar entradas
// inválidas a la base de datos.

/**
 * Valida la ventana temporal de una reserva / reprogramación.
 * Corrección DEF-03: la ruta aceptaba una ventana con término anterior al inicio.
 * @param {string} inicio  Fecha-hora ISO de inicio.
 * @param {string} fin     Fecha-hora ISO de término.
 * @param {number} [ahora] Marca de tiempo de referencia (ms). Por defecto, Date.now().
 * @returns {{ok:boolean, error?:string}}
 */
export function validarVentanaReserva(inicio, fin, ahora = Date.now()) {
  const ini = Date.parse(inicio);
  const f = Date.parse(fin);
  if (Number.isNaN(ini) || Number.isNaN(f)) {
    return { ok: false, error: 'Fechas de reserva inválidas.' };
  }
  if (f <= ini) {
    return { ok: false, error: 'La fecha de término debe ser posterior a la de inicio.' };
  }
  // Tolerancia de 60 s por desfase de reloj cliente/servidor.
  if (ini < ahora - 60_000) {
    return { ok: false, error: 'La reserva no puede comenzar en el pasado.' };
  }
  return { ok: true };
}

/**
 * Determina si una reserva puede ser calificada por el conductor.
 * Corrección DEF-04: la ruta permitía calificar una reserva aún no completada.
 * Regla de negocio: solo se califica una reserva COMPLETADA y no calificada antes.
 * @param {{estado?:string, calificacion?:number|null}|null} reserva
 * @returns {{ok:boolean, error?:string}}
 */
export function puedeCalificar(reserva) {
  if (!reserva) {
    return { ok: false, error: 'Reserva no encontrada.' };
  }
  if (reserva.estado !== 'completada') {
    return { ok: false, error: 'Solo se puede calificar una reserva completada.' };
  }
  if (reserva.calificacion != null) {
    return { ok: false, error: 'Esta reserva ya fue calificada.' };
  }
  return { ok: true };
}
