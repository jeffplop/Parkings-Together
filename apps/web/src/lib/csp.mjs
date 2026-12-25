// Content-Security-Policy de la aplicación: funciones puras, sin red ni process.env.
// Es .mjs porque también lo cargan next.config.mjs y el script del build, que
// corren en Node sin compilar.
//
// La política tiene tres variantes de `script-src`, y la lista de orígenes
// permitidos vive solo aquí (ver docs/adr/0003):
//
//   • base      cabecera de next.config.mjs. Red de seguridad para todo el sitio.
//   • huellas   etiqueta <meta> que scripts/csp-estatica.mjs agrega a cada página
//               estática después del build. Solo se ejecutan los scripts en línea
//               cuyo hash se calculó al compilar.
//   • nonce     cabecera de middleware.js para las páginas que se generan en cada
//               visita, donde no se puede calcular un hash por adelantado.
//
// Si agregas un servicio externo que el navegador deba llamar, súmalo a la lista
// que corresponda: si no, el navegador lo bloqueará y lo avisará en la consola.

// Formulario de pago de Webpay Plus (integración y producción).
const TRANSBANK = ['https://webpay3gint.transbank.cl', 'https://webpay3g.transbank.cl'];

// Mapa (src/lib/mapTiles.js) y fotos de los estacionamientos de ejemplo (sql/011).
const MAPA = 'https://server.arcgisonline.com';
const FOTOS_DE_EJEMPLO = 'https://images.unsplash.com';

// Ubicación aproximada por IP. Las direcciones las consulta el servidor, no el navegador.
const GEO = ['https://get.geojs.io', 'https://ipwho.is'];

// Google Analytics 4 (solo si hay un identificador configurado).
const GA_SCRIPT = 'https://www.googletagmanager.com';
const GA_ENVIO = ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com'];

export const scripts = {
  base: ({ desarrollo = false, analitica = false } = {}) => [
    "'self'",
    "'unsafe-inline'",
    ...(desarrollo ? ["'unsafe-eval'"] : []), // la recarga en caliente lo necesita
    ...(analitica ? [GA_SCRIPT] : []),
  ],
  huellas: (sha256, { analitica = false } = {}) => [
    "'self'",
    ...sha256.map((h) => `'sha256-${h}'`),
    ...(analitica ? [GA_SCRIPT] : []),
  ],
  nonce: (nonce, { analitica = false } = {}) => {
    // Sin nonce, el navegador bloquearía los scripts en línea de Next y la página
    // quedaría sin interacción: mejor un error visible que un sitio muerto.
    if (!nonce) throw new Error('Falta el nonce de la CSP.');
    return ["'self'", `'nonce-${nonce}'`, ...(analitica ? [GA_SCRIPT] : [])];
  },
};

const origen = (url) => {
  try {
    return new URL(url.replace('{s}', '*')).origin; // {s}: subdominio de las teselas del mapa
  } catch {
    return null;
  }
};

// Supabase se consulta por HTTPS y, para el chat y las reservas en vivo, por
// WebSocket. En una CSP `https:` no cubre `wss:`, así que se declaran ambos.
const origenesSupabase = (url) => {
  const http = origen(url);
  return http ? [http, http.replace(/^http/, 'ws')] : [];
};

/**
 * Arma la política completa.
 * @param {object}   o
 * @param {string[]} o.scriptSrc        Una de las variantes de `scripts`.
 * @param {boolean}  [o.desarrollo]     true en `next dev`.
 * @param {boolean}  [o.https]          true si el sitio se sirve por HTTPS.
 * @param {string}   [o.supabaseUrl]
 * @param {string[]} [o.microservicios] URLs opcionales de los microservicios.
 * @param {string}   [o.teselas]        Dirección del mapa, si no es la de siempre.
 * @param {boolean}  [o.analitica]      true si GA4 está configurado.
 */
export function construirCsp({
  scriptSrc,
  desarrollo = false,
  https = false,
  supabaseUrl,
  microservicios = [],
  teselas,
  analitica = false,
}) {
  const supabase = origenesSupabase(supabaseUrl);
  const directivas = {
    'default-src': ["'self'"],
    'script-src': scriptSrc,
    // Leaflet y los atributos `style` de React necesitan estilos en línea.
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    // Las fotos se suben a Supabase. Si se aceptara cualquier dirección, alguien podría poner
    // como foto una imagen suya para saber quién mira sus reseñas. `blob:` es la vista previa.
    'img-src': [
      "'self'",
      'data:',
      'blob:',
      ...supabase.slice(0, 1),
      origen(teselas) ?? MAPA,
      FOTOS_DE_EJEMPLO,
      ...(analitica ? GA_ENVIO : []),
    ],
    'connect-src': [
      "'self'",
      ...supabase,
      ...microservicios.map(origen).filter(Boolean),
      ...GEO,
      ...(analitica ? GA_ENVIO : []),
      ...(desarrollo ? ['ws:', 'http:'] : []),
    ],
    'form-action': ["'self'", ...TRANSBANK],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'frame-src': ["'none'"],
    'base-uri': ["'self'"],
    'frame-ancestors': ["'self'"],
  };

  const politica = Object.entries(directivas).map(([k, v]) => `${k} ${[...new Set(v)].join(' ')}`);
  if (https) politica.push('upgrade-insecure-requests');
  return politica.join('; ');
}
