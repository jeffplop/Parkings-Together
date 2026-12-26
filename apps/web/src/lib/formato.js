// Cómo se escriben montos, fechas y duraciones en toda la aplicación.

/** 3500 → "$3.500" */
export const pesos = (monto) => `$${Math.round(Number(monto) || 0).toLocaleString('es-CL')}`;

/** Tarifa más representativa de un estacionamiento: "$1.500/h", "$8.000/día" o "Gratis". */
export function tarifa({ precio_hora, price_per_day, price_per_minute } = {}) {
  if (Number(precio_hora) > 0) return `${pesos(precio_hora)}/h`;
  if (Number(price_per_day) > 0) return `${pesos(price_per_day)}/día`;
  if (Number(price_per_minute) > 0) return `${pesos(price_per_minute)}/min`;
  return 'Gratis';
}

const HORA = { hour: '2-digit', minute: '2-digit', hour12: false };
const DIA = { weekday: 'short', day: 'numeric', month: 'short' };

// `zona` es opcional en todas: sin ella se usa la hora del dispositivo.
export const hora = (fecha, zona) => new Date(fecha).toLocaleTimeString('es-CL', { ...HORA, timeZone: zona });
export const dia = (fecha, zona) => new Date(fecha).toLocaleDateString('es-CL', { ...DIA, timeZone: zona });
export const mesYAnio = (fecha) => new Date(fecha).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });

/** "vie, 25 dic, 15:30" */
export const fechaHora = (fecha, zona) => (fecha ? `${dia(fecha, zona)}, ${hora(fecha, zona)}` : 'Sin fecha');

/** "vie, 25 dic, 15:30 a 17:30"; repite el día solo si termina en otro. */
export function rango(inicio, fin, zona) {
  const mismoDia = dia(inicio, zona) === dia(fin, zona);
  return `${fechaHora(inicio, zona)} a ${mismoDia ? hora(fin, zona) : fechaHora(fin, zona)}`;
}

/** Zona horaria de un punto de Chile. Aysén y Magallanes no cambian la hora en invierno. */
function zonaDe({ lat, lng }) {
  if (lng < -100) return 'Pacific/Easter';
  return lat < -43.7 ? 'America/Punta_Arenas' : 'America/Santiago';
}

/** El horario con el reloj del estacionamiento, o null si es el mismo del dispositivo. */
export function rangoEnElLugar(inicio, fin, lugar) {
  const alla = rango(inicio, fin, zonaDe(lugar));
  return alla === rango(inicio, fin) ? null : alla;
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** 1530 minutos → "1 día 1 h 30 min" */
export function duracion(minutos) {
  const total = Math.max(0, Math.round(minutos));
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  return [d && plural(d, 'día', 'días'), h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min';
}

/** Valor para <input type="datetime-local">, en la hora local de la persona. */
export function paraCampoFecha(fecha) {
  const f = new Date(fecha);
  f.setMinutes(f.getMinutes() - f.getTimezoneOffset());
  return f.toISOString().slice(0, 16);
}

/** Lo que se lee en vez del nombre de quien cerró su cuenta. */
export const CUENTA_CERRADA = 'Cuenta cerrada';

/** "Juan Pérez Soto" → "Juan P." Nunca se publica el apellido completo. */
export function nombreCorto(nombre, apellido) {
  if (nombre === CUENTA_CERRADA) return nombre;
  const partes = `${nombre || ''} ${apellido || ''}`.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'Usuario';
  return partes.length === 1 ? partes[0] : `${partes[0]} ${partes[1][0].toUpperCase()}.`;
}

/** Tiempo sin detalle, para lo que falta: "45 min", "3 h 10 min", "2 días". */
export function tiempoAproximado(ms) {
  const minutos = Math.max(1, Math.round(ms / 60_000));
  return minutos < 1440 ? duracion(minutos) : plural(Math.round(minutos / 1440), 'día', 'días');
}
