import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@parkings/supabase-db';
import { mensajeDeAcceso } from '../../lib/acceso';
import Aviso from '../ui/Aviso';
import Campo from '../ui/Campo';
import ui from '../ui/ui.module.css';
import CampoClave from './CampoClave';
import s from './acceso.module.css';

/** Al ingresar, `Acceso` se entera por la sesión y lleva a la persona a su destino. */
export default function Ingresar({ enlace }) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  async function enviar(e) {
    e.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(e.currentTarget));
    setEnviando(true);
    setError(null);
    const { error: fallo } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!fallo) return;
    setError(mensajeDeAcceso(fallo));
    setEnviando(false);
  }

  return (
    <form className={s.formulario} onSubmit={enviar}>
      <Campo etiqueta="Correo" name="email" type="email" autoComplete="username" required />
      <CampoClave />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="submit" className={`${ui.boton} ${ui.primario} ${ui.ancho}`} disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
      <p className={s.cambio}><Link href={enlace('recuperar')}>Olvidé mi contraseña</Link></p>
      <p className={s.cambio}>¿No tienes cuenta? <Link href={enlace('registro')}>Créala gratis</Link></p>
    </form>
  );
}
