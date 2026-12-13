import { NextResponse } from 'next/server';

// ─────────────────────────────────────────────────────────────────────────────
// MIDDLEWARE — Content-Security-Policy con nonce (solo scripts)
//
// Protección de rutas: la sesión de Supabase vive en localStorage (no en
// cookies), por lo que el edge no puede conocer el estado de auth. La protección
// efectiva se hace en el cliente (cada página verifica getSession) y con las RLS
// de Postgres + el Bearer que exige cada /api/*. Por eso este middleware NO
// redirige: es passthrough para la autenticación.
//
// Lo que SÍ hace: aplicar la CSP.
//   • En PRODUCCIÓN añade `script-src 'self' 'nonce-<n>' 'strict-dynamic'`. Next
//     detecta el nonce en el header de la request y lo inyecta en sus scripts,
//     bloqueando cualquier script inyectado (XSS). Los <script type="ld+json">
//     no se ejecutan, así que no requieren nonce.
//   • A propósito NO se fija `default-src`/`img-src`/`connect-src`/`style-src`:
//     la app usa estilos inline (styled-jsx), tiles de mapa, Google Fonts, Font
//     Awesome, imágenes de Supabase y llamadas a varios orígenes; enumerarlos mal
//     rompería la UI. Se endurece el vector real (scripts) sin tocar el resto.
//   • En DESARROLLO no se fija `script-src` (el HMR de Turbopack necesita eval).
// ─────────────────────────────────────────────────────────────────────────────

export function middleware(request) {
  const directives = [
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "upgrade-insecure-requests",
  ];

  let nonce;
  if (process.env.NODE_ENV === 'production') {
    nonce = btoa(crypto.randomUUID());
    directives.unshift(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`);
  }
  const csp = directives.join('; ');

  const requestHeaders = new Headers(request.headers);
  if (nonce) requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Corre en páginas/documentos; excluye estáticos y archivos con extensión.
  matcher: [
    {
      source:
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|json|webmanifest)$).*)',
    },
  ],
};
