// Busca en el código los íconos de Font Awesome que usa el sitio (clases `fa-…`).
// Los nombres deben escribirse completos: `fa-chevron-${lado}` no se puede encontrar.

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const MODIFICADORES = new Set(['fa-solid', 'fa-regular', 'fa-spin']);

/** @param {string} raiz Carpeta de la aplicación (apps/web). @returns {Promise<string[]>} */
export async function iconosUsados(raiz) {
  const nombres = new Set();
  for (const carpeta of ['app', 'src']) {
    const archivos = await readdir(path.join(raiz, carpeta), { recursive: true });
    for (const archivo of archivos.filter((a) => a.endsWith('.js'))) {
      const texto = await readFile(path.join(raiz, carpeta, archivo), 'utf8');
      for (const [nombre] of texto.matchAll(/\bfa-[a-z0-9]+(?:-[a-z0-9]+)*\b(?!-)/g)) nombres.add(nombre);
    }
  }
  return [...nombres].filter((n) => !MODIFICADORES.has(n)).sort((a, b) => (a < b ? -1 : 1));
}
