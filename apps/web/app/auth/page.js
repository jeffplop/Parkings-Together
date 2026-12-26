import { Suspense } from 'react';
import Acceso from '../../src/components/acceso/Acceso';

export const metadata = {
  title: 'Ingresar o crear una cuenta',
  description: 'Entra a tu cuenta para reservar estacionamientos por hora o publicar el tuyo.',
  alternates: { canonical: '/auth' },
};

export default function PaginaAcceso() {
  return (
    <Suspense>
      <Acceso />
    </Suspense>
  );
}
