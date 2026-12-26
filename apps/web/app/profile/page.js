import { Suspense } from 'react';
import Perfil from '../../src/components/cuenta/Perfil';

export const metadata = { title: 'Mi perfil', robots: { index: false } };

export default function PaginaPerfil() {
  return (
    <Suspense>
      <Perfil />
    </Suspense>
  );
}
