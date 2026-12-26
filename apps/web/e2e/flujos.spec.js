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

  test('si cancela con un pago a medio hacer, no se le promete una devolución', async ({ page, servidor }) => {
    servidor.api['PATCH /api/reservas/manage'] = () => ({ success: true, reserva: {}, devolucion: 'pendiente' });
    await abrir(page, '/reservas');
    await page.getByRole('button', { name: 'Cancelar', exact: true }).nth(1).click(); // la que no está pagada
    await expect(page.getByRole('dialog')).toContainText('No hay ningún cobro hecho');
    await page.getByRole('button', { name: 'Sí, cancelar' }).click();
    await expect(page.getByText('Había un pago con tarjeta en curso: si se alcanzó a cobrar, se devuelve.')).toBeVisible();
  });
});

test.describe('conductor', () => {
  test.use({ sesion: true });

  test('si la reserva cambió mientras pagaba, no le ofrece pagar el precio de antes', async ({ page, servidor }) => {
    const responder = (estado, motivo) => {
      servidor.api['GET /api/pagos'] = () => ({ success: true, data: { estado, motivo, monto: 3000, proveedor: 'webpay', reserva_id: 'r' } });
      return abrir(page, '/pago/resultado?pago=p1');
    };
    await responder('failed', 'monto_cambiado');
    await expect(page.getByRole('status')).toContainText('La reserva cambió de precio mientras pagabas: el nuevo está en Mis reservas. No se cobró nada.');
    await expect(page.getByRole('button', { name: /^Pagar/ })).toHaveCount(0);

    await responder('expired', 'reserva_cancelada');
    await expect(page.getByRole('heading', { name: 'El pago no se hizo' })).toBeVisible();
    await responder('por_devolver', 'reserva_no_vigente');
    await expect(page.getByRole('heading', { name: 'Tenemos que devolverte este pago' })).toBeVisible();

    await responder('expired', 'vencido');
    await expect(page.getByRole('button', { name: 'Pagar $3.000 con Webpay' })).toBeVisible();
  });

  test('al mover el mapa puede buscar ahí, y al buscar otro lugar ya no', async ({ page }) => {
    await abrir(page, '/mapa');
    const mapa = page.getByRole('region', { name: 'Mapa de estacionamientos' });
    const buscarAqui = page.getByRole('button', { name: 'Buscar en esta zona' });
    await expect(mapa.getByText(/Casa con patio techado/)).toBeAttached();
    await expect(buscarAqui).toHaveCount(0);
    await mapa.focus();
    await expect(async () => { // mientras se anima, el mapa no atiende las teclas
      await page.keyboard.press('ArrowRight');
      await expect(buscarAqui).toBeVisible({ timeout: 400 });
    }).toPass({ timeout: 10_000 });

    await page.getByLabel('¿A dónde vas?').fill('Los Leones 200');
    await page.keyboard.press('Enter');
    await expect(buscarAqui).toHaveCount(0);

    await expect(async () => { // sin moverse, pero viendo mucho más de lo que se buscó
      await page.getByRole('button', { name: 'Alejar' }).click();
      await expect(buscarAqui).toBeVisible({ timeout: 400 });
    }).toPass({ timeout: 10_000 });
    await buscarAqui.click();
    await expect(buscarAqui).toHaveCount(0);
  });

  test('con dos dedos también puede buscar ahí, aunque se tome su tiempo', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'es un gesto del teléfono');
    await abrir(page, '/mapa');
    const mapa = page.getByRole('region', { name: 'Mapa de estacionamientos' });
    await expect(mapa.getByText(/Casa con patio techado/)).toBeAttached();
    const { x, y, width, height } = await mapa.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const dedos = (type, separacion) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: separacion ? [-1, 1].map((lado, id) => ({ id, x: x + width / 2 + lado * separacion, y: y + height / 2 })) : [],
    });
    await dedos('touchStart', 140);
    for (const separacion of [110, 80, 60, 45]) await dedos('touchMove', separacion);
    await page.waitForTimeout(1300); // más de lo que dura un gesto en Map.js
    await expect(page.getByRole('button', { name: 'Buscar en esta zona' })).toHaveCount(0);
    await dedos('touchEnd');
    await expect(page.getByRole('button', { name: 'Buscar en esta zona' })).toBeVisible();
  });

  test.describe('desde otro país', () => {
    test.use({ timezoneId: 'Europe/Madrid' });

    test('ve la reserva con la hora del estacionamiento', async ({ page }) => {
      await abrir(page, '/mapa?id=1&reservar=1');
      await expect(page.getByRole('dialog')).toContainText('Tu dispositivo no usa la hora del estacionamiento. Allá, la reserva es');
    });
  });
});

