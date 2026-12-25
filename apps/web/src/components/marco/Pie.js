import Link from 'next/link';
import { CONTACTO, NOMBRE } from '../../lib/sitio';
import Logo from './Logo';
import s from './marco.module.css';

export default function Pie() {
  return (
    <footer className={`pie-sitio ${s.pie}`}>
      <div className={s.pieMarca}>
        <p className={s.marca}><Logo lado={28} /> {NOMBRE}</p>
        <p>Estacionamientos por hora entre particulares, en Chile.</p>
      </div>
      <nav aria-label="Pie de página">
        <ul>
          <li><Link href="/mapa">Buscar estacionamiento</Link></li>
          <li><Link href="/dashboard">Publicar el mío</Link></li>
          <li><Link href="/ranking">Mejor evaluados</Link></li>
          <li><Link href="/premium">Planes y comisiones</Link></li>
        </ul>
        <ul>
          <li><Link href="/terminos">Términos de uso</Link></li>
          <li><Link href="/privacidad">Privacidad</Link></li>
          <li><Link href="/api-docs">API</Link></li>
          <li><a href={`mailto:${CONTACTO}`}>Contacto</a></li>
        </ul>
      </nav>
      <p className={s.firma}>© 2026 {NOMBRE} · Dareko</p>
    </footer>
  );
}
