import { test as base, expect } from '@playwright/test';

// Reemplazo de los servicios externos. Cada prueba parte con esta base y puede
// ajustar `servidor.tablas` / `servidor.rpc` para su caso.

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const PLAZAS = [
  { id: 1, nombre: 'Plaza Providencia', direccion: 'Av. Providencia 1234', comuna: 'Providencia', latitud: -33.4263, longitud: -70.6171, precio: 1500, rating: 4.8, activo: true, es_pmr: false, propietario_id: 'u-dueno' },
  { id: 2, nombre: 'Plaza Ñuñoa', direccion: 'Irarrázaval 3000', comuna: 'Ñuñoa', latitud: -33.4545, longitud: -70.6033, precio: 1200, rating: 4.5, activo: true, es_pmr: true, propietario_id: 'u-dueno' },
];

const json = (route, cuerpo, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-range': '0-0/*' },
    body: JSON.stringify(cuerpo),
  });

export const test = base.extend({
  servidor: async ({ context, baseURL }, use) => {
    const servidor = { tablas: { estacionamientos: PLAZAS }, rpc: {}, api: {}, externos: new Set() };

    await context.route(
      (url) => url.origin !== new URL(baseURL).origin,
      async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        servidor.externos.add(url.origin);
        if (req.method() === 'OPTIONS') return json(route, {});

        const rest = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([^/]+)/);
        if (rest) {
          const [, esRpc, nombre] = rest;
          const datos = (esRpc ? servidor.rpc : servidor.tablas)[nombre] ?? [];
          const uno = (req.headers().accept ?? '').includes('vnd.pgrst.object');
          return json(route, uno && Array.isArray(datos) ? (datos[0] ?? null) : datos);
        }
        if (url.pathname.startsWith('/auth/v1/')) return json(route, { message: 'sin sesión' }, 401);
        if (req.resourceType() === 'image') return route.fulfill({ contentType: 'image/png', body: PIXEL });
        if (/geojs|ipwho/.test(url.host)) return json(route, { success: true, latitude: '-33.45', longitude: '-70.66' });
        if (/nominatim/.test(url.host)) return json(route, []);
        return route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
      },
    );
    await use(servidor);
  },

  // Todo lo que una página nunca debería producir: bloqueos de la CSP y errores de JS.
  fallas: async ({ page }, use) => {
    const fallas = [];
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        console.error(`[CSP] ${e.effectiveDirective} bloqueó ${e.blockedURI} ${e.sample ?? ''}`);
      });
    });
    page.on('console', (m) => { if (m.text().startsWith('[CSP]')) fallas.push(m.text()); });
    page.on('pageerror', (e) => fallas.push(`[JS] ${e.message}`));
    await use(fallas);
  },
});

/** Espera a que React tome control de la página: si la CSP bloquea sus scripts, no ocurre. */
export const esperarHidratacion = (page) =>
  page.waitForFunction(() => {
    const nav = document.querySelector('.main-navbar');
    return Boolean(nav) && Object.keys(nav).some((k) => k.startsWith('__reactProps'));
  });

export { expect };
