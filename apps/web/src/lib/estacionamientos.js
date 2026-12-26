// Validación de los datos de un estacionamiento, al publicarlo y al editarlo.
// Función pura: la usa la ruta /api/mapas/search y se prueba sin red.

export const TIPOS_VEHICULO = Object.freeze(['car', 'motorcycle', 'bicycle', 'scooter']);

const MAX_PLAZAS = 1000;
const MAX_PRECIO = 1_000_000; // CLP
const MAX_FOTOS = 10;

// Cada lector devuelve el valor limpio, o undefined si no es válido.
const texto = (max) => (v) => {
  const limpio = String(v ?? '').trim();
  return limpio.length <= max ? limpio || null : undefined;
};
const precio = (redondear) => (v) => {
  if (v === null || v === '' || Number(v) === 0) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > MAX_PRECIO) return undefined;
  return redondear ? Math.round(n) : n;
};
const coordenada = (max) => (v) => {
  const n = v === null || v === '' ? Number.NaN : Number(v);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : undefined;
};
const plazas = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= MAX_PLAZAS ? Number(v) : undefined);
const vehiculos = (v) => (Array.isArray(v) && v.length && v.every((t) => TIPOS_VEHICULO.includes(t)) ? [...new Set(v)] : undefined);

/**
 * @param {object} body  Datos como los manda el panel (camelCase).
 * @param {{ carpetaFotos: string }} opciones  Prefijo de las URL de fotos permitidas: se
 *        muestran a todo el mundo, así que solo se aceptan las subidas a la plataforma.
 * @returns {{ datos: object, error: string|null }}  `datos` usa los nombres de columna y
 *          solo trae los campos presentes en `body`.
 */
export function leerEstacionamiento(body, { carpetaFotos }) {
  const fotos = (v) =>
    Array.isArray(v) && v.length <= MAX_FOTOS && v.every((u) => typeof u === 'string' && u.startsWith(carpetaFotos)) ? v : undefined;

  const CAMPOS = [
    ['nombre', 'nombre', (v) => texto(120)(v) ?? undefined, 'El nombre es obligatorio y puede tener hasta 120 caracteres.'],
    ['lat', 'lat', coordenada(90), 'La ubicación no es válida.'],
    ['lng', 'lng', coordenada(180), 'La ubicación no es válida.'],
    ['totalSpots', 'total_spots', plazas, `La cantidad de plazas debe estar entre 1 y ${MAX_PLAZAS.toLocaleString('es-CL')}.`],
    ['precioHora', 'precio_hora', precio(true), 'El precio por hora no es válido.'],
    ['pricePerMinute', 'price_per_minute', precio(false), 'El precio por minuto no es válido.'],
    ['pricePerDay', 'price_per_day', precio(true), 'El precio por día no es válido.'],
    ['esPmr', 'es_pmr', Boolean, ''],
    ['allowedVehicleTypes', 'allowed_vehicle_types', vehiculos, 'Elige al menos un tipo de vehículo válido.'],
    ['photos', 'photos', fotos, `Puedes publicar hasta ${MAX_FOTOS} fotos subidas desde tu panel.`],
    ['comuna', 'comuna', texto(80), 'La comuna puede tener hasta 80 caracteres.'],
    ['direccion', 'direccion', texto(200), 'La dirección puede tener hasta 200 caracteres.'],
    ['descripcion', 'descripcion', texto(1000), 'La descripción puede tener hasta 1.000 caracteres.'],
  ];

  const datos = {};
  for (const [campo, columna, leer, error] of CAMPOS) {
    if (body[campo] === undefined) continue;
    const valor = leer(body[campo]);
    if (valor === undefined) return { datos: {}, error };
    datos[columna] = valor;
  }
  return { datos, error: null };
}
