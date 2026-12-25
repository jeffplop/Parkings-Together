import { SITIO } from '../src/lib/sitio';

/**
 * Las páginas privadas no se bloquean aquí: llevan `noindex`, y para leerlo el buscador
 * tiene que poder entrar. De la API solo hacen falta los datos que dibujan el mapa.
 */
export default function robots() {
  return {
    rules: { userAgent: '*', allow: ['/', '/api/mapas/search', '/api/resenas'], disallow: '/api/' },
    sitemap: `${SITIO}/sitemap.xml`,
  };
}
