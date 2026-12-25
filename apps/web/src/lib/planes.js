// Catálogo de planes, y las reglas que cada plan cambia de verdad.
//
//  · Reservar es gratis: el conductor paga el precio publicado y nada más.
//  · La plataforma vive de la comisión que paga el anfitrión, menor en los planes de pago.
//  · Lo que todavía no existe lleva `ok: false` y `note: 'Próximamente'`. No se promete
//    nada que el producto no haga.

/** Comisión que paga el anfitrión por cada reserva, según su plan (%). */
export const COMISION_ANFITRION = Object.freeze({ free: 15, plus: 8, premium: 5 });

/** Con cuántos días de anticipación puede reservar un conductor, según su plan. */
const DIAS_DE_ANTICIPACION = { free: 7, pro: 30 };
export const diasDeAnticipacion = (plan) => DIAS_DE_ANTICIPACION[plan] ?? DIAS_DE_ANTICIPACION.free;

/** Cuántos estacionamientos puede tener publicados a la vez un anfitrión, según su plan. */
const MAX_PUBLICADOS = { free: 3, plus: 10, premium: Infinity };
export const maximoPublicados = (plan) => MAX_PUBLICADOS[plan] ?? MAX_PUBLICADOS.free;

const pronto = (txt) => ({ txt, ok: false, note: 'Próximamente' });

export const PLANES = {
  conductor: [
    {
      id: 'free',
      nombre: 'Explorador',
      tagline: 'Todo lo necesario para estacionar',
      precioMensual: 0,
      icon: 'fa-car',
      destacado: false,
      beneficios: [
        { txt: 'Buscas y reservas sin límite', ok: true, bold: true },
        { txt: `Reservas con hasta ${DIAS_DE_ANTICIPACION.free} días de anticipación`, ok: true },
        { txt: 'Pagas con tarjeta o en efectivo, sin cargos extra', ok: true },
        { txt: 'Comprobante con código QR y aviso para tu calendario', ok: true },
        { txt: 'Favoritos, reseñas y mensajes con el anfitrión', ok: true },
      ],
    },
    {
      id: 'pro',
      nombre: 'Conductor Pro',
      tagline: 'Para quien planifica con tiempo',
      precioMensual: 2990,
      icon: 'fa-bolt',
      destacado: true,
      beneficios: [
        { txt: 'Todo lo del plan Explorador', ok: true },
        { txt: `Reservas con hasta ${DIAS_DE_ANTICIPACION.pro} días de anticipación`, ok: true, bold: true },
        pronto('Aviso cuando se libere una plaza en tus favoritos'),
        pronto('Insignia Pro en tus reseñas'),
      ],
    },
  ],
  arrendador: [
    {
      id: 'free',
      nombre: 'Inicio',
      tagline: 'Publica sin costo fijo',
      precioMensual: 0,
      icon: 'fa-square-parking',
      destacado: false,
      beneficios: [
        { txt: `Comisión de ${COMISION_ANFITRION.free}% por reserva`, ok: true, bold: true },
        { txt: `Hasta ${MAX_PUBLICADOS.free} estacionamientos publicados`, ok: true },
        { txt: 'Panel con tus reservas, ingresos y mensajes', ok: true },
        { txt: 'Precio sugerido según tu zona', ok: true },
      ],
    },
    {
      id: 'plus',
      nombre: 'Arrendador Plus',
      tagline: 'Más plazas, menos comisión',
      precioMensual: 4990,
      icon: 'fa-chart-line',
      destacado: false,
      beneficios: [
        { txt: `Comisión de ${COMISION_ANFITRION.plus}% por reserva`, ok: true, bold: true },
        { txt: `Hasta ${MAX_PUBLICADOS.plus} estacionamientos publicados`, ok: true },
        { txt: 'Todo lo del plan Inicio', ok: true },
        pronto('Tus plazas destacadas en el mapa'),
      ],
    },
    {
      id: 'premium',
      nombre: 'Arrendador Pro',
      tagline: 'Para quien arrienda en serio',
      precioMensual: 7990,
      icon: 'fa-crown',
      destacado: true,
      beneficios: [
        { txt: `Comisión de ${COMISION_ANFITRION.premium}% por reserva`, ok: true, bold: true },
        { txt: 'Estacionamientos publicados sin límite', ok: true },
        { txt: 'Todo lo del plan Inicio', ok: true },
        pronto('Tus plazas destacadas en el mapa'),
        pronto('Insignia de anfitrión verificado'),
      ],
    },
  ],
};

