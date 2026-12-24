// Se ejecuta después de `next build` (ver "build" en package.json).
//
// Next inserta scripts en línea en cada página estática. Este paso agrega a cada
// una una CSP que solo permite esos scripts: si alguien lograra inyectar otro, el
// navegador no lo ejecutaría. Así las páginas siguen siendo estáticas (rápidas)
// sin depender de 'unsafe-inline'.
//
// Si este paso no corriera, el sitio seguiría funcionando con la cabecera base.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agregarCsp } from '../src/lib/cspHuellas.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.next', 'server', 'app');
const paginas = (await readdir(raiz, { recursive: true })).filter((f) => f.endsWith('.html'));
if (!paginas.length) throw new Error(`No hay páginas estáticas en ${raiz}. ¿Corrió "next build"?`);

const opciones = { analitica: Boolean(process.env.NEXT_PUBLIC_GA_ID) };
await Promise.all(
  paginas.map(async (pagina) => {
    const archivo = path.join(raiz, pagina);
    await writeFile(archivo, agregarCsp(await readFile(archivo, 'utf8'), opciones));
  }),
);
console.log(`CSP con huellas agregada a ${paginas.length} páginas estáticas.`);
