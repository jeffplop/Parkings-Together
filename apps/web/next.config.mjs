import { fileURLToPath } from 'node:url';
import { construirCsp, scripts } from './src/lib/csp.mjs';

const desarrollo = process.env.NODE_ENV === 'development';
const analitica = Boolean(process.env.NEXT_PUBLIC_GA_ID);

// Política base para todo el sitio. Las páginas estáticas la endurecen con huellas
// (scripts/adaptador-csp.mjs) y las dinámicas con un nonce (middleware.js).
const cspBase = construirCsp({
  scriptSrc: scripts.base({ desarrollo, analitica }),
  desarrollo,
  https: Boolean(process.env.VERCEL),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  microservicios: [
    process.env.NEXT_PUBLIC_MS_AUTH_URL,
    process.env.NEXT_PUBLIC_MS_MAPAS_URL,
    process.env.NEXT_PUBLIC_MS_RESERVAS_URL,
  ],
  teselas: process.env.NEXT_PUBLIC_MAP_TILES_URL,
  analitica,
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  adapterPath: fileURLToPath(new URL('./scripts/adaptador-csp.mjs', import.meta.url)),
  // Pone el título y la descripción en el <head> para todos, no solo para los buscadores que
  // Next reconoce: también los leen los que arman la vista previa de un enlace.
  htmlLimitedBots: /.*/,
  // El web consume @parkings/supabase-db desde sus route handlers de mismo origen
  // (app/api), por lo que debe transpilar el paquete del workspace.
  transpilePackages: ["@parkings/supabase-db"],
  // Para avisar en pantalla que todavía no se cobra dinero real.
  env: { NEXT_PUBLIC_WEBPAY_PRUEBA: process.env.TBK_ENV === 'production' ? '' : 'si' },
  // Cabeceras de seguridad. Vercel ya añade Strict-Transport-Security (HSTS).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: cspBase },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=()" },
        ],
      },
    ];
  },
  async rewrites() {
    const authUrl = process.env.NEXT_PUBLIC_MS_AUTH_URL;
    const mapasUrl = process.env.NEXT_PUBLIC_MS_MAPAS_URL;
    const reservasUrl = process.env.NEXT_PUBLIC_MS_RESERVAS_URL;
    if (process.env.NODE_ENV === "development") return [];
    if (!authUrl || !mapasUrl || !reservasUrl) return [];
    return [
      { source: "/api/auth/:path*", destination: authUrl + "/auth/:path*" },
      { source: "/api/mapas/:path*", destination: mapasUrl + "/search/:path*" },
      { source: "/api/reservas/:path*", destination: reservasUrl + "/reserve/:path*" },
    ];
  },
};

export default nextConfig;