/** Nombre visible de un plan ('plus' → "Arrendador Plus"). El gratuito se llama igual para todos. */
export const nombreDePlan = (id) =>
  Object.values(PLANES).flat().find((p) => p.id === id && id !== 'free')?.nombre ?? 'Plan gratuito';

/** Precio según ciclo: el anual cuesta 10 mensualidades (2 meses gratis). */
export function precioCiclo(precioMensual, ciclo) {
  if (precioMensual === 0) return 0;
  return ciclo === 'anual' ? precioMensual * 10 : precioMensual;
}

/** Ahorro por reserva (%) que se supone cuando no se indica otro. */
export const COMISION_PLATAFORMA = 8;

/**
 * Cuántas reservas al mes hacen falta para que un plan se pague solo.
 * @param {number} [ahorroPct]  Puntos de comisión que ahorra ese plan.
 */
export function mesesToPayback(precioMensualPro, precioPromedioReserva, ahorroPct = COMISION_PLATAFORMA) {
  return Math.ceil(precioMensualPro / (precioPromedioReserva * (ahorroPct / 100)));
}

/** Niveles del conductor, según cuántas reservas terminó. */
export const NIVELES_CONDUCTOR = [
  { id: 'novato',    label: 'Novato',              min: 0,  icon: 'fa-seedling', color: '#94a3b8' },
  { id: 'regular',   label: 'Conductor Regular',   min: 5,  icon: 'fa-car',      color: '#60a5fa' },
  { id: 'frecuente', label: 'Conductor Frecuente', min: 20, icon: 'fa-bolt',     color: '#2dd4bf' },
  { id: 'elite',     label: 'Conductor Elite',     min: 50, icon: 'fa-star',     color: '#fbbf24' },
];

/** Insignias. Cuándo se gana cada una está en `logros.js`. */
export const BADGES = [
  { id: 'primera_reserva', label: 'Primera Plaza',     icon: 'fa-key',              desc: 'Terminaste tu primera reserva' },
  { id: 'reserva_10',      label: 'Conductor x10',     icon: 'fa-car',              desc: '10 reservas terminadas' },
  { id: 'reserva_50',      label: 'Conductor x50',     icon: 'fa-trophy',           desc: '50 reservas terminadas' },
  { id: 'puntual',         label: 'Siempre Puntual',   icon: 'fa-clock',            desc: '5 reservas seguidas sin cancelar' },
  { id: 'reseniador',      label: 'Crítico de Plazas', icon: 'fa-star',             desc: '5 reseñas publicadas' },
  { id: 'explorador',      label: 'Explorador',        icon: 'fa-map-location-dot', desc: 'Estacionaste en 3 comunas distintas' },
];

export const FAQ = [
  {
    q: '¿Cuánto paga el conductor?',
    a: 'Solo el precio que ve antes de confirmar. No hay suscripción obligatoria ni cargos por servicio: la comisión la paga el anfitrión.',
  },
  {
    q: '¿Para qué sirve Conductor Pro?',
    a: `Para reservar con hasta ${DIAS_DE_ANTICIPACION.pro} días de anticipación en vez de ${DIAS_DE_ANTICIPACION.free}. Si reservas para la misma semana, el plan gratuito te basta.`,
  },
  {
    q: '¿Cómo funciona la comisión del anfitrión?',
    a: `Se descuenta de cada reserva pagada con tarjeta: ${COMISION_ANFITRION.free}% en el plan Inicio, ${COMISION_ANFITRION.plus}% en Plus y ${COMISION_ANFITRION.premium}% en Pro. Si nadie reserva, no pagas comisión.`,
  },
  {
    q: '¿Puedo volver al plan gratuito cuando quiera?',
    a: 'Sí, desde esta misma página. El cambio es inmediato. Si tienes más estacionamientos publicados de los que permite el plan gratuito, siguen visibles, pero no podrás publicar otros.',
  },
  {
    q: '¿El plan anual sale más barato?',
    a: 'Sí: cuesta lo mismo que 10 meses, así que los 2 restantes son gratis.',
  },
  {
    q: '¿Quién procesa los pagos con tarjeta?',
    a: 'Webpay, de Transbank. Los datos de tu tarjeta se ingresan en su sitio: nosotros no los vemos ni los guardamos.',
  },
];
