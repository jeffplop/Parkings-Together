'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePerfil } from '../../hooks/usePerfil';
import { useUsuario } from '../../hooks/useUsuario';
import { mesYAnio } from '../../lib/formato';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import Cuenta from './Cuenta';
import Favoritos from './Favoritos';
import MisDatos from './MisDatos';
import Vehiculos from './Vehiculos';
import s from './cuenta.module.css';

const PESTANAS = { personales: 'Mis datos', vehiculos: 'Vehículos', favoritos: 'Favoritos', cuenta: 'Cuenta' };

/** Perfil de la persona. `?tab=` elige la pestaña. */
export default function Perfil() {
  const router = useRouter();
  const pedida = useSearchParams().get('tab');
  const usuario = useUsuario();
  const { perfil, fallo, recargar, guardar } = usePerfil(usuario?.id);
  const actual = PESTANAS[pedida] ? pedida : 'personales';

  useEffect(() => {
    if (usuario === null) router.replace(`/auth?redirectTo=${encodeURIComponent(`/profile?tab=${actual}`)}`);
    else if (pedida === 'reservas') router.replace('/reservas'); // enlaces antiguos
  }, [usuario, pedida, actual, router]);

  if (!usuario) return <p className={ui.cargando} role="status">Cargando tu perfil…</p>;
  return (
    <div className={ui.pagina}>
      <h1 className={ui.titulo}>Mi perfil</h1>
      <p className={ui.bajada}>{usuario.email}, desde {mesYAnio(usuario.created_at)}.</p>
      <nav className={ui.pestanas} aria-label="Secciones del perfil">
        {Object.entries(PESTANAS).map(([id, texto]) => (
          <Link key={id} href={`/profile?tab=${id}`} replace scroll={false} className={ui.pestana} aria-current={actual === id ? 'page' : undefined}>{texto}</Link>
        ))}
      </nav>
      <div className={s.contenido}>
        {actual === 'personales' && (perfil
          ? <MisDatos perfil={perfil} guardar={guardar} />
          : fallo ? <FalloDeCarga texto="No pudimos cargar tus datos." onReintentar={recargar} /> : <p className={ui.cargando} role="status">Cargando…</p>)}
        {actual === 'vehiculos' && <Vehiculos usuarioId={usuario.id} />}
        {actual === 'favoritos' && <Favoritos />}
        {actual === 'cuenta' && <Cuenta usuario={usuario} />}
      </div>
    </div>
  );
}
