// Lo elegido hasta ahora, para no perderlo si hay que iniciar sesión a mitad de camino.
// Vive en la pestaña y dura lo justo para volver.

const CLAVE = 'pt_reserva';
const DURACION_MS = 30 * 60_000;

export function guardarBorrador(lugarId, datos) {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ ...datos, lugarId, vence: Date.now() + DURACION_MS }));
  } catch {
    // Sin almacenamiento se empieza de nuevo: no impide reservar.
  }
}

export function leerBorrador(lugarId) {
  try {
    const datos = JSON.parse(sessionStorage.getItem(CLAVE));
    return datos?.lugarId === lugarId && datos.vence > Date.now() ? datos : null;
  } catch {
    return null;
  }
}

export function borrarBorrador() {
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {
    // Vence solo.
  }
}
