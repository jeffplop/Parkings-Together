import { preconnect } from 'react-dom';
import MapaCliente from '../../src/components/mapa/MapaCliente';
import { MAP_TILES_URL } from '../../src/lib/mapTiles';

const teselas = MAP_TILES_URL.replace('{s}', 'a');

export const metadata = {
  title: 'Mapa de estacionamientos en Chile',
  description:
    'Compara estacionamientos cerca de tu destino: precio por toda tu estadía, minutos a pie, plazas libres y acceso para movilidad reducida.',
  alternates: { canonical: '/mapa' },
};

export default function PaginaMapa() {
  // Lo que más se demora es el mapa: se conecta desde ya con quien da las calles y con quien dice dónde estás.
  if (URL.canParse(teselas)) preconnect(new URL(teselas).origin);
  preconnect('https://get.geojs.io', { crossOrigin: 'anonymous' });
  return <MapaCliente />;
}
