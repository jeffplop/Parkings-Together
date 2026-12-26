import { Suspense } from 'react';
import VerificarReserva from '../../src/components/reservas/VerificarReserva';

export const metadata = { title: 'Verificar una reserva', robots: { index: false } };

export default function PaginaVerificar() {
  return (
    <Suspense>
      <VerificarReserva />
    </Suspense>
  );
}
