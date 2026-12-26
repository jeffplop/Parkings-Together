// Reemplaza a Supabase para las páginas que arma el servidor. Responde lecturas con los datos
// de datos.mjs; de los filtros solo entiende la igualdad. Lo inicia playwright.config.js.

import { createServer } from 'node:http';
import { RPC, TABLAS } from './datos.mjs';

const responder = (res, estado, cuerpo) => res.writeHead(estado, { 'content-type': 'application/json' }).end(JSON.stringify(cuerpo));

createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const [, esRpc, nombre] = pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)$/) ?? [];
  let filas = (esRpc ? RPC : TABLAS)[nombre] ?? [];
  if (!esRpc) {
    for (const [columna, valor] of searchParams) {
      if (valor.startsWith('eq.')) filas = filas.filter((fila) => String(fila[columna]) === valor.slice(3));
    }
  }
  if (!req.headers.accept?.includes('vnd.pgrst.object')) return responder(res, 200, filas);
  return filas[0] ? responder(res, 200, filas[0]) : responder(res, 406, { code: 'PGRST116', message: 'Sin filas' });
}).listen(process.env.PORT);
