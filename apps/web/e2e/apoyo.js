import { test as base, expect } from '@playwright/test';
import { API, TABLAS, USUARIO } from './datos.mjs';

// Lo que toda prueba necesita: ningún servicio real, y un registro de lo que la página pidió.

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const json = (route, cuerpo, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    body: JSON.stringify(cuerpo),
  });

/** Sesión como la guarda Supabase en el navegador. La clave lleva el comienzo de su dominio. */
function guardarSesion(context, vence = Math.floor(Date.now() / 1000) + 3600) {
  const datos = Buffer.from(JSON.stringify({ sub: USUARIO.id, exp: vence })).toString('base64url');
  const sesion = { access_token: `eyJhbGciOiJIUzI1NiJ9.${datos}.firma`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: vence, user: USUARIO };
  return context.addInitScript((valor) => localStorage.setItem('sb-localhost-auth-token', valor), JSON.stringify(sesion));
}

export const test = base.extend({
  /** `test.use({ sesion: true })` entra como Ana y simula también las rutas de /api. */
  sesion: [false, { option: true }],

  /**
   * Está siempre activo. `api` se puede cambiar en cada prueba, y `demora` atrasa todas las respuestas. `pedidos`
   * guarda lo que la página envió a /api, y `externos`, los sitios ajenos que intentó consultar.
   */
  servidor: [async ({ context, baseURL, sesion }, usar) => {
    const servidor = { api: { ...(sesion && API) }, demora: 0, pedidos: [], externos: new Set() };
    const esperar = () => new Promise((listo) => { setTimeout(listo, servidor.demora); });
    const propio = new URL(baseURL).origin;
    if (sesion) await guardarSesion(context);

    await context.route((url) => url.origin !== propio, async (route) => {
      await esperar();
      const pedido = route.request();
      const url = new URL(pedido.url());
      servidor.externos.add(url.host);
      if (pedido.method() === 'OPTIONS') return json(route, {});
      const [, tabla] = url.pathname.match(/^\/rest\/v1\/(\w+)/) ?? [];
      if (tabla) {
        const filas = TABLAS[tabla] ?? [];
        return json(route, pedido.headers().accept?.includes('vnd.pgrst.object') ? filas[0] : filas);
      }
      if (url.pathname.startsWith('/auth/v1/')) return sesion ? json(route, USUARIO) : json(route, { message: 'sin sesión' }, 401);
      if (pedido.resourceType() === 'image') return route.fulfill({ contentType: 'image/png', body: PIXEL });
      if (/geojs|ipwho/.test(url.host)) return json(route, { success: true, latitude: '-33.45', longitude: '-70.66' });
      return route.fulfill({ contentType: 'text/javascript', body: '' });
    });

    await context.route((url) => url.origin === propio && url.pathname.startsWith('/api/'), async (route) => {
      await esperar();
      const pedido = route.request();
      const url = new URL(pedido.url());
      const ruta = `${pedido.method()} ${url.pathname}`;
      const cuerpo = pedido.postDataJSON();
      servidor.pedidos.push({ ruta, cuerpo });
      return servidor.api[ruta] ? json(route, servidor.api[ruta](url.searchParams, cuerpo)) : route.continue();
    });
    await usar(servidor);
  }, { auto: true }],

  /** Lo que una página nunca debería producir: bloqueos de la CSP y errores de JavaScript. */
  fallas: async ({ page }, usar) => {
    const fallas = [];
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        console.error(`[CSP] ${e.effectiveDirective} bloqueó ${e.blockedURI} ${e.sample ?? ''}`);
      });
    });
    page.on('console', (m) => { if (m.text().startsWith('[CSP]')) fallas.push(m.text()); });
    page.on('pageerror', (e) => fallas.push(`[JS] ${e.message}`));
    await usar(fallas);
  },
});

/** Abre una página y espera a que React tome el control: si la CSP bloquea sus scripts, no ocurre. */
export async function abrir(page, ruta) {
  const respuesta = await page.goto(ruta);
  await page.waitForFunction(() => {
    const nav = document.querySelector('.main-navbar');
    return Boolean(nav) && Object.keys(nav).some((k) => k.startsWith('__reactProps'));
  });
  return respuesta;
}

/** Cuánto se movió solo lo que ya estaba a la vista (CLS), y qué fue. Hasta 0,1 no molesta. */
export async function saltos(page) {
  const movido = await page.evaluate(() => new Promise((listo) => {
    setTimeout(() => listo([]), 200);
    new PerformanceObserver((lista) => listo(
      lista.getEntries().filter((e) => !e.hadRecentInput).map((e) => ({ cuanto: e.value, que: e.sources.map((s) => s.node?.className || s.node?.nodeName) })),
    )).observe({ type: 'layout-shift', buffered: true });
  }));
  return { total: movido.reduce((suma, { cuanto }) => suma + cuanto, 0), detalle: JSON.stringify(movido) };
}

export { expect };
