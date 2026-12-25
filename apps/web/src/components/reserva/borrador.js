// Lo elegido hasta ahora, para no perderlo si hay que iniciar sesión a mitad de camino.
// Vive en la pestaña y se usa una sola vez.

const CLAVE = 'pt_reserva';

export function guardarBorrador(lugarId, datos) {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ ...datos, lugarId }));
  } catch {
    // Sin almacenamiento se empieza de nuevo: no impide reservar.
  }
}

export function tomarBorrador(lugarId) {
  try {
    const datos = JSON.parse(sessionStorage.getItem(CLAVE));
    if (datos?.lugarId !== lugarId) return null;
    sessionStorage.removeItem(CLAVE);
    return datos;
  } catch {
    return null;
  }
}
