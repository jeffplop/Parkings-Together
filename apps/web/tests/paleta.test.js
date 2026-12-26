// La paleta vive en las variables de globals.css. Quien la cambie sabe aquí si algún texto
// deja de leerse: WCAG AA pide un contraste de 4,5:1.

import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', `file://${__dirname}/`), 'utf8');
const color = (nombre) => css.match(new RegExp(`--${nombre}: (#[0-9a-f]{6});`))[1];

function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

const FONDOS = ['fondo', 'hundido', 'superficie', 'superficie-viva', 'elevado'];
const TEXTOS = ['texto', 'texto-2', 'texto-3', 'azul-texto', 'azul-palido', 'ambar', 'ambar-texto', 'verde-texto', 'rojo-texto'];

test.each(FONDOS)('todo texto se lee sobre --%s', (fondo) => {
  const ilegibles = TEXTOS.filter((texto) => contraste(color(texto), color(fondo)) < 4.5);
  expect(ilegibles).toEqual([]);
});

test('los botones se leen', () => {
  expect(contraste('#ffffff', color('azul'))).toBeGreaterThanOrEqual(4.5);
  expect(contraste('#ffffff', color('azul-oscuro'))).toBeGreaterThanOrEqual(4.5);
  expect(contraste(color('tinta'), color('ambar'))).toBeGreaterThanOrEqual(4.5);
});
