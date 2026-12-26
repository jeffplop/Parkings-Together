// Datos públicos del sitio que se repiten en metadatos, mapa del sitio y pie de página.

export const SITIO = (process.env.NEXT_PUBLIC_SITE_URL || 'https://parkings-web.vercel.app').replace(/\/$/, '');
export const NOMBRE = 'Parkings Together';
export const CONTACTO = 'contacto@parkingstogether.cl';

// Completar antes de cobrar dinero real: aparecen en los términos y en la política de
// privacidad. Mientras estén vacíos, esas páginas muestran solo el correo de contacto.
export const RESPONSABLE = { nombre: '', rut: '', domicilio: '' };
/** Cómo y en qué plazo recibe el anfitrión los pagos con tarjeta. Una frase completa. */
export const PAGO_AL_ANFITRION = '';
