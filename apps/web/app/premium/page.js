import Planes from '../../src/components/planes/Planes';
import { FAQ } from '../../src/lib/planes';
import { webpayIsProduction } from '../../src/lib/webpay';

export const metadata = {
  title: 'Planes y comisiones',
  description: 'Reservar es gratis para conductores. Los anfitriones publican sin costo fijo y pagan una comisión solo cuando reciben una reserva.',
  alternates: { canonical: '/premium' },
};

const PREGUNTAS = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});

export default function PaginaPlanes() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: PREGUNTAS }} />
      {/* Los planes de pago se pueden probar gratis hasta que Webpay cobre de verdad. */}
      <Planes demostracion={!webpayIsProduction()} />
    </>
  );
}
