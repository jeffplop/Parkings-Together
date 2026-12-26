'use client';
import MensajePagina from '../src/components/marco/MensajePagina';
import ui from '../src/components/ui/ui.module.css';

/** El detalle del error queda en la consola y en el registro de Vercel, no en la pantalla. */
export default function PaginaError({ reset }) {
  return (
    <MensajePagina
      icono="fa-triangle-exclamation"
      titulo="Algo falló de nuestro lado"
      texto="Inténtalo de nuevo. Si estabas pagando o reservando, revisa primero en Mis reservas si quedó hecho."
    >
      <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={reset}>Reintentar</button>
      {/* Enlace normal: una carga completa también limpia el error. */}
      <a href="/reservas" className={`${ui.boton} ${ui.secundario}`}>Mis reservas</a>
    </MensajePagina>
  );
}
