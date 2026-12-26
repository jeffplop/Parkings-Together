'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMisLugares } from '../../hooks/useMisLugares';
import { usePerfil } from '../../hooks/usePerfil';
import { useUsuario } from '../../hooks/useUsuario';
import ConductorDashboard from '../ConductorDashboard';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import Anfitrion from './Anfitrion';
import FormularioLugar from './FormularioLugar';
import s from './panel.module.css';

/** Lo del anfitrión: su lista, o el formulario si la dirección trae `publicar` o `editar`. */
function VistaAnfitrion({ usuario, perfil, editar, publicar }) {
  const misLugares = useMisLugares(usuario.id);
  if (publicar) return <FormularioLugar usuario={usuario} plan={perfil.plan} />;
  if (!editar) return <Anfitrion usuario={usuario} perfil={perfil} misLugares={misLugares} />;

  const { lugares, fallo, recargar } = misLugares;
  const lugar = lugares?.find((l) => String(l.id) === editar);
  if (lugar) return <FormularioLugar key={lugar.id} usuario={usuario} plan={perfil.plan} lugar={lugar} />;
  if (fallo) return <FalloDeCarga texto="No pudimos cargar tus lugares." onReintentar={recargar} />;
  return <p className={ui.cargando} role="status">{lugares ? 'Ese lugar no está entre los tuyos.' : 'Cargando…'}</p>;
}

/**
 * Panel de la persona, como conductor y como anfitrión con la misma cuenta.
 * `?como=conductor|anfitrion` elige la vista; sin él, la de su tipo de cuenta.
 */
export default function Panel() {
  const router = useRouter();
  const params = useSearchParams();
  const usuario = useUsuario();
  const { perfil, fallo, recargar } = usePerfil(usuario?.id);
  const editar = params.get('editar');
  const publicar = params.has('publicar');

  useEffect(() => {
    if (usuario === null) router.replace(`/auth?redirectTo=${encodeURIComponent(`/dashboard${params.size > 0 ? `?${params}` : ''}`)}`);
  }, [usuario, params, router]);

  if (fallo && !perfil) return <div className={ui.pagina}><FalloDeCarga texto="No pudimos cargar tu panel." onReintentar={recargar} /></div>;
  if (!perfil) return <p className={ui.cargando} role="status">Cargando tu panel…</p>;
  if (editar || publicar) return <div className={ui.pagina}><VistaAnfitrion usuario={usuario} perfil={perfil} editar={editar} publicar={publicar} /></div>;

  const como = params.get('como') ?? (perfil.rol === 'arrendador' ? 'anfitrion' : 'conductor');
  const pestana = (id, texto) => <Link href={`/dashboard?como=${id}`} replace scroll={false} className={ui.pestana} aria-current={como === id ? 'page' : undefined}>{texto}</Link>;

  return (
    <div className={`${ui.pagina} ${s.ancha}`}>
      <h1 className={ui.titulo}>Hola{perfil.nombre ? `, ${perfil.nombre.split(' ')[0]}` : ''}</h1>
      <nav className={ui.pestanas} aria-label="Vistas del panel">
        {pestana('conductor', 'Como conductor')}
        {pestana('anfitrion', 'Como anfitrión')}
      </nav>
      {como === 'anfitrion' ? <VistaAnfitrion usuario={usuario} perfil={perfil} /> : <ConductorDashboard usuario={usuario} perfil={perfil} />}
    </div>
  );
}
