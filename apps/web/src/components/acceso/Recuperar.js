import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@parkings/supabase-db';
import { mensajeDeAcceso } from '../../lib/acceso';
import Aviso from '../ui/Aviso';
import Campo from '../ui/Campo';
import ui from '../ui/ui.module.css';
import s from './acceso.module.css';

export default function Recuperar({ enlace }) {
  const [estado, setEstado] = useState({ enviando: false, enviado: false, error: null });

  async function enviar(e) {
    e.preventDefault();
    const correo = new FormData(e.currentTarget).get('email').trim();
    setEstado({ enviando: true, enviado: false, error: null });
    const { error } = await supabase.auth.resetPasswordForEmail(correo, { redirectTo: `${window.location.origin}/auth/nueva-clave` });
    setEstado({ enviando: false, enviado: !error, error: error && mensajeDeAcceso(error) });
  }

  return (
    <form className={s.formulario} onSubmit={enviar}>
      <p className={ui.bajada}>Te enviaremos un enlace para elegir una contraseña nueva.</p>
      <Campo etiqueta="Correo de tu cuenta" name="email" type="email" autoComplete="username" required />
      {estado.error && <Aviso tipo="error">{estado.error}</Aviso>}
      {/* No se dice si el correo tiene cuenta: eso le serviría a quien prueba correos ajenos. */}
      {estado.enviado && <Aviso tipo="exito">Si ese correo tiene una cuenta, el enlace llegará en unos minutos. Revisa también la carpeta de spam.</Aviso>}
      <button type="submit" className={`${ui.boton} ${ui.primario} ${ui.ancho}`} disabled={estado.enviando}>
        {estado.enviando ? 'Enviando…' : estado.enviado ? 'Enviar otra vez' : 'Enviar enlace'}
      </button>
      <p className={s.cambio}><Link href={enlace('ingresar')}>Volver a ingresar</Link></p>
    </form>
  );
}
