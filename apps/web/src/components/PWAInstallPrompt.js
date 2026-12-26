'use client';
import { useEffect, useState } from 'react';
import { GA_ID, useConsentimiento } from '../lib/consentimiento';
import ui from './ui/ui.module.css';
import s from './marco/instalar.module.css';

const DESCARTADO = 'pt_pwa_dismissed';

/** Ofrece instalar el sitio como aplicación cuando el navegador lo permite. Se pregunta una sola vez. */
export default function PWAInstallPrompt() {
  const [invitacion, setInvitacion] = useState(null);
  const decision = useConsentimiento();

  useEffect(() => {
    if (localStorage.getItem(DESCARTADO)) return undefined;
    const ofrecer = (evento) => {
      evento.preventDefault();
      setInvitacion(evento);
    };
    const ocultar = () => setInvitacion(null);
    window.addEventListener('beforeinstallprompt', ofrecer);
    window.addEventListener('appinstalled', ocultar);
    return () => {
      window.removeEventListener('beforeinstallprompt', ofrecer);
      window.removeEventListener('appinstalled', ocultar);
    };
  }, []);

  // La pregunta sobre la medición ocupa el mismo lugar: una a la vez.
  if (!invitacion || (GA_ID && decision === null)) return null;

  const responder = (instalar) => {
    if (instalar) invitacion.prompt();
    else localStorage.setItem(DESCARTADO, '1');
    setInvitacion(null);
  };

  return (
    <section className={`no-imprimir ${s.aviso}`} aria-label="Instalar la aplicación">
      <p><strong>Instala Parkings Together</strong> y ábrela desde tu pantalla de inicio.</p>
      <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => responder(false)}>Ahora no</button>
      <button type="button" className={`${ui.boton} ${ui.primario} ${ui.compacto}`} onClick={() => responder(true)}>Instalar</button>
    </section>
  );
}
