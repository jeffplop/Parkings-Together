import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { supabase } from '@parkings/supabase-db';
import { correoValido, mensajeDeAcceso } from '../../lib/acceso';
import { api, mensajeDeError } from '../../lib/api';
import { descargar } from '../../lib/descargar';
import { salir } from '../../lib/salir';
import CampoClave from '../acceso/CampoClave';
import Aviso from '../ui/Aviso';
import Campo from '../ui/Campo';
import Dialogo from '../ui/Dialogo';
import ui from '../ui/ui.module.css';
import s from './cuenta.module.css';

function CambiarCorreo({ actual }) {
  const [estado, setEstado] = useState({});
  async function enviar(e) {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get('email').trim().toLowerCase();
    if (!correoValido(email)) return setEstado({ error: 'Escribe un correo válido.' });
    if (email === actual) return setEstado({ error: 'Ese ya es tu correo.' });
    setEstado({ enviando: true });
    const { error } = await supabase.auth.updateUser({ email });
    return setEstado(error ? { error: mensajeDeAcceso(error) } : { enviado: email });
  }
  return (
    <form className={s.formulario} onSubmit={enviar} noValidate>
      <h2>Correo</h2>
      <p>Ingresas con <strong>{actual}</strong>.</p>
      <div className={s.conBoton}>
        <Campo etiqueta="Correo nuevo" name="email" type="email" autoComplete="email" maxLength={254} error={estado.error} />
        <button type="submit" className={`${ui.boton} ${ui.secundario}`} disabled={estado.enviando}>{estado.enviando ? 'Enviando…' : 'Cambiar'}</button>
      </div>
      {estado.enviado && <Aviso tipo="info">Abre el enlace que enviamos a {estado.enviado}. Hasta entonces sigues ingresando con el actual.</Aviso>}
    </form>
  );
}

function DescargarDatos() {
  const [preparando, setPreparando] = useState(false);
  async function pedir() {
    setPreparando(true);
    const res = await api.cuenta.datos();
    setPreparando(false);
    if (!res.success) return toast.error(mensajeDeError(res, 'No pudimos preparar tus datos. Inténtalo de nuevo.'));
    return descargar('mis-datos-parkings-together.json', JSON.stringify(res.data, null, 2), 'application/json');
  }
  return (
    <section className={s.formulario}>
      <h2>Tus datos</h2>
      <p>Descarga todo lo que guardamos de ti: perfil, vehículos, reservas, pagos y mensajes que enviaste.</p>
      <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={pedir} disabled={preparando}>{preparando ? 'Preparando…' : 'Descargar mis datos'}</button>
    </section>
  );
}

function CerrarCuenta({ correo }) {
  const [abierto, setAbierto] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState(null);

  async function cerrar(e) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get('password');
    setCerrando(true);
    setError(null);
    const { error: rechazo } = await supabase.auth.signInWithPassword({ email: correo, password });
    const res = rechazo ? null : await api.cuenta.cerrar();
    if (!res?.success) {
      setCerrando(false);
      return setError(rechazo ? mensajeDeAcceso(rechazo) : mensajeDeError(res, 'No pudimos cerrar tu cuenta. Inténtalo de nuevo.'));
    }
    return salir({ scope: 'local' }); // la cuenta ya no existe: solo se borra de este navegador
  }

  return (
    <section className={s.formulario}>
      <h2>Cerrar la cuenta</h2>
      <p>Borramos tus datos personales, fotos y vehículos, y tus lugares dejan de publicarse. Las reservas y pagos ya hechos se conservan sin tu nombre.</p>
      <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={() => setAbierto(true)}>Cerrar mi cuenta</button>
      {abierto && (
        <Dialogo titulo="¿Cerrar tu cuenta?" onCerrar={() => { setAbierto(false); setError(null); }} bloqueado={cerrando}>
          <form className={s.enDialogo} onSubmit={cerrar}>
            <p>No se puede deshacer. Si quieres guardar tu historial, descarga tus datos antes.</p>
            <CampoClave etiqueta="Escribe tu contraseña para confirmar" />
            {error && <Aviso tipo="error">{error}</Aviso>}
            <button type="submit" className={`${ui.boton} ${ui.peligro}`} disabled={cerrando}>{cerrando ? 'Cerrando…' : 'Cerrar mi cuenta para siempre'}</button>
          </form>
        </Dialogo>
      )}
    </section>
  );
}

/** Correo, contraseña, descarga de datos y cierre. */
export default function Cuenta({ usuario }) {
  return (
    <>
      <CambiarCorreo actual={usuario.email} />
      <section className={s.formulario}>
        <h2>Contraseña</h2>
        <Link href="/auth/nueva-clave" className={`${ui.boton} ${ui.secundario}`}>Cambiar contraseña</Link>
      </section>
      <DescargarDatos />
      <CerrarCuenta correo={usuario.email} />
    </>
  );
}
