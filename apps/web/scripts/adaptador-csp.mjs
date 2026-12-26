// Next llama a este archivo al terminar de compilar (adapterPath en next.config.mjs).
//
// Next inserta scripts en línea en cada página estática. Aquí cada una recibe una CSP
// que solo permite esos scripts: si alguien lograra inyectar otro, el navegador no lo
// ejecutaría. Así siguen siendo estáticas, y rápidas, sin depender de 'unsafe-inline'.
//
// Vercel trae su propio adaptador (NEXT_ADAPTER_PATH), que copia las páginas dentro de
// `next build`: después ya es tarde. Por eso este va primero y luego le pasa el trabajo.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { agregarCsp } from '../src/lib/cspHuellas.mjs';

const ruta = process.env.NEXT_ADAPTER_PATH;
const modulo = ruta ? createRequire(ruta)(ruta) : {};
const plataforma = modulo.default ?? modulo;

const adaptador = {
  ...plataforma,
  name: plataforma.name ?? 'CSP',
  async onBuildComplete(contexto) {
    const raiz = path.join(contexto.distDir, 'server');
    const paginas = (await readdir(raiz, { recursive: true })).filter((f) => f.endsWith('.html'));
    if (!paginas.length) throw new Error(`No hay páginas estáticas en ${raiz}.`);

    const opciones = { analitica: Boolean(process.env.NEXT_PUBLIC_GA_ID) };
    const peso = new Map();
    await Promise.all(
      paginas.map(async (pagina) => {
        const archivo = path.join(raiz, pagina);
        const html = agregarCsp(await readFile(archivo, 'utf8'), opciones);
        await writeFile(archivo, html);
        peso.set(archivo, Buffer.byteLength(html));
      }),
    );
    for (const salida of contexto.outputs.prerenders) {
      if (salida.htmlSize !== undefined) salida.htmlSize = peso.get(salida.fallback?.filePath) ?? salida.htmlSize;
    }
    console.log(`CSP con huellas agregada a ${paginas.length} páginas estáticas.`);
    await plataforma.onBuildComplete?.(contexto);
  },
};

export default adaptador;