test.describe('anfitrión', () => {
  test.use({ sesion: true });

  test('si cambia la dirección y no la marca, se le avisa una vez', async ({ page, servidor }) => {
    servidor.api['PATCH /api/mapas/search'] = () => ({ success: true, data: {} });
    await abrir(page, '/dashboard?editar=1');
    await page.getByLabel('Dirección').fill('Los Leones 200');
    const guardar = page.getByRole('button', { name: 'Guardar cambios' });
    await guardar.click();
    await expect(page.getByText('Cambiaste la dirección y la marca sigue donde estaba.')).toBeVisible();
    await expect(page.getByLabel('Dirección')).toBeFocused();
    expect(enviados(servidor, 'PATCH /api/mapas/search')).toEqual([]);
    await guardar.click();
    await expect(page.getByText('Cambios guardados.')).toBeVisible();
    expect(enviados(servidor, 'PATCH /api/mapas/search')).toEqual([expect.objectContaining({ direccion: 'Los Leones 200' })]);
  });

  test('publica un lugar', async ({ page, servidor }) => {
    await abrir(page, '/dashboard?publicar=1');
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(page.getByText('Falta marcar la ubicación en el mapa.')).toBeVisible();
    await expect(page.getByLabel('Dirección')).toBeFocused();

    await page.getByLabel('Dirección').fill('Los Leones 200');
    await page.getByRole('button', { name: 'Ubicar en el mapa' }).click();
    await expect(page.getByLabel('Comuna')).toHaveValue('Providencia');
    await expect(page.getByText('Falta marcar la ubicación en el mapa.')).toHaveCount(0);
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
    await expect(page.getByText('Reserva confirmada.')).toBeVisible();
    expect(enviados(servidor, 'PATCH /api/reservas/manage')).toEqual([expect.objectContaining({ action: 'confirmar' })]);
  });

  test('si la reserva cambió de precio, el efectivo no se anota y el botón se pone al día', async ({ page, servidor }) => {
    await abrir(page, '/reservas?recibidas=1');
    const recibi = page.getByRole('button', { name: /^Recibí los/ });
    await expect(recibi).toHaveText('Recibí los $3.000');
    const { data, ...resto } = API['GET /api/reservas/manage'](new URLSearchParams('scope=arrendador'));
    servidor.api['GET /api/reservas/manage'] = () => ({ ...resto, data: data.map((r) => ({ ...r, precio_total: 6000 })) });
    servidor.api['PATCH /api/reservas/manage'] = () => ({ success: false, error: 'Esta reserva cambió: ahora vale $6.000.' });
    await recibi.click();
    await expect(page.getByText('Esta reserva cambió: ahora vale $6.000.')).toBeVisible();
    await expect(recibi).toHaveText('Recibí los $6.000');
    expect(enviados(servidor, 'PATCH /api/reservas/manage')).toEqual([expect.objectContaining({ action: 'cobrado', monto: 3000 })]);
  });

  test('si el auto recién llegó, sabe desde cuándo puede registrar la salida', async ({ page }) => {
    await abrir(page, '/reservas?recibidas=1');
    await expect(page.getByText('Podrás darla por terminada desde 15 minutos después de la hora de llegada.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Registrar salida' })).toHaveCount(1); // la que llegó hace rato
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
