// Precio de una estadía según las tarifas del estacionamiento. Funciones puras: las usan las
// pantallas, la API y las pruebas. sql/017 calcula lo mismo dentro de la base.
//
//  · Primero los días completos, después las horas y al final los minutos.
//  · Una fracción se paga en proporción. La Ley 19.496 (art. 15 A) prohíbe redondear hacia
//    arriba en los estacionamientos.
//  · Quedarse menos nunca cuesta más que el bloque completo: 23 horas no pasan de un día.

import { duracion, pesos } from './formato.js';

/** De mayor a menor: minutos que dura el bloque, campo con su tarifa, singular y plural. */
const BLOQUES = [
  [1440, 'price_per_day', 'día', 'días'],
  [60, 'precio_hora', 'hora', 'horas'],
  [1, 'price_per_minute', 'min', 'min'],
];

const sumar = (lineas) => lineas.reduce((total, l) => total + l.sub, 0);
/** 50 × 0,29 da 14,499999999999998 en JavaScript: sin el margen, no subiría a 15. */
const redondear = (monto) => Math.round(monto + 1e-6);

function desglosar(minutos, [[largo, precio, uno, varios], ...menores]) {
  const enteros = Math.floor(minutos / largo);
  const resto = minutos % largo;
  const lineas = enteros ? [{ label: `${enteros} ${enteros === 1 ? uno : varios}`, rate: `a ${pesos(precio)}`, sub: redondear(enteros * precio) }] : [];
  if (resto === 0) return lineas;
  if (menores.length === 0) return [...lineas, { label: duracion(resto), rate: 'en proporción', sub: redondear((resto * precio) / largo) }];
  const detalle = desglosar(resto, menores);
  return [...lineas, ...(sumar(detalle) > precio ? [{ label: duracion(resto), rate: `tope de 1 ${uno}`, sub: precio }] : detalle)];
}

/** Líneas de la cuenta: `label` (qué), `rate` (cómo se cobra) y `sub` (cuánto). Suman el total. */
export function calcBreakdown(days, hours, mins, parking) {
  const minutos = days * 1440 + hours * 60 + mins;
  const bloques = BLOQUES.map(([largo, campo, ...nombres]) => [largo, Number(parking[campo]) || 0, ...nombres]).filter(([, precio]) => precio > 0);
  return minutos > 0 && bloques.length > 0 ? desglosar(minutos, bloques) : [];
}

/** Precio total. Sin tarifas es gratis. */
export const calcTotal = (days, hours, mins, parking) => sumar(calcBreakdown(days, hours, mins, parking));
