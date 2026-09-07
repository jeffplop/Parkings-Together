// Utilidades de seguridad transversales para los route handlers del BFF.
//
// Objetivos (endurecimiento OWASP):
//   • A05 — no filtrar detalles internos (stack, mensajes de Postgres) al cliente.
//   • A09 — dejar un registro estructurado de eventos de seguridad (401/403/429,
//     validaciones de acceso), que Vercel captura en sus logs para auditoría.
//
// El logging NUNCA debe hacer fallar una petición: todo va envuelto en try/catch.

import { NextResponse } from 'next/server';
import { clientIp } from './rateLimit';

function pathOf(request) {
  try {
    return new URL(request.url).pathname;
  } catch {
    return undefined;
  }
}

/**
 * Registra un evento de seguridad de forma estructurada (una línea JSON).
 * @param {Request} request  Petición entrante (para IP, método y ruta).
 * @param {string}  event    Tipo de evento: 'unauthenticated' | 'forbidden' |
 *                           'rate_limit' | 'invalid_token' | 'access_denied' …
 * @param {object}  detail   Contexto adicional NO sensible.
 */
export function logSecurityEvent(request, event, detail = {}) {
  try {
    console.warn(
      '[security]',
      JSON.stringify({
        ts: new Date().toISOString(),
        event,
        ip: clientIp(request),
        method: request?.method,
        path: pathOf(request),
        ...detail,
      }),
    );
  } catch {
    /* el registro jamás debe romper la request */
  }
}

/**
 * Respuesta 500 uniforme: registra el error real en el servidor y devuelve al
 * cliente un mensaje genérico (sin stack ni detalle interno).
 * @param {Request} request
 * @param {unknown} err     Error capturado (se loguea completo en servidor).
 * @param {object}  extra   Campos extra a incluir en el JSON (p. ej. { data: [] }).
 */
export function serverError(request, err, extra = {}) {
  try {
    console.error('[api:500]', pathOf(request), err?.message || err);
  } catch {
    console.error('[api:500]', err?.message || err);
  }
  return NextResponse.json(
    { success: false, error: 'Error interno del servidor.', ...extra },
    { status: 500 },
  );
}
