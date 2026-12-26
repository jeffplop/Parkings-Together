// Dos pedidos a la vez, en todos los órdenes en que se pueden mezclar.
//
// Cada consulta a la base y cada llamada a Transbank es un paso. Aquí avanza un solo pedido por
// vez; en cada punto se prueba a seguir con uno y con el otro. Si se llega a un punto ya visto
// (los mismos datos guardados, y cada pedido leyó lo mismo), lo que sigue ya se probó: así se
// recorren todos los órdenes repitiendo muy pocos. Lo que un pedido hace en paralelo consigo
// mismo ocurre en el orden en que lo pidió.

import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

const enCurso = new AsyncLocalStorage();

/** Para `jest.useFakeTimers({ doNotFake: RELOJ })`: detiene la hora y nada más, y así cada orden se repite igual. */
export const RELOJ = ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'];

/** Hace `operacion` cuando le toca al pedido que la llama. Fuera de `cruzar`, enseguida. */
export async function paso(operacion) {
  const pedido = enCurso.getStore();
  if (pedido) await new Promise((seguir) => { pedido.espera.push(seguir); });
  const resultado = await operacion();
  pedido?.leyo.push(resultado);
  return resultado;
}

/** Resume un punto del recorrido, para recordar miles sin llenar la memoria. */
const huella = (punto) => createHash('sha256').update(JSON.stringify(punto)).digest('base64');

const respiro = () => new Promise((listo) => { setImmediate(listo); });

function empezar(tarea) {
  const pedido = { espera: [], pasos: 0, leyo: [], listo: false };
  const terminar = (respuesta) => Object.assign(pedido, { respuesta, listo: true });
  enCurso.run(pedido, tarea).then(terminar, terminar);
  return pedido;
}

/** Espera a que cada pedido termine o tenga un paso por dar. */
async function quietos(pedidos) {
  do await respiro(); while (pedidos.some((p) => !p.espera.length && !p.listo));
}

/**
 * @param {{ [nombre: string]: () => Promise<any> }} tareas  Los pedidos que ocurren a la vez.
 * @param {() => void} preparar  Deja todo como al principio.
 * @param {() => any} datos  Lo que hay guardado. Tiene que ser igual si se repite el orden.
 * @param {(respuestas: { [nombre: string]: any }) => string[]} revisar  Qué quedó mal.
 * @returns {Promise<{ finales: number, fallas: string[] }>}
 */
export async function cruzar(tareas, preparar, datos, revisar) {
  const nombres = Object.keys(tareas);
  const vistos = new Set();
  const porProbar = [[]];
  const fallas = new Set();
  let finales = 0;

  /** Sigue `inicio` y después el primero que pueda, anotando las otras ramas. */
  async function probar(inicio) {
    preparar();
    const pedidos = nombres.map((n) => empezar(tareas[n]));
    const orden = [];
    while (true) {
      await quietos(pedidos);
      const pueden = nombres.filter((_, i) => pedidos[i].espera.length);
      if (!pueden.length) {
        finales += 1;
        const respuestas = Object.fromEntries(nombres.map((n, i) => [n, pedidos[i].respuesta]));
        for (const mal of revisar(respuestas)) fallas.add(`${mal}. Orden: ${resumir(orden)}`);
        return;
      }
      if (orden.length >= inicio.length) {
        const punto = huella([datos(), pedidos.map((p) => [p.pasos, p.leyo])]);
        if (vistos.has(punto)) return;
        vistos.add(punto);
        porProbar.push(...pueden.slice(1).map((otro) => [...orden, otro]));
      }
      const quien = inicio[orden.length] ?? pueden[0];
      orden.push(quien);
      const pedido = pedidos[nombres.indexOf(quien)];
      pedido.pasos += 1;
      pedido.espera.shift()();
    }
  }

  while (porProbar.length) await probar(porProbar.pop());
  return { finales, fallas: [...fallas] };
}

/**
 * Corta un pedido después de cada uno de sus pasos, como si se cayera el servidor, y hace lo que viene `despues`.
 * Los demás parámetros son los de `cruzar`.
 * @returns {Promise<{ cortes: number, fallas: string[] }>}
 */
export async function cortar(tarea, preparar, despues, revisar) {
  const fallas = [];
  for (let cortes = 1; ; cortes += 1) {
    preparar();
    const pedido = empezar(tarea);
    for (let paso = 0; paso < cortes; paso += 1) {
      await quietos([pedido]);
      if (pedido.listo) return { cortes: cortes - 1, fallas };
      pedido.espera.shift()();
    }
    await quietos([pedido]); // lo que pidió alcanza a guardarse; lo que iba a pedir, no
    await despues();
    for (const mal of revisar()) fallas.push(`${mal}. Cortado tras ${cortes} pasos`);
  }
}

/** "alargar ×3, volver ×5, alargar ×2" */
function resumir(orden) {
  const tramos = [];
  for (const quien of orden) {
    if (tramos.at(-1)?.quien === quien) tramos.at(-1).pasos += 1;
    else tramos.push({ quien, pasos: 1 });
  }
  return tramos.map(({ quien, pasos }) => `${quien} ×${pasos}`).join(', ');
}
