import AxeBuilder from '@axe-core/playwright';
import { test, expect, abrir, saltos } from './apoyo';

// Revisión automática de WCAG 2.2 AA y buenas prácticas, y que nada se salga de la pantalla ni salte al cargar.

const NORMAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const PAGINAS = {
  'sin sesión': ['/', '/mapa', '/estacionamiento/1', '/estacionamiento/2', '/auth', '/auth?modo=registro', '/auth?modo=recuperar', '/premium', '/ranking', '/privacidad', '/terminos', '/no-existe'],
  'con sesión': [
    '/mapa?id=1', '/mapa?id=1&reservar=1', '/dashboard?como=conductor', '/dashboard?como=anfitrion', '/dashboard?publicar=1', '/dashboard?editar=2',
    '/reservas', '/reservas?recibidas=1', '/mensajes', '/mensajes?c=c1', '/profile', '/profile?tab=vehiculos', '/profile?tab=favoritos', '/profile?tab=cuenta',
    '/verificar?r=00000008-aaaa-4bbb-8ccc-000000000008', '/pago/resultado?pago=completed',
  ],
};

for (const [grupo, rutas] of Object.entries(PAGINAS)) {
  test.describe(grupo, () => {
    test.use({ sesion: grupo === 'con sesión' });
    for (const ruta of rutas) {
      test(ruta, async ({ page, servidor, fallas }) => {
        servidor.demora = 300; // para que se alcance a ver "Cargando…"
        await abrir(page, ruta);
        await page.waitForLoadState('networkidle');
        const { total, detalle } = await saltos(page);
        expect(total, detalle).toBeLessThan(0.1);
        await expect(page.locator('h1')).toHaveCount(1);

        const { violations } = await new AxeBuilder({ page }).withTags(NORMAS).analyze();
        expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)} ${n.any[0]?.message ?? ''}`))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        expect(fallas).toEqual([]);
      });
    }
  });
}
