import { test, expect, esperarHidratacion } from './apoyo';

// Una CSP mal armada deja el sitio en blanco sin que falle ninguna prueba unitaria
// ni el build. Por eso se comprueba con un navegador real, página por página.

const ESTATICAS = [
  '/', '/mapa', '/auth', '/premium', '/ranking', '/reservas', '/mensajes', '/profile',
  '/dashboard', '/verificar', '/pago/resultado', '/privacidad', '/terminos', '/api-docs', '/no-existe',
];
const DINAMICAS = ['/estacionamiento/1'];

// Las dos formas habituales de un XSS: un <script> en línea y un atributo onerror.
const inyectar = (page) =>
  page.evaluate(async () => {
    const s = document.createElement('script');
    s.textContent = 'window.__script = true';
    document.body.append(s);
    const caja = document.createElement('div');
    caja.innerHTML = '<img src="data:," onerror="window.__atributo = true">';
    document.body.append(caja);
    await new Promise((listo) => setTimeout(listo, 200));
    return [window.__script, window.__atributo].filter(Boolean);
  });

for (const ruta of [...ESTATICAS, ...DINAMICAS]) {
  test(`${ruta} carga sin bloqueos y con la CSP activa`, async ({ page, servidor, fallas }) => {
    const respuesta = await page.goto(ruta);
    await esperarHidratacion(page);
    await page.waitForLoadState('networkidle');
    expect(fallas).toEqual([]);

    // Y además protege: el código en línea que no venía en la página no se ejecuta.
    expect(await inyectar(page)).toEqual([]);

    const cabecera = respuesta.headers()['content-security-policy'];
    expect(cabecera).toContain("frame-ancestors 'self'");
    if (DINAMICAS.includes(ruta)) expect(cabecera).toContain("'nonce-");
    else await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  });
}
