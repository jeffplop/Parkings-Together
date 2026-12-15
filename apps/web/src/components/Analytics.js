'use client';
import { useEffect, useState } from 'react';
import Script from 'next/script';

// GA4 con consentimiento de cookies.
//   • Sin NEXT_PUBLIC_GA_ID: el componente es INERTE (no banner, no scripts, no
//     cookies, no tracking). Ideal para dejarlo listo sin activar nada todavía.
//   • Con GA_ID: muestra un banner de consentimiento y SOLO carga gtag si el
//     usuario acepta (privacidad por defecto). El estado se guarda en
//     localStorage para no volver a preguntar.
const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

export default function Analytics() {
  const [consent, setConsent] = useState(null); // null = aún no decide

  useEffect(() => {
    if (!GA_ID) return;
    try {
      const saved = localStorage.getItem('pt-cookie-consent');
      if (saved === 'accepted') setConsent(true);
      else if (saved === 'rejected') setConsent(false);
    } catch {
      /* sin localStorage: se queda en null y se vuelve a preguntar */
    }
  }, []);

  if (!GA_ID) return null;

  const decide = (value) => {
    try { localStorage.setItem('pt-cookie-consent', value ? 'accepted' : 'rejected'); } catch {}
    setConsent(value);
  };

  return (
    <>
      {consent === true && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${GA_ID}', { anonymize_ip: true });`}
          </Script>
        </>
      )}

      {consent === null && (
        <div className="cookie-banner" role="dialog" aria-label="Consentimiento de cookies">
          <p>
            Usamos cookies de analítica para entender cómo se usa el sitio y mejorarlo.
            Puedes aceptarlas o rechazarlas. <a href="/privacidad">Más información</a>.
          </p>
          <div className="cookie-actions">
            <button type="button" onClick={() => decide(false)} className="btn-cyber-secondary">Rechazar</button>
            <button type="button" onClick={() => decide(true)} className="btn-cyber-primary">Aceptar</button>
          </div>
        </div>
      )}
    </>
  );
}
