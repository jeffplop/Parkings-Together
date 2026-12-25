import { test, expect, abrir } from './apoyo';
import { API } from './datos.mjs';

// Los recorridos por los que existe el sitio, de punta a punta en la pantalla. Lo que hace el
// servidor con cada pedido se prueba en tests/.

const enviados = (servidor, ruta) => servidor.pedidos.filter((p) => p.ruta === ruta).map((p) => p.cuerpo);

test.describe('conductor', () => {
  test.use({ sesion: true });

  test('reserva una plaza y elige pagar al llegar', async ({ page, servidor }) => {
    await abrir(page, '/mapa?id=1&reservar=1');
    const dialogo = page.getByRole('dialog');
    await dialogo.getByRole('button', { name: 'Ver plazas libres' }).click();
    await expect(dialogo.getByRole('button', { name: 'Plaza A1, reservada' })).toBeDisabled();
    await dialogo.getByRole('button', { name: 'Plaza A2, libre' }).click();
    await dialogo.getByRole('button', { name: 'Seguir con la A2' }).click();
    await expect(dialogo.getByLabel('Patente del vehículo')).toHaveValue('ABCD12');
    await dialogo.getByLabel('efectivo').check();
    await dialogo.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(dialogo.getByRole('heading', { name: 'Reserva enviada' })).toBeVisible();
    await expect(dialogo).toContainText('Pagas al llegar$1.500');

    const [reserva] = enviados(servidor, 'POST /api/reservas/reserve');
    expect(reserva).toMatchObject({ parking_id: 1, spot_label: 'A2', patente: 'ABCD12' });
    expect(Date.parse(reserva.fecha_fin) - Date.parse(reserva.fecha_inicio)).toBe(3_600_000);
    expect(enviados(servidor, 'POST /api/pagos')).toEqual([{ reserva_id: expect.any(String), provider: 'efectivo' }]);
  });

  test('si le ganan la plaza, vuelve a elegir sin perder el horario', async ({ page, servidor }) => {
    await abrir(page, '/mapa?id=1&reservar=1');
    const dialogo = page.getByRole('dialog');
    await dialogo.getByRole('button', { name: '2 h', exact: true }).click();
    await dialogo.getByRole('button', { name: 'Ver plazas libres' }).click();
    await dialogo.getByRole('button', { name: 'Plaza A2, libre' }).click();
    servidor.api['POST /api/mapas/locks'] = () => ({ success: false, error: 'Otra persona está reservando la plaza A2.' });
    await dialogo.getByRole('button', { name: 'Seguir con la A2' }).click();
    await expect(dialogo.getByText('Otra persona está reservando la plaza A2.')).toBeVisible();
    await dialogo.getByRole('button', { name: 'Volver' }).click();
    await expect(dialogo.getByRole('button', { name: '2 h', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('antes de cancelar sabe qué pasa con su dinero', async ({ page, servidor }) => {
    await abrir(page, '/reservas');
    await page.getByRole('button', { name: 'Cancelar', exact: true }).first().click();
    const dialogo = page.getByRole('dialog');
    await expect(dialogo).toContainText('Te devolveremos $3.000 al mismo medio de pago.');
    expect(enviados(servidor, 'PATCH /api/reservas/manage')).toEqual([]);
    await dialogo.getByRole('button', { name: 'Sí, cancelar' }).click();
    await expect(page.getByText('Reserva cancelada. Se devolvieron $3.000.')).toBeVisible();
    expect(enviados(servidor, 'PATCH /api/reservas/manage')).toEqual([expect.objectContaining({ action: 'cancelar' })]);
  });
});

test.describe('anfitrión', () => {
  test.use({ sesion: true });

  test('publica un lugar', async ({ page, servidor }) => {
    await abrir(page, '/dashboard?publicar=1');
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(page.getByText('Falta marcar la ubicación en el mapa.')).toBeVisible();
    await expect(page.getByLabel('Dirección')).toBeFocused();

    await page.getByLabel('Dirección').fill('Los Leones 200');
    await page.getByRole('button', { name: 'Ubicar en el mapa' }).click();
    await expect(page.getByLabel('Comuna')).toHaveValue('Providencia');
    await page.getByLabel('Nombre').fill('Patio de Ana');
    await page.getByLabel('Plazas', { exact: true }).fill('2');
    await page.getByRole('button', { name: 'Sugerir precio' }).click();
    await expect(page.getByLabel('Precio por hora')).toHaveValue('1700');
    const unaHora = page.getByRole('row', { name: '1 hora' });
    await expect(unaHora.getByRole('cell')).toHaveText(['$1.700', '$1.445']); // menos 15 % de comisión
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();

    await expect(page.getByText('Tu lugar ya está publicado.')).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard\?como=anfitrion$/);
    const [lugar] = enviados(servidor, 'POST /api/mapas/search');
    expect(lugar).toMatchObject({ nombre: 'Patio de Ana', direccion: 'Los Leones 200', comuna: 'Providencia', lat: -33.4215, lng: -70.6085, totalSpots: '2', precioHora: '1700' });
  });

  test('confirma una reserva que le hicieron', async ({ page, servidor }) => {
    await abrir(page, '/reservas?recibidas=1');
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect.poll(() => enviados(servidor, 'PATCH /api/reservas/manage')).toEqual([expect.objectContaining({ action: 'confirmar' })]);
  });
});

test.describe('visitante', () => {
  test('para reservar se le pide una cuenta, y vuelve a donde iba', async ({ page, servidor }) => {
    for (const ruta of ['GET /api/mapas/search', 'GET /api/reservas/plazas']) servidor.api[ruta] = API[ruta];
    await abrir(page, '/mapa?id=1&reservar=1');
    const dialogo = page.getByRole('dialog');
    await dialogo.getByRole('button', { name: 'Ver plazas libres' }).click();
    await dialogo.getByRole('button', { name: 'Plaza A2, libre' }).click();
    await dialogo.getByRole('button', { name: 'Seguir con la A2' }).click();
    await expect(page).toHaveURL(/\/auth\?redirectTo=%2Fmapa%3Fid%3D1%26reservar%3D1$/);
  });

  test('no crea la cuenta sin aceptar los términos', async ({ page, servidor }) => {
    await abrir(page, '/auth?modo=registro');
    await page.getByLabel('Nombre').fill('Rocío');
    await page.getByLabel('Apellido').fill('Muñoz');
    await page.getByLabel('Correo').fill('rocio@example.com');
    await page.getByRole('textbox', { name: 'Contraseña' }).fill('Clave-Segura-9');
    await page.getByRole('button', { name: 'Crear cuenta' }).click();
    await expect(page.getByRole('checkbox', { name: /Acepto los términos/ })).toBeFocused();
    expect(servidor.pedidos).toEqual([]);
  });

  // El estado de un estacionamiento que no existe es 200 por app/loading.js: Next empieza a
  // responder antes de saberlo. Por eso importa que lleve `noindex`.
  test('una dirección que no existe lo dice y no se indexa', async ({ page }) => {
    for (const ruta of ['/no-existe', '/estacionamiento/999999', '/estacionamiento/abc']) {
      await page.goto(ruta);
      await expect(page.getByRole('heading', { level: 1 }), ruta).toHaveText(/no encontramos/i);
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
    }
  });

  test('la ficha publica precio y nota para los buscadores, sin la dirección', async ({ request }) => {
    const html = await (await request.get('/estacionamiento/1')).text();
    const ficha = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>(\{"@context":"https:\/\/schema.org","@type":"ParkingFacility".*?)<\/script>/)[1]);
    expect(ficha).toMatchObject({ name: 'Casa con patio techado', aggregateRating: { ratingValue: 4.5, reviewCount: 2 } });
    expect(html).not.toMatch(/Los Aromos|Pérez/);
  });
});

test('no se mide nada sin permiso, y al retirarlo se borran las cookies', async ({ page, context, servidor }) => {
  const medicion = () => [...servidor.externos].filter((sitio) => /google/.test(sitio));
  await abrir(page, '/privacidad');
  await page.waitForLoadState('networkidle');
  expect(medicion()).toEqual([]);

  await page.getByRole('region', { name: 'Medición de visitas' }).getByRole('button', { name: 'Aceptar' }).click();
  await expect.poll(medicion).toEqual(['www.googletagmanager.com']);
  await page.evaluate(() => { document.cookie = '_ga=GA1.1.1; path=/'; });
  await page.getByRole('button', { name: 'Dejar de medir mis visitas' }).click();
  expect(await context.cookies()).toEqual([]);

  servidor.externos.clear();
  await abrir(page, '/terminos');
  await page.waitForLoadState('networkidle');
  expect(medicion()).toEqual([]);
});
