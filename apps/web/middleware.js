import { NextResponse } from 'next/server';
import { construirCsp, scripts } from './src/lib/csp.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// CSP con nonce para las páginas que se generan en cada visita.
//
// Las páginas estáticas NO pasan por aquí: llevan su CSP con huellas desde el
// build (scripts/adaptador-csp.mjs). Si algún día otra ruta deja de ser estática,
// súmala al `matcher`. Razones y alternativas en docs/adr/0003.
//
// Esto no protege rutas ni autoriza a nadie: la sesión vive en localStorage y la
// autorización la hace la base de datos con RLS (ver docs/adr/0001).
// ─────────────────────────────────────────────────────────────────────────────

export function middleware(request) {
  // En desarrollo basta la cabecera de next.config.mjs.
  if (process.env.NODE_ENV !== 'production') return NextResponse.next();

  const analitica = Boolean(process.env.NEXT_PUBLIC_GA_ID);
  const csp = construirCsp({
    scriptSrc: scripts.nonce(btoa(crypto.randomUUID()), { analitica }),
    https: request.nextUrl.protocol === 'https:',
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    microservicios: [
      process.env.NEXT_PUBLIC_MS_AUTH_URL,
      process.env.NEXT_PUBLIC_MS_MAPAS_URL,
      process.env.NEXT_PUBLIC_MS_RESERVAS_URL,
    ],
    teselas: process.env.NEXT_PUBLIC_MAP_TILES_URL,
    analitica,
  });

  // Next lee el nonce desde la CSP de la *petición* y lo pone en sus scripts.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = { matcher: ['/estacionamiento/:path*'] };
