// Decisión de la persona sobre Google Analytics. Sin NEXT_PUBLIC_GA_ID no se mide nada ni
// se pregunta nada.

import { useSyncExternalStore } from 'react';

export const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

const CLAVE = 'pt-cookie-consent';
const CAMBIO = 'consentimiento';

function leer() {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return 'rejected'; // No se podría recordar la respuesta: no se mide ni se insiste.
  }
}

function suscribir(avisar) {
  for (const evento of [CAMBIO, 'storage']) window.addEventListener(evento, avisar);
  return () => {
    for (const evento of [CAMBIO, 'storage']) window.removeEventListener(evento, avisar);
  };
}

/** 'accepted', 'rejected', null si falta responder o undefined si no se puede saber todavía. */
export const useConsentimiento = () => useSyncExternalStore(suscribir, leer, () => undefined);

/** Google guarda sus cookies en el dominio más corto que puede: se borran de todos. */
function borrarCookies() {
  const partes = window.location.hostname.split('.');
  const dominios = partes.map((_, i) => partes.slice(i).join('.'));
  for (const cookie of document.cookie.split('; ')) {
    const nombre = cookie.split('=')[0];
    if (!nombre.startsWith('_ga')) continue;
    for (const dominio of dominios) document.cookie = `${nombre}=; Max-Age=0; path=/; domain=${dominio}`;
  }
}

/** Guarda la decisión. Al rechazar, detiene la medición en curso y borra sus cookies. */
export function decidir(acepta) {
  localStorage.setItem(CLAVE, acepta ? 'accepted' : 'rejected');
  window[`ga-disable-${GA_ID}`] = !acepta;
  if (!acepta) borrarCookies();
  window.dispatchEvent(new Event(CAMBIO));
}
