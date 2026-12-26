import MapaCliente from '../../src/components/mapa/MapaCliente';

export const metadata = {
  title: 'Mapa de estacionamientos en Chile',
  description:
    'Compara estacionamientos cerca de tu destino: precio por toda tu estadía, minutos a pie, plazas libres y acceso para movilidad reducida.',
  alternates: { canonical: '/mapa' },
};

export default function PaginaMapa() {
  return <MapaCliente />;
}
