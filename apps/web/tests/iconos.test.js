/** @jest-environment node */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { iconosUsados } from '../scripts/iconosUsados.mjs';

const raiz = path.join(__dirname, '..');

test('todos los íconos que usa el código están en src/iconos (si falla: npm run iconos -w web)', async () => {
  const css = await readFile(path.join(raiz, 'src/iconos/iconos.css'), 'utf8');
  const usados = await iconosUsados(raiz);
  expect(usados.length).toBeGreaterThan(50);
  expect(usados.filter((nombre) => !css.includes(`.${nombre}::before`))).toEqual([]);
}, 30_000); // lee todo el código: con el disco ocupado pasa de los 5 segundos
