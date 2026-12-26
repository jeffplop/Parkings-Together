'use client';
import { GA_ID, decidir, useConsentimiento } from '../../lib/consentimiento';
import ui from '../ui/ui.module.css';

/** Estado de la medición de visitas, y el botón para cambiar de opinión. */
export default function CambiarDecision() {
  const decision = useConsentimiento();
  if (!GA_ID) return <p>Hoy no medimos las visitas con ninguna herramienta. Si eso cambia, te preguntaremos antes.</p>;
  const mide = decision === 'accepted';
  return (
    <>
      <p role="status">
        {mide ? 'Aceptaste que contemos tus visitas con Google Analytics, que guarda sus propias cookies.' : 'No estamos contando tus visitas. Google Analytics se carga, con sus propias cookies, solo si lo aceptas.'}
      </p>
      <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => decidir(!mide)}>
        {mide ? 'Dejar de medir mis visitas' : 'Aceptar la medición'}
      </button>
    </>
  );
}
