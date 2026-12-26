'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { GA_ID, decidir, useConsentimiento } from '../lib/consentimiento';
import ui from './ui/ui.module.css';
import s from './marco/instalar.module.css';

function gtag() {
  window.dataLayer.push(arguments); // gtag.js espera este objeto, no un arreglo.
}

/**
 * Cuenta las páginas vistas. Se envía la ruta sin sus parámetros, porque ahí va lo que la
 * persona buscó y el código de sus reservas. Se configura aquí y no en un <script> en línea
 * por la CSP (docs/adr/0003).
 */
function Medicion() {
  const ruta = usePathname();

  useEffect(() => {
    window.dataLayer ??= [];
    gtag('js', new Date());
    gtag('config', GA_ID, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  }, []);

  useEffect(() => {
    gtag('event', 'page_view', { page_location: window.location.origin + ruta, page_referrer: document.referrer.split('?')[0] });
  }, [ruta]);

  return <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />;
}

/** Google Analytics, solo si hay un identificador configurado y la persona aceptó. */
export default function Analytics() {
  const decision = useConsentimiento();
  if (!GA_ID || decision === 'rejected' || decision === undefined) return null;
  if (decision === 'accepted') return <Medicion />;
  return (
    <section className={`no-imprimir ${s.aviso}`} aria-label="Medición de visitas">
      <p>¿Nos dejas contar tus visitas con Google Analytics? Sirve para mejorar el sitio, no para publicidad. <Link href="/privacidad#navegador">Más detalles</Link></p>
      <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => decidir(false)}>Rechazar</button>
      <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => decidir(true)}>Aceptar</button>
    </section>
  );
}
