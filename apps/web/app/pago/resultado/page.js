import { Suspense } from 'react';
import ResultadoPago from '../../../src/components/reservas/ResultadoPago';

export const metadata = { title: 'Resultado del pago', robots: { index: false } };

export default function PaginaResultadoPago() {
  return (
    <Suspense>
      <ResultadoPago />
    </Suspense>
  );
}
