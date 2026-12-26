import Link from 'next/link';
import MensajePagina from '../src/components/marco/MensajePagina';
import ui from '../src/components/ui/ui.module.css';

export const metadata = { title: 'Página no encontrada', robots: { index: false } };

export default function NoEncontrada() {
  return (
    <MensajePagina
      icono="fa-map-location-dot"
      titulo="No encontramos esta página"
      texto="La dirección no existe, o el estacionamiento ya no está publicado. Puedes buscar otro en el mapa."
    >
      <Link href="/mapa" className={`${ui.boton} ${ui.primario}`}>Buscar estacionamiento</Link>
      <Link href="/" className={`${ui.boton} ${ui.secundario}`}>Ir al inicio</Link>
    </MensajePagina>
  );
}
