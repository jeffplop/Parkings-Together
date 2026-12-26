'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { supabase } from '@parkings/supabase-db';
import { useUsuario } from '../../hooks/useUsuario';
import { claveValida, mensajeDeAcceso } from '../../lib/acceso';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import CampoClave from './CampoClave';
import s from './acceso.module.css';

/** Llega desde el enlace del correo, que ya trae iniciada la sesión de la persona. */
export default function NuevaClave() {
  const router = useRouter();
  const usuario = useUsuario();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  async function enviar(e) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get('password');
    if (!claveValida(password)) return setError('La contraseña no cumple con todo lo pedido.');
    setGuardando(true);
    setError(null);
    const { error: fallo } = await supabase.auth.updateUser({ password });
    setGuardando(false);
    if (fallo) return setError(mensajeDeAcceso(fallo));
    toast.success('Tu contraseña quedó cambiada');
    return router.replace('/mapa');
  }

  return (
    <div className={s.fondo}>
      <div className={s.tarjeta}>
        <h1 className={ui.titulo}>Elige una contraseña nueva</h1>
        {usuario === undefined && <p className={ui.cargando} role="status">Revisando el enlace…</p>}
        {usuario === null && (
          <div className={s.formulario}>
            <Aviso tipo="atencion">Ese enlace ya se usó o venció.</Aviso>
            <Link href="/auth?modo=recuperar" className={`${ui.boton} ${ui.primario} ${ui.ancho}`}>Pedir un enlace nuevo</Link>
          </div>
        )}
        {usuario && (
          <form className={s.formulario} onSubmit={enviar}>
            <p className={ui.bajada}>Es la cuenta de {usuario.email}.</p>
            <CampoClave etiqueta="Contraseña nueva" nueva />
            {error && <Aviso tipo="error">{error}</Aviso>}
            <button type="submit" className={`${ui.boton} ${ui.primario} ${ui.ancho}`} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar contraseña'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
