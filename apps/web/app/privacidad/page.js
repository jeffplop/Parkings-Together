import Link from 'next/link';

export const metadata = {
  title: 'Política de Privacidad',
  description: 'Cómo Parkings Together recopila, usa y protege tus datos personales, conforme a la Ley N° 19.628 de Chile.',
  alternates: { canonical: '/privacidad' },
};

export default function PrivacidadPage() {
  return (
    <main className="legal-wrap">
      <span className="legal-kicker">Legal</span>
      <h1>Política de Privacidad</h1>
      <p className="legal-updated">Última actualización: diciembre de 2026</p>

      <div className="legal-note">
        Este documento es una plantilla de referencia. Antes de publicarlo en producción,
        conviene que lo revise un abogado para ajustarlo a tu operación real.
      </div>

      <p>
        En <strong>Parkings Together</strong> respetamos tu privacidad. Esta política explica qué datos
        recopilamos, con qué finalidad, cómo los protegemos y qué derechos tienes sobre ellos, de acuerdo
        con la <strong>Ley N° 19.628 sobre Protección de la Vida Privada</strong> de Chile.
      </p>

      <h2>1. Datos que recopilamos</h2>
      <ul>
        <li><strong>De tu cuenta:</strong> nombre, correo electrónico y, opcionalmente, teléfono.</li>
        <li><strong>De ubicación:</strong> tu posición aproximada, solo cuando autorizas la geolocalización en tu navegador, para mostrarte plazas cercanas.</li>
        <li><strong>De publicación:</strong> si arriendas, la dirección, precio, horarios y fotos de tu plaza.</li>
        <li><strong>De reservas:</strong> el historial de plazas que reservas o publicas.</li>
        <li><strong>De pagos:</strong> los pagos se procesan a través de <strong>Webpay (Transbank)</strong>. No almacenamos los datos de tu tarjeta en nuestros servidores.</li>
        <li><strong>De reseñas:</strong> las valoraciones y comentarios que publicas.</li>
      </ul>

      <h2>2. Finalidad del tratamiento</h2>
      <p>
        Usamos tus datos para operar la plataforma: crear y gestionar tu cuenta, conectar a conductores con
        propietarios, procesar reservas y pagos, mostrar plazas cercanas, habilitar las reseñas y mejorar el servicio.
      </p>

      <h2>3. Geolocalización</h2>
      <p>
        La ubicación solo se obtiene con tu permiso explícito a través del navegador y se usa para buscar plazas
        cercanas. Puedes revocar este permiso en cualquier momento desde la configuración de tu navegador.
      </p>

      <h2>4. Pagos</h2>
      <p>
        Los pagos se realizan mediante Webpay (Transbank), que cumple con los estándares de seguridad de la industria
        (PCI-DSS). Parkings Together no accede ni almacena los números de tarjeta.
      </p>

      <h2>5. Con quién compartimos datos</h2>
      <p>
        No vendemos tus datos. Los compartimos únicamente con los proveedores necesarios para operar: el servicio de
        base de datos y autenticación donde se aloja la plataforma, y Transbank para procesar pagos. También podemos
        divulgarlos si la ley lo exige.
      </p>

      <h2>6. Cookies</h2>
      <p>
        Usamos cookies esenciales para mantener tu sesión. Si en el futuro incorporamos herramientas de analítica,
        te informaremos y solicitaremos tu consentimiento antes de activar cookies no esenciales.
      </p>

      <h2>7. Seguridad</h2>
      <p>
        Aplicamos medidas técnicas razonables para proteger tus datos (conexión cifrada HTTPS, control de acceso y
        buenas prácticas de seguridad). Ningún sistema es infalible, pero trabajamos para reducir los riesgos.
      </p>

      <h2>8. Tus derechos</h2>
      <p>
        Conforme a la Ley N° 19.628, puedes solicitar el <strong>acceso, rectificación, cancelación u oposición</strong>
        respecto de tus datos personales. Para ejercerlos, escríbenos y responderemos en un plazo razonable.
      </p>

      <h2>9. Conservación</h2>
      <p>
        Conservamos tus datos mientras mantengas tu cuenta activa o según lo exijan las obligaciones legales. Luego,
        los eliminamos o anonimizamos.
      </p>

      <h2>10. Menores de edad</h2>
      <p>La plataforma está dirigida a personas mayores de 18 años.</p>

      <h2>11. Cambios en esta política</h2>
      <p>
        Podemos actualizar esta política. Publicaremos la versión vigente en esta página con su fecha de actualización.
      </p>

      <h2>12. Contacto</h2>
      <p>
        Para consultas sobre privacidad o para ejercer tus derechos, escríbenos a{' '}
        <a href="mailto:contacto@parkingstogether.cl">contacto@parkingstogether.cl</a>.
      </p>

      <Link href="/" className="legal-back"><i className="fa-solid fa-arrow-left"></i> Volver al inicio</Link>
    </main>
  );
}
