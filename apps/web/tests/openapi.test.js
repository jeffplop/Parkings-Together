import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

// La descripción de la API (public/openapi.yaml) tiene que decir lo mismo que el código.

const WEB = path.join(__dirname, '..');

// Rutas que quedan en el código y nadie usa. No se describen: hay que eliminarlas.
const SIN_USO = ['/api/resenas/resumen'];

const enElCodigo = globSync('app/api/**/route.js', { cwd: WEB }).flatMap((archivo) => {
  const ruta = `/${path.posix.dirname(archivo.replaceAll('\\', '/')).replace(/^app\//, '')}`;
  const codigo = readFileSync(path.join(WEB, archivo), 'utf8');
  const metodos = [...codigo.matchAll(/^export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/gm)];
  return SIN_USO.includes(ruta) ? [] : metodos.map(([, metodo]) => `${metodo} ${ruta}`);
});

const descritas = [];
let actual = null;
for (const linea of readFileSync(path.join(WEB, 'public/openapi.yaml'), 'utf8').split(/\r?\n/)) {
  actual = linea.match(/^ {2}(\/api\/\S+):$/)?.[1] ?? (/^\S/.test(linea) ? null : actual);
  const metodo = linea.match(/^ {4}(get|post|put|patch|delete):$/)?.[1];
  if (actual && metodo) descritas.push(`${metodo.toUpperCase()} ${actual}`);
}

test('la descripción de la API tiene las mismas rutas y métodos que el código', () => {
  expect(enElCodigo.length).toBeGreaterThan(20);
  expect(descritas.sort()).toEqual(enElCodigo.sort());
});
