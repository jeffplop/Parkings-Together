import { Suspense } from 'react';
import MisReservas from '../../src/components/reservas/MisReservas';

export const metadata = { title: 'Mis reservas', robots: { index: false } };

export default function PaginaReservas() {
  return (
    <Suspense>
      <MisReservas />
    </Suspense>
  );
}
