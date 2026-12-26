let ip = 0;

/**
 * Llama a una ruta como lo haría el navegador. `como` es la persona con sesión (el token de
 * las pruebas es su id). Cada llamada usa otra IP, salvo que se indique, por los límites de uso.
 */
export async function llamar(ruta, { como, metodo = 'POST', cuerpo, query = '', desde } = {}) {
  const headers = { 'x-forwarded-for': desde ?? `10.0.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}` };
  if (como) headers.authorization = `Bearer ${como}`;
  const res = await ruta(new Request(`https://parkings.test/api${query}`, { method: metodo, headers, body: cuerpo && JSON.stringify(cuerpo) }));
  const datos = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  return { status: res.status, datos, destino: res.headers.get('location'), cabeceras: res.headers };
}
