// Direcciones ↔ coordenadas con Nominatim (OpenStreetMap), gratuito y sin clave.
//
// Sus reglas (https://operations.osmfoundation.org/policies/nominatim/): una consulta por
// segundo sumando a todos los usuarios, identificarse, no usarlo para sugerir mientras se
// escribe y mostrar la atribución. Por eso se consulta desde el servidor, en fila y solo al
// enviar el formulario. Si el uso crece, NOMINATIM_URL permite apuntar a otro servidor.

import { nombreDeComuna } from './comunas-chile';

const ESPERA_MS = 6_000;
const PAUSA_MS = 1_100;
const FILA_MAXIMA_MS = 4_000;

let proximoTurno = 0;

/** Espera el turno para respetar el límite. Devuelve false si la fila es muy larga. */
async function tomarTurno() {
  const espera = Math.max(0, proximoTurno - Date.now());
  if (espera > FILA_MAXIMA_MS) return false;
  proximoTurno = Date.now() + espera + PAUSA_MS;
  if (espera) await new Promise((r) => setTimeout(r, espera));
  return true;
}

async function consultar(ruta, parametros) {
  if (!(await tomarTurno())) throw Object.assign(new Error('fila llena'), { saturado: true });
  const base = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
  const query = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', 'accept-language': 'es', ...parametros });
  const res = await fetch(`${base}${ruta}?${query}`, {
    headers: { 'User-Agent': process.env.NOMINATIM_USER_AGENT || 'estacionamientos-web/1.0' },
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!res.ok) throw new Error(`Nominatim respondió ${res.status}`);
  return res.json();
}

/**
 * Comuna de una respuesta. En el Gran Santiago `city` suele decir "Santiago" y la comuna viene
 * en `suburb`. En el resto del país `suburb` es un barrio, que puede llamarse igual que una
 * comuna de otra región: ahí manda la ciudad.
 */
function comunaDe({ municipality, city, town, city_district: distrito, suburb, village, county } = {}) {
  const campos = [municipality, city, town, distrito, suburb, village, county];
  return (city === 'Santiago' ? [suburb, ...campos] : campos).map(nombreDeComuna).find(Boolean) ?? null;
}

/** Lugares de Chile que coinciden con el texto. */
export async function buscarLugar(texto) {
  const filas = await consultar('/search', { q: texto, countrycodes: 'cl', limit: '5' });
  return filas.map((f) => {
    const [nombre, ...resto] = f.display_name.split(', ');
    return { nombre: f.name || nombre, detalle: resto.slice(0, 3).join(', '), comuna: comunaDe(f.address), lat: Number(f.lat), lng: Number(f.lon) };
  });
}

/** "Calle 123, Comuna" de unas coordenadas. */
export async function direccionDe(lat, lng) {
  const { address, display_name: completa } = await consultar('/reverse', { lat: String(lat), lon: String(lng) });
  const calle = [address?.road, address?.house_number].filter(Boolean).join(' ');
  const comuna = comunaDe(address);
  return { direccion: [calle, comuna].filter(Boolean).join(', ') || completa || '', comuna };
}
