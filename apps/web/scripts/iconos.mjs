// Genera src/iconos/ con los íconos de Font Awesome Free que el código usa, y nada más.
// La hoja completa pesa 74 KB y su tipografía 158 KB; el subconjunto, una fracción.
//
//   npm run iconos      después de usar un ícono nuevo (tests/iconos.test.js avisa si falta)

import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import { iconosUsados } from './iconosUsados.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const salida = path.join(raiz, 'src', 'iconos');
const paquete = path.dirname(createRequire(import.meta.url).resolve('@fortawesome/fontawesome-free/package.json'));
const leer = (archivo, codificacion) => readFile(path.join(paquete, archivo), codificacion);

const { version } = JSON.parse(await leer('package.json', 'utf8'));
const catalogo = new Map();
for (const [nombre, icono] of Object.entries(JSON.parse(await leer('metadata/icon-families.json', 'utf8')))) {
  const datos = { codigo: icono.unicode, estilos: icono.familyStylesByLicense.free.map((f) => f.style) };
  for (const n of [nombre, ...(icono.aliases?.names ?? [])]) catalogo.set(`fa-${n}`, datos);
}

const usados = await iconosUsados(raiz);
const desconocidos = usados.filter((n) => !catalogo.get(n)?.estilos.some((e) => e === 'solid' || e === 'regular'));
if (desconocidos.length) throw new Error(`No están en la versión gratuita de Font Awesome: ${desconocidos.join(', ')}`);

const PESOS = { solid: 900, regular: 400 };
for (const [estilo, peso] of Object.entries(PESOS)) {
  const codigos = usados.map((n) => catalogo.get(n)).filter((i) => i.estilos.includes(estilo)).map((i) => String.fromCodePoint(Number.parseInt(i.codigo, 16)));
  const fuente = await subsetFont(await leer(`webfonts/fa-${estilo}-${peso}.ttf`), codigos.join(''), { targetFormat: 'woff2' });
  await writeFile(path.join(salida, `${estilo}.woff2`), fuente);
  console.log(`${estilo}.woff2: ${codigos.length} íconos, ${(fuente.length / 1024).toFixed(1)} KB`);
}

const cara = ([estilo, peso]) =>
  `@font-face { font-family: 'Iconos'; font-weight: ${peso}; font-display: block; src: url('./${estilo}.woff2') format('woff2'); }`;
const css = `/* Generado por scripts/iconos.mjs: no editar a mano. Para agregar íconos: npm run iconos.
   Subconjunto de Font Awesome Free ${version}, de Fonticons, Inc. (https://fontawesome.com/license/free):
   íconos CC BY 4.0, tipografías SIL OFL 1.1, código MIT. */
${Object.entries(PESOS).map(cara).join('\n')}
.fa-solid, .fa-regular { display: inline-block; font-family: 'Iconos', sans-serif; font-style: normal; font-weight: 900; line-height: 1; text-rendering: auto; -webkit-font-smoothing: antialiased; }
.fa-regular { font-weight: 400; }
.fa-spin { animation: fa-spin 1.2s linear infinite; }
@keyframes fa-spin { to { transform: rotate(360deg); } }
${usados.map((n) => `.${n}::before { content: '\\${catalogo.get(n).codigo}'; }`).join('\n')}
`;
await writeFile(path.join(salida, 'iconos.css'), css);
console.log(`iconos.css: ${usados.length} clases, ${(css.length / 1024).toFixed(1)} KB`);
