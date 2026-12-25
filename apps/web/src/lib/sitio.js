// Datos públicos del sitio que se repiten en metadatos, mapa del sitio y pie de página.

export const SITIO = (process.env.NEXT_PUBLIC_SITE_URL || 'https://parkings-web.vercel.app').replace(/\/$/, '');
export const NOMBRE = 'Parkings Together';
export const CONTACTO = 'contacto@parkingstogether.cl';
