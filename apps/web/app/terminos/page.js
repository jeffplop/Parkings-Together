import Link from 'next/link';

export const metadata = {
  title: 'Términos y Condiciones',
  description: 'Condiciones de uso de Parkings Together, la plataforma chilena de estacionamientos compartidos.',
  alternates: { canonical: '/terminos' },
};

export default function TerminosPage() {
  return (
    <main className="legal-wrap">
      <span className="legal-kicker">Legal</span>
      <h1>Términos y Condiciones</h1>
      <p className="legal-updated">Última actualización: diciembre de 2026</p>

      <div className="legal-note">
        Este documento es una plantilla de referencia. Antes de publicarlo en producción,
        conviene que lo revise un abogado para ajustarlo a tu operación real.
      </div>

      <p>
        Al usar <strong>Parkings Together</strong> aceptas estos Términos y Condiciones. Si no estás de acuerdo,
        por favor no utilices la plataforma.
      </p>

      <h2>1. Qué es Parkings Together</h2>
      <p>
        Parkings Together es un <strong>intermediario</strong> que conecta a conductores que buscan estacionamiento con
        propietarios que ofrecen su plaza. No somos dueños de los estacionamientos publicados ni prestamos directamente
        el servicio de aparcamiento: facilitamos el contacto, la reserva y el pago entre las partes.
      </p>

      <h2>2. Tu cuenta</h2>
      <ul>
        <li>Debes entregar información veraz y mantenerla actualizada.</li>
        <li>Eres responsable de la seguridad de tu cuenta y de la actividad que ocurra en ella.</li>
        <li>Debes ser mayor de 18 años.</li>
      </ul>

      <h2>3. Si publicas una plaza (arrendador)</h2>
      <ul>
        <li>Declaras que tienes derecho a arrendar el espacio que publicas.</li>
        <li>La información (ubicación, precio, horarios, disponibilidad) debe ser real y estar al día.</li>
        <li>Debes respetar las reservas confirmadas y mantener la plaza disponible en el horario reservado.</li>
      </ul>

      <h2>4. Si reservas una plaza (conductor)</h2>
      <ul>
        <li>Debes usar la plaza solo durante el horario reservado y conforme a las condiciones publicadas.</li>
        <li>Eres responsable de tu vehículo y de respetar las normas del lugar.</li>
      </ul>

      <h2>5. Pagos</h2>
      <p>
        Los pagos se procesan mediante Webpay (Transbank). El precio de cada plaza lo fija el propietario y se muestra
        antes de confirmar. Cualquier comisión de la plataforma, si aplica, se informará de forma clara.
      </p>

      <h2>6. Cancelaciones y reembolsos</h2>
      <p>
        Las condiciones de cancelación y reembolso se indican al momento de reservar. Te recomendamos revisarlas antes
        de confirmar.
      </p>

      <h2>7. Conducta prohibida</h2>
      <ul>
        <li>Publicar información falsa o plazas sobre las que no tienes derechos.</li>
        <li>Usar la plataforma para fines ilícitos o fraudulentos.</li>
        <li>Intentar vulnerar la seguridad del sitio o afectar su funcionamiento.</li>
      </ul>

      <h2>8. Responsabilidad</h2>
      <p>
        Al actuar como intermediario, Parkings Together no garantiza la conducta de los usuarios ni el estado de los
        estacionamientos. En la medida que la ley lo permita, no nos responsabilizamos por daños derivados del uso de
        una plaza, de conflictos entre usuarios o de interrupciones del servicio.
      </p>

      <h2>9. Reseñas y contenido</h2>
      <p>
        Eres responsable del contenido que publicas (reseñas, fotos, textos). Debe ser veraz y respetuoso. Podemos
        retirar contenido que infrinja estos términos o la ley.
      </p>

      <h2>10. Suspensión</h2>
      <p>
        Podemos suspender o cerrar cuentas que incumplan estos términos o que pongan en riesgo a la comunidad.
      </p>

      <h2>11. Cambios</h2>
      <p>
        Podemos actualizar estos términos. La versión vigente estará siempre en esta página con su fecha de actualización.
      </p>

      <h2>12. Ley aplicable</h2>
      <p>
        Estos términos se rigen por las leyes de la República de Chile. Cualquier controversia se someterá a los
        tribunales competentes de Chile.
      </p>

      <h2>13. Contacto</h2>
      <p>
        Dudas sobre estos términos: <a href="mailto:contacto@parkingstogether.cl">contacto@parkingstogether.cl</a>.
      </p>

      <Link href="/" className="legal-back"><i className="fa-solid fa-arrow-left"></i> Volver al inicio</Link>
    </main>
  );
}
