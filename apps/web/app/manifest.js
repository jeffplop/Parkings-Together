import { NOMBRE } from '../src/lib/sitio';

/** Para instalar el sitio como aplicación. Los PNG salen de public/favicon.svg. */
export default function manifest() {
  return {
    id: '/',
    name: NOMBRE,
    short_name: 'Parkings',
    description: 'Reserva estacionamiento por hora cerca de donde vas, o arrienda el tuyo.',
    lang: 'es-CL',
    start_url: '/',
    display: 'standalone',
    background_color: '#020617',
    theme_color: '#020617',
    categories: ['travel', 'navigation', 'utilities'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Buscar estacionamiento', url: '/mapa' },
      { name: 'Mis reservas', url: '/reservas' },
    ],
  };
}
