// Calcula las huellas (SHA-256) de los scripts en línea de una página y le agrega
// una CSP que solo permite esos scripts. Solo se usa en el build, nunca en el
// navegador: ver scripts/adaptador-csp.mjs.

import { createHash } from 'node:crypto';
import { scripts } from './csp.mjs';

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const META = /<meta http-equiv="Content-Security-Policy"[^>]*>/gi;
const EJECUTABLE = /^(?:module|text\/javascript|application\/javascript)?$/i;

/** SHA-256 en base64 de cada script en línea ejecutable, sin repetir. */
export function huellasDe(html) {
  const huellas = new Set();
  for (const [, atributos, codigo] of html.matchAll(SCRIPT)) {
    if (/\ssrc\s*=/i.test(atributos)) continue;
    const tipo = atributos.match(/\stype\s*=\s*["']?([^"'\s>]*)/i)?.[1] ?? '';
    if (!EJECUTABLE.test(tipo)) continue; // p. ej. application/ld+json: son datos
    huellas.add(createHash('sha256').update(codigo, 'utf8').digest('base64'));
  }
  return [...huellas];
}

/** Devuelve la página con su CSP. Se puede aplicar más de una vez sin duplicarla. */
export function agregarCsp(html, opciones) {
  const limpio = html.replace(META, '');
  if (!limpio.includes('<head>')) throw new Error('La página no tiene <head>.');
  const politica = `script-src ${scripts.huellas(huellasDe(limpio), opciones).join(' ')}`;
  // Va primero en <head>: una CSP en <meta> solo rige desde donde aparece.
  return limpio.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${politica}">`);
}
