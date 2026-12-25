'use client';
import { useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@parkings/supabase-db';
import { useAvisos } from '../hooks/useAvisos';
import { useUsuario } from '../hooks/useUsuario';
import ui from './ui/ui.module.css';
import Logo from './marco/Logo';
import s from './marco/marco.module.css';

const BUSCAR = { href: '/mapa', texto: 'Buscar', icono: 'fa-magnifying-glass' };
const RANKING = { href: '/ranking', texto: 'Mejor evaluados', icono: 'fa-trophy' };
const PLANES = { href: '/premium', texto: 'Planes', icono: 'fa-crown' };
const VISITA = [BUSCAR, RANKING, PLANES];
const CON_SESION = [
  BUSCAR,
  { href: '/reservas', texto: 'Mis reservas', icono: 'fa-calendar-check', aviso: 'reservas', que: 'por confirmar' },
  { href: '/mensajes', texto: 'Mensajes', icono: 'fa-comments', aviso: 'mensajes', que: 'sin leer' },
  { href: '/dashboard', texto: 'Panel', icono: 'fa-gauge-high' },
];
const CUENTA = [
  { href: '/profile', texto: 'Mi perfil', icono: 'fa-user' },
  { href: '/profile?tab=favoritos', texto: 'Favoritos', icono: 'fa-star' },
  RANKING,
  PLANES,
];

/** Barra superior. El menú es un `popover` nativo: se cierra con Escape o al tocar fuera. */
export default function Navbar() {
  const ruta = usePathname();
  const usuario = useUsuario();
  const avisos = useAvisos(usuario?.id);
  const menu = useRef(null);
  const principales = usuario ? CON_SESION : VISITA;
  const nombre = usuario?.user_metadata?.nombre || usuario?.email?.split('@')[0] || 'Mi cuenta';
  const pendientes = avisos.mensajes + avisos.reservas;

  const enlace = ({ href, texto, icono, aviso, que }, conIcono) => (
    <li key={href}>
      <Link href={href} aria-current={ruta === href ? 'page' : undefined}>
        {conIcono && <i className={`fa-solid ${icono}`} aria-hidden="true"></i>}
        {texto}
        {avisos[aviso] > 0 && <span className={s.globo}>{avisos[aviso]}<span className={ui.soloLector}> {que}</span></span>}
      </Link>
    </li>
  );

  async function cerrarSesion() {
    await supabase.auth.signOut();
    window.location.assign('/'); // carga completa: no queda nada de la cuenta en memoria
  }

  return (
    <header className={`main-navbar ${s.barra}`}>
      <a href="#contenido" className={s.saltar}>Saltar al contenido</a>
      <Link href="/" className={s.marca}><Logo /> Parkings Together</Link>
      <nav aria-label="Principal" className={s.enlaces}>
        <ul>{principales.map((e) => enlace(e, false))}</ul>
      </nav>
      <div className={s.lado}>
        {usuario === null && <Link href="/auth" className={`${ui.boton} ${ui.primario} ${ui.compacto}`}>Ingresar</Link>}
        <button type="button" popoverTarget="menu-sitio" className={`${s.abrir} ${usuario ? s.cuenta : ''}`}>
          {usuario && <span className={s.inicial} aria-hidden="true">{nombre[0].toUpperCase()}</span>}
          <span className={s.nombre}>{usuario ? nombre : 'Menú'}</span>
          <i className="fa-solid fa-bars" aria-hidden="true"></i>
          {pendientes > 0 && <span className={s.punto}><span className={ui.soloLector}>Tienes avisos</span></span>}
        </button>
      </div>

      <nav
        id="menu-sitio"
        ref={menu}
        popover="auto"
        aria-label="Menú"
        className={s.menu}
        onClick={(e) => e.target.closest('a') && menu.current.hidePopover()}
      >
        {usuario && <p className={s.correo}>{usuario.email}</p>}
        <ul className={s.soloTelefono}>{principales.map((e) => enlace(e, true))}</ul>
        {usuario && (
          <>
            <ul>{CUENTA.map((e) => enlace(e, true))}</ul>
            <button type="button" className={s.salir} onClick={cerrarSesion}>
              <i className="fa-solid fa-arrow-right-from-bracket" aria-hidden="true"></i> Cerrar sesión
            </button>
          </>
        )}
      </nav>
    </header>
  );
}
