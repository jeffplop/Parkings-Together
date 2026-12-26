import { Suspense } from 'react';
import Mensajes from '../../src/components/mensajes/Mensajes';

export const metadata = { title: 'Mensajes', robots: { index: false } };

export default function PaginaMensajes() {
  return (
    <Suspense>
      <Mensajes />
    </Suspense>
  );
}
