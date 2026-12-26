import MejorEvaluados from '../../src/components/ranking/MejorEvaluados';

export const metadata = {
  title: 'Estacionamientos mejor evaluados',
  description: 'Los estacionamientos con mejor nota según quienes ya reservaron ahí. Filtra por región, comuna, precio y tipo de vehículo.',
  alternates: { canonical: '/ranking' },
};

export default function PaginaMejorEvaluados() {
  return <MejorEvaluados />;
}
