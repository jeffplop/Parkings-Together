/** Distancia en línea recta entre dos puntos, en kilómetros (fórmula de haversine). */
export function distanciaKm(lat1, lng1, lat2, lng2) {
  const rad = (grados) => (grados * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Punto a menos de 100 metros del real: tres decimales, siempre el mismo resultado. Un
 * desvío al azar distinto cada vez permitiría promediar varios y dar con el verdadero.
 */
export const puntoAproximado = ({ lat, lng }) => ({ lat: Number(Number(lat).toFixed(3)), lng: Number(Number(lng).toFixed(3)) });

/** Minutos a pie aproximados: 80 m por minuto, con 30 % más por no ir en línea recta. */
export const minutosAPie = (km) => Math.max(1, Math.round((km * 1000 * 1.3) / 80));

/** 0.35 → "350 m"; 2.4 → "2,4 km" */
export function textoDistancia(km) {
  const metros = Math.round(km * 100) * 10;
  return metros < 1000 ? `${metros} m` : `${km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;
}
