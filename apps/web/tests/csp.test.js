/** @jest-environment node */
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { construirCsp, scripts } from '../src/lib/csp.mjs';
import { agregarCsp, huellasDe } from '../src/lib/cspHuellas.mjs';

const sha256 = (t) => createHash('sha256').update(t, 'utf8').digest('base64');
const base = { scriptSrc: scripts.base(), https: true, supabaseUrl: 'https://proyecto.supabase.co' };
const directiva = (csp, nombre) =>
  csp.split('; ').find((d) => d.startsWith(`${nombre} `))?.slice(nombre.length + 1).split(' ');

describe('variantes de script-src', () => {
  test('las estrictas nunca permiten scripts en línea arbitrarios ni eval', () => {
    for (const lista of [scripts.nonce('abc'), scripts.huellas(['xyz='])]) {
      expect(lista).not.toContain("'unsafe-inline'");
      expect(lista).not.toContain("'unsafe-eval'");
    }
  });

  test('sin nonce falla, en vez de dejar el sitio sin scripts', () => {
    expect(() => scripts.nonce(undefined)).toThrow(/nonce/);
  });

  test('eval solo se habilita en desarrollo', () => {
    expect(scripts.base()).not.toContain("'unsafe-eval'");
    expect(scripts.base({ desarrollo: true })).toContain("'unsafe-eval'");
  });
});

describe('construirCsp', () => {
  test('permite Supabase por HTTPS y por WebSocket (chat en vivo)', () => {
    const conexiones = directiva(construirCsp(base), 'connect-src');
    expect(conexiones).toContain('https://proyecto.supabase.co');
    expect(conexiones).toContain('wss://proyecto.supabase.co');
  });

  test('permite enviar el formulario de pago a Transbank', () => {
    const destinos = directiva(construirCsp(base), 'form-action');
    expect(destinos).toContain('https://webpay3g.transbank.cl');
    expect(destinos).toContain('https://webpay3gint.transbank.cl');
  });

  test('los orígenes de analítica solo aparecen si GA4 está configurado', () => {
    expect(construirCsp(base)).not.toMatch(/google-analytics|googletagmanager/);
    const con = construirCsp({ ...base, scriptSrc: scripts.base({ analitica: true }), analitica: true });
    expect(directiva(con, 'script-src')).toContain('https://www.googletagmanager.com');
    expect(directiva(con, 'connect-src')).toContain('https://*.google-analytics.com');
  });

  test('solo carga imágenes propias, de Supabase, del mapa y de los ejemplos', () => {
    const propios = ["'self'", 'data:', 'blob:', 'https://proyecto.supabase.co'];
    const imagenes = (extra) => directiva(construirCsp({ ...base, ...extra }), 'img-src');
    expect(imagenes()).toEqual([...propios, 'https://server.arcgisonline.com', 'https://images.unsplash.com']);
    expect(imagenes({ teselas: 'https://{s}.mapas.test/{z}/{x}/{y}.png' })).toContain('https://*.mapas.test');
  });

  test('ignora URLs de microservicios vacías o mal escritas', () => {
    const conexiones = directiva(
      construirCsp({ ...base, microservicios: [undefined, '', 'no-es-url', 'https://ms.example.com/api/v1'] }),
      'connect-src',
    );
    expect(conexiones).toContain('https://ms.example.com');
    expect(conexiones.join(' ')).not.toMatch(/undefined|null|no-es-url/);
  });

  test('solo fuerza HTTPS cuando el sitio se sirve por HTTPS', () => {
    expect(construirCsp(base)).toContain('upgrade-insecure-requests');
    expect(construirCsp({ ...base, https: false })).not.toContain('upgrade-insecure-requests');
  });
});

describe('huellas de las páginas estáticas', () => {
  const pagina =
    '<!DOCTYPE html><html><head><meta charSet="utf-8"/>' +
    '<script type="application/ld+json">{"@type":"WebSite"}</script></head><body>' +
    '<script src="/_next/static/chunks/a.js" async=""></script>' +
    '<script>self.__next_f.push([1,"ñandú"])</script>' +
    '<script>self.__next_f.push([1,"ñandú"])</script></body></html>';

  test('cubre los scripts en línea ejecutables y nada más', () => {
    expect(huellasDe(pagina)).toEqual([sha256('self.__next_f.push([1,"ñandú"])')]);
  });

  test('la CSP queda antes que cualquier script y sin unsafe-inline', () => {
    const html = agregarCsp(pagina);
    expect(html.indexOf('http-equiv="Content-Security-Policy"')).toBeLessThan(html.indexOf('<script'));
    expect(html.match(/content="(script-src[^"]*)"/)[1]).not.toContain('unsafe-inline');
  });

  test('aplicarla dos veces no la duplica', () => {
    expect(agregarCsp(agregarCsp(pagina))).toBe(agregarCsp(pagina));
  });

  test('avisa si la página no tiene <head>', () => {
    expect(() => agregarCsp('<html></html>')).toThrow(/head/);
  });

  describe('al compilar', () => {
    let distDir;
    const compilar = (plataforma, prerenders = []) => {
      jest.resetModules();
      if (plataforma) process.env.NEXT_ADAPTER_PATH = plataforma;
      else delete process.env.NEXT_ADAPTER_PATH;
      jest.spyOn(console, 'log').mockImplementation(() => {});
      return require('../scripts/adaptador-csp.mjs').default.onBuildComplete({ distDir, outputs: { prerenders } });
    };

    beforeEach(async () => {
      distDir = await mkdtemp(path.join(tmpdir(), 'csp-'));
      await mkdir(path.join(distDir, 'server', 'app', 'cuenta'), { recursive: true });
    });
    afterEach(async () => {
      delete process.env.NEXT_ADAPTER_PATH;
      jest.restoreAllMocks();
      await rm(distDir, { recursive: true });
    });

    test('las páginas ya van protegidas cuando la plataforma las empaqueta', async () => {
      const archivo = path.join(distDir, 'server', 'app', 'cuenta', 'datos.html');
      await writeFile(archivo, pagina);
      const vercel = path.join(distDir, 'vercel.js');
      await writeFile(vercel, `module.exports = {
        name: 'Vercel',
        async onBuildComplete({ outputs }) {
          const [{ fallback, htmlSize }] = outputs.prerenders;
          const html = await require('node:fs').promises.readFile(fallback.filePath, 'utf8');
          await require('node:fs').promises.writeFile(${JSON.stringify(path.join(distDir, 'empaquetado.json'))}, JSON.stringify({ html, htmlSize }));
        },
      };`);
      await compilar(vercel, [{ htmlSize: Buffer.byteLength(pagina), fallback: { filePath: archivo } }]);
      const { html, htmlSize } = JSON.parse(await readFile(path.join(distDir, 'empaquetado.json'), 'utf8'));
      expect(html).toBe(agregarCsp(pagina));
      expect(htmlSize).toBe(Buffer.byteLength(html));
    });

    test('sin plataforma también las protege, y sin páginas falla en vez de callar', async () => {
      await expect(compilar()).rejects.toThrow(/No hay páginas estáticas/);
      const archivo = path.join(distDir, 'server', 'app', 'index.html');
      await writeFile(archivo, pagina);
      await compilar();
      expect(await readFile(archivo, 'utf8')).toBe(agregarCsp(pagina));
    });
  });
});
