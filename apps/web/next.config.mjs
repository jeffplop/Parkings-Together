/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // El web consume @parkings/supabase-db desde sus route handlers de mismo origen
  // (app/api), por lo que debe transpilar el paquete del workspace.
  transpilePackages: ["@parkings/supabase-db"],
  // Cabeceras de seguridad de base. Vercel ya añade Strict-Transport-Security (HSTS).
  //
  // Content-Security-Policy: se aplica un subconjunto SEGURO y no disruptivo. No se
  // fija `default-src`/`script-src`/`style-src` porque la app usa estilos inline
  // (styled-jsx) y CDNs (Google Fonts, Font Awesome, tiles de mapa), y restringirlos
  // rompería la UI (una CSP con nonce para scripts queda como mejora futura). En
  // cambio, sí se endurecen directivas que no dependen de esos recursos y aportan
  // protección real: sin plugins (object-src), sin secuestro de <base> (base-uri),
  // anti-clickjacking (frame-ancestors) y forzado de HTTPS (upgrade-insecure-requests).
  async headers() {
    const csp = [
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'self'",
      "upgrade-insecure-requests",
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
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
